import { type Match, type Player, type Side, teamName } from './data'

export const teamKey = (s: Side) => String(s.id ?? s.name ?? '')
export const teamHref = (key: string) => `#/prep/opponent/${encodeURIComponent(key)}`
/** Карта глазами одной команды. */
export interface Game { m: Match; radiant: boolean; won: boolean; own: Side; other: Side; players: Player[]; picks: number[]; bans: number[]; against: number[] }
export interface Team { key: string; name: string; games: Game[]; wins: number }

const memo = new WeakMap<Match[], Map<string, Team>>()
/** Команды из собранных матчей. Матчи идут от новых к старым, поэтому название берём из последнего. */
export function allTeams(matches: Match[]): Map<string, Team> {
  const ready = memo.get(matches)
  if (ready) return ready
  const by = new Map<string, Team>()
  for (const m of matches) for (const radiant of [true, false]) {
    const own = radiant ? m.radiant : m.dire, key = teamKey(own)
    if (!key) continue
    const team = by.get(key) ?? by.set(key, { key, name: teamName(own), games: [], wins: 0 }).get(key)!
    const side = radiant ? 0 : 1, won = m.radiantWin === radiant
    const turn = (pick: 0 | 1, t: number) => m.draft.filter((d) => d[1] === pick && d[2] === t).map((d) => d[0])
    team.games.push({ m, radiant, won, own, other: radiant ? m.dire : m.radiant, players: m.players.filter((p) => p.radiant === radiant), picks: turn(1, side), bans: turn(0, side), against: turn(0, 1 - side) })
    if (won) team.wins++
  }
  memo.set(matches, by)
  return by
}
export interface Person { id: number; name: string; team: Team; pos: number; games: number; heroes: { id: number; n: number; w: number }[]; wins: number }
export function heroStats(list: { hero: number; won: boolean }[]) {
  const by = new Map<number, { id: number; n: number; w: number }>()
  for (const x of list) { const r = by.get(x.hero) ?? by.set(x.hero, { id: x.hero, n: 0, w: 0 }).get(x.hero)!; r.n++; if (x.won) r.w++ }
  return [...by.values()].sort((a, b) => b.n - a.n || b.w - a.w)
}
/** Состав из последней карты. Замену на одну карту отличить нельзя, поэтому показываем число карт. */
export function roster(team: Team, games = team.games): Person[] {
  const last = team.games[0]
  if (!last) return []
  return last.players.filter((p) => p.account).map((p): Person => {
    const own = games.flatMap((g) => g.players.filter((x) => x.account === p.account).map((x) => ({ hero: x.hero, won: g.won, pos: x.pos })))
    const pos = [1, 2, 3, 4, 5].map((n) => [n, own.filter((x) => x.pos === n).length] as const).sort((a, b) => b[1] - a[1])[0]!
    return { id: p.account!, name: p.name ?? `ID ${p.account}`, team, pos: pos[1] ? pos[0] : p.pos ?? 0, games: own.length, heroes: heroStats(own), wins: own.filter((x) => x.won).length }
  }).sort((a, b) => a.pos - b.pos)
}
