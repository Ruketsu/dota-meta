import { dataPath, readJson, writeJson } from './io.ts'
import { get, sql } from './opendota.ts'
import type { Patch } from './patch.ts'
import { graphql } from './stratz.ts'

/** Одна игра одного героя с билдом. top — место в таблице лидеров. Имя есть только у известных про-игроков. */
export interface Game {
  id: number; start: number; time: number; hero: number; pos: number; win: boolean; name: string | null; top: number | null
  kda: [number, number, number]; net: number; begin: number[]; buys: [item: number, second: number][]; items: number[]; neutral: number | null
  skills: number[]; allies: number[]; enemies: number[]
}
interface SPlayer {
  steamAccountId: number | null; heroId: number; position: string | null; isVictory: boolean; isRadiant: boolean; kills: number; deaths: number; assists: number; networth: number
  steamAccount: { seasonLeaderboardRank: number | null } | null; neutral0Id: number | null
  item0Id: number | null; item1Id: number | null; item2Id: number | null; item3Id: number | null; item4Id: number | null; item5Id: number | null
  abilities: { abilityId: number; time: number }[] | null; stats: { itemPurchases: { time: number; itemId: number }[] | null } | null
}
interface SMatch { id: number; startDateTime: number; durationSeconds: number; actualRank: number | null; parsedDateTime: number | null; players: SPlayer[] }

const DAY = 86_400, MIN_COST = 900
/** Сколько матчей спрашиваем за сбор. Лимит STRATZ — 1500 запросов в час и 15000 в сутки. */
const PER_RUN = 300
const KEEP = 30, KEEP_NAMED = 20
const IMMORTAL = 80

const FIELDS = `id startDateTime durationSeconds actualRank parsedDateTime players { steamAccountId heroId position isVictory isRadiant kills deaths assists networth
  steamAccount { seasonLeaderboardRank } neutral0Id item0Id item1Id item2Id item3Id item4Id item5Id abilities { abilityId time } stats { itemPurchases { time itemId } } }`

function toGames(m: SMatch, names: Map<number, string>, big: Set<number>): Game[] {
  return m.players.filter((p) => p.heroId && p.stats?.itemPurchases?.length && p.position).map((p) => {
    const log = [...p.stats!.itemPurchases!].sort((a, b) => a.time - b.time)
    const seen = new Set<number>()
    const buys = log.filter((x) => big.has(x.itemId) && !seen.has(x.itemId) && seen.add(x.itemId)).map((x): [number, number] => [x.itemId, x.time])
    return {
      id: m.id, start: m.startDateTime, time: m.durationSeconds, hero: p.heroId, pos: Number(p.position!.at(-1)) || 0, win: p.isVictory,
      name: names.get(p.steamAccountId ?? 0) ?? null, top: p.steamAccount?.seasonLeaderboardRank || null,
      kda: [p.kills, p.deaths, p.assists], net: p.networth, begin: log.filter((x) => x.time < 0).map((x) => x.itemId), buys,
      items: [p.item0Id, p.item1Id, p.item2Id, p.item3Id, p.item4Id, p.item5Id].filter((x) => x !== null && x > 0) as number[], neutral: p.neutral0Id || null,
      skills: [...(p.abilities ?? [])].sort((a, b) => a.time - b.time).map((a) => a.abilityId),
      allies: m.players.filter((x) => x !== p && x.isRadiant === p.isRadiant).map((x) => x.heroId), enemies: m.players.filter((x) => x.isRadiant !== p.isRadiant).map((x) => x.heroId),
    }
  })
}

/** Сначала про-игроки, потом таблица лидеров, потом остальные Immortal. Внутри — свежие. */
function trim(all: Game[]): Game[] {
  return [...Map.groupBy(all, (g) => g.hero).values()].flatMap((list) => {
    const fresh = list.sort((a, b) => b.start - a.start)
    const named = fresh.filter((g) => g.name).slice(0, KEEP_NAMED)
    const rest = [...fresh.filter((g) => !g.name && g.top), ...fresh.filter((g) => !g.name && !g.top)].slice(0, KEEP - named.length)
    return [...named, ...rest]
  }).sort((a, b) => b.start - a.start)
}

export async function collectGames(patch: Patch, items: Record<string, { id: number; cost: number | null }>) {
  const file = dataPath('games.json'), queueFile = dataPath('history/games-queue.json')
  const old = ((await readJson<Game[]>(file)) ?? []).filter((g) => g.start >= patch.start)
  try {
    const now = Math.floor(Date.now() / 1000)
    const state = (await readJson<{ wait: [id: number, seen: number][]; done: [id: number, seen: number][] }>(queueFile)) ?? { wait: [], done: [] }
    const done = new Map(state.done.filter((x) => x[1] > now - 3 * DAY)), wait = new Map(state.wait.filter((x) => x[1] > now - 2 * DAY))
    const names = new Map((await get<{ account_id: number; name: string | null }[]>('/proPlayers')).filter((p) => p.name).map((p) => [p.account_id, p.name!.trim()]))
    // Идущие сейчас топ-игры спросим в следующий раз, когда они закончатся и будут разобраны.
    const live = await get<{ match_id: string; lobby_type: number }[]>('/live')
    const ready = [...wait].filter((x) => x[1] < now - 5400).map((x) => x[0])
    for (const m of live) if (m.lobby_type === 7 && !done.has(Number(m.match_id)) && !wait.has(Number(m.match_id))) wait.set(Number(m.match_id), now)
    const more = (await sql<{ match_id: string }>(`select match_id from public_matches where lobby_type = 7 and avg_rank_tier >= 75 and start_time between ${Math.max(patch.start, now - 30 * 3600)} and ${now - 3 * 3600}
      order by md5(match_id::text || '${now}') limit ${PER_RUN}`)).map((x) => Number(x.match_id)).filter((id) => !done.has(id) && !wait.has(id))
    const ids = [...ready, ...more].slice(0, PER_RUN)
    const big = new Set(Object.entries(items).filter(([k, i]) => !k.startsWith('recipe_') && (i.cost ?? 0) >= MIN_COST).map(([, i]) => i.id))
    const fresh: Game[] = []
    let failed = 0
    await Promise.all(ids.map(async (id) => {
      const m = await graphql<{ match: SMatch | null }>(`{ match(id: ${id}) { ${FIELDS} } }`).then((d) => d.match, () => { failed++; return undefined })
      if (!m?.parsedDateTime) return
      wait.delete(id); done.set(id, now)
      if (m.actualRank === IMMORTAL && m.startDateTime >= patch.start) fresh.push(...toGames(m, names, big))
    }))
    const have = new Set(fresh.map((g) => `${g.id}-${g.hero}`))
    const list = trim([...fresh, ...old.filter((g) => !have.has(`${g.id}-${g.hero}`))])
    await writeJson(file, list)
    await writeJson(queueFile, { wait: [...wait], done: [...done] })
    console.log(`Игры: спросили ${ids.length}, ошибок ${failed}, новых билдов ${fresh.length}. Всего ${list.length}: про ${list.filter((g) => g.name).length}, из таблицы лидеров ${list.filter((g) => !g.name && g.top).length}, героев ${new Set(list.map((g) => g.hero)).size}`)
  } catch (e) {
    console.log(`::warning::Игры с билдами не обновились. ${e instanceof Error ? e.message : e}`)
    await writeJson(file, old)
  }
}
