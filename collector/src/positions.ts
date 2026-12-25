export interface Laned { slot: number; lane: number | null; lh10: number }

/** Позиции 1-5 внутри одной команды: по линии и добитым крипам к 10-й минуте. */
export function positions(team: Laned[]): Map<number, number> {
  const result = new Map<number, number>()
  const farm = [...team].sort((a, b) => b.lh10 - a.lh10)
  const free = new Set([1, 2, 3, 4, 5])
  const give = (p: Laned | undefined, pos: number) => {
    if (p && free.has(pos) && !result.has(p.slot)) { result.set(p.slot, pos); free.delete(pos) }
  }
  // Коры — трое с лучшим фармом: каждому позиция его линии.
  const cores = farm.slice(0, 3)
  for (const lane of [2, 1, 3]) give(cores.find((p) => p.lane === lane), lane)
  const corePos = [1, 2, 3].filter((p) => free.has(p))
  for (const p of cores) if (!result.has(p.slot)) give(p, corePos.shift()!)
  // Саппорты: на лёгкой линии пятёрка, на сложной четвёрка, иначе четвёрка — кто фармил больше.
  const [x, y] = farm.slice(3)
  if (x && y) {
    const swap = (x.lane === 1 && y.lane !== 1) || (y.lane === 3 && x.lane !== 3)
    give(swap ? y : x, 4)
    give(swap ? x : y, 5)
  }
  return result
}
