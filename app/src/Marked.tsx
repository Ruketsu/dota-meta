import { isTauri } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import { useState } from 'react'
import { date, plural } from './data'
import { type Mark, mergeMarks, parseMarks, removeMark, restoreMark, setNote, useMarks } from './marks'
import { Panel } from './ui'

const filters = [{ name: 'Отметки', extensions: ['json'] }]
export function MarkedPage() {
  const marks = useMarks()
  const [q, setQ] = useState('')
  const [message, setMessage] = useState('')
  const [removed, setRemoved] = useState<Mark | null>(null)
  const s = q.trim().toLowerCase()
  const list = marks.filter((m) => `${m.title} ${m.league} ${m.note}`.toLowerCase().includes(s))
  const run = (f: () => Promise<string | null>) => async () => {
    try { const text = await f(); if (text) setMessage(text) } catch (e) { setMessage('Не получилось: ' + (e instanceof Error ? e.message : String(e))) }
  }
  const toFile = run(async () => {
    const path = await save({ defaultPath: 'dota-meta-otmetki.json', filters })
    if (!path) return null
    await writeTextFile(path, JSON.stringify(marks, null, 1))
    return `Сохранено: ${plural(marks.length, 'отметка', 'отметки', 'отметок')}`
  })
  const fromFile = run(async () => {
    const path = await open({ multiple: false, filters })
    if (!path) return null
    const got = parseMarks(await readTextFile(path))
    mergeMarks(got)
    return `Загружено из файла: ${plural(got.length, 'отметка', 'отметки', 'отметок')}`
  })
  return <main>
    <div className="row between">
      <h1>Отмечено</h1>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по командам и заметкам" aria-label="Поиск по командам и заметкам" style={{ flex: '1 1 240px', maxWidth: 360 }} />
      {isTauri() && <div className="choice"><button type="button" onClick={toFile} disabled={!marks.length}>Сохранить в файл</button><button type="button" onClick={fromFile}>Загрузить из файла</button></div>}
    </div>
    {message && <div role="status" className="mut">{message}</div>}
    {removed && <div role="status" className="row"><span className="mut">Отметка убрана: {removed.title}</span><button type="button" className="btn" onClick={() => { restoreMark(removed); setRemoved(null) }}>Вернуть</button></div>}
    <Panel title={plural(marks.length, 'матч', 'матча', 'матчей')} note="Отметки и заметки хранятся только на этом устройстве">
      {list.map((m) => <div className="mark" key={m.key}>
        <div className="row between"><div><a href={`#/match/${m.match}`}><strong>{m.title}</strong></a><div className="mut">{m.league}, {date(m.start, true)}</div></div>
          <button type="button" className="btn" onClick={() => { removeMark(m.key); setRemoved(m) }}>Убрать</button></div>
        <textarea rows={2} value={m.note} onChange={(e) => setNote(m.key, e.target.value)} placeholder="Что здесь интересного" aria-label={`Заметка: ${m.title}`} />
      </div>)}
      {!list.length && <p className="empty">{marks.length ? 'По запросу ничего не нашлось' : 'Пока пусто. Нажмите звёздочку у серии в «Турнирах» или на странице карты.'}</p>}
    </Panel>
  </main>
}
