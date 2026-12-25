import type { Immortal, Pubs } from './data'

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
