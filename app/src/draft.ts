import type { Immortal, Match, Pubs } from './data'

/** Насколько герой хорош в этой ситуации. Все части — прибавка к винрейту 50%. */
export interface Score { base: number; ally: number; enemy: number; total: number; games: number }
/** Малые выборки шумят, поэтому притягиваем их к нулю. Числа — сколько матчей весит «ничего не знаем». */
const PAIR = 1000, SOLO = 400
const shrink = (x: number, n: number, k: number) => (x * n) / (n + k)

export function scorer(pub: Pubs, im: Immortal | null) {
  const key = (a: number, b: number) => a * 10000 + b
  const wr = new Map(pub.heroes.map(([id, p, w]) => [id, w / p]))
  const together = new Map<number, number>(), against = new Map<number, number>()
  for (const [a, b, p, w] of pub.together) {
    const gain = shrink(w / p - (wr.get(a)! + wr.get(b)! - 0.5), p, PAIR)
    together.set(key(a, b), gain).set(key(b, a), gain)
  }
  for (const [a, b, p, w] of pub.against) {
    const gain = shrink(w / p - (wr.get(a)! - wr.get(b)! + 0.5), p, PAIR)
    against.set(key(a, b), gain).set(key(b, a), -gain)
  }
  const solo = new Map<number, [number, number]>()
  const add = (k: number, p: number, w: number) => { const s = solo.get(k) ?? [0, 0]; solo.set(k, [s[0] + p, s[1] + w]) }
  for (const [h, pos, p, w] of im?.heroes ?? []) { add(key(h, pos), p, w); add(key(h, 0), p, w) }
  if (!im) for (const [h, p, w] of pub.heroes) add(key(h, 0), p, w)

  /** pos 0 — позиция неизвестна, берём все. */
  return (hero: number, pos: number, allies: number[], enemies: number[]): Score => {
    const [p, w] = solo.get(key(hero, im ? pos : 0)) ?? [0, 0]
    const base = p ? shrink(w / p - 0.5, p, SOLO) : 0
    const ally = allies.reduce((s, x) => s + (together.get(key(hero, x)) ?? 0), 0)
    const enemy = enemies.reduce((s, x) => s + (against.get(key(hero, x)) ?? 0), 0)
    return { base, ally, enemy, total: base + ally + enemy, games: p }
  }
}

/** Порядок Captains Mode: b — бан, p — пик, 1 — кто ходит первым. Сверен с картами турниров. */
export const ORDER = 'b1 b1 b2 b2 b1 b2 b2 p1 p2 b1 b1 b2 p2 p1 p1 p2 p2 p1 b1 b2 b1 b2 p1 p2'.split(' ')

/** Вклад одного героя в оценку. games и wins — турнирные игры пары, eff — итог вместе с пабликами. */
export interface Why { id: number; ally: boolean; eff: number; games: number; wins: number }
/** Оценка для турнирного драфта. total — сверх 50%, pub — то же только по пабликам. */
export interface Hint { pos: number; games: number; wins: number; total: number; pub: number; why: Why[] }
/** Столько игр «весит» прежнее знание из пабликов: чем больше турнирных игр, тем меньше оно значит. */
const PRO_SOLO = 60, PRO_PAIR = 60, TEAM = 15
type Tally = [games: number, wins: number]

export function proModel(matches: Match[], pub: Pubs, im: Immortal | null) {
  const pubScore = scorer(pub, im)
  const solo = new Map<string, Tally>(), pair = new Map<string, Tally>(), bans = new Map<number, number>(), picks = new Map<number, number>()
  const add = (m: Map<string, Tally>, k: string, won: boolean) => { const s = m.get(k) ?? [0, 0]; m.set(k, [s[0] + 1, s[1] + Number(won)]) }
  for (const m of matches) {
    for (const [h, pick] of m.draft) if (!pick) bans.set(h, (bans.get(h) ?? 0) + 1)
    for (const p of m.players) {
      const won = p.radiant === m.radiantWin
      picks.set(p.hero, (picks.get(p.hero) ?? 0) + 1)
      add(solo, `${p.hero}-0`, won)
      if (p.pos) add(solo, `${p.hero}-${p.pos}`, won)
      for (const q of m.players) if (q !== p) add(pair, `${p.hero}${q.radiant === p.radiant ? '+' : '-'}${q.hero}`, won)
    }
  }
  // Где играют героя: турнирные игры поверх Immortal.
  const share = new Map<number, number[]>()
  for (const [h, pos, n] of im?.heroes ?? []) { const a = share.get(h) ?? [0, 0, 0, 0, 0, 0]; a[pos]! += n; share.set(h, a) }
  for (const a of share.values()) { const all = a.reduce((s, x) => s + x, 0); a.forEach((x, i) => { a[i] = x / all }) }
  const fit = (h: number, pos: number) => {
    let n = 0
    for (let i = 1; i <= 5; i++) n += solo.get(`${h}-${i}`)?.[0] ?? 0
    return ((share.get(h)?.[pos] ?? 0.2) * 10 + (solo.get(`${h}-${pos}`)?.[0] ?? 0)) / (10 + n)
  }
  const base = (h: number, pos: number) => { const [n, w] = solo.get(`${h}-${pos}`) ?? [0, 0]; return (w - n / 2 + PRO_SOLO * pubScore(h, pos, [], []).base) / (n + PRO_SOLO) }
  const link = (h: number, x: number, ally: boolean): Why => {
    const [games, wins] = pair.get(`${h}${ally ? '+' : '-'}${x}`) ?? [0, 0], p = pubScore(h, 0, ally ? [x] : [], ally ? [] : [x])
    const wait = Math.max(0.2, Math.min(0.8, 0.5 + base(h, 0) + (ally ? 1 : -1) * base(x, 0)))
    return { id: x, ally, games, wins, eff: (wins - wait * games + PRO_PAIR * (ally ? p.ally : p.enemy)) / (games + PRO_PAIR) }
  }
  const hint = (h: number, pos: number, allies: number[], enemies: number[]): Hint => {
    const [games, wins] = solo.get(`${h}-${pos}`) ?? [0, 0]
    const why = [...allies.map((x) => link(h, x, true)), ...enemies.map((x) => link(h, x, false))]
    return { pos, games, wins, why: why.sort((a, b) => Math.abs(b.eff) - Math.abs(a.eff)), total: base(h, pos) + why.reduce((s, x) => s + x.eff, 0), pub: pubScore(h, pos, allies, enemies).total }
  }
  /** Самая вероятная расстановка героев по позициям. */
  const assign = (heroes: number[]): number[] => {
    let best = -1, result: number[] = []
    const go = (i: number, used: number[], s: number) => {
      if (i === heroes.length) { if (s > best) { best = s; result = used } return }
      for (let p = 1; p <= 5; p++) if (!used.includes(p)) go(i + 1, [...used, p], s * (fit(heroes[i]!, p) + 0.01))
    }
    go(0, [], 1)
    return result
  }
  /** Чего ждать от команды: её собственные пики, турнирная мета и свободные позиции. Проверка: нужный герой в первой десятке в 63% случаев. */
  const expect = (h: number, team: { games: number; picks: Map<number, number> } | null, open: number[]) =>
    ((team?.picks.get(h) ?? 0) + TEAM * ((picks.get(h) ?? 0) / Math.max(1, matches.length * 2))) / ((team?.games ?? 0) + TEAM) * open.reduce((s, p) => s + fit(h, p), 0)
  return { hint, assign, expect, fit, picks, bans, total: matches.length }
}
export type Model = ReturnType<typeof proModel>
