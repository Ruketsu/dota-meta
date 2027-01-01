import { type ReactNode, use, useEffect, useState } from 'react'
import { type Hero, POS, core, immortal, pct, plural, proMatches, pubs } from './data'
import { type Hint, type Model, ORDER, type Why, proModel } from './draft'
import { matcher } from './find'
import { type Draft, EMPTY_DRAFT, draftStore, pool } from './store'
import { allTeams, heroStats } from './teams'
import { Choice, type Col, HeroIcon, HeroPicker, Panel, Table } from './ui'

/** 0 — наш пик на любую свободную позицию. */
type Target = 'enemy' | 'ban' | 0 | 1 | 2 | 3 | 4 | 5
const pp = (x: number) => `${x > 0.0005 ? '+' : x < -0.0005 ? '−' : ''}${Math.abs(100 * x).toFixed(1).replace('.', ',')}`
let made: { key: unknown; model: Model } | null = null
const FREE = [1, 2, 3, 4, 5]
/** Чего обычно не должно не хватать в составе. Роли героев — из Dota 2. */
const NEEDS: [string, string][] = [['Disabler', 'контроля'], ['Initiator', 'инициации'], ['Durable', 'того, кто держит удар'], ['Nuker', 'быстрого урона']]

const count = (d: Draft) => d.bans.length + d.enemy.length + d.ours.filter(Boolean).length
/** Чей ход по порядку турнира. null — порядок не выбран или драфт закончен. */
const turn = (d: Draft) => { const s = d.first ? ORDER[count(d)] : undefined; return s ? { pick: s[0] === 'p', us: (s[1] === '1') === (d.first === 'us') } : null }
const aim = (d: Draft, otherwise: Target): Target => { const t = turn(d); return !t ? otherwise : !t.pick ? 'ban' : t.us ? 0 : 'enemy' }

export function DraftPage({ team: linked, tabs }: { team: string | undefined; tabs: ReactNode }) {
  const c = use(core()), pub = use(pubs()), im = use(immortal()), matches = use(proMatches())
  const d = draftStore.use(), members = pool.use()
  const [target, setTarget] = useState<Target>(() => aim(draftStore.get(), 0))
  const [mine, setMine] = useState(false)
  const [q, setQ] = useState('')
  const [past, setPast] = useState<{ d: Draft; target: Target }[]>([])
  if (made?.key !== matches) made = { key: matches, model: proModel(matches, pub, im) }
  const model = made.model
  // Пришли со страницы соперника: подставляем его один раз.
  useEffect(() => { if (linked && draftStore.get().team !== linked) draftStore.set({ ...draftStore.get(), team: linked }) }, [linked])

  const teams = [...allTeams(matches).values()].sort((a, b) => a.name.localeCompare(b.name))
  const rival = allTeams(matches).get(d.team)
  const theirs = new Map(heroStats((rival?.games ?? []).flatMap((g) => g.players.map((p) => ({ hero: p.hero, won: g.won })))).map((h) => [h.id, h.n]))
  const history = rival ? { games: rival.games.length, picks: theirs } : null
  const ours = d.ours.filter(Boolean), used = [...ours, ...d.enemy, ...d.bans], now = turn(d)
  const free = FREE.filter((p) => !d.ours[p - 1]), enemyPos = model.assign(d.enemy), enemyOpen = FREE.filter((p) => !enemyPos.includes(p))
  const forUs = typeof target === 'number', theirBan = target === 'ban' && !!now && !now.pick && !now.us
  const ownOf = (pos: number) => members[pos - 1]!.heroes
  const hasPool = members.some((m) => m.heroes.length), onlyOwn = mine && hasPool
  const full = (target === 'enemy' && d.enemy.length >= 5) || (target === 0 && !free.length)

  const save = (next: Draft, to: Target) => { setPast((p) => [...p.slice(-30), { d, target }]); draftStore.set(next); setQ(''); setTarget(aim(next, to)) }
  const undo = () => { const last = past.at(-1); if (last) { draftStore.set({ ...last.d, team: d.team }); setTarget(last.target); setPast(past.slice(0, -1)) } }
  const put = (id: number, pos?: number) => {
    if (used.includes(id) || full) return
    if (forUs) {
      const at = target || pos || free.map((p) => [p, model.fit(id, p)] as const).sort((a, b) => b[1] - a[1])[0]![0]
      save({ ...d, ours: d.ours.map((h, i) => (i === at - 1 ? id : h)) }, 0)
    } else if (target === 'enemy') save({ ...d, enemy: [...d.enemy, id] }, 'enemy')
    else save({ ...d, bans: [...d.bans, id] }, 'ban')
  }
  // Освободившееся место сразу выбрано: обычно героя убирают, чтобы поставить другого.
  const drop = (id: number, to: Target) => { setPast((p) => [...p.slice(-30), { d, target }]); draftStore.set({ ...d, ours: d.ours.map((h) => (h === id ? 0 : h)), enemy: d.enemy.filter((h) => h !== id), bans: d.bans.filter((h) => h !== id) }); setTarget(to) }

  // Реже — слишком мало игр, чтобы ставить героя в основной список.
  const least = Math.max(3, Math.round(model.total * 0.01))
  const find = matcher(q), searching = q.trim() !== ''
  const open = [...c.heroes.values()].filter((h) => !used.includes(h.id) && find.hit(h.name))
  interface R { h: Hero; s: Hint; chance: number; own: boolean }
  const rows: R[] = open.flatMap((h): R[] => {
    if (!forUs) {
      const pos = enemyOpen.map((p) => [p, model.fit(h.id, p)] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
      return [{ h, s: model.hint(h.id, pos, d.enemy, ours), chance: model.expect(h.id, history, enemyOpen), own: false }]
    }
    const allies = d.ours.filter((x, i) => x && i !== target - 1)
    // Для «любой позиции» берём ту, где у героя лучшая оценка среди мест, на которых его правда играют.
    const list = (target ? [target] : free).filter((p) => target || model.fit(h.id, p) >= 0.15 || ownOf(p).includes(h.id)).map((p) => ({ h, s: model.hint(h.id, p, allies, d.enemy), chance: 0, own: ownOf(p).includes(h.id) }))
    const fit = onlyOwn ? list.filter((r) => r.own) : list
    const best = fit.sort((a, b) => Number(b.s.games >= least) - Number(a.s.games >= least) || b.s.total - a.s.total)[0]
    return best ? [best] : searching && !target && free.length ? [{ h, s: model.hint(h.id, free[0]!, allies, d.enemy), chance: 0, own: false }] : []
  })
  function byTarget(r: R) {
    if (forUs) return r.s.total
    if (target === 'enemy') return r.chance
    return theirBan ? (model.bans.get(r.h.id) ?? 0) : danger(r)
  }
  const main = forUs && !searching && !onlyOwn ? rows.filter((r) => r.s.games >= least) : rows
  const extra = forUs && !searching && !onlyOwn ? rows.filter((r) => r.s.games < least && r.s.pub > 0.01).sort((a, b) => b.s.pub - a.s.pub).slice(0, 6) : []

  const hero: Col<R> = { title: 'Герой', left: true, cell: (r) => <button type="button" className="pickbtn" onClick={() => put(r.h.id, r.s.pos)}><HeroIcon hero={r.h} /><span>{r.h.name}<small>{[target !== 'ban' && !(forUs && target) && r.s.pos ? POS[r.s.pos]!.toLowerCase() : '', r.own && 'в пуле'].filter(Boolean).join(', ')}</small></span></button> }
  const why: Col<R> = { title: 'Почему', left: true, hint: forUs ? 'Кто сильнее всего влияет на оценку. Плюс — хорошо для нас' : 'Кто сильнее всего влияет на героя. Плюс — хорошо для соперника', cell: (r) => <Reasons flip={!forUs} list={r.s.why} name={(id) => c.heroes.get(id)} /> }
  const pro: Col<R> = { title: 'На турнирах', hint: 'Игры на этой позиции и доля побед', cell: (r) => (r.s.games ? <>{r.s.games} <span className="mut">/ {pct(r.s.wins / r.s.games, 0)}</span></> : '–'), sort: (r) => r.s.games }
  const pubCol: Col<R> = { title: 'Паблики', hint: 'Оценка только по пабликам высокого рейтинга', cell: (r) => <span className="mut">{pp(r.s.pub)}</span>, sort: (r) => r.s.pub }
  const often: Col<R> = { title: rival ? 'Берёт' : 'Берут', hint: rival ? 'В скольких картах команда играла на этом герое' : 'Доля турнирных карт, где героя взяли', cell: (r) => (rival ? <>{theirs.get(r.h.id) ?? 0} <span className="mut">из {rival.games.length}</span></> : pct((model.picks.get(r.h.id) ?? 0) / model.total, 0)), sort: (r) => (rival ? theirs.get(r.h.id) ?? 0 : model.picks.get(r.h.id) ?? 0) }
  const banned: Col<R> = { title: 'Банят', hint: 'Доля турнирных карт, где героя забанили', cell: (r) => pct((model.bans.get(r.h.id) ?? 0) / model.total, 0), sort: (r) => model.bans.get(r.h.id) ?? 0 }
  const rank = (title: string, hint: string, f: (r: R) => ReactNode): Col<R> => ({ title, hint, cell: f, sort: byTarget })
  const top = Math.max(1e-9, ...rows.map(byTarget))
  const level = (r: R) => { const x = byTarget(r) / top; return <span className="level" title={x > 0.66 ? 'Высокая' : x > 0.33 ? 'Средняя' : 'Низкая'}><i style={{ width: `${Math.max(4, 100 * x)}%` }} /></span> }
  const cols = forUs ? [hero, rank('Оценка', 'Сверх 50% винрейта, процентные пункты', (r) => <strong>{pp(r.s.total)}</strong>), pro, why, pubCol]
    : target === 'enemy' ? [hero, rank('Вероятность', 'По пикам команды, турнирной мете и свободным позициям', level), often, why]
      : theirBan ? [hero, banned, often] : [hero, rank('Угроза', 'Насколько вероятно, что героя возьмут, и насколько он хорош против вас', level), often, banned, why]

  const slot = (id: number, label: string, on: boolean, to: Target, key: string) => <div key={key} className={on ? 'slot on' : 'slot'}>
    <button type="button" aria-pressed={on} onClick={() => setTarget(to === target && typeof to === 'number' ? 0 : to)}>{id ? <HeroIcon hero={c.heroes.get(id)} label /> : <span className="hero noimg">+</span>}<span>{label}</span></button>
    {id > 0 && <button type="button" className="x" aria-label={`Убрать ${c.heroes.get(id)?.name}`} title="Убрать" onClick={() => drop(id, to)}>×</button>}</div>

  const what = target === 0 ? 'Наш пик' : forUs ? `Наш пик: ${POS[target]!.toLowerCase()}` : target === 'enemy' ? 'Кого возьмёт соперник' : theirBan ? 'Бан соперника' : now ? 'Наш бан' : 'Кого банить'
  const note = forUs ? `Основа — турниры: герои, которых брали на позицию от ${plural(least, 'раза', 'раз', 'раз')}. Паблики уточняют оценку там, где турнирных игр мало`
    : target === 'enemy' ? `${rival ? `${plural(rival.games.length, 'карта', 'карты', 'карт')} команды и вся` : 'Вся'} турнирная мета, с учётом свободных позиций. При проверке взятый герой был в первой десятке в 63% случаев`
      : theirBan ? 'Отметьте, кого забанил соперник. Сверху те, кого чаще банят на турнирах' : rival ? 'Кого соперник вероятнее всего возьмёт и кто опасен вашим героям' : 'Выберите команду соперника, и баны подстроятся под неё'
  const enemyNext = Math.min(d.enemy.length, 4), done = count(d)
  return <main>
    <div className="row between"><div className="row lead keep"><h1>Драфт</h1>
      <div className="cell"><button type="button" className="btn" disabled={!past.length} onClick={undo}>Отменить</button><button type="button" className="btn" disabled={!used.length} onClick={() => save({ ...EMPTY_DRAFT, team: d.team, first: d.first }, 0)}>Очистить</button></div></div>{tabs}</div>
    <div className="row between">
      <Choice<Draft['first']> label="Порядок ходов" value={d.first} onChange={(first) => { const next = { ...d, first }; draftStore.set(next); setTarget(aim(next, 0)) }} options={[['', 'Свободно'], ['us', 'Мы первые'], ['them', 'Соперник первый']]} />
      {d.first && <div className="steps" role="img" aria-label={now ? `Ход ${done + 1} из ${ORDER.length}: ${now.us ? 'наш' : 'соперника'} ${now.pick ? 'пик' : 'бан'}` : 'Драфт закончен'}>{ORDER.map((s, i) => <i key={i} className={[s[0] === 'p' ? 'p' : 'b', (s[1] === '1') === (d.first === 'us') ? 'us' : 'them', i < done ? 'past' : i === done ? 'now' : ''].join(' ')} />)}
        <strong>{now ? `${now.us ? 'Наш' : 'Чужой'} ${now.pick ? 'пик' : 'бан'}` : 'Закончен'}</strong></div>}
    </div>
    <div className="cols">
      <Panel title="Мы"><div className="slots">{d.ours.map((id, i) => slot(id, POS[i + 1]!, target === i + 1 || (target === 0 && !id), (i + 1) as Target, 'o' + i))}</div></Panel>
      <Panel title="Соперник" side={<select value={rival ? d.team : ''} onChange={(e) => draftStore.set({ ...d, team: e.target.value })} aria-label="Команда соперника"><option value="">Команда не выбрана</option>{teams.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</select>}>
        <div className="slots">{FREE.map((_, i) => slot(d.enemy[i] ?? 0, enemyPos[i] ? POS[enemyPos[i]!]! : `Пик ${i + 1}`, target === 'enemy' && i === enemyNext, 'enemy', 'e' + i))}</div></Panel>
    </div>
    <div className={target === 'ban' ? 'bans on' : 'bans'}><button type="button" className="btn" aria-pressed={target === 'ban'} onClick={() => setTarget('ban')}>+ Бан</button>
      {d.bans.length ? d.bans.map((id) => <button key={id} type="button" className="ban" title={`Убрать бан: ${c.heroes.get(id)?.name}`} aria-label={`Убрать бан: ${c.heroes.get(id)?.name}`} onClick={() => drop(id, 'ban')}><HeroIcon hero={c.heroes.get(id)} label /></button>) : <span className="mut">Банов пока нет</span>}</div>
    {ours.length > 0 && d.enemy.length > 0 && compare()}
    <div className="cols hints">
      <Panel title={what} note={note} side={forUs && hasPool ? <label className="cell"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} style={{ minHeight: 0 }} />Только наш пул</label> : undefined}>
        {full ? <p className="empty">{forUs ? 'Все пять героев выбраны. Уберите лишнего, чтобы поменять.' : 'У соперника уже пять героев. Уберите лишнего, чтобы поменять.'}</p> : <>
          <form className="find" onSubmit={(e) => { e.preventDefault(); const first = [...rows].sort((x, y) => find.rank(x.h.name) - find.rank(y.h.name))[0]; if (searching && first) put(first.h.id, first.s.pos) }}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти героя, Enter — поставить" aria-label="Найти героя" /></form>
          <Table key={`${target}-${theirBan}-${rival?.key ?? ''}`} cols={cols} rows={main} rowKey={(r) => r.h.id} sort={1} limit={12} empty={searching ? 'Свободного героя с таким именем нет' : onlyOwn ? 'Свободных героев из пула на эти позиции нет' : 'Турнирных игр пока мало, посмотрите героев из пабликов ниже'} />
          {extra.length > 0 && <div className="extra"><h3>Дополнительно из пабликов</h3><Table cols={[hero, { ...pubCol, title: 'Оценка', cell: (r) => <strong>{pp(r.s.pub)}</strong>, sort: undefined }, { ...pro, sort: undefined }]} rows={extra} rowKey={(r) => r.h.id} /></div>}</>}
      </Panel>
      <div className="desk"><Panel title="Все герои"><div className="settings"><HeroPicker c={c} used={used} onPick={put} lock search={q} /></div></Panel></div>
    </div>
  </main>

  /** Вероятность пика, усиленная тем, насколько герой хорош против нас. Пять пунктов не дают обнулить частых героев. */
  function danger(r: R) { return r.chance * Math.max(0.01, 0.05 + r.s.total) }

  function compare() {
    const us = d.ours.flatMap((h, i) => (h ? [model.hint(h, i + 1, d.ours.filter((x) => x && x !== h), d.enemy)] : []))
    const pairs = d.ours.flatMap((h, i) => (h ? model.hint(h, i + 1, [], d.enemy).why.map((w) => ({ h, ...w })) : [])).sort((a, b) => b.eff - a.eff)
    const avg = us.reduce((s, x) => s + x.total, 0) / us.length
    const foes = d.enemy.map((h, i) => model.hint(h, enemyPos[i]!, d.enemy.filter((x) => x !== h), ours)), avgFoe = foes.reduce((s, x) => s + x.total, 0) / foes.length
    const diff = avg - avgFoe, known = ours.every((h) => c.heroes.get(h)?.roles)
    const missing = known && ours.length >= 3 ? NEEDS.filter(([role]) => !ours.some((h) => c.heroes.get(h)!.roles!.includes(role))).map((x) => x[1]) : []
    const best = pairs[0], worst = pairs.at(-1)
    const pair = (x: NonNullable<typeof best>) => <span className="duel"><HeroIcon hero={c.heroes.get(x.h)} label /><span className="mut">против</span><HeroIcon hero={c.heroes.get(x.id)} label /><strong className={x.eff > 0 ? 'live' : 'warn'}>{pp(x.eff)}</strong>{x.games > 0 && <small className="mut">{plural(x.games, 'игра', 'игры', 'игр')} на турнирах</small>}</span>
    return <section className="compare" aria-label="Сравнение составов">
      <div><small>Сравнение составов</small><strong>{Math.abs(diff) < 0.015 ? 'Примерно равны' : diff > 0 ? 'Наш чуть лучше' : 'У соперника чуть лучше'}</strong></div>
      {best && best.eff > 0.01 && <div><small>Наш лучший матчап</small>{pair(best)}</div>}
      {worst && worst.eff < -0.01 && <div><small>Опаснее всего для нас</small>{pair(worst)}</div>}
      {missing.length > 0 && <div><small>В составе мало</small><strong className="warn">{missing.join(', ')}</strong></div>}
    </section>
  }
}

function Reasons({ list, name, flip }: { flip: boolean; list: Why[]; name: (id: number) => Hero | undefined }) {
  const shown = list.filter((w) => Math.abs(w.eff) >= 0.005).slice(0, 3)
  if (!shown.length) return <span className="mut">{list.length ? 'нейтрален' : '–'}</span>
  return <span className="reasons">{shown.map((w) => <span key={`${w.ally}${w.id}`} className={w.eff > 0 !== flip ? 'good' : 'bad'} title={`${w.ally ? 'Вместе с' : 'Против'} ${name(w.id)?.name}: ${w.games ? `${plural(w.games, 'турнирная игра', 'турнирные игры', 'турнирных игр')}, побед ${w.wins}` : 'турнирных игр нет, оценка по пабликам'}`}>
    <small>{w.ally ? 'с' : 'против'}</small><HeroIcon hero={name(w.id)} label />{pp(w.eff)}</span>)}</span>
}
