import type { Core, Hero, League, Match } from './data'
import { type Person, type Team, allTeams, roster } from './teams'

const RU = 'йцукенгшщзхъфывапролджэячсмитьбю', EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,."
const layout = (s: string) => [...s].map((c) => { const i = RU.indexOf(c); return i < 0 ? c : EN[i] }).join('')
const plain = (s: string) => s.toLowerCase().replace(/[\s'’\-_.:]/g, '')
/** Не обращает внимания на пробелы и дефисы и понимает английское слово в русской раскладке. */
export function matcher(q: string) {
  const low = q.trim().toLowerCase(), a = plain(low), b = plain(layout(low))
  const rank = (name: string) => {
    const n = plain(name), short = /[\s-]/.test(name) ? name.toLowerCase().split(/[\s-]+/).map((w) => w[0]).join('') : ''
    for (const x of [a, b]) if (x) { if (n.startsWith(x)) return 0; if (short && short === x) return 0; if (n.includes(x)) return 1 }
    return a || b ? -1 : 0
  }
  return { rank, hit: (name: string) => rank(name) >= 0 }
}
export interface Found { heroes: Hero[]; teams: Team[]; people: Person[]; leagues: League[] }
export function findAll(c: Core, matches: Match[], q: string): Found {
  const m = matcher(q)
  const pick = <T,>(list: T[], name: (x: T) => string, max: number) => list.map((x) => ({ x, r: m.rank(name(x)) })).filter((y) => y.r >= 0).sort((p, n) => p.r - n.r).slice(0, max).map((y) => y.x)
  const teams = [...allTeams(matches).values()].sort((p, n) => n.games.length - p.games.length)
  return {
    heroes: pick([...c.heroes.values()], (h) => h.name, 12), teams: pick(teams, (t) => t.name, 10),
    people: pick(teams.flatMap((t) => roster(t)), (p) => p.name, 10), leagues: pick(c.index.leagues, (l) => l.name, 8),
  }
}
