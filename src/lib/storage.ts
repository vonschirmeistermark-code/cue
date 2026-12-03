import { createStore, del, entries, get, set } from 'idb-keyval'
import type { LineProgress } from './engine'
import type { Script } from './types'

const scriptsDb = createStore('cue-scripts', 'scripts')
const progressDb = createStore('cue-progress', 'progress')
const metaDb = createStore('cue-meta', 'meta')
const filesDb = createStore('cue-files', 'files')

export type ProgressMap = Record<string, LineProgress>

export interface Stats {
  /** YYYY-MM-DD (local) -> lines practised that day */
  daily: Record<string, number>
}

export interface SceneRun {
  scriptId: string
  sceneId: string
  ms: number
  at: number
}

export const storage = {
  async loadScripts(): Promise<Script[]> {
    return (await entries<string, Script>(scriptsDb)).map(([, v]) => v)
  },
  saveScript: (s: Script) => set(s.id, s, scriptsDb),
  async deleteScript(id: string) {
    await del(id, scriptsDb)
    await del(id, progressDb)
    await del(id, filesDb)
  },
  /** The original PDF a script came from, so notes can be written back onto it. */
  saveSourceFile: (scriptId: string, bytes: Uint8Array) => set(scriptId, bytes, filesDb),
  loadSourceFile: (scriptId: string) => get<Uint8Array>(scriptId, filesDb),
  async loadProgress(): Promise<Record<string, ProgressMap>> {
    return Object.fromEntries(await entries<string, ProgressMap>(progressDb))
  },
  saveProgress: (scriptId: string, p: ProgressMap) => set(scriptId, p, progressDb),
  loadStats: async () => (await get<Stats>('stats', metaDb)) ?? { daily: {} },
  saveStats: (s: Stats) => set('stats', s, metaDb),
  loadRuns: async () => (await get<SceneRun[]>('runs', metaDb)) ?? [],
  saveRuns: (r: SceneRun[]) => set('runs', r, metaDb),
}
