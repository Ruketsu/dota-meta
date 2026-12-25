import { type ReactNode, use, useState } from 'react'
import { type Core, POS, core, immortal, pct } from './data'
import { pool, setMember } from './store'
import { HeroIcon, HeroPicker, Panel } from './ui'

/** Герой считается сильным от 52% и не редким: ниже 0,5% матчей позиции винрейт прыгает случайно. */
const STRONG = 0.52, WEAK = 0.48
export function PoolPage({ tabs }: { tabs: ReactNode }) {
  const c = use(core()), im = use(immortal()), members = pool.use()
  const stat = (hero: number, pos: number) => { const r = im?.heroes.find((x) => x[0] === hero && x[1] === pos); return r && im && r[2] >= im.matches * 0.0005 ? { wr: r[3] / r[2], pick: r[2] / im.matches } : null }
  return <main>
    <div className="row between"><h1>Наш пул</h1>{tabs}</div>
    <div className="mut">Винрейт Immortal на позиции за {im?.days ?? 0} дн. Пул хранится на этом устройстве, помощник по драфту берёт героев отсюда.</div>
    <div className="cols">{members.map((m, i) => <MemberCard key={i} c={c} pos={i + 1} name={m.name} heroes={m.heroes} stat={stat}
      missing={(im?.heroes ?? []).filter((r) => r[1] === i + 1 && r[2] >= im!.matches * 0.01 && r[3] / r[2] >= STRONG && !m.heroes.includes(r[0])).sort((a, b) => b[3] / b[2] - a[3] / a[2]).slice(0, 5).map((r) => r[0])} />)}</div>
  </main>
}

function MemberCard({ c, pos, name, heroes, stat, missing }: { c: Core; pos: number; name: string; heroes: number[]; stat: (h: number, p: number) => { wr: number; pick: number } | null; missing: number[] }) {
  const [adding, setAdding] = useState(false)
  const list = heroes.map((id) => ({ id, s: stat(id, pos) })).sort((a, b) => (b.s?.wr ?? 0) - (a.s?.wr ?? 0))
  const strong = list.filter((x) => x.s && x.s.wr >= STRONG).length
  const verdict = !heroes.length ? 'Добавьте героев' : strong >= 2 ? `Сильных сейчас: ${strong}` : strong ? 'Сильный сейчас только один' : 'Сильных сейчас нет'
  return <Panel title={POS[pos]!} side={<span className={heroes.length && !strong ? 'warn' : 'mut'}>{verdict}</span>}>
    <div className="settings">
      <input value={name} onChange={(e) => setMember(pos - 1, { name: e.target.value })} placeholder="Ник игрока" aria-label={`Ник игрока, ${POS[pos]}`} maxLength={40} />
      {list.length > 0 && <ul className="links">{list.map(({ id, s }) => <li key={id}><a href={`#/heroes/${id}`}><span className="cell"><HeroIcon hero={c.heroes.get(id)} />{c.heroes.get(id)?.name}</span></a>
        <span className={s && s.wr >= STRONG ? 'live' : s && s.wr < WEAK ? 'warn' : ''}>{s ? pct(s.wr) : 'мало матчей'}</span>
        <button type="button" className="x" aria-label={`Убрать ${c.heroes.get(id)?.name}`} title="Убрать" onClick={() => setMember(pos - 1, { heroes: heroes.filter((h) => h !== id) })}>×</button></li>)}</ul>}
      <div><button type="button" className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Готово' : 'Добавить героев'}</button></div>
      {adding && <HeroPicker c={c} used={heroes} onPick={(id) => setMember(pos - 1, { heroes: heroes.includes(id) ? heroes.filter((h) => h !== id) : [...heroes, id] })} />}
      {missing.length > 0 && <div><div className="mut" style={{ marginBottom: 6 }}>Сильные на позиции, которых нет в пуле</div>
        <div className="seq">{missing.map((id) => <span key={id}><a href={`#/heroes/${id}`}><HeroIcon hero={c.heroes.get(id)} label /></a>{pct(stat(id, pos)?.wr ?? NaN)}</span>)}</div></div>}
    </div>
  </Panel>
}
