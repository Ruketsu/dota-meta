import { DraftPage } from './DraftPage'
import { OpponentPage } from './Opponent'
import { PoolPage } from './Pool'
import { go } from './router'
import { Choice } from './ui'

const TABS: [string, string][] = [['opponent', 'Соперник'], ['draft', 'Драфт'], ['pool', 'Наш пул']]
export function PrepPage({ tab, id: raw }: { tab: string | undefined; id: string | undefined }) {
  const id = raw && decodeURIComponent(raw)
  const now = TABS.some(([t]) => t === tab) ? tab! : 'opponent'
  const tabs = <Choice label="Раздел подготовки" value={now} onChange={(t) => go(`/prep/${t}`)} options={TABS} />
  return now === 'draft' ? <DraftPage team={id} tabs={tabs} /> : now === 'pool' ? <PoolPage tabs={tabs} /> : <OpponentPage id={id} tabs={tabs} />
}
