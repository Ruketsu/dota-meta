import { use, useState } from 'react'
import { type Core, type Match, POS, clock, core, num, pct, plural, proMatches, schedule, teamName, toSeries } from './data'
import { Brackets, Calendar, span } from './Schedule'
import { ProMeta, SeriesTable } from './Meta'
import { go } from './router'
import { teamHref, teamKey } from './teams'
import { Choice, type Col, HeroIcon, Panel, Table } from './ui'

const TABS = [['bracket', 'Группы и сетка'], ['meta', 'Мета'], ['matches', 'Матчи'], ['teams', 'Команды'], ['players', 'Игроки']] as [string, string][]

export function TournamentsPage({ id, tab }: { id: number | undefined; tab: string | undefined }) {
  const c = use(core()), all = use(proMatches()), plan = use(schedule())
  const league = c.index.leagues.find((l) => l.id === id)
  const [pos, setPos] = useState(0)
  const now = TABS.some(([t]) => t === tab) ? tab! : 'bracket'
  if (!league) return <main><h1>Турниры</h1><Calendar leagues={c.index.leagues} plan={plan} matches={all} /></main>
  const matches = all.filter((m) => m.league.id === league.id)
  const info = plan.find((s) => s.id === league.id)
  const view = matches.length ? now : 'bracket'
  return <main>
    <div className="row between"><a className="up" href="#/tournaments">‹ Все турниры</a>
      <select value={league.id} onChange={(e) => go(`/tournaments/${e.target.value}/${now}`)} aria-label="Перейти к другому турниру">{c.index.leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
    <div className="row between">
      <h1>{league.name}</h1>
      {matches.length > 0 && <Choice label="Раздел турнира" value={view} onChange={(t) => go(`/tournaments/${league.id}/${t}`)} options={TABS} />}
    </div>
    <div className="mut">Тир {league.tier}{info && <>, {span(info)}{info.prize > 0 && `, призовые $${num(info.prize)}`}</>}. {matches.length ? <>С выхода {c.index.base.name} сыграно: {plural(matches.length, 'карта', 'карты', 'карт')}, в среднем {clock(matches.reduce((s, m) => s + m.duration, 0) / matches.length)}</> : 'Матчей пока нет'}</div>
    {view === 'bracket' && <Brackets info={info} matches={matches} />}
    {view === 'meta' && <><Choice label="Позиция" value={pos} onChange={setPos} options={POS.map((p, i) => [i, p])} />
      <ProMeta c={c} matches={matches} pos={pos} note={plural(matches.length, 'карта', 'карты', 'карт')} /></>}
    {view === 'matches' && <SeriesTable key={league.id} title={plural(toSeries(matches).length, 'серия', 'серии', 'серий')} matches={matches} limit={60} />}
    {view === 'teams' && <Teams c={c} matches={matches} />}
    {view === 'players' && <Players c={c} matches={matches} />}
  </main>
}

function count(xs: number[]) {
  const m = new Map<number, number>()
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1])
}
const Tops = ({ c, ids }: { c: Core; ids: number[] }) => <span className="icons">{count(ids).slice(0, 5).map(([h, n]) => <a key={h} href={`#/heroes/${h}`} title={`${c.heroes.get(h)?.name}: ${n}`}><HeroIcon hero={c.heroes.get(h)} label /></a>)}</span>

function Teams({ c, matches }: { c: Core; matches: Match[] }) {
  const games = matches.flatMap((m) => [{ m, s: m.radiant, r: true }, { m, s: m.dire, r: false }])
  const rows = [...Map.groupBy(games, (g) => g.s.id ?? g.s.name)].map(([key, g]) => ({
    key: String(key), name: teamName(g[0]!.s), n: g.length, w: g.filter((x) => x.r === x.m.radiantWin).length,
    time: g.reduce((s, x) => s + x.m.duration, 0) / g.length, kills: g.reduce((s, x) => s + x.s.score, 0) / g.length,
    picks: g.flatMap((x) => x.m.players.filter((p) => p.radiant === x.r).map((p) => p.hero)),
    bans: g.flatMap((x) => x.m.draft.filter((d) => !d[1] && d[2] === (x.r ? 0 : 1)).map((d) => d[0])),
  }))
  type R = (typeof rows)[number]
  const cols: Col<R>[] = [
    { title: 'Команда', left: true, cell: (r) => <a href={teamHref(r.key)}><strong>{r.name}</strong></a>, sort: (r) => r.name },
    { title: 'Карты', cell: (r) => r.n, sort: (r) => r.n }, { title: 'Победы', cell: (r) => r.w, sort: (r) => r.w },
    { title: 'Винрейт', cell: (r) => pct(r.w / r.n, 0), sort: (r) => r.w / r.n },
    { title: 'Ср. длительность', cell: (r) => clock(r.time), sort: (r) => r.time }, { title: 'Убийств за карту', cell: (r) => Math.round(r.kills), sort: (r) => r.kills },
    { title: 'Чаще берут', left: true, cell: (r) => <Tops c={c} ids={r.picks} /> }, { title: 'Чаще банят', left: true, cell: (r) => <Tops c={c} ids={r.bans} /> },
  ]
  return <Panel title="Команды"><Table cols={cols} rows={rows} rowKey={(r) => r.key} sort={2} /></Panel>
}

function Players({ c, matches }: { c: Core; matches: Match[] }) {
  const [pos, setPos] = useState(0)
  const games = matches.flatMap((m) => m.players.filter((p) => p.account && p.net !== null).map((p) => ({ m, p })))
  const rows = [...Map.groupBy(games, (g) => g.p.account!)].map(([id, g]) => {
    const avg = (f: (x: (typeof g)[number]) => number) => g.reduce((s, x) => s + f(x), 0) / g.length
    const last = g[0]!
    return {
      id, name: g.find((x) => x.p.name)?.p.name ?? `ID ${id}`, team: teamName(last.p.radiant ? last.m.radiant : last.m.dire), teamKey: teamKey(last.p.radiant ? last.m.radiant : last.m.dire), n: g.length,
      pos: count(g.flatMap((x) => x.p.pos ?? []))[0]?.[0] ?? 0, wr: avg((x) => Number(x.p.radiant === x.m.radiantWin)),
      k: avg((x) => x.p.kda[0]), d: avg((x) => x.p.kda[1]), a: avg((x) => x.p.kda[2]), gpm: avg((x) => x.p.gpm), xpm: avg((x) => x.p.xpm), dmg: avg((x) => x.p.damage), heroes: g.map((x) => x.p.hero),
    }
  }).filter((r) => !pos || r.pos === pos)
  type R = (typeof rows)[number]
  const one = (x: number) => x.toFixed(1).replace('.', ',')
  const cols: Col<R>[] = [
    { title: 'Игрок', left: true, cell: (r) => <strong>{r.name}</strong>, sort: (r) => r.name.toLowerCase() }, { title: 'Команда', left: true, cell: (r) => <a href={teamHref(r.teamKey)}>{r.team}</a>, sort: (r) => r.team },
    { title: 'Поз.', cell: (r) => r.pos || '–', sort: (r) => r.pos }, { title: 'Карты', cell: (r) => r.n, sort: (r) => r.n }, { title: 'Винрейт', cell: (r) => pct(r.wr, 0), sort: (r) => r.wr },
    { title: 'Убийства', cell: (r) => one(r.k), sort: (r) => r.k }, { title: 'Смерти', cell: (r) => one(r.d), sort: (r) => r.d }, { title: 'Помощь', cell: (r) => one(r.a), sort: (r) => r.a },
    { title: 'GPM', cell: (r) => num(r.gpm), sort: (r) => r.gpm }, { title: 'XPM', cell: (r) => num(r.xpm), sort: (r) => r.xpm }, { title: 'Урон', cell: (r) => num(r.dmg), sort: (r) => r.dmg },
    { title: 'Герои', left: true, cell: (r) => <Tops c={c} ids={r.heroes} /> },
  ]
  return <><Choice label="Позиция" value={pos} onChange={setPos} options={POS.map((p, i) => [i, p])} />
    <Panel title="Игроки" note="Средние значения за карту"><Table cols={cols} rows={rows} rowKey={(r) => r.id} sort={3} limit={50} /></Panel></>
}
