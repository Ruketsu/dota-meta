import { activeBundle } from './update'

export interface Hero { id: number; key: string; name: string; attr: string; melee?: boolean; roles?: string[]; talents: [number, number][] }
export interface Item { id: number; key: string; name: string; cost: number | null }
export interface League { id: number; name: string; tier: 1 | 2; matches: number }
export interface Index {
  schema: number
  updatedAt: string; patch: { name: string; start: number }; base: { name: string; start: number }; pubMatches: number
  immortal: { matches: number; days: number; from: number; to: number } | null; leagues: League[]
}
type Pair = [a: number, b: number, games: number, winsOfA: number]
export interface Pubs { patch: string; matches: number; heroes: [number, number, number][]; against: Pair[]; together: Pair[] }
export interface Immortal { patch: string; from: number; to: number; days: number; matches: number; heroes: [hero: number, pos: number, games: number, wins: number][] }
export interface HeroGuide {
  hero: number; week: number
  positions: Record<string, {
    items: [id: number, games: number, wins: number, minute: number][]
    start: [id: number, count: number, games: number, wins: number][]
    first: [ability: number, level: number, games: number, wins: number][]
    maxed: [ability: number, level: number, games: number, wins: number][]
    talents: [ability: number, games: number, wins: number][]
  }>
}
export interface Player {
  account: number | null; name: string | null; radiant: boolean; hero: number; pos: number | null; kda: [number, number, number]
  gpm: number; xpm: number; net: number | null; damage: number; items: number[]; buys: [key: string, second: number][]; skills: number[]
}
export interface Side { id: number | null; name: string | null; score: number }
export interface Match {
  id: number; parsed: boolean; start: number; duration: number; radiantWin: boolean; series: number | null; seriesType: number | null
  radiant: Side; dire: Side; draft: [hero: number, pick: 0 | 1, team: 0 | 1][]; gold: number[]; xp: number[]; players: Player[]
  league: League
}
export interface Note { indent_level: number; note: string; info?: string; hide_dot?: boolean }
export interface NoteGroup { ability_id: number; title?: string; ability_notes?: Note[] }
export interface PatchNotes {
  general_notes?: { title: string; generic: Note[] }[]
  items?: NoteGroup[]; neutral_items?: NoteGroup[]
  neutral_creeps?: { localized_name: string; neutral_creep_notes?: Note[]; abilities?: NoteGroup[] }[]
  heroes?: { hero_id: number; hero_notes?: Note[]; talent_notes?: Note[]; abilities?: NoteGroup[] }[]
}
export interface PatchFile { patches: { name: string; start: number; notes: PatchNotes }[]; abilities: Record<string, string>; items: Record<string, string> }

export interface SeriesNode { a: number; b: number; sa: number; sb: number; best: number; time: number; state: 'done' | 'live' | 'wait'; matches: number[] }
export interface BracketNode extends SeriesNode { side: 'upper' | 'lower' | 'final'; round: number }
export interface Stage { title: string; rows: [team: number, wins: number, draws: number, losses: number, mapsWon: number, mapsLost: number][]; nodes: SeriesNode[] }
export interface Schedule { id: number; start: number; end: number; prize: number; teams: Record<string, string>; stages: Stage[]; brackets: { title: string; nodes: BracketNode[] }[] }

/** Игра одного героя в паблике высокого рейтинга. top — место в таблице лидеров. */
export interface Game {
  id: number; start: number; time: number; hero: number; pos: number; win: boolean; name: string | null; top: number | null
  kda: [number, number, number]; net: number; begin: number[]; buys: [item: number, second: number][]; items: number[]; neutral: number | null
  skills: number[]; allies: number[]; enemies: number[]
}
/** Immortal по дням, все позиции вместе. В списке героя на каждый день [игры, победы]. */
export interface Trend { days: number[]; matches: number[]; heroes: Record<string, [number, number][]> }

const cache = new Map<string, Promise<unknown>>()
/** Один файл читается один раз. Промис стабилен, поэтому годится для use(). */
function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined
  if (!p) cache.set(key, (p = make()))
  return p
}
/** Файл берём из сохранённого обновления, а если его нет или оно старее — из снимка внутри приложения. */
const load = <T>(path: string) => once(path, async () => {
  const files = await once('files', activeBundle)
  if (!(path in files)) throw new Error(`Нет файла данных: ${path}`)
  return files[path] as T
})

export interface Core { index: Index; heroes: Map<number, Hero>; items: Map<number, Item>; itemByKey: Map<string, Item>; abilities: Record<string, { key: string; name: string }> }
export const core = () => once<Core>('core', async () => {
  const [index, heroes, items, abilities] = await Promise.all([
    load<Index>('index.json'), load<Hero[]>('heroes.json'),
    load<Record<string, Omit<Item, 'key'>>>('items.json'), load<Core['abilities']>('abilities.json'),
  ])
  const list = Object.entries(items).map(([key, i]) => ({ key, ...i }))
  return {
    index, abilities, heroes: new Map(heroes.sort((a, b) => a.name.localeCompare(b.name)).map((h) => [h.id, h])),
    items: new Map(list.map((i) => [i.id, i])), itemByKey: new Map(list.map((i) => [i.key, i])),
  }
})
export const pubs = () => load<Pubs>('pubs.json')
export const immortal = () => once<Immortal | null>('immortal', async () => (await core()).index.immortal ? load<Immortal>('immortal.json') : null)
export const patchFile = () => load<PatchFile>('patch.json')
/** В старых сохранённых данных расписания нет. */
export const schedule = () => once<Schedule[]>('schedule-safe', () => load<Schedule[]>('schedule.json').catch(() => []))
export const games = () => once<Game[]>('games-safe', () => load<Game[]>('games.json').catch(() => []))
export const trend = () => once<Trend | null>('trend-safe', () => load<Trend>('trend.json').catch(() => null))
export const guide = (id: number) => once<HeroGuide | null>('guide' + id, () => load<HeroGuide>(`heroes/${id}.json`).catch(() => null))
/** Все про-матчи, новые сверху. */
export const proMatches = () => once<Match[]>('pro', async () => {
  const { index } = await core()
  const files = await Promise.all(index.leagues.filter((l) => l.matches).map(async (league) =>
    (await load<{ matches: Omit<Match, 'league'>[] }>(`pro/${league.id}.json`)).matches.map((m) => ({ ...m, league }))))
  return files.flat().sort((a, b) => b.start - a.start)
})

export interface Series { key: string; matches: Match[]; a: Side; b: Side; winsA: number; winsB: number; league: League; start: number }
const teamKey = (s: Side) => s.id ?? s.name
export const teamName = (s: Side) => s.name ?? 'Без названия'
/** Карты серии по порядку. Счёт считаем по команде: стороны от карты к карте меняются. */
export function toSeries(matches: Match[]): Series[] {
  return [...Map.groupBy(matches, (m) => (m.series ? 's' + m.series : 'm' + m.id))].map(([key, list]) => {
    const ms = [...list].sort((x, y) => x.start - y.start)
    const { radiant: a, dire: b } = ms[0]!
    const winsA = ms.filter((m) => m.radiantWin === (teamKey(m.radiant) === teamKey(a))).length
    return { key, matches: ms, a, b, winsA, winsB: ms.length - winsA, league: ms[0]!.league, start: ms[0]!.start }
  }).sort((x, y) => y.start - x.start)
}

export const POS = ['Все позиции', 'Керри', 'Мид', 'Оффлейн', 'Четвёрка', 'Пятёрка']
export const pct = (x: number, digits = 1) => (Number.isFinite(x) ? (100 * x).toFixed(digits).replace('.', ',') + '%' : '–')
export const num = (x: number) => Math.round(x).toLocaleString('ru-RU')
export const dec = (x: number) => x.toFixed(1).replace('.', ',')
export const clock = (s: number) => `${s < 0 ? '-' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(Math.round(s)) % 60).padStart(2, '0')}`
export const date = (s: number, year = false) => new Date(s * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) })
export const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10, h = n % 100
  return `${num(n)} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`
}
