import type { Game } from './games.ts'
import type { Schedule } from './schedule.ts'
import { dataPath, readJson } from './io.ts'

/** Сверяет собранные файлы между собой. Сеть не нужна. */
type Match = { id: string; parsed: boolean; radiantWin: boolean; draft: number[][]; gold: number[]
  radiant: { id: number | null; name: string | null }; dire: { id: number | null; name: string | null }
  players: { account: number | null; name: string | null; radiant: boolean; hero: number; pos: number | null; buys: unknown[]; skills: number[] }[] }
const index = (await readJson<any>(dataPath('index.json')))!
const heroes = (await readJson<{ id: number; name: string }[]>(dataPath('heroes.json')))!
const pubs = (await readJson<any>(dataPath('pubs.json')))!
const name = new Map(heroes.map((h) => [h.id, h.name]))
let bad = 0
const check = (ok: boolean, text: string) => { if (!ok) bad++; console.log(ok ? 'ОК  ' : 'СБОЙ', text) }
const sum = (rows: number[][], i: number) => rows.reduce((s, r) => s + r[i]!, 0)

check(Number.isInteger(pubs.matches), `пабликов ${pubs.matches}, в каждом 10 героев`)
check(sum(pubs.heroes, 2) === pubs.matches * 5, 'побед героев ровно по 5 на матч')
check(sum(pubs.against, 2) <= pubs.matches * 25 && sum(pubs.against, 2) > pubs.matches * 24.9, 'пар «против» около 25 на матч')
check(sum(pubs.together, 2) <= pubs.matches * 20 && sum(pubs.together, 2) > pubs.matches * 19.9, 'пар «вместе» около 20 на матч')
check(pubs.heroes.every((r: number[]) => name.has(r[0]!)), 'все герои пабликов известны')
console.log('Топ пабликов:', pubs.heroes.filter((r: number[]) => r[1]! > pubs.matches * 0.02).sort((a: number[], b: number[]) => b[2]! / b[1]! - a[2]! / a[1]!)
  .slice(0, 8).map((r: number[]) => `${name.get(r[0]!)} ${(100 * r[2]! / r[1]!).toFixed(1)}%`).join(', '))

const imm = index.immortal && await readJson<any>(dataPath('immortal.json'))
if (imm) {
  const games = [1, 2, 3, 4, 5].map((p) => sum(imm.heroes.filter((r: number[]) => r[1] === p), 2))
  check(Math.max(...games) / Math.min(...games) < 1.02, `Immortal: ${imm.matches} матчей за ${imm.days} дн., позиций поровну`)
  const wr = sum(imm.heroes, 3) / sum(imm.heroes, 2)
  check(Math.abs(wr - 0.5) < 0.005, `Immortal: общий винрейт ${(100 * wr).toFixed(2)}%`)
  let filled = 0, empty: string[] = []
  const weeks = new Set<number>()
  for (const h of heroes) {
    const d = await readJson<any>(dataPath(`heroes/${h.id}.json`))
    if (!d) { empty.push(h.name + ' (нет файла)'); continue }
    weeks.add(d.week)
    for (const [p, x] of Object.entries<any>(d.positions)) x.items.length && x.first.length && x.talents.length ? filled++ : empty.push(`${h.name} поз.${p}`)
  }
  // Сразу после патча у редких героев мало матчей, и разбор остаётся прошлым или пустым. Это не поломка.
  check(filled > 0 && empty.length <= filled * 0.1, `разборов герой+позиция: ${filled}, пустых: ${empty.join(', ') || 'нет'}`)
  console.log('Недели разборов:', [...weeks].join())
}

const games = (await readJson<Game[]>(dataPath('games.json'))) ?? []
if (games.length) {
  check(new Set(games.map((g) => `${g.id}-${g.hero}`)).size === games.length, `игр с билдами ${games.length}, не повторяются`)
  check(games.every((g) => name.has(g.hero) && g.pos >= 1 && g.pos <= 5 && g.allies.length === 4 && g.enemies.length === 5), 'у каждой игры есть герой, позиция и составы')
  check(games.filter((g) => g.buys.length && g.skills.length).length > games.length * 0.97, 'покупки и прокачка есть почти везде')
  check(games.every((g) => g.start >= index.patch.start && g.buys.every((b, i, l) => !i || b[1] >= l[i - 1]![1])), 'игры текущего патча, покупки по порядку')
}
const trend = await readJson<any>(dataPath('trend.json'))
if (imm && trend) check(trend.days.length === imm.days && Math.abs(trend.matches.reduce((s: number, x: number) => s + x, 0) - imm.matches) <= imm.days, 'дни для графиков сходятся с Immortal')

const bundle = (await readJson<any>(dataPath('app/bundle.json')))!
const short = (await readJson<any>(dataPath('app/index.json')))!
check(bundle['index.json'].updatedAt === index.updatedAt && short.updatedAt === index.updatedAt, `файл для приложения собран, частей ${Object.keys(bundle).length}`)

const all: Match[] = []
for (const l of index.leagues) {
  if (!l.matches) continue
  const f = (await readJson<{ matches: Match[] }>(dataPath(`pro/${l.id}.json`)))!
  check(f.matches.length === l.matches, `${l.name}: ${f.matches.length}, с разбором ${f.matches.filter((m) => m.parsed).length}`)
  all.push(...f.matches)
}
const parsed = all.filter((m) => m.parsed)
check(new Set(all.map((m) => m.id)).size === all.length, 'матчи не повторяются')
check(all.every((m) => m.players.length === 10), 'в каждом матче 10 игроков')
check(parsed.every((m) => [true, false].every((s) => m.players.filter((p) => p.radiant === s).map((p) => p.pos).sort().join() === '1,2,3,4,5')), 'позиции 1-5 по разу в каждой команде')
check(parsed.every((m) => m.gold.length > 0), 'есть график золота')
// У отдельных карт OpenDota не отдаёт покупки и прокачку. Единицы допустимы, больше 1% — уже поломка сборщика.
const gaps = parsed.filter((m) => m.players.some((p) => !p.skills.length) || m.players.every((p) => !p.buys.length))
check(gaps.length <= parsed.length * 0.01, `покупки и прокачка есть, кроме карт: ${gaps.map((m) => m.id).join(', ') || 'нет'}`)
check(all.filter((m) => m.draft.length).every((m) => m.draft.filter((d) => d[1]).length === 10), 'в драфте 10 пиков')
console.log('Без драфта:', all.filter((m) => !m.draft.length).length, '| без названия команды:', all.filter((m) => !m.radiant.name || !m.dire.name).length)

const byPlayer = Map.groupBy(parsed.flatMap((m) => m.players).filter((p) => p.account), (p) => p.account)
const steady = [...byPlayer.values()].filter((g) => g.length >= 15).map((g) => {
  const c = [1, 2, 3, 4, 5].map((n) => g.filter((p) => p.pos === n).length)
  const top = Math.max(...c)
  return { who: g[0]!.name ?? String(g[0]!.account), pos: c.indexOf(top) + 1, share: top / g.length, games: g.length }
}).sort((a, b) => a.share - b.share)
const known = new Map(all.map((m) => [Number(m.id), m]))
for (const s of (await readJson<Schedule[]>(dataPath('schedule.json')))!) {
  const nodes = [...s.stages.flatMap((g) => g.nodes), ...s.brackets.flatMap((b) => b.nodes)]
  const nameless = nodes.flatMap((n) => [n.a, n.b]).filter((id) => id && !s.teams[id])
  const even = s.stages.every((g) => g.rows.reduce((x, r) => x + r[1] - r[3], 0) === 0)
  // Счёт серии из сетки сравниваем с победами в собранных картах.
  const full = nodes.filter((n) => n.state === 'done' && n.matches.length >= n.sa + n.sb && n.matches.length && n.matches.every((id) => known.has(id)))
  const wrong = full.filter((n) => {
    const wins = (team: number) => n.matches.filter((id) => { const m = known.get(id)!; return (m.radiantWin ? m.radiant : m.dire).id === team }).length
    return wins(n.a) !== n.sa || wins(n.b) !== n.sb
  })
  const finals = s.brackets.every((b) => b.nodes.filter((n) => n.side === 'final').length >= 1)
  check(s.start < s.end && even && finals && !nameless.length, `расписание ${s.id}: серий ${nodes.length}, сверено с картами ${full.length}, расхождений ${wrong.length}`)
  for (const n of wrong) console.log(`     расходится: ${s.teams[n.a]} ${n.sa}:${n.sb} ${s.teams[n.b]}, карты ${n.matches.join(', ')}`)
}
if (steady.length) console.log(`Стабильность позиций: в среднем ${(100 * steady.reduce((s, x) => s + x.share, 0) / steady.length).toFixed(0)}% игр на основной, игроков ${steady.length}`)
console.log('Самые нестабильные:', steady.slice(0, 8).map((x) => `${x.who} поз.${x.pos} ${(x.share * 100).toFixed(0)}%`).join(', '))
console.log(bad ? `Сбоев: ${bad}` : 'Все проверки пройдены')
process.exitCode = bad ? 1 : 0
