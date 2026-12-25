import { type PointerEvent, use, useEffect, useRef, useState } from 'react'
import { type Core, type Match, type Player, clock, core, date, num, proMatches, teamName, toSeries } from './data'
import { teamHref, teamKey } from './teams'
import { matchMark, setNote, useMarks } from './marks'
import { AbilityIcon, Choice, type Col, HeroIcon, HeroLink, ItemIcon, Panel, Star, Table } from './ui'

export function MatchPage({ id }: { id: number }) {
  const c = use(core()), all = use(proMatches())
  const marks = useMarks()
  const [tab, setTab] = useState<'players' | 'items' | 'skills'>('players')
  const m = all.find((x) => x.id === id)
  if (!m) return <main><h1>Матч не найден</h1><p className="mut">В собранных данных его нет. Возможно, он из прошлого патча.</p></main>
  const s = toSeries(all.filter((x) => (m.series ? x.series === m.series : x.id === m.id)))[0]!
  const map = s.matches.indexOf(m) + 1
  const mark = matchMark(m, map)
  const saved = marks.find((x) => x.key === mark.key)
  return <main>
    <div className="row between">
      <div><a className="up" href={`#/tournaments/${m.league.id}/matches`}>‹ {m.league.name}</a><h1>{teamName(s.a)} {s.winsA} : {s.winsB} {teamName(s.b)}</h1></div>
      <nav className="choice" aria-label="Карты серии">{s.matches.map((x, i) => <button key={x.id} type="button" aria-pressed={x === m} onClick={() => location.replace(`#/match/${x.id}`)}>Карта {i + 1}</button>)}</nav>
    </div>
    <section className="panel">
      <div className="score"><span><span className="dot r" /><a href={teamHref(teamKey(m.radiant))}>{teamName(m.radiant)}</a></span><b>{m.radiant.score} : {m.dire.score}</b><span><span className="dot d" /><a href={teamHref(teamKey(m.dire))}>{teamName(m.dire)}</a></span></div>
      <div className="row between" style={{ padding: '0 16px 14px' }}>
        <span className="mut">Победа {teamName(m.radiantWin ? m.radiant : m.dire)}, {clock(m.duration)}. Слева силы Света. ID {m.id}, {date(m.start, true)}</span>
        <Star mark={mark} text="Отметить карту" />
      </div>
      {saved && <div style={{ padding: '0 16px 16px' }}><textarea rows={2} value={saved.note} onChange={(e) => setNote(saved.key, e.target.value)} placeholder="Заметка к карте" aria-label="Заметка к карте" /></div>}
    </section>
    <Panel title="Драфт" note="Номер — порядок хода, мелкие серые — баны">
      <div className="draft">{([0, 1] as const).map((team) => <div key={team}><span title={teamName(team ? m.dire : m.radiant)}><span className={team ? 'dot d' : 'dot r'} />{teamName(team ? m.dire : m.radiant)}</span>
        <ol>{m.draft.map(([h, pick, t], i) => t === team && <li key={i} className={pick ? 'pick' : 'ban'}><a href={`#/heroes/${h}`}><HeroIcon hero={c.heroes.get(h)} label /></a>{i + 1}</li>)}</ol></div>)}</div>
    </Panel>
    <div className="cols">
      <Panel title="Преимущество по золоту"><Lead values={m.gold} m={m} /></Panel>
      <Panel title="Преимущество по опыту"><Lead values={m.xp} m={m} /></Panel>
    </div>
    <Choice label="Таблица" value={tab} onChange={setTab} options={[['players', 'Игроки'], ['items', 'Тайминги предметов'], ['skills', 'Прокачка']]} />
    {[true, false].map((r) => <Side key={String(r)} c={c} m={m} radiant={r} tab={tab} />)}
  </main>
}

function Side({ c, m, radiant, tab }: { c: Core; m: Match; radiant: boolean; tab: string }) {
  const rows = m.players.filter((p) => p.radiant === radiant).sort((a, b) => (a.pos ?? 9) - (b.pos ?? 9))
  const who: Col<Player>[] = [
    { title: 'Поз.', left: true, wide: true, width: '44px', cell: (p) => p.pos ?? '–' },
    { title: 'Герой', left: true, width: '190px', cell: (p) => <HeroLink hero={c.heroes.get(p.hero)} /> },
    { title: 'Игрок', left: true, width: '130px', cell: (p) => p.name ?? 'Без имени' },
  ]
  const none = <span className="mut">Нет данных</span>
  const cols: Col<Player>[] = tab === 'items' ? [...who, { title: 'Покупки по времени', left: true, cell: (p) => (p.buys.length ? <div className="seq">{p.buys.map(([k, t]) => {
    const i = c.itemByKey.get(k)
    return <span key={k}>{i ? <ItemIcon core={c} id={i.id} label /> : k}{clock(t)}</span>
  })}</div> : m.players.some((x) => x.buys.length) ? <span className="mut">Крупных предметов нет</span> : none) }]
    : tab === 'skills' ? [...who, { title: 'Порядок прокачки', left: true, cell: (p) => (p.skills.length ? <div className="seq">{p.skills.map((a, i) => <span key={i}><AbilityIcon core={c} id={a} label />{i + 1}</span>)}</div> : none) }]
      : [...who,
        { title: 'K/D/A', cell: (p) => p.kda.join('/') }, { title: 'Ценность', cell: (p) => (p.net === null ? '–' : num(p.net)), sort: (p) => p.net ?? 0 },
        { title: 'GPM', cell: (p) => p.gpm, sort: (p) => p.gpm }, { title: 'XPM', cell: (p) => p.xpm, sort: (p) => p.xpm }, { title: 'Урон', cell: (p) => num(p.damage), sort: (p) => p.damage },
        { title: 'Предметы', left: true, cell: (p) => <span className="icons">{p.items.map((i, n) => <ItemIcon key={n} core={c} id={i} label />)}</span> },
      ]
  return <Panel title={teamName(radiant ? m.radiant : m.dire)} side={<span>{radiant === m.radiantWin ? 'Победа' : 'Поражение'}</span>}><div className="wrap"><Table key={tab} cols={cols} rows={rows} rowKey={(p) => p.hero} /></div></Panel>
}

/** Одна линия: выше нуля ведут силы Света, ниже — Тьмы. */
function Lead({ values, m }: { values: number[]; m: Match }) {
  const box = useRef<SVGSVGElement>(null)
  const [w, setW] = useState(600)
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  if (values.length < 2) return <p className="empty">Нет данных</p>
  const H = 190, L = 44, R = 8, T = 18, B = 22
  const peak = Math.max(...values.map(Math.abs), 1000)
  const step = [1000, 2000, 5000, 10000, 20000, 50000].find((x) => peak / x <= 2.5) ?? 100000
  const max = Math.ceil(peak / step) * step
  const x = (i: number) => L + (i / (values.length - 1)) * (w - L - R)
  const y = (v: number) => T + ((max - v) / (2 * max)) * (H - T - B)
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  const area = `${line}L${x(values.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`
  const ticks = Array.from({ length: (2 * max) / step + 1 }, (_, i) => -max + i * step)
  const uid = m.id + (values === m.gold ? 'g' : 'x')
  const half = (key: string, top: number, h: number, color: string) => <g key={key}>
    <clipPath id={uid + key}><rect x="0" y={top} width={w} height={h} /></clipPath>
    <g clipPath={`url(#${uid + key})`}><path d={area} fill={color} opacity="0.22" /><path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" /></g></g>
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    setAt(Math.max(0, Math.min(values.length - 1, Math.round(((px - L) / (w - L - R)) * (values.length - 1)))))
  }
  const v = at === null ? 0 : values[at]!
  return <div className="chart">
    <svg ref={box} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Итог: ${num(values.at(-1)!)} в пользу сил Света`} onPointerMove={move} onPointerLeave={() => setAt(null)}>
      {ticks.map((t) => <g key={t}><line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke={t ? 'var(--line)' : 'var(--mut)'} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{Math.abs(t) / 1000}к</text></g>)}
      {values.map((_, i) => i % 10 === 0 && <text key={i} x={x(i)} y={H - 4} textAnchor={i ? 'middle' : 'start'}>{i} мин</text>)}
      {half('r', 0, y(0), 'var(--rad)')}{half('d', y(0), H - y(0), 'var(--dire)')}
      <text x={L + 6} y={12}>{teamName(m.radiant)}</text><text x={L + 6} y={H - B - 6}>{teamName(m.dire)}</text>
      {at !== null && <><line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--mut)" /><circle cx={x(at)} cy={y(v)} r="4" fill={v >= 0 ? 'var(--rad)' : 'var(--dire)'} stroke="var(--panel)" strokeWidth="2" /></>}
    </svg>
    {at !== null && <div className="tip" style={{ left: Math.max(100, Math.min(w - 90, x(at) + 10)) }}>{at} мин: {v === 0 ? 'поровну' : `${teamName(v > 0 ? m.radiant : m.dire)} +${num(Math.abs(v))}`}</div>}
  </div>
}
