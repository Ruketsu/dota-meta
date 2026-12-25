import { isTauri } from '@tauri-apps/api/core'
import { use, useState } from 'react'
import { core } from './data'
import { type Release, appVersion, findRelease, installRelease } from './release'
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
  const release = app && 'release' in app ? app.release : null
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
        {!busy && app && <div role="status" className="row between">
          <span>{'error' in app ? app.error : release ? <strong>Вышла версия {release.version}</strong> : 'У вас последняя версия приложения'}</span>
          {release && isTauri() && release.file && !(step && 'done' in step) && <button type="button" className="btn main" disabled={loading} onClick={() => install(release.file!)}>{loading ? `Скачиваю ${step.percent}%` : 'Обновить приложение'}</button>}
        </div>}
        {step && 'done' in step && <div role="status">Установка запущена. {window.AndroidUpdate ? 'Подтвердите её в окне Android. Если телефон запретит, разрешите приложению установку и нажмите «Обновить приложение» ещё раз.' : 'Приложение закроется и откроется снова.'}</div>}
        {step && 'done' in step && window.AndroidUpdate && release?.file && <div><button type="button" className="btn" onClick={() => install(release.file!)}>Обновить приложение</button></div>}
        {step && 'error' in step && <div role="alert">{step.error}</div>}
        {release && !release.file && <div className="mut">В релизе нет файла для этого устройства: {release.page}</div>}
        {release?.notes && <details><summary>Что нового в {release.version}</summary><div className="changes">{release.notes.replace(/\*\*|`|\r/g, '').split('\n').filter((l) => l.trim())
          .map((l, i) => (l.startsWith('#') ? <h3 key={i}>{l.replace(/^#+\s*/, '')}</h3> : <p key={i}>{l.replace(/^- /, '• ')}</p>))}</div></details>}
        {!busy && data && data !== 'checking' && <div role="status" className="row between"><span>{DATA[data]}</span>
          {data === 'ready' && <button type="button" className="btn" onClick={() => location.reload()}>Показать новые</button>}</div>}
      </div>
    </Panel>
  </main>
}
