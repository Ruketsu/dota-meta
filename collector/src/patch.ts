import { dataPath, writeJson } from './io.ts'

const FEED = 'https://www.dota2.com/datafeed'
export interface Patch { name: string; start: number }

async function feed<T>(path: string): Promise<T> {
  const res = await fetch(`${FEED}/${path}`, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`Valve ${res.status}: ${path}`)
  return (await res.json()) as T
}

/** Текущий патч с буквой, его основа без буквы и описания изменений на русском. */
export async function collectPatch(): Promise<{ current: Patch; base: Patch }> {
  type Named = { id: number; name: string; name_loc: string }
  const [list, abilities, items] = await Promise.all([
    feed<{ patches: { patch_number: string; patch_timestamp: number }[] }>('patchnoteslist?language=russian'),
    feed<{ result: { data: { itemabilities: Named[] } } }>('abilitylist?language=russian'),
    feed<{ result: { data: { itemabilities: Named[] } } }>('itemlist?language=russian'),
  ])
  const all = list.patches.map((p) => ({ name: p.patch_number, start: p.patch_timestamp })).sort((a, b) => a.start - b.start)
  const current = all.at(-1)
  if (!current) throw new Error('Valve не вернул список патчей')
  const root = current.name.replace(/[a-z]+$/, '')
  const family = all.filter((p) => p.name.replace(/[a-z]+$/, '') === root)
  const notes = await Promise.all(family.map((p) => feed<object>(`patchnotes?version=${p.name}&language=russian`)))

  const used = new Set<number>()
  JSON.stringify(notes, (k, v) => { if (k === 'ability_id') used.add(v); return v })
  const pick = (xs: Named[], keep: (id: number) => boolean) =>
    Object.fromEntries(xs.filter((x) => keep(x.id)).map((x) => [x.id, x.name_loc]))
  await writeJson(dataPath('patch.json'), {
    current, patches: family.map((p, i) => ({ ...p, notes: notes[i] })).reverse(),
    abilities: pick(abilities.result.data.itemabilities, (id) => used.has(id)),
    items: pick(items.result.data.itemabilities, () => true),
  })
  return { current, base: family[0]! }
}
