import { dataPath, readJson, sleep, writeJson } from './io.ts'
import type { Patch } from './patch.ts'

const DAY = 86_400
/** Лимит токена — 150 запросов в минуту: 450 мс между стартами дают около 130. */
const GAP = 450
/** Позиция попадает в разбор героя, если на ней сыграно достаточно матчей. */
const MIN_GAMES = 400
const MIN_SHARE = 0.05
const MIN_COST = 900
const POSITIONS = [1, 2, 3, 4, 5] as const
const BRACKET = 'bracketBasicIds: [DIVINE_IMMORTAL]'

let nextStart = 0
export async function graphql<T>(query: string): Promise<T> {
  if (!process.env.STRATZ_TOKEN?.trim()) throw new Error('Не задан STRATZ_TOKEN')
  const token = process.env.STRATZ_TOKEN?.trim()
  for (let attempt = 1; ; attempt++) {
    const at = Math.max(Date.now(), nextStart)
    nextStart = at + GAP
    await sleep(at - Date.now())
    const res = await fetch('https://api.stratz.com/graphql', {
      method: 'POST', signal: AbortSignal.timeout(60_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'user-agent': 'STRATZ_API' },
      body: JSON.stringify({ query }),
    })
    if (res.ok) {
      const body = (await res.json()) as { data?: T; errors?: { message: string }[] }
      if (body.errors?.length || !body.data) throw new Error('STRATZ: ' + (body.errors?.[0]?.message ?? 'пустой ответ'))
      return body.data
    }
    if (attempt >= 4 || (res.status !== 429 && res.status < 500)) throw new Error(`STRATZ ${res.status}`)
    await sleep(res.status === 429 ? 20_000 : 2_000 * attempt)
  }
}

const ask = async <T,>(fields: string) => (await graphql<{ heroStats: T }>(`{ heroStats { ${fields} } }`)).heroStats

interface Summary { patch: string; from: number; to: number; days: number; matches: number; heroes: [number, number, number, number][] }
interface DayRow { day: number; heroId: number; matchCount: number; winCount: number }
/** день -> позиция -> [герой, игры, победы] */
type Days = Record<string, Record<string, [number, number, number][]>>

/** Immortal по дням и позициям. STRATZ хранит 30 дней, поэтому дни копим у себя. */
async function collectDays(patch: Patch): Promise<Summary | null> {
  const file = dataPath('history/immortal-days.json')
  const days = (await readJson<Days>(file)) ?? {}
  const rows = await ask<Record<string, DayRow[]>>(POSITIONS.map((p) =>
    `p${p}: winDay(bracketIds: [IMMORTAL], positionIds: [POSITION_${p}], gameModeIds: [ALL_PICK_RANKED], take: 40) { day heroId matchCount winCount }`).join(' '))
  const fresh: Days = {}
  for (const p of POSITIONS) for (const r of rows[`p${p}`]!) ((fresh[r.day] ??= {})[p] ??= []).push([r.heroId, r.matchCount, r.winCount])
  Object.assign(days, fresh)
  // Только целые дни после выхода патча: в день выхода смешаны обе версии.
  for (const d of Object.keys(days)) if (Number(d) < patch.start) delete days[d]
  await writeJson(file, days)

  const sum = new Map<string, [number, number, number, number]>()
  for (const day of Object.values(days)) for (const [p, list] of Object.entries(day)) for (const [h, m, w] of list) {
    const s = sum.get(`${h}-${p}`)
    if (s) { s[2] += m; s[3] += w } else sum.set(`${h}-${p}`, [h, Number(p), m, w])
  }
  const heroes = [...sum.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const stamps = Object.keys(days).map(Number).sort((a, b) => a - b)
  // Для графиков: по каждому дню число матчей и [игры, победы] героя на всех позициях.
  const byDay = stamps.map((d) => { const m = new Map<number, [number, number]>(); for (const l of Object.values(days[d]!)) for (const [h, p, w] of l) { const s = m.get(h) ?? [0, 0]; m.set(h, [s[0] + p, s[1] + w]) } return m })
  await writeJson(dataPath('trend.json'), {
    days: stamps, matches: byDay.map((m) => Math.round([...m.values()].reduce((s, x) => s + x[0], 0) / 10)),
    heroes: Object.fromEntries([...new Set(byDay.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b).map((h) => [h, byDay.map((m) => m.get(h) ?? [0, 0])])),
  })
  // В первые сутки патча целых дней ещё нет.
  if (!stamps.length) return null
  const result: Summary = {
    patch: patch.name, from: stamps[0]!, to: stamps.at(-1)! + DAY, days: stamps.length,
    matches: Math.round(heroes.reduce((s, r) => s + r[2], 0) / 10), heroes,
  }
  await writeJson(dataPath('immortal.json'), result)
  return result
}

interface ItemRow { week: number; itemId: number; instance: number; time: number; matchCount: number; winCount: number }
interface AbilityRow { abilityId: number; level: number; matchCount: number; winCount: number }
interface StartRow { itemId: number; instance: number; wasGiven: boolean; matchCount: number; winCount: number }

function mergeItems(rows: ItemRow[], costs: Map<number, number>) {
  const by = new Map<number, [number, number, number, number]>()
  for (const r of rows) {
    if (r.instance !== 0 || (costs.get(r.itemId) ?? 0) < MIN_COST) continue
    const s = by.get(r.itemId) ?? [r.itemId, 0, 0, 0]
    s[1] += r.matchCount; s[2] += r.winCount; s[3] += r.time * r.matchCount
    by.set(r.itemId, s)
  }
  return [...by.values()].map(([id, m, w, t]) => [id, m, w, Math.round((10 * t) / m) / 10]).sort((a, b) => b[1]! - a[1]!)
}

/** Предметы, старт, таланты и прокачка героя по позициям за последнюю полную неделю. */
async function collectHero(id: number, positions: number[], costs: Map<number, number>) {
  const f = (p: number) => `${BRACKET}, positionIds: [POSITION_${p}]`
  const r = await ask<Record<string, any[]>>(positions.map((p) => `
    i${p}: itemFullPurchase(heroId: ${id}, ${f(p)}, minTime: 0, maxTime: 60, matchLimit: 10) { week itemId instance time matchCount winCount }
    s${p}: itemStartingPurchase(heroId: ${id}, ${f(p)}) { itemId instance wasGiven matchCount winCount }
    n${p}: abilityMinLevel(heroId: ${id}, ${f(p)}) { abilityId level matchCount winCount }
    x${p}: abilityMaxLevel(heroId: ${id}, ${f(p)}) { abilityId level matchCount winCount }
    t${p}: talent(heroId: ${id}, ${f(p)}) { abilityId matchCount winCount }`).join('\n'))
  const levels = (rows: AbilityRow[]) => {
    const top = Math.max(0, ...rows.map((x) => x.matchCount))
    return rows.filter((x) => x.matchCount >= top * 0.05).map((x) => [x.abilityId, x.level, x.matchCount, x.winCount])
  }
  return {
    week: (r[`i${positions[0]}`] as ItemRow[])[0]?.week ?? null,
    positions: Object.fromEntries(positions.map((p) => [p, {
      items: mergeItems(r[`i${p}`]!, costs),
      start: (r[`s${p}`] as StartRow[]).filter((x) => !x.wasGiven).map((x) => [x.itemId, x.instance + 1, x.matchCount, x.winCount]),
      first: levels(r[`n${p}`]!), maxed: levels(r[`x${p}`]!),
      talents: r[`t${p}`]!.map((x) => [x.abilityId, x.matchCount, x.winCount]),
    }])),
  }
}

const brief = (d: Summary) => ({ matches: d.matches, days: d.days, from: d.from, to: d.to })

/** Сбой STRATZ не должен останавливать остальной сбор: остаются прошлые данные этого же патча. */
export async function collectStratz(patch: Patch, items: Record<string, { id: number; cost: number | null }>) {
  try {
    return await collect(patch, items)
  } catch (e) {
    console.log(`::warning::STRATZ недоступен, оставляю прошлые данные. ${e instanceof Error ? e.message : e}`)
    const old = await readJson<Summary>(dataPath('immortal.json'))
    return old?.patch === patch.name ? brief(old) : null
  }
}

async function collect(patch: Patch, items: Record<string, { id: number; cost: number | null }>) {
  if (!process.env.STRATZ_TOKEN?.trim()) throw new Error('Не задан STRATZ_TOKEN')
  const days = await collectDays(patch)
  if (!days) { console.log('  Immortal: целых дней после патча ещё нет'); return null }
  console.log(`  Immortal: ${days.matches} матчей за ${days.days} дн.`)
  const costs = new Map(Object.values(items).map((i) => [i.id, i.cost ?? 0]))
  const lastWeek = Math.floor(Date.now() / 1000 / (7 * DAY)) - 1
  const byHero = Map.groupBy(days.heroes, (r) => r[0])
  let updated = 0
  await Promise.all([...byHero].map(async ([id, rows]) => {
    const file = dataPath(`heroes/${id}.json`)
    if ((await readJson<{ week: number }>(file))?.week === lastWeek) return
    const total = rows.reduce((s, r) => s + r[2], 0)
    const positions = rows.filter((r) => r[2] >= MIN_GAMES && r[2] >= total * MIN_SHARE).map((r) => r[1])
    if (!positions.length) return
    await writeJson(file, { hero: id, ...(await collectHero(id, positions, costs)) })
    updated++
  }))
  console.log(`  разборов героев обновлено: ${updated}`)
  return brief(days)
}
