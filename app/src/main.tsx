import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-sans/700.css'
import './style.css'
import { Component, type ReactNode, StrictMode, Suspense, use, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { core } from './data'
import { HeroesPage } from './Heroes'
import { MarkedPage } from './Marked'
import { MatchPage } from './MatchPage'
import { MetaPage } from './Meta'
import { PatchPage } from './Patch'
import { PrepPage } from './Prep'
import { useRelease, watchRelease } from './release'
import { go, useRoute } from './router'
import { SearchPage } from './Search'
import { type UpdateState, checkUpdate } from './update'
import { SettingsPage } from './Settings'
import { TournamentsPage } from './Tournaments'

const NAV = [['meta', 'Мета'], ['heroes', 'Герои'], ['prep', 'Подготовка'], ['tournaments', 'Турниры'], ['patch', 'Патч'], ['marked', 'Отмечено']] as const

const ICONS: Record<string, string> = {
  meta: 'M4 20V11M10 20V4M16 20v-7M21 20H3', heroes: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c.6-4 3.8-6 8-6s7.4 2 8 6', prep: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 1v4M12 19v4M1 12h4M19 12h4', patch: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
  tournaments: 'M7 4h10v5a5 5 0 01-10 0zM7 5H3c0 4 2 5 4 5M17 5h4c0 4-2 5-4 5M12 14v4M8 21h8', marked: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z',
}
const STATE_TEXT: Record<UpdateState, string> = { checking: '', fresh: '', ready: '', offline: ', обновить не удалось', old: ', нужна новая версия приложения' }

class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return <main><h1>Не удалось открыть раздел</h1><p>{this.state.error.message}</p><div><button type="button" className="btn" onClick={() => location.reload()}>Перезагрузить</button></div></main>
  }
}
function Updated() {
  const { index } = use(core())
  const [state, setState] = useState<UpdateState>('checking')
  useEffect(() => {
    let alive = true
    const check = () => checkUpdate(index.updatedAt).then((s) => { if (alive) setState(s) })
    void check()
    const timer = setInterval(check, 3_600_000)
    return () => { alive = false; clearInterval(timer) }
  }, [index])
  return <div className={state === 'ready' ? 'cell state ready' : 'cell state'}>
    <small>Данные от {new Date(index.updatedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{STATE_TEXT[state]}</small>
    {state === 'ready' && <button type="button" className="btn" onClick={() => location.reload()}>Обновить данные</button>}
  </div>
}
function App() {
  const [page = 'meta', a, b] = useRoute()
  const id = a ? Number(a) : undefined
  const release = useRelease()
  useEffect(watchRelease, [])
  const section = page === 'match' ? 'tournaments' : page
  useEffect(() => { scrollTo(0, 0) }, [page, a, page === 'prep' ? b : ''])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); go('/search') } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return <>
    <header className="top"><b>Dota Meta</b>
      <nav aria-label="Разделы">{NAV.map(([k, t]) => <a key={k} href={`#/${k}`} aria-current={k === section ? 'page' : undefined}><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS[k]} /></svg>{t}</a>)}</nav>
      <Guard><Suspense><Updated /></Suspense></Guard>
      <div className="tools"><a className="gear" href="#/search" aria-label="Поиск" title="Поиск (Ctrl+K)" aria-current={page === 'search' ? 'page' : undefined}><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM15.5 15.5L20 20" /></svg></a>
      <a className="gear" href="#/settings" aria-label={release ? `Настройки, вышла версия ${release.version}` : 'Настройки'} title={release ? `Вышла версия ${release.version}` : 'Настройки'} aria-current={page === 'settings' ? 'page' : undefined}><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5zM8 14.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5z" /></svg>{release && <i />}</a></div></header>
    <Guard key={`${page}/${a ?? ''}`}><Suspense fallback={<main className="mut">Загружаю данные…</main>}>
      {page === 'heroes' ? <HeroesPage id={id} /> : page === 'patch' ? <PatchPage /> : page === 'tournaments' ? <TournamentsPage id={id} tab={b} />
        : page === 'match' ? <MatchPage id={id ?? 0} /> : page === 'prep' ? <PrepPage tab={a} id={b} /> : page === 'search' ? <SearchPage /> : page === 'marked' ? <MarkedPage /> : page === 'settings' ? <SettingsPage /> : <MetaPage />}
    </Suspense></Guard>
  </>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
