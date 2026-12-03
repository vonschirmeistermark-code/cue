import { useSyncExternalStore } from 'react'

// Hash routes work from file:// (Tauri) and any static host.
const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const read = () => window.location.hash.replace(/^#/, '') || '/'

export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribe, read)
  return path.split('?')[0].split('/').filter(Boolean)
}

export const go = (path: string) => {
  window.location.hash = path
}
