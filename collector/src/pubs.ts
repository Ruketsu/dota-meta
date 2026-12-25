import { cachePath, dataPath, readJson, writeJson } from './io.ts'
import { sql } from './opendota.ts'
import type { Patch } from './patch.ts'

const DAY = 86_400
const CHUNK = 3 * DAY
/** 75 — верхняя группа OpenDota: Divine 5 и, судя по объёму, Immortal. */
const RANK = 75

/** kind: 'h' герой, 'v' a против b, 'w' a вместе с b. wins — победы стороны a. */
interface Row { k: 'h' | 'v' | 'w'; a: number; b: number; p: number; w: number }

function query(from: number, to: number) {
  return `with m as (
      select radiant_team r, dire_team d, radiant_win x from public_matches
      where avg_rank_tier = ${RANK} and lobby_type = 7 and start_time >= ${from} and start_time < ${to}
        and array_length(radiant_team, 1) = 5 and array_length(dire_team, 1) = 5),
    t as (select r as own, d as foe, x as win from m union all select d, r, not x from m)
    select 'h' k, a, 0 b, count(*)::int p, count(*) filter (where win)::int w from t, unnest(own) a group by a
    union all select 'v', a, b, count(*)::int, count(*) filter (where win)::int
      from t, unnest(own) a, unnest(foe) b where a < b group by a, b
    union all select 'w', a, b, count(*)::int, count(*) filter (where win)::int
      from t, unnest(own) a, unnest(own) b where a < b group by a, b`
}

/** Базе OpenDota иногда не хватает памяти или времени на большой кусок: тогда делим его пополам. */
async function load(from: number, to: number): Promise<Row[]> {
  try {
    return await sql<Row>(query(from, to))
  } catch (e) {
    if (to - from <= DAY / 2 || !/shared memory|timeout|canceling statement/i.test(String(e))) throw e
    console.log('  кусок слишком велик, делю пополам')
    const mid = Math.floor((from + to) / 2)
    return [...await load(from, mid), ...await load(mid, to)]
  }
}

export async function collectPubs(patch: Patch) {
  const now = Math.floor(Date.now() / 1000)
  const total = new Map<string, Row>()
  for (let from = patch.start; from < now; from += CHUNK) {
    const to = from + CHUNK
    const file = cachePath(`pubs/${patch.name}-${from}.json`)
    let rows = await readJson<Row[]>(file)
    if (!rows) {
      const t0 = Date.now()
      rows = await load(from, Math.min(to, now))
      console.log(`  паблики с ${new Date(from * 1000).toISOString().slice(0, 10)}: ${((Date.now() - t0) / 1000).toFixed(1)} с`)
      // Кусок закрыт, когда после его конца прошли сутки: опоздавшие матчи уже учтены.
      if (to < now - DAY) await writeJson(file, rows)
    }
    for (const r of rows) {
      const key = `${r.k}${r.a}-${r.b}`
      const sum = total.get(key)
      if (sum) { sum.p += r.p; sum.w += r.w } else total.set(key, { ...r })
    }
  }
  const of = (k: Row['k']) => [...total.values()].filter((r) => r.k === k).sort((x, y) => x.a - y.a || x.b - y.b)
  const heroes = of('h')
  const matches = heroes.reduce((s, r) => s + r.p, 0) / 10
  await writeJson(dataPath('pubs.json'), {
    patch: patch.name, from: patch.start, to: now, matches,
    heroes: heroes.map((r) => [r.a, r.p, r.w]),
    against: of('v').map((r) => [r.a, r.b, r.p, r.w]),
    together: of('w').map((r) => [r.a, r.b, r.p, r.w]),
  })
  return matches
}
