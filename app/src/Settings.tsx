import { isTauri } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import { use, useState } from 'react'
import { core } from './data'
import { type Release, appVersion, findRelease, installRelease, useRelease } from './release'
import { mergeMarks, parseMarks, useMarks } from './marks'
import { favorites, pool } from './store'
import { Panel } from './ui'
import { type UpdateState, checkUpdate } from './update'

const version = appVersion()
const DATA: Record<UpdateState, string> = { checking: '', fresh: 'Данные свежие', ready: 'Скачаны новые данные', offline: 'Данные обновить не удалось, проверьте интернет', old: 'Для новых данных нужна новая версия приложения' }
const text = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function SettingsPage() {
  const { index } = use(core()), current = use(version)
  const [busy, setBusy] = useState(false)
  const [app, setApp] = useState<{ release: Release | null } | { error: string } | null>(null)
  const [data, setData] = useState<UpdateState | null>(null)
  const [step, setStep] = useState<{ percent: number } | { done: true } | { error: string } | null>(null)
  // Версию могла найти тихая проверка при запуске: тогда показываем её сразу.
  const early = useRelease(), shown = app ?? (early ? { release: early } : null)
  const release = shown && 'release' in shown ? shown.release : null
  const loading = !!step && 'percent' in step

  const check = async () => {
    setBusy(true); setStep(null)
    await Promise.all([
      findRelease(current).then((r) => setApp({ release: r }), (e) => setApp({ error: `Не удалось проверить версию: ${text(e)}` })),
      checkUpdate(index.updatedAt).then(setData),
    ])
    setBusy(false)
  }
  const install = async (file: NonNullable<Release['file']>) => {
    setStep({ percent: 0 })
    try { await installRelease(file, (percent) => setStep({ percent })); setStep({ done: true }) } catch (e) { setStep({ error: `Обновить не получилось: ${text(e)}` }) }
  }
  return <main>
    <h1>Настройки</h1>
    <Panel title="Обновления">
      <div className="settings">
        <div className="row between">
          <div><div>Версия {current}</div><div className="mut">Данные от {new Date(index.updatedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</div></div>
          <button type="button" className="btn" onClick={check} disabled={busy || loading}>{busy ? 'Проверяю…' : 'Проверить обновления'}</button>
        </div>
        {!busy && shown && <div role="status" className="row between">
          <span>{'error' in shown ? shown.error : release ? <strong>Вышла версия {release.version}</strong> : 'У вас последняя версия приложения'}</span>
          {release && isTauri() && release.file && !(step && 'done' in step) && <button type="button" className="btn main" disabled={loading} onClick={() => install(release.file!)}>{loading ? `Скачиваю ${step.percent}%` : 'Обновить приложение'}</button>}
        </div>}
        {step && 'done' in step && <div role="status">Установка запущена. {window.AndroidUpdate ? 'Подтвердите её в окне Android. Если телефон запретит, разрешите приложению установку и нажмите «Обновить приложение» ещё раз.' : 'Приложение закроется и откроется снова.'}</div>}
        {step && 'done' in step && window.AndroidUpdate && release?.file && <div><button type="button" className="btn" onClick={() => install(release.file!)}>Обновить приложение</button></div>}
        {step && 'error' in step && <div role="alert">{step.error}</div>}
        {release && !release.file && <div className="mut">В релизе нет файла для этого устройства: {release.page}</div>}
        {release?.notes && <details><summary>Что нового в {release.version}</summary><div className="changes">{release.notes.replace(/\*\*|`|\r/g, '').split('\n').filter((l) => l.trim())
          .map((l, i) => (l.startsWith('#') ? <h3 key={i}>{l.replace(/^#+\s*/, '')}</h3> : <p key={i}>{l.replace(/^- /, '• ')}</p>))}</div></details>}
        {!busy && data && data !== 'checking' && <div role="status" className="row between"><span>{DATA[data]}</span>
          {data === 'ready' && <button type="button" className="btn" onClick={() => location.reload()}>Обновить данные</button>}</div>}
      </div>
    </Panel>
    {isTauri() && <Backup />}
  </main>
}

/** Отметки, избранное и пул одним файлом: перенести на другое устройство или сохранить перед переустановкой. */
function Backup() {
  const marks = useMarks()
  const [message, setMessage] = useState('')
  const filters = [{ name: 'Данные Dota Meta', extensions: ['json'] }]
  const run = (f: () => Promise<string | null>) => async () => {
    try { const t = await f(); if (t) setMessage(t) } catch (e) { setMessage(`Не получилось: ${text(e)}`) }
  }
  const toFile = run(async () => {
    const path = await save({ defaultPath: 'dota-meta-moi-dannye.json', filters })
    if (!path) return null
    await writeTextFile(path, JSON.stringify({ marks, favorites: favorites.get(), pool: pool.get() }, null, 1))
    return 'Сохранено'
  })
  const fromFile = run(async () => {
    const path = await open({ multiple: false, filters })
    if (!path) return null
    const raw = JSON.parse(await readTextFile(path))
    // Файл из прежних версий: только список отметок.
    if (Array.isArray(raw)) { mergeMarks(parseMarks(JSON.stringify(raw))); return 'Отметки загружены' }
    if (!raw?.marks || !raw.favorites || !raw.pool) throw new Error('это не файл с данными Dota Meta')
    // Сначала проверяем всё, потом пишем: плохой файл не должен применяться наполовину.
    const got = { marks: parseMarks(JSON.stringify(raw.marks)), fav: favorites.parse(raw.favorites), pool: pool.parse(raw.pool) }
    const now = favorites.get()
    mergeMarks(got.marks)
    favorites.set({ heroes: [...new Set([...now.heroes, ...got.fav.heroes])], teams: [...new Set([...now.teams, ...got.fav.teams])] })
    if (got.pool.some((m) => m.name || m.heroes.length)) pool.set(got.pool)
    return 'Загружено'
  })
  return <Panel title="Мои данные"><div className="settings">
    <div className="mut">Отметки, избранное и пул героев одним файлом. При загрузке отметки и избранное добавятся к вашим, а пул заменится.</div>
    <div className="row"><button type="button" className="btn" onClick={toFile}>Сохранить в файл</button><button type="button" className="btn" onClick={fromFile}>Загрузить из файла</button></div>
    {message && <div role="status">{message}</div>}
  </div></Panel>
}
