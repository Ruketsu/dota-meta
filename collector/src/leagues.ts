import known from '../leagues.json' with { type: 'json' }
import type { League } from './pro.ts'

interface Info { league_id: number; name: string; tier: number; total_prize_pool: number; start_timestamp: number; end_timestamp: number }
interface Issue { title: string; body: string | null; user: { login: string }; labels: { name: string }[] }

const DAY = 86_400
const MIN_PRIZE = 50_000, TIER1_PRIZE = 200_000
const ADD = 'добавить турнир', BOT = 'github-actions[bot]'
const idOf = (body: string | null) => Number(/<!-- league:(\d+) -->/.exec(body ?? '')?.[1] ?? 0)
const tierOf = (prize: number): 1 | 2 => (prize >= TIER1_PRIZE ? 1 : 2)

/** Крупные турниры, которых нет в списке: идут сейчас или начнутся в ближайшие полтора месяца. */
export function candidates(list: Info[], skip: Set<number>, now: number) {
  return list.filter((l) => l.tier >= 2 && !skip.has(l.league_id) && l.total_prize_pool >= MIN_PRIZE && l.total_prize_pool < 50_000_000
    && l.start_timestamp > 0 && l.start_timestamp < now + 45 * DAY && l.end_timestamp > now
    // Любительские лиги ставят даты на годы вперёд.
    && l.end_timestamp - l.start_timestamp < 200 * DAY)
}

async function github<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(30_000), body: body ? JSON.stringify(body) : undefined,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'dota-meta' },
  })
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  return (await res.json()) as T
}

/** Список из leagues.json и турниры, которые хозяин репозитория подтвердил меткой в задаче. Метку может поставить только он. */
export async function allLeagues(): Promise<League[]> {
  const leagues = known as League[]
  const online = !!process.env.GITHUB_TOKEN && !!process.env.GITHUB_REPOSITORY
  try {
    const issues = online ? (await github<Issue[]>('/issues?state=all&per_page=100')).filter((i) => i.user.login === BOT && idOf(i.body)) : []
    const res = await fetch('https://www.dota2.com/webapi/IDOTA2League/GetLeagueInfoList/v001', { signal: AbortSignal.timeout(30_000) })
    if (!res.ok) throw new Error(`список турниров: ${res.status}`)
    const infos = ((await res.json()) as { infos: Info[] }).infos
    const skip = new Set(leagues.map((l) => l.id))
    const accepted = issues.filter((i) => i.labels.some((l) => l.name === ADD)).map((i) => infos.find((l) => l.league_id === idOf(i.body))).filter((l) => l && !skip.has(l.league_id))
      .map((l): League => ({ id: l!.league_id, name: l!.name.trim(), tier: tierOf(l!.total_prize_pool) }))
    for (const i of issues) skip.add(idOf(i.body))
    const found = candidates(infos, skip, Date.now() / 1000)
    console.log(`Турниры: в списке ${leagues.length}, подтверждено ${accepted.length}, новых ${found.length}${found.length ? ': ' + found.map((l) => l.name.trim()).join(', ') : ''}`)
    if (online) for (const l of found.slice(0, 5)) {
      const day = (t: number) => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      await github('/issues', { title: `Новый турнир: ${l.name.trim()}`, body: `${day(l.start_timestamp)} – ${day(l.end_timestamp)}, призовые $${l.total_prize_pool.toLocaleString('ru-RU')}, тир ${tierOf(l.total_prize_pool)}.\n\nЧтобы турнир появился в приложении, поставьте метку «${ADD}». Если он не нужен, просто закройте задачу.\n\n<!-- league:${l.league_id} -->` })
    }
    return [...leagues, ...accepted]
  } catch (e) {
    console.log(`::warning::Поиск турниров не удался. ${e instanceof Error ? e.message : e}`)
    // Подтверждённые раньше турниры не должны пропасть из-за сбоя.
    const { dataPath, readJson } = await import('./io.ts')
    const old = (await readJson<{ leagues: (League & { matches: number })[] }>(dataPath('index.json')))?.leagues ?? []
    return [...leagues, ...old.filter((o) => !leagues.some((l) => l.id === o.id)).map(({ id, name, tier }) => ({ id, name, tier }))]
  }
}
