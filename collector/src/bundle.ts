import { dataPath, readJson, writeJson } from './io.ts'

/** Меняется, только когда старое приложение не сможет прочитать новые данные. */
export const SCHEMA = 1

/** Один файл на все данные: приложение скачивает его целиком, поэтому части разных сборов не смешиваются. */
export async function writeBundle(index: { leagues: { id: number; matches: number }[]; immortal: unknown }) {
  const heroes = (await readJson<{ id: number }[]>(dataPath('heroes.json')))!
  const paths = ['heroes.json', 'items.json', 'abilities.json', 'pubs.json', 'patch.json', 'schedule.json', 'games.json', 'trend.json',
    ...(index.immortal ? ['immortal.json'] : []),
    ...index.leagues.filter((l) => l.matches).map((l) => `pro/${l.id}.json`), ...heroes.map((h) => `heroes/${h.id}.json`)]
  const files: Record<string, unknown> = { 'index.json': index }
  for (const p of paths) {
    const value = await readJson(dataPath(p))
    if (value) files[p] = value
  }
  await writeJson(dataPath('app/bundle.json'), files)
  await writeJson(dataPath('app/index.json'), index)
}
