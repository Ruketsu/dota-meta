import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Core, Hero } from './data'
import { matcher } from './find'
import { type Mark, toggleMark, useMarks } from './marks'

const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react'
function Img({ src, alt, text, className }: { src: string; alt: string; text: string; className: string }) {
  const [failed, setFailed] = useState(false)
  // Без интернета картинок нет: показываем буквы.
  if (failed) return <span className={className + ' noimg'} title={alt} aria-label={alt || undefined}>{text}</span>
  return <img className={className} src={src} alt={alt} title={alt || undefined} loading="lazy" onError={() => setFailed(true)} />
}
const initials = (s: string) => (s.includes(' ') ? s.split(' ').map((w) => w[0]).join('') : s).slice(0, 2)
export const HeroIcon = ({ hero, label = false, big = false }: { hero: Hero | undefined; label?: boolean; big?: boolean }) =>
  hero ? <Img key={hero.id} className={big ? 'hero big' : 'hero'} src={`${CDN}/heroes/${hero.key}.png`} alt={label ? hero.name : ''} text={initials(hero.name)} /> : <span className="hero noimg">?</span>
export function ItemIcon({ core, id, label = false }: { core: Core; id: number; label?: boolean }) {
  const i = core.items.get(id)
  if (!i) return <span className="item noimg">?</span>
  return <Img key={id} className="item" src={`${CDN}/items/${i.key.startsWith('recipe_') ? 'recipe' : i.key}.png`} alt={label ? i.name : ''} text={initials(i.name)} />
}
export function AbilityIcon({ core, id, label = false }: { core: Core; id: number; label?: boolean }) {
  const a = core.abilities[id]
  const name = a?.name ?? String(id)
  if (!a || a.key.startsWith('special_')) return <span className="item noimg" title={name}>Т</span>
  return <Img key={id} className="item" src={`${CDN}/abilities/${a.key}.png`} alt={label ? name : ''} text={initials(name)} />
}
export const HeroLink = ({ hero }: { hero: Hero | undefined }) =>
  hero ? <a className="cell" href={`#/heroes/${hero.id}`}><HeroIcon hero={hero} /><span>{hero.name}</span></a> : <>Неизвестный герой</>

export const Panel = ({ title, note, side, children }: { title: string; note?: string; side?: ReactNode; children: ReactNode }) => (
  <section className="panel">
    <header><h2>{title}</h2>{side}</header>
    {note && <p className="note">{note}</p>}
    <div className="scroll">{children}</div>
  </section>
)

export function Choice<T extends string | number>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  const box = useRef<HTMLDivElement>(null)
  // На телефоне кнопки идут одной строкой: показываем выбранную, даже если она за краем.
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2
  }, [value])
  return <div ref={box} className="choice" role="group" aria-label={label}>
    {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
  </div>
}

export interface Col<R> { title: string; hint?: string; cell: (r: R) => ReactNode; sort?: (r: R) => number | string; left?: boolean; width?: string; wide?: boolean }
export function Table<R>({ cols, rows, rowKey, sort, limit, empty = 'Нет данных' }: {
  cols: Col<R>[]; rows: R[]; rowKey: (r: R) => string | number; sort?: number; limit?: number; empty?: string
}) {
  const [order, setOrder] = useState<{ col: number; desc: boolean } | null>(sort === undefined ? null : { col: sort, desc: true })
  const [all, setAll] = useState(false)
  let list = rows
  const by = order && cols[order.col]?.sort
  if (by) list = [...rows].sort((a, b) => {
    const x = by(a), y = by(b)
    return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * (order.desc ? -1 : 1)
  })
  if (!rows.length) return <p className="empty">{empty}</p>
  // На телефоне название строки остаётся на месте, когда таблицу прокручивают вбок.
  const pin = cols.findIndex((c) => c.left && c.title && !c.wide)
  const cls = (c: Col<R>, i: number) => [c.left && 'left', c.wide && 'wide', i === pin && 'pin'].filter(Boolean).join(' ')
  const shown = limit && !all ? list.slice(0, limit) : list
  return <>
    <table>
      <thead><tr>{cols.map((c, i) => {
        const on = order?.col === i
        return <th key={i} scope="col" className={cls(c, i)} style={{ width: c.width }} title={c.hint} aria-sort={on ? (order.desc ? 'descending' : 'ascending') : undefined}>
          {c.sort ? <button type="button" onClick={() => setOrder({ col: i, desc: on ? !order.desc : typeof c.sort!(rows[0]!) !== 'string' })}>{c.title}{on ? (order.desc ? ' ↓' : ' ↑') : ''}</button> : c.title}
        </th>
      })}</tr></thead>
      <tbody>{shown.map((r) => <tr key={rowKey(r)}>{cols.map((c, i) => <td key={i} className={cls(c, i)}>{c.cell(r)}</td>)}</tr>)}</tbody>
    </table>
    {limit && list.length > limit && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все: ${list.length}`}</button>}
  </>
}

/** Полоса винрейта от 40 до 60%. Черта посередине — 50%. */
export const Bar = ({ value, text }: { value: number; text: string }) => (
  <span className="wr"><span className="bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(1, (value - 0.4) / 0.2)) * 100}%` }} /></span><strong>{text}</strong></span>
)

export function Star({ mark, text }: { mark: Omit<Mark, 'note' | 'at'>; text?: string }) {
  const on = useMarks().some((m) => m.key === mark.key)
  return <button type="button" className={text ? 'star btn' : 'star'} aria-pressed={on} aria-label={on ? 'Убрать отметку' : 'Отметить как интересный'} title={on ? 'Убрать отметку' : 'Отметить'} onClick={() => toggleMark(mark)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z" /></svg>{text && (on ? 'Отмечено' : text)}
  </button>
}

export const FavStar = ({ on, name, toggle }: { on: boolean; name: string; toggle: () => void }) => (
  <button type="button" className="star" aria-pressed={on} aria-label={on ? `Убрать из избранного: ${name}` : `В избранное: ${name}`} title={on ? 'Убрать из избранного' : 'В избранное'} onClick={toggle}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z" /></svg>
  </button>
)

/** Сетка всех героев с поиском. lock — занятых выбрать нельзя, иначе повторное нажатие их убирает. */
export function HeroPicker({ c, used, onPick, lock = false, search }: { c: Core; used: number[]; onPick: (id: number) => void; lock?: boolean; search?: string }) {
  const [q, setQ] = useState('')
  const m = matcher(search ?? q), list = [...c.heroes.values()].filter((h) => m.hit(h.name))
  const free = list.filter((h) => !used.includes(h.id))
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); if (q.trim() && free[0]) { onPick(free[0].id); setQ('') } }}>
    {search === undefined && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти героя, Enter — выбрать" aria-label="Найти героя" />}
    <div className="picker">{list.map((h) => <button key={h.id} type="button" title={h.name} aria-label={h.name} disabled={lock && used.includes(h.id)} aria-pressed={lock ? undefined : used.includes(h.id)} onClick={() => { onPick(h.id); setQ('') }}><HeroIcon hero={h} /></button>)}</div>
    {!list.length && <span className="mut">Такого героя нет</span>}
  </form>
}
