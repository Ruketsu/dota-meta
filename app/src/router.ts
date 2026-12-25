import { useSyncExternalStore } from 'react'

const subscribe = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }
/** Путь после #/ по частям: #/heroes/102 -> ['heroes', '102'] */
export const useRoute = () => useSyncExternalStore(subscribe, () => location.hash).replace(/^#\/?/, '').split('/').filter(Boolean)
export const go = (path: string) => { location.hash = path }
