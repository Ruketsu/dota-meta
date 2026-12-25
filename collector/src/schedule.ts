import { dataPath, readJson, writeJson } from './io.ts'

/** Серия: команды, счёт, формат (до скольких карт), время, состояние и первая карта для ссылки на разбор. */
export interface Node { a: number; b: number; sa: number; sb: number; best: number; time: number; state: 'done' | 'live' | 'wait'; matches: number[] }
export interface BracketNode extends Node { side: 'upper' | 'lower' | 'final'; round: number }
export interface Stage { title: string; rows: [team: number, wins: number, draws: number, losses: number, mapsWon: number, mapsLost: number][]; nodes: Node[] }
export interface Schedule { id: number; start: number; end: number; prize: number; teams: Record<string, string>; stages: Stage[]; brackets: { title: string; nodes: BracketNode[] }[] }

interface VNode {
  node_id: number; winning_node_id: number; losing_node_id: number; node_type: number; scheduled_time: number; actual_time: number
  team_id_1: number; team_id_2: number; team_1_wins: number; team_2_wins: number; has_started: boolean; is_completed: boolean; matches?: { match_id: string }[]
}
interface VGroup { name: string; node_group_type: number; nodes?: VNode[]; node_groups?: VGroup[]; team_standings?: { standing: number; team_id: number; team_name: string }[] }
interface VLeague { info: { start_timestamp: number; end_timestamp: number }; prize_pool?: { total_prize_pool?: number }; node_groups?: VGroup[] }

/** Сетка на выбывание. Остальные виды групп — таблицы и отдельные матчи. */
const BRACKET = [5, 6]
const BEST: Record<number, number> = { 1: 1, 2: 3, 3: 5, 4: 2 }

const toNode = (n: VNode): Node => ({
  a: n.team_id_1, b: n.team_id_2, sa: n.team_1_wins, sb: n.team_2_wins, best: BEST[n.node_type] ?? 0,
  time: n.actual_time || n.scheduled_time, state: n.is_completed ? 'done' : n.has_started ? 'live' : 'wait',
  matches: (n.matches ?? []).map((m) => Number(m.match_id)),
})

function toBracket(all: VNode[]): BracketNode[] {
  // Лишние места сетки Valve закрывает пустыми сериями без команд.
  const nodes = all.filter((n) => !(n.is_completed && !n.team_id_1 && !n.team_id_2))
  const by = new Map(nodes.map((n) => [n.node_id, n]))
  const lower = new Set<number>()
  for (const n of nodes) {
    for (let next = by.get(n.losing_node_id); next?.winning_node_id; next = by.get(next.winning_node_id)) lower.add(next.node_id)
  }
  const side = (n: VNode) => (!n.winning_node_id ? 'final' : lower.has(n.node_id) ? 'lower' : 'upper')
  const round = (n: VNode): number => 1 + Math.max(0, ...nodes.filter((p) => p.winning_node_id === n.node_id && side(p) === side(n)).map(round))
  return nodes.map((n) => ({ ...toNode(n), side: side(n), round: round(n) }))
}

const title = (name: string) => name.trim().replace(/^Group\s+/i, 'Группа ').replace(/^Swiss$/i, 'Швейцарская система').replace(/^Round Robin$/i, 'Круговой турнир')
  .replace(/^Last Chance Qualifier Match/i, 'Последний шанс').replace(/^Seeding Match/i, 'Матч за посев')

function toStage(g: VGroup, prefix: string): Stage {
  // Незанятые пары швейцарской системы Valve помечает сыгранными со счётом 0:0.
  const nodes = (g.nodes ?? []).map(toNode).filter((n) => n.a && n.b && (n.state !== 'done' || n.sa + n.sb > 0))
  const place = new Map((g.team_standings ?? []).map((t) => [t.team_id, t.standing]))
  const rows = nodes.length + (g.nodes?.length ?? 0) > 2 ? [...place.keys()].filter(Boolean).map((id): Stage['rows'][number] => {
    // Победы считаем по сериям сами: у Valve в этих полях бывают нули.
    const own = nodes.filter((n) => n.a === id || n.b === id).map((n) => ({ done: n.state === 'done', won: n.a === id ? n.sa : n.sb, lost: n.a === id ? n.sb : n.sa }))
    const done = own.filter((n) => n.done), sum = (f: (n: (typeof own)[number]) => number) => done.reduce((s, n) => s + f(n), 0)
    return [id, sum((n) => Number(n.won > n.lost)), sum((n) => Number(n.won === n.lost)), sum((n) => Number(n.won < n.lost)), sum((n) => n.won), sum((n) => n.lost)]
  }).sort((x, y) => place.get(x[0])! - place.get(y[0])! || y[1] - x[1]) : []
  return { title: prefix + (title(g.name) || 'Группа'), rows, nodes }
}

function parse(id: number, d: VLeague): Schedule {
  const teams: Record<string, string> = {}
  const stages: Stage[] = [], brackets: Schedule['brackets'] = []
  const phases = (d.node_groups ?? []).map((p) => {
    const leaves: VGroup[] = []
    const walk = (g: VGroup) => { for (const t of g.team_standings ?? []) if (t.team_id) teams[t.team_id] = t.team_name.trim(); if (g.nodes?.length) leaves.push(g); g.node_groups?.forEach(walk) }
    walk(p)
    return leaves
  })
  const grouped = phases.filter((p) => p.some((g) => !BRACKET.includes(g.node_group_type))).length
  phases.forEach((leaves, i) => {
    const prefix = grouped > 1 ? `Этап ${i + 1}. ` : ''
    const extra: Node[] = []
    for (const g of leaves) {
      if (BRACKET.includes(g.node_group_type)) brackets.push({ title: title(g.name) || 'Плей-офф', nodes: toBracket(g.nodes!) })
      else if (g.nodes!.length === 1) extra.push(...toStage(g, '').nodes)
      else stages.push(toStage(g, prefix))
    }
    if (extra.length) stages.push({ title: prefix + 'Стыковые матчи', rows: [], nodes: extra })
  })
  return { id, start: d.info.start_timestamp, end: d.info.end_timestamp, prize: d.prize_pool?.total_prize_pool ?? 0, teams, stages, brackets }
}

/** Даты, группы и сетки из открытых данных Dota 2. Если турнир не ответил, остаются его прошлые данные. */
export async function collectSchedule(leagues: { id: number; name: string }[]) {
  const old = new Map((await readJson<Schedule[]>(dataPath('schedule.json')) ?? []).map((s) => [s.id, s]))
  const list = (await Promise.all(leagues.map(async (l) => {
    try {
      const res = await fetch(`https://www.dota2.com/webapi/IDOTA2League/GetLeagueData/v001?league_id=${l.id}`, { signal: AbortSignal.timeout(30_000) })
      if (!res.ok) throw new Error(`ответ ${res.status}`)
      const d = (await res.json()) as VLeague
      if (!d.info?.start_timestamp) throw new Error('нет дат')
      return parse(l.id, d)
    } catch (e) {
      console.log(`::warning::Расписание ${l.name}: ${e instanceof Error ? e.message : e}`)
      return old.get(l.id)
    }
  }))).filter((s) => s !== undefined)
  await writeJson(dataPath('schedule.json'), list)
  console.log(`Расписание: турниров ${list.length}, с сеткой ${list.filter((s) => s.brackets.length).length}`)
}
