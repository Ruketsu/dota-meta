import { use, useEffect, useRef, useState } from 'react'
import { type Core, POS, core, plural, proMatches } from './data'
import { findAll } from './find'
import { favorites } from './store'
import { allTeams, teamHref } from './teams'
import { HeroIcon, Panel } from './ui'

export function SearchPage() {
  const c = use(core()), matches = use(proMatches()), fav = favorites.use()
  const [q, setQ] = useState('')
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  const f = q.trim() ? findAll(c, matches, q) : null
  const rows: [string, { href: string; key: string; body: React.ReactNode; more?: string }[]][] = f ? [
    ['Герои', f.heroes.map((h) => ({ key: 'h' + h.id, href: `#/heroes/${h.id}`, body: <HeroRow c={c} id={h.id} /> }))],
    ['Команды', f.teams.map((t) => ({ key: 't' + t.key, href: teamHref(t.key), body: t.name, more: plural(t.games.length, 'карта', 'карты', 'карт') }))],
    ['Игроки', f.people.map((p) => ({ key: `p${p.id}-${p.team.key}`, href: teamHref(p.team.key), body: p.name, more: `${p.team.name}${p.pos ? `, ${POS[p.pos]!.toLowerCase()}` : ''}` }))],
    ['Турниры', f.leagues.map((l) => ({ key: 'l' + l.id, href: `#/tournaments/${l.id}`, body: l.name, more: `тир ${l.tier}` }))],
  ] : [
    ['Избранные герои', fav.heroes.filter((id) => c.heroes.has(id)).map((id) => ({ key: 'h' + id, href: `#/heroes/${id}`, body: <HeroRow c={c} id={id} /> }))],
    ['Избранные команды', fav.teams.flatMap((k) => allTeams(matches).get(k) ?? []).map((t) => ({ key: 't' + t.key, href: teamHref(t.key), body: t.name }))],
  ]
  const shown = rows.filter((r) => r[1].length), first = shown[0]?.[1][0]
  return <main>
    <h1>Поиск</h1>
    <form onSubmit={(e) => { e.preventDefault(); if (f && first) location.hash = first.href }}>
      <input ref={box} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Герой, команда, игрок или турнир" aria-label="Герой, команда, игрок или турнир" style={{ width: '100%', maxWidth: 520 }} />
    </form>
    {shown.length ? <div className="cols">{shown.map(([title, list]) => <Panel key={title} title={title}><ul className="links">{list.map((x) => <li key={x.key}><a href={x.href}><span className="cell">{x.body}</span>{x.more && <span className="mut">{x.more}</span>}</a></li>)}</ul></Panel>)}</div>
      : <p className="mut">{f ? 'Ничего не нашлось. Команды и игроки есть только из собранных турниров.' : 'Начните вводить название. Можно в русской раскладке: «фчу» найдёт Axe.'}</p>}
  </main>
}
const HeroRow = ({ c, id }: { c: Core; id: number }) => <><HeroIcon hero={c.heroes.get(id)} />{c.heroes.get(id)?.name}</>
