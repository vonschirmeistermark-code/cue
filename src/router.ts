import { useSyncExternalStore } from 'react'

// Hash routes work from file:// (Tauri) and any static host.
// Inside a Claude artifact the hash can't carry paths, so routes live in memory there.
const MEMORY = import.meta.env.VITE_ARTIFACT === '1'
let memPath = '/'
const memSubs = new Set<() => void>()

const subscribe = (cb: () => void) => {
  if (MEMORY) {
    memSubs.add(cb)
    return () => memSubs.delete(cb)
  }
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const read = () => (MEMORY ? memPath : window.location.hash.replace(/^#/, '') || '/')

export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribe, read)
  return path.split('?')[0].split('/').filter(Boolean)
}

export const go = (path: string) => {
  if (MEMORY) {
    memPath = path
    window.scrollTo(0, 0)
    memSubs.forEach((cb) => cb())
  } else window.location.hash = path
}
