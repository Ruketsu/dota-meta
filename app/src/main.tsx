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
import { useRoute } from './router'
import { type UpdateState, checkUpdate } from './update'
import { TournamentsPage } from './Tournaments'

const NAV = [['meta', 'Мета'], ['heroes', 'Герои'], ['patch', 'Патч'], ['tournaments', 'Турниры'], ['marked', 'Отмечено']] as const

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
  return <div className="cell">
    <small>Данные от {new Date(index.updatedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}{STATE_TEXT[state]}</small>
    {state === 'ready' && <button type="button" className="btn" onClick={() => location.reload()}>Показать новые</button>}
  </div>
}
function App() {
  const [page = 'meta', a, b] = useRoute()
  const id = a ? Number(a) : undefined
  const section = page === 'match' ? 'tournaments' : page
  useEffect(() => { scrollTo(0, 0) }, [page, a])
  return <>
    <header className="top"><b>Dota Meta</b>
      <nav aria-label="Разделы">{NAV.map(([k, t]) => <a key={k} href={`#/${k}`} aria-current={k === section ? 'page' : undefined}>{t}</a>)}</nav>
      <Guard><Suspense><Updated /></Suspense></Guard></header>
    <Guard key={`${page}/${a ?? ''}`}><Suspense fallback={<main className="mut">Загружаю данные…</main>}>
      {page === 'heroes' ? <HeroesPage id={id} /> : page === 'patch' ? <PatchPage /> : page === 'tournaments' ? <TournamentsPage id={id} tab={b} />
        : page === 'match' ? <MatchPage id={id ?? 0} /> : page === 'marked' ? <MarkedPage /> : <MetaPage />}
    </Suspense></Guard>
  </>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
