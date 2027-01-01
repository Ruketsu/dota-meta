import { type ReactNode, use, useRef, useState } from 'react'
import { type Core, POS, clock, games, num, plural, proMatches } from './data'
import { matcher } from './find'
import { favorites } from './store'
import { type Play, allPlays } from './plays'
import { AbilityIcon, Choice, HeroIcon, ItemIcon, Panel } from './ui'

type Source = 'all' | 'pro' | 'cup' | 'top'
const SOURCES: [Source, string][] = [['all', 'Все'], ['pro', 'Про-игроки'], ['cup', 'Турниры'], ['top', 'Топ рейтинга']]
const fits = (p: Play, s: Source) => s === 'all' || (s === 'cup' ? !!p.cup : s === 'pro' ? !p.cup && !!p.name : !p.cup && !p.name && !!p.top)
const ago = (t: number) => {
  const h = Math.max(0, Math.floor((Date.now() / 1000 - t) / 3600))
  return h < 1 ? 'только что' : h < 24 ? `${h} ч назад` : `${plural(Math.floor(h / 24), 'день', 'дня', 'дней')} назад`
}

/** Список реальных игр с билдами. Без hero — игры всех героев с поиском. */
export function GamesView({ c, hero, pos }: { c: Core; hero?: number; pos: number }) {
  const list = allPlays(c, use(games()), use(proMatches()))
  const [source, setSource] = useState<Source>('all')
  const [picked, setPicked] = useState(0)
  const [count, setCount] = useState(30)
  const only = hero ?? picked, here = list.filter((p) => !pos || p.pos === pos)
  const base = here.filter((p) => !only || p.hero === only)
  const shown = base.filter((p) => fits(p, source))
  return <Panel title="Игры с билдами" note="Паблики Immortal и карты турниров. Нажмите на игру, чтобы открыть весь билд. Источники: STRATZ и OpenDota">
    {!hero && <HeroFilter c={c} plays={here} value={picked} onPick={(id) => { setPicked(id); setCount(30) }} />}
    <div className="filters"><Choice label="Чьи игры" value={source} onChange={(s) => { setSource(s); setCount(30) }} options={SOURCES.map(([s, t]) => [s, `${t} ${num(base.filter((p) => fits(p, s)).length)}`])} /></div>
    {shown.length ? <div className="plays">{shown.slice(0, count).map((p) => <PlayRow key={p.key} c={c} p={p} showHero={!only} />)}</div>
      : <p className="empty">{list.length ? 'Таких игр пока нет. Список пополняется при каждом сборе данных.' : 'Игры появятся после обновления данных'}</p>}
    {shown.length > count && <button type="button" className="more" onClick={() => setCount(count + 50)}>Показать ещё, осталось {num(shown.length - count)}</button>}
  </Panel>
}

/** Поле с выезжающим списком героев. Список раздвигает страницу, а не накрывает её: так он не обрезается на телефоне. */
function HeroFilter({ c, plays, value, onPick }: { c: Core; plays: Play[]; value: number; onPick: (id: number) => void }) {
  const fav = favorites.use().heroes, box = useRef<HTMLInputElement>(null), wasOpen = useRef(false)
  const [open, setOpen] = useState(false), [q, setQ] = useState('')
  // На телефоне первое нажатие показывает список, второе включает ввод: иначе клавиатура закрывает героев.
  const touch = matchMedia('(pointer: coarse)').matches, [typing, setTyping] = useState(false)
  const count = new Map<number, number>()
  for (const p of plays) count.set(p.hero, (count.get(p.hero) ?? 0) + 1)
  const m = matcher(q), hero = c.heroes.get(value)
  const list = [...c.heroes.values()].filter((h) => m.hit(h.name)).sort((a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id)) || (q ? m.rank(a.name) - m.rank(b.name) : 0))
  const pick = (id: number) => { onPick(id); setQ(''); setOpen(false); box.current?.blur() }
  return <div className="herofilter" onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); setQ(''); box.current?.blur() } }}>
    <form onSubmit={(e) => { e.preventDefault(); if (q.trim() && list[0]) pick(list[0].id) }}>
      {hero && !open && <HeroIcon hero={hero} />}
      <input ref={box} value={open ? q : hero?.name ?? ''} placeholder="Все герои" aria-label="Выбрать героя" aria-expanded={open} readOnly={touch && !typing} autoComplete="off" spellCheck={false}
        onPointerDown={() => { wasOpen.current = open }} onFocus={() => setOpen(true)} onBlur={() => setTyping(false)} onClick={() => { if (wasOpen.current) setTyping(true); setOpen(true) }} onChange={(e) => { setQ(e.target.value); setOpen(true) }} />
      {value > 0 && <button type="button" className="x" aria-label="Показать всех героев" title="Показать всех" onClick={() => pick(0)}>×</button>}
      <button type="button" className="x" aria-label={open ? 'Закрыть список героев' : 'Открыть список героев'} onClick={() => { setOpen(!open); setQ('') }}><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" style={{ transform: open ? 'rotate(180deg)' : undefined }}><path d="M6 9l6 6 6-6" /></svg></button>
    </form>
    <div className={open ? 'drop open' : 'drop'} inert={!open}><div>
      <div className="heroes-list">
        {!q && <button type="button" aria-pressed={!value} onClick={() => pick(0)}><span>Все герои</span><small>{num(plays.length)}</small></button>}
        {list.map((h) => <button key={h.id} type="button" aria-pressed={h.id === value} disabled={!count.has(h.id)} onClick={() => pick(h.id)}><HeroIcon hero={h} /><span>{h.name}{fav.includes(h.id) && <i className="live"> ★</i>}</span><small>{count.get(h.id) ?? 0}</small></button>)}
        {!list.length && <span className="mut">Такого героя нет</span>}
      </div></div></div>
  </div>
}

const Icons = ({ c, ids }: { c: Core; ids: number[] }) => <span className="icons">{ids.map((id, i) => <ItemIcon key={i} core={c} id={id} label />)}</span>
const Heroes = ({ c, ids }: { c: Core; ids: number[] }) => <span className="icons">{ids.map((id) => <a key={id} href={`#/heroes/${id}`}><HeroIcon hero={c.heroes.get(id)} label /></a>)}</span>

function PlayRow({ c, p, showHero }: { c: Core; p: Play; showHero: boolean }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const who = p.name ?? (p.top ? 'Игрок из топа' : 'Игрок Immortal')
  const about = [POS[p.pos], p.cup?.team, p.top && `${num(p.top)}-е место`].filter(Boolean).join(', ')
  const part = (title: string, body: ReactNode) => <div><h3>{title}</h3>{body}</div>
  return <div className={p.win ? 'play win' : 'play'}>
    <button type="button" className="playhead" aria-expanded={open} onClick={() => setOpen(!open)}>
      {showHero && <HeroIcon hero={c.heroes.get(p.hero)} label />}
      <span className="who"><strong>{showHero && !p.name ? c.heroes.get(p.hero)?.name : who}</strong><small>{about}</small></span>
      <span className="res"><strong>{p.win ? 'Победа' : 'Поражение'}</strong><small>{p.kda.join('/')}, {clock(p.time)}</small></span>
      <span className="seq">{p.buys.slice(0, 8).map(([id, t]) => <span key={id}><ItemIcon core={c} id={id} label />{clock(t)}</span>)}</span>
      <small className="when">{ago(p.start)}</small>
    </button>
    {open && <div className="build">
      {p.begin.length > 0 && part('Стартовая закупка', <Icons c={c} ids={p.begin} />)}
      {part('Покупки по времени', <div className="seq">{p.buys.map(([id, t]) => <span key={id}><ItemIcon core={c} id={id} label />{clock(t)}</span>)}</div>)}
      {part('В конце игры', <span className="cell"><Icons c={c} ids={p.items} />{p.neutral && <ItemIcon core={c} id={p.neutral} label />}<span className="mut">{num(p.net)} золота</span></span>)}
      {p.skills.length > 0 && part('Прокачка', <div className="seq">{p.skills.map((a, i) => <span key={i} className={c.abilities[a]?.key.startsWith('special_') ? 'talent' : ''}><AbilityIcon core={c} id={a} label />{i + 1}</span>)}</div>)}
      {p.skills.some((a) => c.abilities[a]?.key.startsWith('special_bonus') && c.abilities[a]!.key !== 'special_bonus_attributes') && part('Таланты', <span>{p.skills.filter((a) => c.abilities[a]?.key.startsWith('special_bonus') && c.abilities[a]!.key !== 'special_bonus_attributes').map((a) => c.abilities[a]!.name).join(' → ')}</span>)}
      <div className="sides">{part('Вместе с', <Heroes c={c} ids={p.allies} />)}{part('Против', <Heroes c={c} ids={p.enemies} />)}</div>
      <div className="row"><span className="mut">{p.cup ? p.cup.league : 'Рейтинговая игра'}, {ago(p.start)}, матч {p.id}</span>
        {p.cup ? <a className="btn link" href={`#/match/${p.id}`}>Открыть карту</a>
          : <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(String(p.id)).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Скопировано' : 'Скопировать ID'}</button>}</div>
    </div>}
  </div>
}
