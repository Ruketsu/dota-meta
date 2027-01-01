import { type Core, type Game, type Match, type Trend, teamName } from './data'

/** Игра с билдом из любого источника. У турнирных есть команда, турнир и страница карты. */
export interface Play extends Game { key: string; cup: { team: string; league: string } | null }

const memo = new WeakMap<Game[], Play[]>()
/** Паблики и турнирные карты одним списком, новые сверху. */
export function allPlays(c: Core, games: Game[], matches: Match[]): Play[] {
  const ready = memo.get(games)
  if (ready) return ready
  const list: Play[] = games.map((g) => ({ ...g, key: `${g.id}-${g.hero}`, cup: null }))
  for (const m of matches) for (const p of m.players) if (p.buys.length && p.pos) list.push({
    key: `${m.id}-${p.hero}`, id: m.id, start: m.start, time: m.duration, hero: p.hero, pos: p.pos, win: p.radiant === m.radiantWin, name: p.name, top: null,
    kda: p.kda, net: p.net ?? 0, begin: [], buys: p.buys.flatMap(([k, t]) => { const i = c.itemByKey.get(k); return i ? [[i.id, t] as [number, number]] : [] }),
    items: p.items, neutral: null, skills: p.skills, allies: m.players.filter((x) => x.radiant === p.radiant && x !== p).map((x) => x.hero),
    enemies: m.players.filter((x) => x.radiant !== p.radiant).map((x) => x.hero), cup: { team: teamName(p.radiant ? m.radiant : m.dire), league: m.league.name },
  })
  list.sort((a, b) => b.start - a.start)
  memo.set(games, list)
  return list
}

export interface Change { id: number; now: number; was: number; diff: number; sure: boolean; pick: number; pickWas: number }
/** Последние 7 целых дней против предыдущих 7. sure — разница больше случайного разброса. */
export function weekChange(t: Trend): Map<number, Change> {
  const by = new Map<number, Change>()
  if (t.days.length < 14) return by
  const sum = (l: number[]) => l.reduce((s, x) => s + x, 0)
  const all = sum(t.matches.slice(-7)), before = sum(t.matches.slice(-14, -7))
  for (const [id, days] of Object.entries(t.heroes)) {
    const [p, w] = [0, 1].map((i) => sum(days.slice(-7).map((d) => d[i]!))) as [number, number]
    const [p0, w0] = [0, 1].map((i) => sum(days.slice(-14, -7).map((d) => d[i]!))) as [number, number]
    if (!p || !p0) continue
    const now = w / p, was = w0 / p0, diff = now - was
    by.set(Number(id), { id: Number(id), now, was, diff, sure: Math.abs(diff) > 2 * Math.sqrt(0.25 / p + 0.25 / p0) && Math.min(p / all, p0 / before) >= 0.005, pick: p / all, pickWas: p0 / before })
  }
  return by
}
