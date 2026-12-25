const REMOTE = 'https://raw.githubusercontent.com/Ruketsu/dota-meta/data/app'
const SCHEMA = 1
type Files = Record<string, unknown>
interface Head { schema: number; updatedAt: string }
export type UpdateState = 'checking' | 'fresh' | 'ready' | 'offline' | 'old'

const head = (f: Files | null | undefined) => f?.['index.json'] as Head | undefined
const usable = (f: Files | null | undefined): f is Files => head(f)?.schema === SCHEMA && !!f && 'heroes.json' in f && 'pubs.json' in f

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('dota-meta', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('data')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('data', mode)
      const req = run(tx.objectStore('data'))
      // Ждём конца транзакции: до него запись ещё может не сохраниться.
      tx.oncomplete = () => { db.close(); resolve(req.result) }
      tx.onabort = tx.onerror = () => { db.close(); reject(tx.error ?? req.error) }
    }
  })
}

export async function activeBundle(): Promise<Files> {
  const [saved, built] = await Promise.all([
    store<Files | undefined>('readonly', (s) => s.get('bundle')).catch((e) => { console.error('Сохранённые данные не прочитаны', e); return undefined }),
    fetch('/bundle.json').then(async (r) => (r.ok && r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Files) : null)),
  ])
  if (usable(saved) && (!usable(built) || head(saved)!.updatedAt > head(built)!.updatedAt)) return saved
  if (usable(built)) return built
  throw new Error('В приложении нет данных. Подключитесь к интернету и перезагрузите.')
}

let ready = ''
async function download(current: string): Promise<UpdateState> {
  try {
    const get = async (file: string) => {
      const r = await fetch(`${REMOTE}/${file}`, { cache: 'no-cache', signal: AbortSignal.timeout(60_000) })
      if (!r.ok) throw new Error(`${file}: ${r.status}`)
      return r.json()
    }
    const remote = (await get('index.json')) as Head
    if (remote.schema !== SCHEMA) return 'old'
    if (remote.updatedAt <= (ready || current)) return ready ? 'ready' : 'fresh'
    const files = (await get('bundle.json')) as Files
    if (!usable(files)) throw new Error('Файл данных повреждён')
    if (head(files)!.updatedAt <= current) return 'fresh'
    await store('readwrite', (s) => s.put(files, 'bundle'))
    ready = head(files)!.updatedAt
    return 'ready'
  } catch (e) {
    console.warn('Обновление данных не удалось', e)
    return ready ? 'ready' : 'offline'
  }
}
let running: Promise<UpdateState> | null = null
/** Скачивает свежие данные, если они есть. Показываются после перезагрузки, чтобы цифры не менялись под рукой. */
export const checkUpdate = (current: string) => (running ??= download(current).finally(() => { running = null }))
