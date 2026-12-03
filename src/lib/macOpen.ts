// In the Mac app, PDFs opened from Finder ("Open With > Cue") arrive here.
import { isTauri } from '@tauri-apps/api/core'
import { useStore } from '../store'
import { go } from '../router'

async function openOne(path: string) {
  const st = useStore.getState()
  const existing = Object.values(st.scripts).find((s) => s.source?.path === path)
  if (existing) return go(`/script/${existing.id}/practise`)
  const { attachPdf, openPath } = await import('./files')
  const f = await openPath(path)
  const s = st.importScript(f.name.replace(/\.[^.]+$/, ''), f.text, { kind: f.kind, name: f.name, path })
  if (f.bytes) {
    const withNotes = await attachPdf(s, f.bytes)
    if (withNotes !== s) useStore.getState().updateScript(s.id, () => withNotes)
  }
  go(`/script/${s.id}/review`)
}

export async function listenForOpenedFiles(): Promise<() => void> {
  if (!isTauri()) return () => {}
  const { invoke } = await import('@tauri-apps/api/core')
  const { listen } = await import('@tauri-apps/api/event')
  const handle = (paths: string[]) => {
    for (const p of paths) void openOne(p).catch((e) => console.error('Could not open', p, e))
  }
  const un = await listen<string[]>('open-files', (e) => handle(e.payload))
  handle(await invoke<string[]>('take_opened_files'))
  return un
}
