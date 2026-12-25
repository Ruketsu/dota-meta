import { useState } from 'react'
import { date, plural } from './data'
import { type Mark, removeMark, restoreMark, setNote, useMarks } from './marks'
import { Panel } from './ui'

export function MarkedPage() {
  const marks = useMarks()
  const [q, setQ] = useState('')
  const [removed, setRemoved] = useState<Mark | null>(null)
  const s = q.trim().toLowerCase()
  const list = marks.filter((m) => `${m.title} ${m.league} ${m.note}`.toLowerCase().includes(s))
  return <main>
    <div className="row between">
      <h1>Отмечено</h1>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по командам и заметкам" aria-label="Поиск по командам и заметкам" style={{ flex: '1 1 240px', maxWidth: 360 }} />
    </div>
    {removed && <div role="status" className="row"><span className="mut">Отметка убрана: {removed.title}</span><button type="button" className="btn" onClick={() => { restoreMark(removed); setRemoved(null) }}>Вернуть</button></div>}
    <Panel title={plural(marks.length, 'матч', 'матча', 'матчей')} note="Хранятся только на этом устройстве. Сохранить их в файл можно в «Настройках»">
      {list.map((m) => <div className="mark" key={m.key}>
        <div className="row between"><div><a href={`#/match/${m.match}`}><strong>{m.title}</strong></a><div className="mut">{m.league}, {date(m.start, true)}</div></div>
          <button type="button" className="btn" onClick={() => { removeMark(m.key); setRemoved(m) }}>Убрать</button></div>
        <textarea rows={2} value={m.note} onChange={(e) => setNote(m.key, e.target.value)} placeholder="Что здесь интересного" aria-label={`Заметка: ${m.title}`} />
      </div>)}
      {!list.length && <p className="empty">{marks.length ? 'По запросу ничего не нашлось' : 'Пока пусто. Нажмите звёздочку у серии в «Турнирах» или на странице карты.'}</p>}
    </Panel>
  </main>
}
