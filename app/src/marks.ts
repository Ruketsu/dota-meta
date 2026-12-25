import { useSyncExternalStore } from 'react'
import { type Match, type Series, teamName } from './data'

export interface Mark { key: string; match: number; title: string; league: string; start: number; note: string; at: number }
const KEY = 'marks-v1'
const valid = (m: any): m is Mark => !!m && typeof m.key === 'string' && typeof m.match === 'number' && typeof m.title === 'string'
  && typeof m.league === 'string' && typeof m.start === 'number' && typeof m.note === 'string' && typeof m.at === 'number'
export function parseMarks(text: string): Mark[] {
  const list = JSON.parse(text)
  if (!Array.isArray(list) || !list.every(valid)) throw new Error('В файле нет отметок этого приложения')
  return list
}
let marks: Mark[] = []
try { marks = parseMarks(localStorage.getItem(KEY) ?? '[]') } catch (e) { console.error('Отметки не прочитаны', e) }

const listeners = new Set<() => void>()
function save(next: Mark[]) {
  localStorage.setItem(KEY, JSON.stringify(next))
  marks = next
  listeners.forEach((f) => f())
}
export const useMarks = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => marks)
export const toggleMark = (m: Omit<Mark, 'note' | 'at'>) =>
  save(marks.some((x) => x.key === m.key) ? marks.filter((x) => x.key !== m.key) : [{ ...m, note: '', at: Date.now() }, ...marks])
export const removeMark = (key: string) => save(marks.filter((x) => x.key !== key))
export const restoreMark = (m: Mark) => save([...marks.filter((x) => x.key !== m.key), m].sort((a, b) => b.at - a.at))
export const setNote = (key: string, note: string) => save(marks.map((x) => (x.key === key ? { ...x, note } : x)))
/** При совпадении побеждает отметка с заметкой, чтобы загрузка файла не стёрла написанное. */
export function mergeMarks(incoming: Mark[]) {
  const by = new Map(marks.map((m) => [m.key, m]))
  for (const m of incoming) if (!by.get(m.key)?.note) by.set(m.key, m)
  save([...by.values()].sort((a, b) => b.at - a.at))
}

export const seriesMark = (s: Series) => ({
  key: s.key, match: s.matches[0]!.id, league: s.league.name, start: s.start, title: `${teamName(s.a)} ${s.winsA} : ${s.winsB} ${teamName(s.b)}`,
})
export const matchMark = (m: Match, map: number) => ({
  key: 'm' + m.id, match: m.id, league: m.league.name, start: m.start, title: `${teamName(m.radiant)} – ${teamName(m.dire)}, карта ${map}`,
})
