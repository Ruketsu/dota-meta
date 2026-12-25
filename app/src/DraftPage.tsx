import { type ReactNode, use, useEffect, useState } from 'react'
import { POS, core, immortal, proMatches, pubs } from './data'
import { type Score, scorer } from './draft'
import { matcher } from './find'
import { type Draft, EMPTY_DRAFT, draftStore, pool } from './store'
import { allTeams, heroStats } from './teams'
import { type Col, HeroIcon, HeroPicker, Panel, Table } from './ui'

type Target = 'enemy' | 'ban' | 1 | 2 | 3 | 4 | 5
const pp = (x: number) => `${x > 0.0005 ? '+' : ''}${(100 * x).toFixed(1).replace('.', ',')}`
type Scorer = ReturnType<typeof scorer>
let made: { key: unknown; f: Scorer } | null = null

export function DraftPage({ team: linked, tabs }: { team: string | undefined; tabs: ReactNode }) {
  const c = use(core()), pub = use(pubs()), im = use(immortal()), matches = use(proMatches())
  const d = draftStore.use(), members = pool.use()
  const [target, setTarget] = useState<Target>(1)
  const [mine, setMine] = useState(false)
  const [q, setQ] = useState('')
  const [past, setPast] = useState<{ d: Draft; target: Target }[]>([])
  if (made?.key !== pub) made = { key: pub, f: scorer(pub, im) }
  const score = made.f
  // Пришли со страницы соперника: подставляем его один раз.
  useEffect(() => { if (linked && draftStore.get().team !== linked) draftStore.set({ ...draftStore.get(), team: linked }) }, [linked])

  const teams = [...allTeams(matches).values()].sort((a, b) => a.name.localeCompare(b.name))
  const rival = allTeams(matches).get(d.team)
  const theirs = new Map(heroStats((rival?.games ?? []).flatMap((g) => g.players.map((p) => ({ hero: p.hero, won: g.won })))).map((h) => [h.id, h.n]))
  const ours = d.ours.filter(Boolean), used = [...ours, ...d.enemy, ...d.bans]
  const forUs = typeof target === 'number'
  const own = forUs ? members[target - 1]!.heroes : []
  const onlyOwn = mine && own.length > 0
  const full = target === 'enemy' && d.enemy.length >= 5

  const save = (next: Draft, to?: Target) => { setPast((p) => [...p.slice(-30), { d, target }]); draftStore.set(next); setQ(''); if (to) setTarget(to) }
  const undo = () => { const last = past.at(-1); if (last) { draftStore.set({ ...last.d, team: d.team }); setTarget(last.target); setPast(past.slice(0, -1)) } }
  const put = (id: number) => {
    if (used.includes(id) || full) return
    if (forUs) {
      const next = d.ours.map((h, i) => (i === target - 1 ? id : h)), free = next.findIndex((h) => !h)
      save({ ...d, ours: next }, free >= 0 ? ((free + 1) as Target) : target)
    } else if (target === 'enemy') save({ ...d, enemy: [...d.enemy, id] })
    else save({ ...d, bans: [...d.bans, id] })
  }
  // Освободившееся место сразу выбрано: обычно героя убирают, чтобы поставить другого.
  const drop = (id: number, to: Target) => save({ ...d, ours: d.ours.map((h) => (h === id ? 0 : h)), enemy: d.enemy.filter((h) => h !== id), bans: d.bans.filter((h) => h !== id) }, to)

  // Для пика соперника и бана смотрим его глазами: что усилит его и ударит по нам.
  const least = (im?.matches ?? 0) * (forUs ? 0.002 : 0.005)
  const find = matcher(q), searching = q.trim() !== ''
  const rows = [...c.heroes.values()].filter((h) => !used.includes(h.id) && find.hit(h.name)).map((h) => ({ h, s: forUs ? score(h.id, target, d.ours.filter((x, i) => x && i !== target - 1), d.enemy) : score(h.id, 0, d.enemy, ours) }))
    .filter((r) => searching || (onlyOwn ? own.includes(r.h.id) : r.s.games >= least || own.includes(r.h.id) || (!forUs && (theirs.get(r.h.id) ?? 0) > 1)))
  type R = (typeof rows)[number]
  const part = (title: string, hint: string, f: (s: Score) => number, wide = false): Col<R> => ({ title, hint, wide, cell: (r) => pp(f(r.s)), sort: (r) => f(r.s) })
  const cols: Col<R>[] = [
    { title: 'Герой', left: true, cell: (r) => <button type="button" className="pickbtn" onClick={() => put(r.h.id)}><HeroIcon hero={r.h} /><span>{r.h.name}{own.includes(r.h.id) && <small> в пуле</small>}</span></button> },
    { title: 'Оценка', hint: 'Сумма трёх частей', cell: (r) => <strong>{pp(r.s.total)}</strong>, sort: (r) => r.s.total },
    part('Герой', 'Винрейт героя сверх 50%', (s) => s.base), part(forUs ? 'Со своими' : 'С ними', 'Связки с уже взятыми', (s) => s.ally), part(forUs ? 'Против них' : 'Против нас', 'Контрпики', (s) => s.enemy),
    ...(rival ? [{ title: 'Берёт соперник', hint: 'Сколько раз команда играла на этом герое', cell: (r: R) => theirs.get(r.h.id) ?? '–', sort: (r: R) => theirs.get(r.h.id) ?? 0 }] : []),
  ]
  const slot = (id: number, label: string, on: boolean, to: Target, key: string) => <div key={key} className={on ? 'slot on' : 'slot'}>
    <button type="button" aria-pressed={on} onClick={() => setTarget(to)}>{id ? <HeroIcon hero={c.heroes.get(id)} label /> : <span className="hero noimg">+</span>}<span>{label}</span></button>
    {id > 0 && <button type="button" className="x" aria-label={`Убрать ${c.heroes.get(id)?.name}`} title="Убрать" onClick={() => drop(id, to)}>×</button>}</div>

  const what = forUs ? `Наш пик: ${POS[target]!.toLowerCase()}` : target === 'enemy' ? 'Пик соперника' : 'Бан'
  const enemyNext = Math.min(d.enemy.length, 4)
  return <main>
    <div className="row between"><div className="row lead keep"><h1>Драфт</h1>
      <div className="cell"><button type="button" className="btn" disabled={!past.length} onClick={undo}>Отменить</button><button type="button" className="btn" disabled={!used.length} onClick={() => save({ ...EMPTY_DRAFT, team: d.team }, 1)}>Очистить</button></div></div>{tabs}</div>
    <div className="cols">
      <Panel title="Мы"><div className="slots">{d.ours.map((id, i) => slot(id, POS[i + 1]!, target === i + 1, (i + 1) as Target, 'o' + i))}</div></Panel>
      <Panel title="Соперник" side={<select value={rival ? d.team : ''} onChange={(e) => draftStore.set({ ...d, team: e.target.value })} aria-label="Команда соперника"><option value="">Команда не выбрана</option>{teams.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</select>}>
        <div className="slots">{Array.from({ length: 5 }, (_, i) => slot(d.enemy[i] ?? 0, `Пик ${i + 1}`, target === 'enemy' && i === enemyNext, 'enemy', 'e' + i))}</div></Panel>
    </div>
    <div className={target === 'ban' ? 'bans on' : 'bans'}><button type="button" className="btn" aria-pressed={target === 'ban'} onClick={() => setTarget('ban')}>+ Бан</button>
      {d.bans.length ? d.bans.map((id) => <button key={id} type="button" className="ban" title={`Убрать бан: ${c.heroes.get(id)?.name}`} aria-label={`Убрать бан: ${c.heroes.get(id)?.name}`} onClick={() => drop(id, 'ban')}><HeroIcon hero={c.heroes.get(id)} label /></button>) : <span className="mut">Банов пока нет</span>}</div>
    <div className="cols">
      <Panel title={what} note={forUs ? 'Прибавка к винрейту в процентных пунктах, по пабликам высокого рейтинга. Исход про-игр оценка почти не предсказывает: при проверке на 544 картах сторона с лучшей оценкой выиграла 54%' : 'Что сильнее всего усилит соперника против нас'}
        side={forUs && own.length > 0 ? <label className="cell"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} style={{ minHeight: 0 }} />Только наш пул</label> : undefined}>
        {full ? <p className="empty">У соперника уже пять героев. Уберите лишнего, чтобы поменять.</p> : <>
          <form className="find" onSubmit={(e) => { e.preventDefault(); const first = [...rows].sort((x, y) => find.rank(x.h.name) - find.rank(y.h.name))[0]; if (searching && first) put(first.h.id) }}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти героя, Enter — поставить" aria-label="Найти героя" /></form>
          <Table key={`${target}-${rival?.key ?? ''}`} cols={cols} rows={rows} rowKey={(r) => r.h.id} sort={1} limit={15} empty={searching ? 'Свободного героя с таким именем нет' : onlyOwn ? 'Все герои пула уже заняты' : 'Нет данных'} /></>}
      </Panel>
      <div className="desk"><Panel title="Все герои"><div className="settings"><HeroPicker c={c} used={used} onPick={put} lock search={q} /></div></Panel></div>
    </div>
  </main>
}
