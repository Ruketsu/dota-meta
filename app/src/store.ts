import { useSyncExternalStore } from 'react'

export interface Store<T> { get: () => T; set: (next: T) => void; use: () => T; parse: (raw: unknown) => T }
/** Значение в памяти устройства. parse проверяет прочитанное: испорченная запись не ломает приложение. */
export function createStore<T>(key: string, empty: T, parse: (raw: unknown) => T): Store<T> {
  let value = empty
  try { const raw = localStorage.getItem(key); if (raw) value = parse(JSON.parse(raw)) } catch (e) { console.error(`Запись ${key} не прочитана`, e) }
  const listeners = new Set<() => void>()
  const subscribe = (f: () => void) => { listeners.add(f); return () => listeners.delete(f) }
  return {
    get: () => value, parse,
    set: (next) => { localStorage.setItem(key, JSON.stringify(next)); value = next; listeners.forEach((f) => f()) },
    use: () => useSyncExternalStore(subscribe, () => value),
  }
}
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
export const ids = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((v): v is number => Number.isInteger(v)))] : [])
const object = (x: unknown) => { if (!isObject(x)) throw new Error('Неверный формат'); return x }

export interface Favorites { heroes: number[]; teams: string[] }
export const favorites = createStore<Favorites>('favorites-v1', { heroes: [], teams: [] }, (raw) => {
  const x = object(raw)
  return { heroes: ids(x.heroes), teams: Array.isArray(x.teams) ? [...new Set(x.teams.filter((t) => typeof t === 'string'))] : [] }
})
const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
export const toggleHero = (id: number) => favorites.set({ ...favorites.get(), heroes: toggle(favorites.get().heroes, id) })
export const toggleTeam = (key: string) => favorites.set({ ...favorites.get(), teams: toggle(favorites.get().teams, key) })

/** Наш состав: по игроку на позицию, индекс 0 — керри. */
export interface Member { name: string; heroes: number[] }
export const pool = createStore<Member[]>('pool-v1', Array.from({ length: 5 }, () => ({ name: '', heroes: [] })), (raw) => {
  if (!Array.isArray(raw)) throw new Error('Неверный формат')
  return Array.from({ length: 5 }, (_, i) => { const m = isObject(raw[i]) ? raw[i] : {}; return { name: typeof m.name === 'string' ? m.name : '', heroes: ids(m.heroes) } })
})
export const setMember = (i: number, change: Partial<Member>) => pool.set(pool.get().map((m, k) => (k === i ? { ...m, ...change } : m)))

/** ours — по позициям, 0 — место свободно. */
export interface Draft { ours: number[]; enemy: number[]; bans: number[]; team: string; first: '' | 'us' | 'them' }
export const EMPTY_DRAFT: Draft = { ours: [0, 0, 0, 0, 0], enemy: [], bans: [], team: '', first: '' }
export const draftStore = createStore<Draft>('draft-v1', EMPTY_DRAFT, (raw) => {
  const x = object(raw), ours = Array.isArray(x.ours) ? x.ours : []
  return { ours: Array.from({ length: 5 }, (_, i) => (Number.isInteger(ours[i]) ? (ours[i] as number) : 0)), enemy: ids(x.enemy).slice(0, 5), bans: ids(x.bans), team: typeof x.team === 'string' ? x.team : '', first: x.first === 'us' || x.first === 'them' ? x.first : '' }
})
