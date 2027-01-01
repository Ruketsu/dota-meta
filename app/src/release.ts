import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { useSyncExternalStore } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import pkg from '../package.json'

interface Asset { name: string; browser_download_url: string; digest?: string | null }
export interface Release { version: string; notes: string; page: string; file: { url: string; sha256: string } | null }

/** Мостик из MainActivity.kt: на Android установку запускает система. */
interface AndroidUpdate { install(url: string, sha256: string): void }
declare global { interface Window { AndroidUpdate?: AndroidUpdate; onAndroidUpdate?: (state: string, value: string) => void } }

export const appVersion = () => (isTauri() ? getVersion() : Promise.resolve(pkg.version))
const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

let found: Release | null = null
const listeners = new Set<() => void>()
/** Найденная новая версия. Из-за неё на значке настроек появляется точка. */
export const useRelease = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => found)
/** Тихая проверка при запуске и раз в шесть часов. Ничего не скачивает. */
export function watchRelease() {
  const check = () => appVersion().then(findRelease).catch((e) => console.warn('Новая версия не проверена', e))
  void check()
  const timer = setInterval(check, 6 * 3_600_000)
  return () => clearInterval(timer)
}

/** Последний релиз на GitHub, если он новее установленной версии. */
export async function findRelease(current: string): Promise<Release | null> {
  const r = await fetch('https://api.github.com/repos/Ruketsu/dota-meta/releases/latest', { cache: 'no-cache', signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub просит подождать, попробуйте через час' : `GitHub ответил ${r.status}`)
  const d = (await r.json()) as { tag_name: string; body: string | null; html_url: string; assets: Asset[] }
  const version = d.tag_name.replace(/^v/, '')
  if (!newer(version, current)) return keep(null)
  const asset = d.assets.find((a) => a.name.endsWith(window.AndroidUpdate ? '-android-arm64.apk' : '-windows-x64-setup.exe'))
  const sha256 = asset?.digest?.replace(/^sha256:/, '') ?? ''
  return keep({ version, notes: d.body ?? '', page: d.html_url, file: asset && sha256 ? { url: asset.browser_download_url, sha256 } : null })
}
function keep(r: Release | null) { found = r; listeners.forEach((f) => f()); return r }

/** Скачивает сборку, сверяет контрольную сумму и запускает установку. */
export function installRelease(file: { url: string; sha256: string }, progress: (percent: number) => void): Promise<void> {
  const android = window.AndroidUpdate
  if (!android) {
    const channel = new Channel<number>()
    channel.onmessage = progress
    return invoke('install_update', { url: file.url, sha256: file.sha256, progress: channel })
  }
  return new Promise((resolve, reject) => {
    window.onAndroidUpdate = (state, value) => {
      if (state === 'progress') progress(Number(value))
      else if (state === 'done') resolve()
      else reject(new Error(value))
    }
    android.install(file.url, file.sha256)
  })
}
