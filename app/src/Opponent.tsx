import { type ReactNode, use, useState } from 'react'
import { type Core, POS, clock, core, num, pct, plural, proMatches } from './data'
import { matcher } from './find'
import { SeriesTable } from './Meta'
import { favorites, toggleTeam } from './store'
import { type Game, type Team, allTeams, heroStats, roster, teamHref } from './teams'
import { Choice, type Col, FavStar, HeroIcon, HeroLink, Panel, Table } from './ui'

export function OpponentPage({ id, tabs }: { id: string | undefined; tabs: ReactNode }) {
  const c = use(core()), matches = use(proMatches()), fav = favorites.use()
  const [q, setQ] = useState('')
  const teams = allTeams(matches), team = id ? teams.get(id) : undefined
  if (team) return <TeamView key={team.key} c={c} team={team} tabs={tabs} />
  const m = matcher(q)
  const rows = [...teams.values()].filter((t) => m.hit(t.name)).sort((a, b) => Number(fav.teams.includes(b.key)) - Number(fav.teams.includes(a.key)) || b.games.length - a.games.length)
  return <main>
    <div className="row between"><h1>Соперник</h1>{tabs}</div>
    {id && <p className="mut">Этой команды нет в собранных матчах. Выберите другую.</p>}
    <Panel title="Команды" side={<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти команду" aria-label="Найти команду" />} note={`Из собранных турниров с выхода ${c.index.base.name}. Избранные сверху`}>
      <div className="wrap"><Table<Team> rows={rows} limit={40} rowKey={(t) => t.key} empty="Такой команды нет в собранных матчах" cols={[
        { title: '', left: true, width: '34px', cell: (t) => <FavStar on={fav.teams.includes(t.key)} name={t.name} toggle={() => toggleTeam(t.key)} /> },
        { title: 'Команда', left: true, cell: (t) => <a href={teamHref(t.key)}><strong>{t.name}</strong></a> },
        { title: 'Карты', cell: (t) => t.games.length }, { title: 'Винрейт', cell: (t) => pct(t.wins / t.games.length, 0) },
      ]} /></div>
    </Panel>
  </main>
}

const rate = (list: Game[]) => (list.length ? `${pct(list.filter((g) => g.won).length / list.length, 0)} из ${list.length}` : '–')
/** Среднее преимущество команды на минуте. Отрицательное — отстаёт. */
function lead(games: Game[], minute: number) {
  const list = games.filter((g) => g.m.gold.length > minute).map((g) => g.m.gold[minute]! * (g.radiant ? 1 : -1))
  if (!list.length) return '–'
  const v = list.reduce((s, x) => s + x, 0) / list.length
  return `${v > 0 ? '+' : ''}${num(v)}`
}

function TeamView({ c, team, tabs }: { c: Core; team: Team; tabs: ReactNode }) {
  const fav = favorites.use()
  const [last, setLast] = useState(0)
  const games = last ? team.games.slice(0, last) : team.games
  const n = games.length, people = roster(team, games)
  const picks = heroStats(games.flatMap((g) => g.players.map((p) => ({ hero: p.hero, won: g.won }))))
  const posOf = (hero: number) => { const by = [1, 2, 3, 4, 5].map((k) => [k, games.reduce((s, g) => s + g.players.filter((p) => p.hero === hero && p.pos === k).length, 0)] as const); const all = by.reduce((s, x) => s + x[1], 0); return by.filter((x) => x[1] / all > 0.15).sort((a, b) => b[1] - a[1]).map((x) => x[0]).join(', ') || '–' }
  // Первые два пика — то, что команда хочет забрать, пока не забанили.
  const early = heroStats(games.flatMap((g) => g.picks.slice(0, 2).map((hero) => ({ hero, won: g.won }))))
  const bans = heroStats(games.flatMap((g) => g.bans.map((hero) => ({ hero, won: g.won }))))
  const against = heroStats(games.flatMap((g) => g.against.map((hero) => ({ hero, won: g.won }))))
  type H = (typeof picks)[number]
  const hero: Col<H> = { title: 'Герой', left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.id)} /> }
  const count: Col<H>[] = [hero, { title: 'Раз', cell: (r) => r.n, sort: (r) => r.n }, { title: 'Карт', hint: 'Доля карт', cell: (r) => pct(r.n / n, 0) }]
  const dur = (from: number, to: number) => games.filter((g) => g.m.duration >= from * 60 && g.m.duration < to * 60)
  const facts: [string, string][] = [
    ['Винрейт', rate(games)], ['За силы Света', rate(games.filter((g) => g.radiant))], ['За силы Тьмы', rate(games.filter((g) => !g.radiant))],
    ['Средняя длительность', clock(games.reduce((s, g) => s + g.m.duration, 0) / n)],
    ['До 35 минут', rate(dur(0, 35))], ['35–50 минут', rate(dur(35, 50))], ['Дольше 50 минут', rate(dur(50, 999))],
    ['Золото на 10-й минуте', lead(games, 10)], ['Золото на 20-й минуте', lead(games, 20)],
  ]
  const options: [number, string][] = [[0, `Все карты ${team.games.length}`], ...[30, 15].filter((k) => team.games.length > k).map((k) => [k, `Последние ${k}`] as [number, string])]
  return <main>
    <a className="up" href="#/prep/opponent">‹ Все команды</a>
    <div className="row between"><div className="cell"><h1>{team.name}</h1><FavStar on={fav.teams.includes(team.key)} name={team.name} toggle={() => toggleTeam(team.key)} /></div>{tabs}</div>
    <div className="row between">{options.length > 1 ? <Choice label="Период" value={last} onChange={setLast} options={options} /> : <span />}
      <a className="btn main link" href={`#/prep/draft/${encodeURIComponent(team.key)}`}>Драфт против них</a></div>
    {n < 10 && <p className="mut" style={{ margin: 0 }}>Всего {plural(n, 'карта', 'карты', 'карт')}: проценты по такой выборке случайны, смотрите на сами пики.</p>}
    <div className="facts">{facts.map(([k, v]) => <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
    <Panel title="Игроки" note="Состав последней карты. Под героем — сколько раз играл и побед">
      <Table rows={people} rowKey={(p) => p.id} empty="Нет данных об игроках" cols={[
        { title: 'Игрок', left: true, cell: (p) => <><strong>{p.name}</strong><div className="mut">{POS[p.pos] && p.pos ? POS[p.pos] : 'Позиция неизвестна'}</div></> },
        { title: 'Карты', cell: (p) => p.games }, { title: 'Винрейт', cell: (p) => (p.games ? pct(p.wins / p.games, 0) : '–') },
        { title: 'Разных героев', wide: true, cell: (p) => p.heroes.length },
        { title: 'Чаще играет', left: true, cell: (p) => <div className="seq keep">{p.heroes.slice(0, 8).map((h) => <span key={h.id}><a href={`#/heroes/${h.id}`}><HeroIcon hero={c.heroes.get(h.id)} label /></a>{h.n} / {h.w}</span>)}</div> },
      ]} />
    </Panel>
    <div className="cols">
      <Panel title="Берут"><Table rows={picks} limit={12} sort={1} rowKey={(r) => r.id} cols={[...count, { title: 'Побед', cell: (r) => pct(r.w / r.n, 0), sort: (r) => r.w / r.n }, { title: 'Позиции', cell: (r) => posOf(r.id) }]} /></Panel>
      <Panel title="Забирают первыми" note="Среди первых двух пиков"><Table rows={early} limit={12} rowKey={(r) => r.id} cols={count} /></Panel>
      <Panel title="Банят сами"><Table rows={bans} limit={12} rowKey={(r) => r.id} cols={count} /></Panel>
      <Panel title="Банят против них" note="Чего у этой команды боятся другие"><Table rows={against} limit={12} rowKey={(r) => r.id} cols={count} /></Panel>
    </div>
    <SeriesTable title="Последние серии" matches={games.map((g) => g.m)} limit={10} />
  </main>
}
