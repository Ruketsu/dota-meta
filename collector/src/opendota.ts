import { sleep } from './io.ts'

const BASE = 'https://api.opendota.com/api'
/** Сводный запрос списывает с лимита 10 обычных. Превышение тоже списывается, поэтому ждём заранее. */
const SQL_COST = 10
let left = Infinity
let queue: Promise<unknown> = Promise.resolve()

async function request<T>(path: string, cost: number): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    if (left < cost) {
      console.log('  лимит OpenDota, жду минуту')
      await sleep(61_000)
      left = Infinity
    }
    const res = await fetch(BASE + path, { signal: AbortSignal.timeout(90_000) }).catch((e: Error) => e)
    if (res instanceof Error) {
      if (attempt >= 5) throw new Error(`OpenDota не отвечает: ${res.message}`)
      await sleep(3_000 * attempt)
      continue
    }
    const remaining = res.headers.get('x-rate-limit-remaining-minute')
    if (remaining !== null) left = Number(remaining)
    if (res.ok) return (await res.json()) as T
    const text = (await res.text()).slice(0, 200)
    if (res.status === 429 && text.includes('day')) throw new Error('Суточный лимит OpenDota исчерпан')
    if (attempt >= 5 || (res.status < 500 && res.status !== 429)) throw new Error(`OpenDota ${res.status}: ${text}`)
    if (res.status === 429) left = 0
    else await sleep(3_000 * attempt)
  }
}

/** Все запросы идут по одному, чтобы счётчик лимита был точным. */
function enqueue<T>(path: string, cost: number): Promise<T> {
  const next = queue.then(() => request<T>(path, cost))
  queue = next.catch(() => {})
  return next
}

export const get = <T>(path: string) => enqueue<T>(path, 1)

export async function sql<T>(query: string): Promise<T[]> {
  const r = await enqueue<{ rows?: T[]; err?: string | null }>(
    '/explorer?sql=' + encodeURIComponent(query.replace(/\s+/g, ' ').trim()), SQL_COST)
  if (r.err || !r.rows) throw new Error('OpenDota SQL: ' + (r.err ?? 'нет строк'))
  return r.rows
}
