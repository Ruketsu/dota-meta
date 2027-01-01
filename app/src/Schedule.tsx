import { use } from 'react'
import { type BracketNode, type League, type Match, type Schedule, type SeriesNode, type Stage, date, num, proMatches, schedule } from './data'
import { favorites } from './store'
import { allTeams, teamHref } from './teams'
import { type Col, Panel, Table } from './ui'

export const span = (s: { start: number; end: number }) => `${date(s.start)} – ${date(s.end, true)}`
const short = (t: number, year = false) => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) }).replace(' г.', '')
const STATE = ['Идёт', 'Скоро', 'Завершён'] as const
const stateOf = (s: Schedule) => { const now = Date.now() / 1000; return now < s.start ? 1 : now > s.end + 86400 ? 2 : 0 }
const name = (s: Schedule, id: number) => s.teams[id] ?? 'Не определена'
const when = (t: number) => new Date(t * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
/** Valve долго держит часть серий незакрытыми, поэтому «идёт» пишем только про недавние. */
const nodeText = (n: SeriesNode) => {
  const best = n.best ? `Bo${n.best}` : ''
  if (n.state === 'done') return [best, n.time ? date(n.time) : ''].filter(Boolean).join(', ')
  if (n.state === 'live') return Date.now() / 1000 - n.time < 43200 ? `${best}, идёт` : `${best}, не завершена`
  return n.time ? `${best}, ${when(n.time)}` : `${best}, время не назначено`
}

/** Название ведёт на разбор команды, если она есть в собранных матчах. */
function TeamLink({ s, id }: { s: Schedule; id: number }) {
  const known = allTeams(use(proMatches())).has(String(id))
  return known ? <a href={teamHref(String(id))} title="Открыть разбор команды">{name(s, id)}</a> : <>{name(s, id)}</>
}

/** Серии, которые идут сейчас или начнутся до конца завтрашнего дня. Избранные команды сверху. */
export function Soon() {
  const plan = use(schedule()), fav = favorites.use().teams
  const now = Date.now() / 1000, end = new Date(); end.setHours(48, 0, 0, 0)
  const liked = (n: SeriesNode) => fav.includes(String(n.a)) || fav.includes(String(n.b))
  const list = plan.flatMap((s) => [...s.stages.flatMap((g) => g.nodes), ...s.brackets.flatMap((b) => b.nodes)]
    .filter((n) => n.a && n.b && n.time && (n.state === 'live' ? now - n.time < 43200 : n.state === 'wait' && n.time > now - 10800 && n.time < end.getTime() / 1000)).map((n) => ({ s, n })))
    .sort((x, y) => Number(liked(y.n)) - Number(liked(x.n)) || x.n.time - y.n.time)
  if (!list.length) return null
  return <section className="soon" aria-label="Серии сегодня и завтра">{list.slice(0, 12).map(({ s, n }) => <div key={`${s.id}-${n.a}-${n.b}-${n.time}`} className={liked(n) ? 'liked' : ''}>
    <small className={n.state === 'live' ? 'live' : ''}>{n.state === 'live' ? `Идёт, ${n.sa} : ${n.sb}` : new Date(n.time * 1000).toLocaleString('ru-RU', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}{n.best ? `, Bo${n.best}` : ''}</small>
    <strong><TeamLink s={s} id={n.a} /></strong><strong><TeamLink s={s} id={n.b} /></strong></div>)}</section>
}

export function Calendar({ leagues, plan, matches }: { leagues: League[]; plan: Schedule[]; matches: Match[] }) {
  const rows = leagues.flatMap((l) => { const s = plan.find((x) => x.id === l.id); return s ? [{ l, s, state: stateOf(s) }] : [] })
    .sort((a, b) => a.state - b.state || (a.state === 2 ? b.s.end - a.s.end : a.s.start - b.s.start))
  type R = (typeof rows)[number]
  const cols: Col<R>[] = [
    { title: 'Турнир', left: true, cell: (r) => <a href={`#/tournaments/${r.l.id}`}><strong>{r.l.name}</strong></a> },
    { title: 'Даты', left: true, cell: (r) => <>{short(r.s.start)} – <span style={{ whiteSpace: 'nowrap' }}>{short(r.s.end, true)}</span></> },
    { title: 'Сейчас', left: true, cell: (r) => <span className={r.state === 0 ? 'live' : 'mut'}>{STATE[r.state]}</span> },
    { title: 'Тир', wide: true, cell: (r) => r.l.tier },
    { title: 'Призовые', cell: (r) => (r.s.prize ? `$${num(r.s.prize)}` : '–') },
    { title: 'Карт в базе', wide: true, cell: (r) => r.l.matches || '–' },
  ]
  const soon = rows.flatMap(({ l, s }) => [...s.stages.flatMap((g) => g.nodes), ...s.brackets.flatMap((b) => b.nodes)]
    .filter((n) => n.state !== 'done' && n.a && n.b).map((n) => ({ l, s, n }))).sort((a, b) => (a.n.time || Infinity) - (b.n.time || Infinity))
  return <>
    <Panel title="Расписание" note="Источник: Dota 2. Организаторы сами вносят даты и сетки, чаще всего перед началом турнира">
      <div className="wrap"><Table cols={cols} rows={rows} rowKey={(r) => r.l.id} empty="Расписание появится после обновления данных" /></div>
    </Panel>
    <Panel title="Ближайшие серии">
      <div className="wrap"><Table rows={soon} limit={20} rowKey={(r) => `${r.l.id}-${r.n.a}-${r.n.b}-${r.n.time}`} empty="Организаторы пока не внесли пары следующих матчей" cols={[
        { title: 'Серия', left: true, cell: (r) => <strong><TeamLink s={r.s} id={r.n.a} /> – <TeamLink s={r.s} id={r.n.b} /></strong> },
        { title: 'Счёт', cell: (r) => (r.n.sa + r.n.sb ? `${r.n.sa} : ${r.n.sb}` : '–') },
        { title: 'Когда', left: true, cell: (r) => nodeText(r.n) },
        { title: 'Турнир', left: true, cell: (r) => <a href={`#/tournaments/${r.l.id}`}>{r.l.name}</a> },
      ]} /></div>
    </Panel>
    {!matches.length && <p className="empty">В этом патче ещё нет сыгранных матчей</p>}
  </>
}

export function Brackets({ info, matches }: { info: Schedule | undefined; matches: Match[] }) {
  if (!info?.brackets.length && !info?.stages.length) return <Panel title="Группы и сетка"><p className="empty">Организатор не внёс группы и сетку в Dota 2. У будущих турниров они обычно появляются перед началом.</p></Panel>
  const known = new Set(matches.map((m) => m.id))
  return <>
    {info.brackets.map((b, i) => <Bracket key={i} s={info} title={b.title} nodes={b.nodes} known={known} />)}
    <div className="cols">{info.stages.map((g, i) => <Group key={i} s={info} g={g} known={known} />)}</div>
  </>
}

function Card({ s, n, known }: { s: Schedule; n: SeriesNode; known: Set<number> }) {
  const link = n.matches.find((id) => known.has(id))
  const cls = (own: number, other: number) => (n.state !== 'done' ? '' : own > other ? 'win' : 'lose')
  const body = <>
    <span className={cls(n.sa, n.sb)} title={name(s, n.a)}>{name(s, n.a)}</span><span className={cls(n.sa, n.sb)}>{n.sa}</span>
    <span className={cls(n.sb, n.sa)} title={name(s, n.b)}>{name(s, n.b)}</span><span className={cls(n.sb, n.sa)}>{n.sb}</span>
    <small>{nodeText(n)}</small></>
  return link ? <a className="node" href={`#/match/${link}`}>{body}</a> : <div className="node">{body}</div>
}

function Bracket({ s, title, nodes, known }: { s: Schedule; title: string; nodes: BracketNode[]; known: Set<number> }) {
  const lower = nodes.some((n) => n.side === 'lower')
  const rounds = (side: BracketNode['side']) => [...Map.groupBy(nodes.filter((n) => n.side === side), (n) => n.round)].sort((a, b) => a[0] - b[0])
  const line = (side: 'upper' | 'lower') => {
    const list = rounds(side)
    return list.map(([r, ns], i) => <div key={side + r}><h3>{i === list.length - 1 && lower ? 'Финал' : `Раунд ${i + 1}`}</h3><div className="round">{ns.map((n, k) => <Card key={k} s={s} n={n} known={known} />)}</div></div>)
  }
  const final = rounds('final').map(([r, ns]) => <div key={'f' + r}><h3>{ns.length > 1 ? 'Последние серии' : 'Гранд-финал'}</h3><div className="round">{ns.map((n, k) => <Card key={k} s={s} n={n} known={known} />)}</div></div>)
  return <>
    <Panel title={lower ? `${title}, верхняя сетка и финал` : title} note={known.size ? 'Нажмите на серию, чтобы открыть разбор. Серии до выхода патча без разбора' : undefined}><div className="bracket">{line('upper')}{final}</div></Panel>
    {lower && <Panel title={`${title}, нижняя сетка`}><div className="bracket">{line('lower')}</div></Panel>}
  </>
}

function Group({ s, g, known }: { s: Schedule; g: Stage; known: Set<number> }) {
  const draws = g.rows.some((r) => r[2])
  const rest = g.nodes.filter((n) => n.state !== 'done')
  type R = Stage['rows'][number]
  return <Panel title={g.title}>
    {g.rows.length > 0 && <Table<R> rows={g.rows} rowKey={(r) => r[0]} cols={[
      { title: 'Команда', left: true, cell: (r) => name(s, r[0]) },
      { title: 'Победы', cell: (r) => r[1] }, ...(draws ? [{ title: 'Ничьи', cell: (r: R) => r[2] }] : []), { title: 'Поражения', cell: (r) => r[3] },
      { title: 'Карты', cell: (r) => `${r[4]} : ${r[5]}` },
    ]} />}
    {!g.rows.length && <div className="bracket" style={{ flexWrap: 'wrap', width: 'auto' }}>{g.nodes.map((n, i) => <div key={i}><Card s={s} n={n} known={known} /></div>)}</div>}
    {g.rows.length > 0 && rest.length > 0 && <><p className="note">Ещё не сыграны</p><div className="bracket" style={{ flexWrap: 'wrap', width: 'auto' }}>{rest.map((n, i) => <div key={i}><Card s={s} n={n} known={known} /></div>)}</div></>}
  </Panel>
}
