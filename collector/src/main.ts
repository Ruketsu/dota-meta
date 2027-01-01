import { SCHEMA, writeBundle } from './bundle.ts'
import { dataPath, writeJson } from './io.ts'
import { get } from './opendota.ts'
import { collectAbilities } from './abilities.ts'
import { collectGames } from './games.ts'
import { allLeagues } from './leagues.ts'
import { collectPatch } from './patch.ts'
import { collectPro } from './pro.ts'
import { collectPubs } from './pubs.ts'
import { collectSchedule } from './schedule.ts'
import { collectStratz } from './stratz.ts'

interface Item { id: number; dname?: string; cost: number | null; img?: string }

const { current, base } = await collectPatch()
console.log(`Патч ${current.name}`)

const heroes = await get<{ id: number; name: string; localized_name: string; primary_attr: string; attack_type: string; roles: string[] }[]>('/heroes')
const items = await get<Record<string, Item>>('/constants/items')
const abilityIds = await get<Record<string, string>>('/constants/ability_ids')
const trees = await get<Record<string, { talents: { name: string; level: number }[] }>>('/constants/hero_abilities')
const idByKey = new Map(Object.entries(abilityIds).map(([id, key]) => [key, Number(id)]))
await writeJson(dataPath('heroes.json'), heroes.map((h) => ({
  id: h.id, key: h.name.replace('npc_dota_hero_', ''), name: h.localized_name, attr: h.primary_attr, melee: h.attack_type === 'Melee', roles: h.roles,
  talents: (trees[h.name]?.talents ?? []).flatMap((t) => idByKey.has(t.name) ? [[idByKey.get(t.name)!, 5 + t.level * 5]] : []),
})))
await writeJson(dataPath('items.json'), Object.fromEntries(Object.entries(items).map(([k, i]) => [k, { id: i.id, name: i.dname ?? k, cost: i.cost }])))

const leagues = await allLeagues()
const summary = await collectPro(leagues, base, items)
console.log('Про-матчи:', summary.map((l) => `${l.name} ${l.matches}`).join(', '))
// Лимиты у источников раздельные, поэтому собираем одновременно.
const [matches, immortal] = await Promise.all([collectPubs(current), collectStratz(current, items), collectSchedule(leagues), collectGames(current, items)])
console.log(`Паблики: ${matches} матчей`)
await collectAbilities(abilityIds, await get('/constants/abilities'))
const index = { schema: SCHEMA, updatedAt: new Date().toISOString(), patch: current, base, pubMatches: matches, immortal, leagues: summary }
await writeJson(dataPath('index.json'), index)
await writeBundle(index)
