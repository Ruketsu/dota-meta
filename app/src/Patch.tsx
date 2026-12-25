import { type ReactNode, use, useState } from 'react'
import { type Note, type NoteGroup, core, date, patchFile } from './data'
import { AbilityIcon, Choice, HeroIcon, ItemIcon, Panel } from './ui'

/** Valve присылает заметки с HTML. Разбираем в текст, разметку в страницу не вставляем. */
function clean(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return { text: doc.body.textContent?.trim() ?? '', sub: !!doc.querySelector('.Subtitle'), fresh: !!doc.querySelector('.New') }
}
const Notes = ({ list }: { list: Note[] }) => <ul className="notes">{list.map((n, i) => {
  const t = clean(n.note)
  if (!t.text) return null
  return <li key={i} className={t.sub ? 'plain sub' : n.hide_dot ? 'plain' : ''} style={{ marginLeft: n.indent_level > 1 ? (n.indent_level - 1) * 18 : undefined }}>
    <span className={t.fresh ? 'new' : ''}>{t.text}</span>{n.info && <small>{clean(n.info).text}</small>}</li>
})}</ul>
const textOf = (...lists: (Note[] | undefined)[]) => lists.flatMap((l) => l ?? []).map((n) => n.note).join(' ').toLowerCase()

/** У Valve медведь Lone Druid идёт отдельным героем, в списке героев OpenDota его нет. */
const BEAR = 1961, LONE_DRUID = 80

export function PatchPage() {
  const c = use(core()), f = use(patchFile())
  const [version, setVersion] = useState(f.patches[0]!.name)
  const [tab, setTab] = useState<'heroes' | 'items' | 'neutral' | 'general'>('heroes')
  const [q, setQ] = useState('')
  const patch = f.patches.find((p) => p.name === version)!
  const n = patch.notes, s = q.trim().toLowerCase()
  const hit = (name: string, body: string) => !s || name.toLowerCase().includes(s) || body.includes(s)
  const block = (key: string | number, title: ReactNode, body: ReactNode) => <div className="change" key={key}><h3 style={{ marginTop: 0 }}>{title}</h3>{body}</div>

  const itemName = (g: NoteGroup) => g.title ?? f.items[g.ability_id] ?? 'Предмет'
  const itemBlocks = (list: NoteGroup[] = []) => list.filter((g) => g.ability_notes?.length && hit(itemName(g), textOf(g.ability_notes)))
    .map((g, i) => block(i, <>{g.ability_id > 0 && <ItemIcon core={c} id={g.ability_id} />}{itemName(g)}</>, <Notes list={g.ability_notes!} />))
  const blocks: Record<typeof tab, ReactNode[]> = {
    heroes: (n.heroes ?? []).map((h) => {
      const hero = c.heroes.get(h.hero_id === BEAR ? LONE_DRUID : h.hero_id)
      return { ...h, hero, name: h.hero_id === BEAR ? 'Lone Druid, медведь' : hero?.name ?? 'Прочее' }
    }).sort((a, b) => a.name.localeCompare(b.name))
      .filter((h) => hit(h.name, textOf(h.hero_notes, h.talent_notes, ...(h.abilities ?? []).map((a) => a.ability_notes))))
      .map((h) => block(h.hero_id, <a className="cell" href={`#/heroes/${h.hero?.id ?? ''}`}><HeroIcon hero={h.hero} />{h.name}</a>, <>
        {h.hero_notes && <Notes list={h.hero_notes} />}
        {h.abilities?.map((a, i) => <div key={i}><h3>{c.abilities[a.ability_id] && <AbilityIcon core={c} id={a.ability_id} />}{f.abilities[a.ability_id] ?? a.title ?? 'Способность'}</h3><Notes list={a.ability_notes ?? []} /></div>)}
        {h.talent_notes && <><h3>Таланты</h3><Notes list={h.talent_notes} /></>}
      </>)),
    items: itemBlocks(n.items),
    neutral: [...itemBlocks(n.neutral_items), ...(n.neutral_creeps ?? []).filter((x) => hit(x.localized_name, textOf(x.neutral_creep_notes, ...(x.abilities ?? []).map((a) => a.ability_notes))))
      .map((x, i) => block('c' + i, x.localized_name, <>{x.neutral_creep_notes && <Notes list={x.neutral_creep_notes} />}
        {x.abilities?.map((a, j) => <div key={j}><h3>{f.abilities[a.ability_id] ?? 'Способность'}</h3><Notes list={a.ability_notes ?? []} /></div>)}</>))],
    general: (n.general_notes ?? []).filter((g) => hit(clean(g.title ?? '').text, textOf(g.generic))).map((g, i) => block(i, clean(g.title ?? '').text || 'Общее', <Notes list={g.generic} />)),
  }
  const title = { heroes: 'Герои', items: 'Предметы', neutral: 'Нейтральные предметы и крипы', general: 'Общие изменения' }
  return <main>
    <div className="row between">
      <h1>Патч {patch.name}</h1>
      <Choice label="Версия" value={version} onChange={setVersion} options={f.patches.map((p) => [p.name, `${p.name}, ${date(p.start)}`])} />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по изменениям" aria-label="Поиск по изменениям" />
    </div>
    <Choice label="Раздел" value={tab} onChange={setTab} options={(Object.keys(title) as (typeof tab)[]).map((k) => [k, `${title[k]} ${blocks[k].length}`])} />
    <Panel title={title[tab]}>{blocks[tab].length ? blocks[tab] : <p className="empty">{s ? 'По запросу ничего не нашлось' : 'В этом разделе изменений нет'}</p>}</Panel>
  </main>
}
