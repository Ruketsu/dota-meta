import { cachePath, dataPath, readJson, writeJson } from './io.ts'
import { sql } from './opendota.ts'
import type { Patch } from './patch.ts'
import { positions } from './positions.ts'

export interface League { id: number; name: string; tier: 1 | 2 }
interface MatchRow {
  match_id: string; start_time: number; duration: number; radiant_win: boolean; radiant_score: number; dire_score: number
  series_id: number; series_type: number; rid: number; did: number; rname: string | null; dname: string | null
  picks_bans: { hero_id: number; is_pick: boolean; team: number; order: number }[] | null
  gold: number[] | null; xp: number[] | null
}
interface PlayerRow {
  match_id: string; account_id: number | null; name: string | null; player_slot: number; hero_id: number
  kills: number; deaths: number; assists: number; gpm: number; xpm: number; net_worth: number | null; hero_damage: number
  lane_role: number | null; lh10: number | null; items: number[]
  purchase_log: { time: number; key: string }[] | null; skills: number[] | null
}
type Costs = Record<string, { cost: number | null }>
/** Дешевле — расходники и компоненты, в таймингах они только мешают. */
const MIN_COST = 900
const BATCH = 130

function timings(log: PlayerRow['purchase_log'], costs: Costs): [string, number][] {
  const seen = new Set<string>()
  const out: [string, number][] = []
  for (const { key, time } of log ?? []) {
    if (seen.has(key) || key.startsWith('recipe_') || (costs[key]?.cost ?? 0) < MIN_COST) continue
    seen.add(key)
    out.push([key, time])
  }
  return out
}

export async function collectPro(leagues: League[], since: Patch, costs: Costs) {
  const ids = leagues.map((l) => l.id).join(',')
  const known = await sql<{ leagueid: number; match_id: string; parsed: boolean }>(
    `select leagueid, match_id, version is not null parsed from matches
     where leagueid in (${ids}) and start_time >= ${since.start} order by match_id`)
  type Match = Awaited<ReturnType<typeof loadMatches>>[number]
  const file = (id: number) => cachePath(`pro/${id}.json`)
  const have = new Map<string, Match>()
  for (const l of leagues) for (const m of (await readJson<Match[]>(file(l.id))) ?? []) have.set(m.id, m)
  // Матч без разбора перекачиваем: OpenDota мог разобрать его позже.
  const need = known.filter((k) => !have.has(k.match_id) || (k.parsed && !have.get(k.match_id)!.parsed)).map((k) => k.match_id)
  for (let i = 0; i < need.length; i += BATCH) {
    const t0 = Date.now()
    for (const m of await loadMatches(need.slice(i, i + BATCH), costs)) have.set(m.id, m)
    console.log(`  про-матчи ${Math.min(i + BATCH, need.length)}/${need.length}: ${((Date.now() - t0) / 1000).toFixed(1)} с`)
  }
  return Promise.all(leagues.map(async (league) => {
    const matches = known.filter((k) => k.leagueid === league.id).flatMap((k) => have.get(k.match_id) ?? [])
    if (matches.length) {
      await writeJson(file(league.id), matches)
      await writeJson(dataPath(`pro/${league.id}.json`), { league, matches })
    }
    return { ...league, matches: matches.length }
  }))
}

async function loadMatches(ids: string[], costs: Costs) {
  const list = ids.join(',')
  const rows = await sql<MatchRow>(
    `select m.match_id, m.start_time, m.duration, m.radiant_win, m.radiant_score, m.dire_score, m.series_id, m.series_type,
       m.radiant_team_id rid, m.dire_team_id did, coalesce(r.name, m.radiant_team_name) rname, coalesce(d.name, m.dire_team_name) dname,
       m.picks_bans, m.radiant_gold_adv gold, m.radiant_xp_adv xp
     from matches m left join teams r on r.team_id = m.radiant_team_id left join teams d on d.team_id = m.dire_team_id
     where m.match_id in (${list}) order by m.start_time`)
  const players = await sql<PlayerRow>(
    `select p.match_id, p.account_id, n.name, p.player_slot, p.hero_id, p.kills, p.deaths, p.assists, p.gold_per_min gpm, p.xp_per_min xpm,
       p.net_worth, p.hero_damage, p.lane_role, p.lh_t[11] lh10, array[p.item_0,p.item_1,p.item_2,p.item_3,p.item_4,p.item_5] items,
       p.purchase_log, p.ability_upgrades_arr skills
     from player_matches p left join notable_players n using (account_id) where p.match_id in (${list}) order by p.match_id, p.player_slot`)
  const byMatch = Map.groupBy(players, (p) => p.match_id)
  return rows.map((m) => {
    const team = byMatch.get(m.match_id) ?? []
    const parsed = team.length === 10 && team.every((p) => p.lh10 !== null)
    const pos = new Map<number, number>()
    if (parsed) for (const radiant of [true, false]) {
      const side = team.filter((p) => p.player_slot < 128 === radiant).map((p) => ({ slot: p.player_slot, lane: p.lane_role, lh10: p.lh10! }))
      for (const [slot, n] of positions(side)) pos.set(slot, n)
    }
    return {
      id: m.match_id, parsed, start: m.start_time, duration: m.duration, radiantWin: m.radiant_win,
      series: m.series_id, seriesType: m.series_type,
      radiant: { id: m.rid, name: m.rname, score: m.radiant_score }, dire: { id: m.did, name: m.dname, score: m.dire_score },
      draft: (m.picks_bans ?? []).sort((a, b) => a.order - b.order).map((x) => [x.hero_id, x.is_pick ? 1 : 0, x.team]),
      gold: m.gold ?? [], xp: m.xp ?? [],
      players: team.map((p) => ({
        account: p.account_id, name: p.name, radiant: p.player_slot < 128, hero: p.hero_id, pos: pos.get(p.player_slot) ?? null,
        kda: [p.kills, p.deaths, p.assists], gpm: p.gpm, xpm: p.xpm, net: p.net_worth, damage: p.hero_damage,
        items: p.items.filter(Boolean), buys: timings(p.purchase_log, costs), skills: p.skills ?? [],
      })),
    }
  })
}
