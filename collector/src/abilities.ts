import { readdir } from 'node:fs/promises'
import { dataPath, readJson, writeJson } from './io.ts'

/** Названия только тех способностей и талантов, что встречаются в собранных данных. */
export async function collectAbilities(keys: Record<string, string>, info: Record<string, { dname?: string }>) {
  const used = new Set<number>()
  for (const f of await readdir(dataPath('heroes')).catch(() => [])) {
    const d = (await readJson<any>(dataPath('heroes/' + f)))!
    for (const p of Object.values<any>(d.positions)) for (const k of ['first', 'maxed', 'talents']) for (const r of p[k]) used.add(r[0])
  }
  for (const f of await readdir(dataPath('pro'))) {
    const d = (await readJson<any>(dataPath('pro/' + f)))!
    for (const m of d.matches) for (const p of m.players) for (const id of p.skills) used.add(id)
  }
  for (const g of (await readJson<{ skills: number[] }[]>(dataPath('games.json'))) ?? []) for (const id of g.skills) used.add(id)
  for (const h of (await readJson<any[]>(dataPath('heroes.json')))!) for (const [id] of h.talents) used.add(id)
  await writeJson(dataPath('abilities.json'), Object.fromEntries([...used].sort((a, b) => a - b).map((id) => {
    const key = keys[id] ?? ''
    return [id, { key, name: key === 'special_bonus_attributes' ? 'Бонус к атрибутам' : info[key]?.dname ?? key }]
  })))
}
