import { use, useState } from 'react'
import { type Core, type Hero, POS, clock, core, date, dec, guide, immortal, num, pct, plural, proMatches, pubs, teamName } from './data'
import { matcher } from './find'
import { GamesView } from './Games'
import { HeroTrend } from './Trends'
import { favorites, toggleHero } from './store'
import { AbilityIcon, Choice, type Col, FavStar, HeroIcon, HeroLink, ItemIcon, Panel, Table } from './ui'

const WIN_BIAS = 'Поздние предметы чаще успевают купить победители, поэтому их винрейт завышен'
const ATTR: [string, string][] = [['', 'Все'], ['str', 'Сила'], ['agi', 'Ловк.'], ['int', 'Инт.'], ['all', 'Унив.']]

export function HeroesPage({ id }: { id: number | undefined }) {
  const c = use(core())
  const [q, setQ] = useState('')
  const [attr, setAttr] = useState('')
  const heroes = [...c.heroes.values()]
  const hero = c.heroes.get(id ?? heroes[0]!.id)
  const fav = favorites.use().heroes, m = matcher(q)
  // Избранные сверху, внутри групп остаётся алфавит.
  const list = heroes.filter((h) => m.hit(h.name) && (!attr || h.attr === attr)).sort((a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id)))
  return <main>
    <div className={id ? 'heroes open' : 'heroes'}>
      <div className="list">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти героя" aria-label="Найти героя" />
        <select value={attr} onChange={(e) => setAttr(e.target.value)} aria-label="Атрибут">{ATTR.map(([v, t]) => <option key={v} value={v}>{v ? t : 'Все атрибуты'}</option>)}</select>
        <ul>{list.map((h) => <li key={h.id}><a href={`#/heroes/${h.id}`} aria-current={h === hero ? 'page' : undefined}><HeroIcon hero={h} />{h.name}{fav.includes(h.id) && <span className="live" role="img" aria-label="В избранном">★</span>}</a></li>)}
          {!list.length && <li className="empty">Никого не нашлось</li>}</ul>
      </div>
      {hero ? <HeroView key={hero.id} c={c} hero={hero} /> : <p className="empty">Такого героя нет</p>}
    </div>
  </main>
}

function HeroView({ c, hero }: { c: Core; hero: Hero }) {
  const fav = favorites.use().heroes
  const im = use(immortal()), g = use(guide(hero.id)), pro = use(proMatches())
  const [tab, setTab] = useState<'pub' | 'pro' | 'games'>('pub')
  const mine = (im?.heroes ?? []).filter((r) => r[0] === hero.id)
  const total = mine.reduce((s, r) => s + r[2], 0), wins = mine.reduce((s, r) => s + r[3], 0)
  const options = Object.keys(g?.positions ?? {}).map(Number).sort((a, b) => (mine.find((r) => r[1] === b)?.[2] ?? 0) - (mine.find((r) => r[1] === a)?.[2] ?? 0))
  const [pos, setPos] = useState(options[0] ?? 0)
  const own = mine.find((r) => r[1] === pos)
  const picks = pro.flatMap((m) => m.players.filter((p) => p.hero === hero.id).map((p) => ({ m, p })))
  const proPos = [1, 2, 3, 4, 5].filter((n) => picks.some((x) => x.p.pos === n))
  const [pp, setPp] = useState(0), [gp, setGp] = useState(0)
  return <div className="stack view">
    <a className="up back" href="#/heroes">‹ Все герои</a>
    <div className="row">
      <HeroIcon hero={hero} big />
      <div style={{ flex: '1 1 200px' }}><div className="cell"><h1>{hero.name}</h1><FavStar on={fav.includes(hero.id)} name={hero.name} toggle={() => toggleHero(hero.id)} /></div>
        <div className="mut">Immortal: винрейт {pct(wins / total)}, пикрейт {pct(total / (im?.matches ?? NaN))}. Про-сцена: {plural(picks.length, 'пик', 'пика', 'пиков')}, побед {pct(picks.filter((x) => x.p.radiant === x.m.radiantWin).length / picks.length, 0)}</div></div>
      <Choice label="Источник" value={tab} onChange={setTab} options={[['pub', 'Паблики'], ['pro', 'Про-матчи'], ['games', 'Игры']]} />
    </div>
    {tab === 'games' ? <>
      <Choice label="Позиция" value={gp} onChange={setGp} options={POS.map((t, i) => [i, t])} />
      <GamesView c={c} hero={hero.id} pos={gp} />
    </> : tab === 'pub' ? <>
      {options.length > 0 && <div className="row">
        <Choice label="Позиция" value={pos} onChange={setPos} options={options.map((p) => [p, `${POS[p]} ${pct((mine.find((r) => r[1] === p)?.[2] ?? 0) / total, 0)}`])} />
        {own && <span className="mut">Immortal на этой позиции: винрейт {pct(own[3] / own[2])}, {plural(own[2], 'матч', 'матча', 'матчей')}</span>}
      </div>}
      {g?.positions[pos] ? <Guide c={c} hero={hero} d={g.positions[pos]!} week={g.week} /> : <p className="empty">Для разбора мало матчей</p>}
      <HeroTrend id={hero.id} />
      <Matchups c={c} hero={hero} />
    </> : <>
      <Choice label="Позиция" value={pp} onChange={setPp} options={[[0, `Все позиции ${picks.length}`], ...proPos.map((n) => [n, `${POS[n]} ${picks.filter((x) => x.p.pos === n).length}`] as [number, string])]} />
      <ProHero c={c} hero={hero} picks={pp ? picks.filter((x) => x.p.pos === pp) : picks} />
    </>}
  </div>
}

function Guide({ c, hero, d, week }: { c: Core; hero: Hero; d: NonNullable<Awaited<ReturnType<typeof guide>>>['positions'][string]; week: number }) {
  // Число матчей за неделю STRATZ не отдаёт. Берём самую частую способность: её качают почти все.
  const perAbility = [...Map.groupBy(d.first, (r) => r[0])].map(([id, rows]) => ({ id, rows, games: rows.reduce((s, r) => s + r[2], 0) }))
  const base = Math.max(1, ...perAbility.map((a) => a.games), ...d.items.map((r) => r[1]), ...d.start.map((r) => r[2]))
  const talentIds = new Set(hero.talents.map((t) => t[0]))
  const mode = (rows: [number, number, number, number][]) => [...rows].sort((a, b) => b[2] - a[2])[0]?.[1]
  const skills = perAbility.filter((a) => !talentIds.has(a.id) && !c.abilities[a.id]?.key.startsWith('special_') && a.games > base * 0.1)
    .map((a) => ({ id: a.id, first: mode(a.rows), max: mode(d.maxed.filter((r) => r[0] === a.id)) }))
    .sort((a, b) => (a.max ?? 99) - (b.max ?? 99) || (a.first ?? 99) - (b.first ?? 99))
  type I = (typeof d.items)[number]; type S = (typeof d.start)[number]
  const when = `Divine и Immortal, неделя с ${date(week * 604800)}`
  return <div className="cols">
    <Panel title="Предметы и тайминги" note={`${when}. ${WIN_BIAS}`}>
      <Table<I> limit={15} sort={1} rows={d.items.filter((r) => r[1] >= base * 0.03)} rowKey={(r) => r[0]} cols={[
        { title: 'Предмет', left: true, cell: (r) => <span className="cell"><ItemIcon core={c} id={r[0]} />{c.items.get(r[0])?.name}</span> },
        { title: 'Берут', hint: 'Примерная доля игр с этим предметом', cell: (r) => pct(r[1] / base, 0), sort: (r) => r[1] },
        { title: 'Минута', hint: 'Среднее время покупки', cell: (r) => dec(r[3]), sort: (r) => r[3] },
        { title: 'Винрейт', cell: (r) => pct(r[2] / r[1]), sort: (r) => r[2] / r[1] },
      ]} />
    </Panel>
    <div className="stack">
      <Panel title="Прокачка" note="Самый частый уровень. Сверху то, что максят раньше">
        <Table rows={skills} rowKey={(r) => r.id} cols={[
          { title: 'Способность', left: true, cell: (r) => <span className="cell"><AbilityIcon core={c} id={r.id} />{c.abilities[r.id]?.name}</span> },
          { title: 'Взять', cell: (r) => r.first ?? '–' }, { title: 'Максимум', cell: (r) => r.max ?? '–' },
        ]} />
      </Panel>
      <Talents c={c} hero={hero} rows={d.talents} />
      <Panel title="Стартовая закупка">
        <Table<S> limit={8} sort={1} rows={d.start.filter((r) => r[2] >= base * 0.05)} rowKey={(r) => `${r[0]}-${r[1]}`} cols={[
          { title: 'Предмет', left: true, cell: (r) => <span className="cell"><ItemIcon core={c} id={r[0]} />{c.items.get(r[0])?.name}{r[1] > 1 ? `, ${r[1]}-й` : ''}</span> },
          { title: 'Берут', cell: (r) => pct(r[2] / base, 0), sort: (r) => r[2] },
          { title: 'Винрейт', cell: (r) => pct(r[3] / r[2]), sort: (r) => r[3] / r[2] },
        ]} />
      </Panel>
    </div>
  </div>
}

function Talents({ c, hero, rows }: { c: Core; hero: Hero; rows: [number, number, number][] }) {
  const by = new Map(rows.map((r) => [r[0], r]))
  const list = hero.talents.map(([id, level]) => {
    const r = by.get(id)
    const pair = hero.talents.filter((t) => t[1] === level).reduce((s, t) => s + (by.get(t[0])?.[1] ?? 0), 0)
    return { id, level, share: (r?.[1] ?? 0) / pair, wr: r ? r[2] / r[1] : NaN }
  }).sort((a, b) => a.level - b.level || b.share - a.share)
  return <Panel title="Таланты"><div className="wrap">
    <Table rows={list} rowKey={(r) => r.id} cols={[
      { title: 'Ур.', left: true, width: '44px', cell: (r) => r.level },
      { title: 'Талант', left: true, cell: (r) => <span style={{ fontWeight: r.share > 0.5 ? 600 : 400 }}>{c.abilities[r.id]?.name}</span> },
      { title: 'Выбор', cell: (r) => pct(r.share, 0) }, { title: 'Винрейт', cell: (r) => pct(r.wr) },
    ]} /></div>
  </Panel>
}

function Matchups({ c, hero }: { c: Core; hero: Hero }) {
  const pub = use(pubs())
  const wr = new Map(pub.heroes.map(([id, p, w]) => [id, w / p]))
  const me = wr.get(hero.id) ?? 0.5
  const min = 300
  const vs = pub.against.filter((r) => (r[0] === hero.id || r[1] === hero.id) && r[2] >= min).map(([a, b, p, w]) => {
    const id = a === hero.id ? b : a, own = a === hero.id ? w / p : 1 - w / p
    return { id, p, wr: own, gain: own - (me - wr.get(id)! + 0.5) }
  })
  const ally = pub.together.filter((r) => (r[0] === hero.id || r[1] === hero.id) && r[2] >= min).map(([a, b, p, w]) => {
    const id = a === hero.id ? b : a
    return { id, p, wr: w / p, gain: w / p - (me + wr.get(id)! - 0.5) }
  })
  type R = (typeof vs)[number]
  const cols: Col<R>[] = [
    { title: 'Герой', left: true, cell: (r) => <HeroLink hero={c.heroes.get(r.id)} /> },
    { title: 'Винрейт', cell: (r) => pct(r.wr), sort: (r) => r.wr },
    { title: 'Эффект', hint: 'Насколько результат отличается от ожидаемого по винрейтам двух героев', cell: (r) => (r.gain > 0 ? '+' : '') + pct(r.gain), sort: (r) => r.gain },
    { title: 'Матчи', cell: (r) => num(r.p), sort: (r) => r.p },
  ]
  const top = (rows: R[], sign: number) => [...rows].sort((a, b) => sign * (b.gain - a.gain)).slice(0, 10)
  return <>
    <div className="mut">Контрпики и связки: Divine 5 и выше, весь патч {pub.patch}, все позиции. Показаны пары от {min} матчей.</div>
    <div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))' }}>
      <Panel title="Силён против"><Table cols={cols} rows={top(vs, 1)} rowKey={(r) => r.id} /></Panel>
      <Panel title="Слаб против"><Table cols={cols} rows={top(vs, -1)} rowKey={(r) => r.id} /></Panel>
      <Panel title="Хорош вместе с"><Table cols={cols} rows={top(ally, 1)} rowKey={(r) => r.id} /></Panel>
    </div>
  </>
}

type Pick = { m: Awaited<ReturnType<typeof proMatches>>[number]; p: Awaited<ReturnType<typeof proMatches>>[number]['players'][number] }
function ProHero({ c, hero, picks }: { c: Core; hero: Hero; picks: Pick[] }) {
  const full = picks.filter((x) => x.p.buys.length)
  const won = (x: Pick) => x.p.radiant === x.m.radiantWin
  const items = new Map<string, { id: number; n: number; w: number; t: number }>()
  for (const x of full) for (const [key, t] of x.p.buys) {
    const s = items.get(key) ?? items.set(key, { id: c.itemByKey.get(key)?.id ?? 0, n: 0, w: 0, t: 0 }).get(key)!
    s.n++; s.t += t; if (won(x)) s.w++
  }
  const tal = hero.talents.map(([id]) => {
    const has = picks.filter((x) => x.p.skills.includes(id))
    return [id, has.length, has.filter(won).length] as [number, number, number]
  }).filter((r) => r[1])
  if (!picks.length) return <p className="empty">На про-сцене этого патча героя не брали</p>
  return <div className="cols">
    <div className="stack">
      <Panel title="Предметы и тайминги" note={`${plural(full.length, 'игра', 'игры', 'игр')} с данными о покупках. ${WIN_BIAS}`}>
        <Table limit={15} sort={1} rows={[...items.values()].filter((r) => r.n >= Math.max(1, full.length * 0.05))} rowKey={(r) => r.id} cols={[
          { title: 'Предмет', left: true, cell: (r) => <span className="cell"><ItemIcon core={c} id={r.id} />{c.items.get(r.id)?.name}</span> },
          { title: 'Берут', cell: (r) => pct(r.n / full.length, 0), sort: (r) => r.n },
          { title: 'Время', cell: (r) => clock(r.t / r.n), sort: (r) => r.t / r.n },
          { title: 'Винрейт', cell: (r) => pct(r.w / r.n, 0), sort: (r) => r.w / r.n },
        ]} />
      </Panel>
      <Talents c={c} hero={hero} rows={tal} />
    </div>
    <Panel title="Последние игры">
      <Table limit={20} rows={picks} rowKey={(x) => `${x.m.id}-${x.p.account}`} cols={[
        { title: 'Игрок', left: true, cell: (x) => <a href={`#/match/${x.m.id}`}>{x.p.name ?? 'Без имени'}</a> },
        { title: 'Команда', left: true, cell: (x) => teamName(x.p.radiant ? x.m.radiant : x.m.dire) },
        { title: 'Поз.', cell: (x) => x.p.pos ?? '–' }, { title: 'K/D/A', cell: (x) => x.p.kda.join('/') },
        { title: 'Итог', cell: (x) => (won(x) ? <strong>Победа</strong> : <span className="mut">Поражение</span>) }, { title: 'Дата', cell: (x) => date(x.m.start) },
      ]} />
    </Panel>
  </div>
}
