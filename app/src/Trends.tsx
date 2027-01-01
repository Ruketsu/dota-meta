import { type PointerEvent, use, useEffect, useRef, useState } from 'react'
import { type Core, date, pct, trend } from './data'
import { type Change, weekChange } from './plays'
import { HeroLink, Panel, Table } from './ui'

const points = (x: number) => `${x > 0 ? '+' : '−'}${Math.abs(100 * x).toFixed(1).replace('.', ',')}`

/** Кто вырос и кто упал за неделю. Случайные колебания не показываем. */
export function Movers({ c }: { c: Core }) {
  const t = use(trend())
  if (!t) return null
  const list = [...weekChange(t).values()].filter((x) => x.sure).sort((a, b) => b.diff - a.diff)
  const end = t.days.at(-1)!
  const table = (rows: Change[], empty: string) => <Table rows={rows} rowKey={(r) => r.id} empty={empty} cols={[
    { title: 'Герой', left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.id)} /> },
    { title: 'Винрейт', hint: 'За последнюю неделю', cell: (r) => pct(r.now) },
    { title: 'Разница', hint: 'Процентные пункты', cell: (r) => <strong className={r.diff > 0 ? 'live' : 'warn'}>{points(r.diff)}</strong> },
  ]} />
  return <Panel title="Что изменилось за неделю" note={t.days.length < 14 ? undefined : `Винрейт Immortal: ${date(end - 6 * 86400)} – ${date(end)} против недели до этого. Только изменения больше случайных`}>
    {t.days.length < 14 ? <p className="empty">Сравнение появится через две недели после выхода патча</p> : <div className="movers">
      <div><h3>Выросли</h3>{table(list.filter((x) => x.diff > 0).slice(0, 7), 'Заметного роста нет')}</div>
      <div><h3>Упали</h3>{table(list.filter((x) => x.diff < 0).reverse().slice(0, 7), 'Заметного падения нет')}</div></div>}
  </Panel>
}

/** Винрейт героя по дням. Каждая точка — среднее за 7 дней, иначе линия скачет случайно. */
export function HeroTrend({ id }: { id: number }) {
  const t = use(trend()), box = useRef<SVGSVGElement>(null)
  const [w, setW] = useState(600), [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const days = t?.heroes[id]
  if (!t || !days) return null
  const rows = t.days.map((day, i) => {
    const part = days.slice(Math.max(0, i - 6), i + 1), p = part.reduce((s, x) => s + x[0], 0)
    return { day, p, wr: part.reduce((s, x) => s + x[1], 0) / p, pick: p / t.matches.slice(Math.max(0, i - 6), i + 1).reduce((s, x) => s + x, 0), full: i >= 6 }
  }).filter((r) => r.full && r.p >= 100)
  if (rows.length < 3) return null
  const change = weekChange(t).get(id), H = 180, L = 44, R = 12, T = 12, B = 24
  const lo = Math.floor(Math.min(0.5, ...rows.map((r) => r.wr)) * 100 - 0.5), hi = Math.ceil(Math.max(0.5, ...rows.map((r) => r.wr)) * 100 + 0.5)
  const step = [1, 2, 5, 10].find((s) => (hi - lo) / s <= 5) ?? 20
  const x = (i: number) => L + (i / (rows.length - 1)) * (w - L - R), y = (v: number) => T + ((hi - v * 100) / (hi - lo)) * (H - T - B)
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((v) => v % step === 0 || v === 50)
  const marks = [0, Math.round((rows.length - 1) / 2), rows.length - 1]
  const move = (e: PointerEvent<SVGSVGElement>) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left; setAt(Math.max(0, Math.min(rows.length - 1, Math.round(((px - L) / (w - L - R)) * (rows.length - 1))))) }
  const cur = at === null ? null : rows[at], last = rows.at(-1)!
  return <Panel title="Винрейт по дням" note="Immortal, все позиции, среднее за 7 дней" side={change && <span className={!change.sure ? 'mut' : change.diff > 0 ? 'live' : 'warn'}>{change.sure ? `За неделю ${points(change.diff)} п.п.` : 'За неделю без заметных изменений'}</span>}>
    <div className="chart"><svg ref={box} viewBox={`0 0 ${w} ${H}`} style={{ height: H }} role="img" aria-label={`Сейчас винрейт ${pct(last.wr)}, пикрейт ${pct(last.pick)}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
      {ticks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v / 100)} y2={y(v / 100)} stroke={v === 50 ? 'var(--mut)' : 'var(--line)'} /><text x={L - 6} y={y(v / 100) + 4} textAnchor="end">{v}%</text></g>)}
      {marks.map((i, n) => <text key={i} x={x(i)} y={H - 5} textAnchor={n === 0 ? 'start' : n === 2 ? 'end' : 'middle'}>{date(rows[i]!.day)}</text>)}
      <path d={rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.wr).toFixed(1)}`).join('')} fill="none" stroke="var(--acc)" strokeWidth="2" strokeLinejoin="round" />
      {cur && at !== null && <><line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--mut)" /><circle cx={x(at)} cy={y(cur.wr)} r="4" fill="var(--acc)" stroke="var(--panel)" strokeWidth="2" /></>}
    </svg>{cur && at !== null && <div className="tip" style={{ left: Math.max(130, Math.min(w - 120, x(at) + 10)) }}>{date(cur.day)}: винрейт {pct(cur.wr)}, пикрейт {pct(cur.pick)}</div>}</div>
  </Panel>
}
