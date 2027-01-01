import { use, useState } from 'react'
import { type Core, type Match, POS, core, date, immortal, num, pct, plural, proMatches, pubs, teamName, toSeries, trend } from './data'
import { GamesView } from './Games'
import { type Change, weekChange } from './plays'
import { Soon } from './Schedule'
import { Movers } from './Trends'
import { seriesMark } from './marks'
import { favorites } from './store'
import { Bar, Choice, type Col, HeroLink, Panel, Star, Table } from './ui'

const POSITIONS = POS.map((p, i) => [i, p] as [number, string])
interface Row { id: number; games: number; wins: number; main: number }

export function MetaPage() {
  const c = use(core())
  const [tab, setTab] = useState<'pub' | 'pro' | 'games'>('pub')
  const [pos, setPos] = useState(0)
  return <main>
    <div className="row between">
      <div className="row lead"><h1>Мета {c.index.patch.name}</h1>
        <Choice label="Источник" value={tab} onChange={setTab} options={[['pub', 'Immortal'], ['pro', 'Про-матчи'], ['games', 'Игры']]} /></div>
      <Choice label="Позиция" value={pos} onChange={setPos} options={POSITIONS} />
    </div>
    <Soon />
    {tab === 'games' ? <GamesView c={c} pos={pos} /> : tab === 'pub' ? <PubMeta c={c} pos={pos} /> : <ProTab c={c} pos={pos} />}
  </main>
}

function PubMeta({ c, pos }: { c: Core; pos: number }) {
  const im = use(immortal()), pub = use(pubs()), days = use(trend())
  const change = days ? weekChange(days) : new Map<number, Change>()
  const [rare, setRare] = useState(false), [liked, setLiked] = useState(false)
  const fav = favorites.use().heroes, onlyFav = liked && fav.length > 0
  if (!im) return <p className="empty">Данных Immortal по этому патчу пока нет. Они появляются через сутки после выхода патча.</p>
  const rows: Row[] = [...Map.groupBy(im.heroes, (r) => r[0])].flatMap(([id, list]) => {
    const own = pos ? list.filter((r) => r[1] === pos) : list
    const games = own.reduce((s, r) => s + r[2], 0)
    return games ? [{ id, games, wins: own.reduce((s, r) => s + r[3], 0), main: [...list].sort((a, b) => b[2] - a[2])[0]![1] }] : []
  })
  // Порог 0,5% матчей: ниже винрейт прыгает случайно.
  const min = im.matches * 0.005
  const shown = onlyFav ? rows.filter((r) => fav.includes(r.id)) : rare ? rows : rows.filter((r) => r.games >= min)
  const cols: Col<Row>[] = [
    { title: 'Герой', left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.id)} />, sort: (r) => c.heroes.get(r.id)?.name ?? '' },
    { title: 'Винрейт', cell: (r) => <Bar value={r.wins / r.games} text={pct(r.wins / r.games)} />, sort: (r) => r.wins / r.games },
    { title: 'Пикрейт', hint: 'Доля матчей, где героя взяли', cell: (r) => pct(r.games / im.matches), sort: (r) => r.games },
    ...(pos || !change.size ? [] : [{ title: 'За неделю', hint: 'Как изменился винрейт, процентные пункты. Серым — в пределах случайного', wide: true, cell: (r: Row) => { const x = change.get(r.id); return x ? <span className={!x.sure ? 'mut' : x.diff > 0 ? 'live' : 'warn'}>{(x.diff > 0 ? '+' : '−') + Math.abs(100 * x.diff).toFixed(1).replace('.', ',')}</span> : '–' }, sort: (r: Row) => change.get(r.id)?.diff ?? 0 }]),
    ...(!pos && change.size ? [] : [{ title: 'Матчи', wide: true, cell: (r: Row) => num(r.games), sort: (r: Row) => r.games }]),
    ...(pos ? [] : [{ title: 'Чаще всего', cell: (r: Row) => POS[r.main], sort: (r: Row) => -r.main }]),
  ]
  const wr = new Map(pub.heroes.map(([id, p, w]) => [id, w / p]))
  // Чистый эффект пары: насколько она выигрывает чаще, чем ждёшь от винрейтов двух героев по отдельности.
  const best = pub.together.filter((r) => r[2] >= 1500).map(([a, b, p, w]) => ({ a, b, p, wr: w / p, gain: w / p - (wr.get(a)! + wr.get(b)! - 0.5) })).sort((x, y) => y.gain - x.gain).slice(0, 12)
  const hard = pub.against.filter((r) => r[2] >= 1500).map(([a, b, p, w]) => {
    const gain = w / p - (wr.get(a)! - wr.get(b)! + 0.5)
    return gain >= 0 ? { a, b, p, wr: w / p, gain } : { a: b, b: a, p, wr: 1 - w / p, gain: -gain }
  }).sort((x, y) => y.gain - x.gain).slice(0, 12)
  const pairCols = (second: string): Col<(typeof best)[number]>[] => [
    { title: 'Герой', left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.a)} /> },
    { title: second, left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.b)} /> },
    { title: 'Винрейт', cell: (r) => pct(r.wr), sort: (r) => r.wr },
    { title: 'Эффект', hint: 'Сверх ожидаемого по винрейтам двух героев', cell: (r) => '+' + pct(r.gain), sort: (r) => r.gain },
    { title: 'Матчи', wide: true, cell: (r) => num(r.p), sort: (r) => r.p },
  ]
  return <div className="cols">
    <Panel title={`Immortal, ${POS[pos]!.toLowerCase()}`} note={`${plural(im.matches, 'матч', 'матча', 'матчей')}, ${date(im.from)} – ${date(im.to - 86400)}. Источник: STRATZ`}
      side={<div className="row">{fav.length > 0 && <label className="cell"><input type="checkbox" checked={liked} onChange={(e) => setLiked(e.target.checked)} style={{ minHeight: 0 }} />Избранные</label>}<label className="cell"><input type="checkbox" checked={rare} onChange={(e) => setRare(e.target.checked)} style={{ minHeight: 0 }} />Показать редких</label></div>}>
      <Table cols={cols} rows={shown} rowKey={(r) => r.id} sort={1} limit={25} />
    </Panel>
    <div className="stack">
      {!pos && <Movers c={c} />}
      <Panel title="Сильные связки" note={`Divine 5 и выше, весь патч ${pub.patch}, ${num(pub.matches)} матчей. От позиции не зависит. Источник: OpenDota`}>
        <Table cols={pairCols('Вместе с')} rows={best} rowKey={(r) => `${r.a}-${r.b}`} />
      </Panel>
      <Panel title="Сильные контрпики"><Table cols={pairCols('Против')} rows={hard} rowKey={(r) => `${r.a}-${r.b}`} /></Panel>
    </div>
  </div>
}

function ProTab({ c, pos }: { c: Core; pos: number }) {
  const all = use(proMatches())
  const [tier, setTier] = useState(0)
  const matches = tier ? all.filter((m) => m.league.tier === tier) : all
  return <>
    <Choice label="Уровень турниров" value={tier} onChange={setTier} options={[[0, 'Тир 1 и 2'], [1, 'Только тир 1'], [2, 'Только тир 2']]} />
    <div className="cols">
      <ProMeta c={c} matches={matches} pos={pos} note={`${plural(matches.length, 'карта', 'карты', 'карт')} с выхода ${c.index.base.name} (${date(c.index.base.start)})`} />
      <SeriesTable title="Последние серии" matches={matches} limit={20} />
    </div>
  </>
}

/** Пики, баны и винрейт про-сцены. Общая таблица для «Меты» и страницы турнира. */
export function ProMeta({ c, matches, pos, note }: { c: Core; matches: Match[]; pos: number; note: string }) {
  const by = new Map<number, { id: number; picks: number; wins: number; bans: number; pos: number[] }>()
  const at = (id: number) => by.get(id) ?? by.set(id, { id, picks: 0, wins: 0, bans: 0, pos: [0, 0, 0, 0, 0, 0] }).get(id)!
  for (const m of matches) {
    for (const [h, pick] of m.draft) if (!pick) at(h).bans++
    for (const p of m.players) {
      if (pos && p.pos !== pos) continue
      const r = at(p.hero)
      r.picks++; r.pos[p.pos ?? 0]!++
      if (p.radiant === m.radiantWin) r.wins++
    }
  }
  const rows = [...by.values()].filter((r) => r.picks || !pos)
  type R = (typeof rows)[number]
  const cols: Col<R>[] = [
    { title: 'Герой', left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.id)} />, sort: (r) => c.heroes.get(r.id)?.name ?? '' },
    { title: 'Пики', cell: (r) => r.picks, sort: (r) => r.picks },
    ...(pos ? [] : [
      { title: 'Баны', wide: true, cell: (r: R) => r.bans, sort: (r: R) => r.bans },
      { title: 'Участие', hint: 'Доля карт, где героя взяли или забанили', cell: (r: R) => pct((r.picks + r.bans) / matches.length, 0), sort: (r: R) => r.picks + r.bans },
    ]),
    { title: 'Винрейт', cell: (r) => (r.picks ? <Bar value={r.wins / r.picks} text={pct(r.wins / r.picks, 0)} /> : '–'), sort: (r) => (r.picks ? r.wins / r.picks : -1) },
    ...(pos ? [] : [{ title: 'Позиции', hint: 'Где героя играют чаще 15% раз', cell: (r: R) => r.pos.flatMap((n, i) => (i && n / r.picks > 0.15 ? [i] : [])).join(', ') || '–' }]),
  ]
  return <Panel title={`Про-матчи, ${POS[pos]!.toLowerCase()}`} note={note}>
    <Table key={pos ? 1 : 0} cols={cols} rows={rows} rowKey={(r) => r.id} sort={pos ? 1 : 3} limit={25} />
  </Panel>
}

export function SeriesTable({ title, matches, limit }: { title: string; matches: Match[]; limit: number }) {
  const rows = toSeries(matches)
  type R = (typeof rows)[number]
  const link = (r: R) => `#/match/${r.matches[0]!.id}`
  const cols: Col<R>[] = [
    { title: '', left: true, width: '34px', cell: (r) => <Star mark={seriesMark(r)} /> },
    { title: 'Команда', cell: (r) => <a href={link(r)} style={{ fontWeight: r.winsA > r.winsB ? 600 : 400 }}>{teamName(r.a)}</a> },
    { title: 'Счёт', cell: (r) => <a href={link(r)}><strong>{r.winsA} : {r.winsB}</strong></a> },
    { title: 'Команда', left: true, cell: (r) => <a href={link(r)} style={{ fontWeight: r.winsB > r.winsA ? 600 : 400 }}>{teamName(r.b)}</a> },
    { title: 'Дата', cell: (r) => date(r.start), sort: (r) => r.start },
  ]
  return <Panel title={title} note="Нажмите на серию, чтобы открыть разбор"><div className="wrap"><Table cols={cols} rows={rows} rowKey={(r) => r.key} limit={limit} /></div></Panel>
}
