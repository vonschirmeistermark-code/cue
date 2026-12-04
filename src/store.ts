import { create } from 'zustand'
import { reviewLine, type LineProgress } from './lib/engine'
import { parseScript } from './lib/parser'
import { SAMPLES } from './lib/samples'
import { storage, type ProgressMap, type SceneRun, type Stats } from './lib/storage'
import type { Rating, Script } from './lib/types'

export type Mode = 'cue' | 'letters' | 'type' | 'say' | 'run' | 'weak'

export interface PracticeSetup {
  characterIds: string[]
  fromScene: number
  toScene: number
  showDirections: boolean
  mode: Mode
}

export type Theme = 'dark' | 'light'

interface State {
  loaded: boolean
  storageOk: boolean
  scripts: Record<string, Script>
  progress: Record<string, ProgressMap>
  stats: Stats
  runs: SceneRun[]
  theme: Theme
  setups: Record<string, PracticeSetup>

  init(): Promise<void>
  importScript(title: string, text: string, source?: Script['source']): Script
  updateScript(id: string, fn: (s: Script) => Script): void
  deleteScript(id: string): void
  record(scriptId: string, lineId: string, rating: Rating, accuracy?: number): void
  saveSetup(scriptId: string, setup: PracticeSetup): void
  addRun(run: SceneRun): void
  toggleTheme(): void
}

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function streak(stats: Stats, now = new Date()): number {
  const d = new Date(now)
  if (!stats.daily[todayKey(d)]) d.setDate(d.getDate() - 1)
  let n = 0
  while (stats.daily[todayKey(d)]) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

const quiet = (p: Promise<unknown>) => void p.catch(() => {})

const ls = {
  get<T>(k: string, fallback: T): T {
    try {
      const v = localStorage.getItem(k)
      return v ? (JSON.parse(v) as T) : fallback
    } catch {
      return fallback
    }
  },
  set: (k: string, v: unknown) => {
    try {
      localStorage.setItem(k, JSON.stringify(v))
    } catch {
      /* storage blocked */
    }
  },
}

const newId = () => `scr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

export const useStore = create<State>((set, get) => ({
  loaded: false,
  storageOk: true,
  scripts: {},
  progress: {},
  stats: { daily: {} },
  runs: [],
  theme: ls.get<Theme>('cue.theme', 'dark'),
  setups: ls.get('cue.setups', {}),

  async init() {
    try {
      const [scripts, progress, stats, runs] = await Promise.all([
        storage.loadScripts(),
        storage.loadProgress(),
        storage.loadStats(),
        storage.loadRuns(),
      ])
      set({ loaded: true, scripts: Object.fromEntries(scripts.map((s) => [s.id, s])), progress, stats, runs })
    } catch (e) {
      // Storage blocked (e.g. a sandboxed preview): run in memory for this visit.
      console.warn('Cue: storage unavailable, nothing will be kept after this visit.', e)
      set({ loaded: true, storageOk: false })
    }
    if (import.meta.env.VITE_ARTIFACT === '1' && Object.keys(get().scripts).length === 0) {
      // A preview can ship its own scripts in seed.json: [{ title, text, character? }].
      let seed: { title: string; text: string; character?: string }[] = []
      try {
        const r = await fetch('./seed.json')
        if (r.ok) seed = await r.json()
      } catch {
        /* no seed */
      }
      for (const x of seed.length ? [...seed].reverse() : [...SAMPLES].reverse()) {
        const s = get().importScript(x.title, x.text, { kind: 'paste' })
        const who = 'character' in x ? s.characters.find((c) => c.name === x.character) : undefined
        if (who) get().saveSetup(s.id, { characterIds: [who.id], fromScene: 0, toScene: s.scenes.length - 1, showDirections: true, mode: 'cue' })
      }
    }
  },

  importScript(title, text, source) {
    const now = Date.now()
    const s: Script = { id: newId(), title: title.trim() || 'Untitled script', createdAt: now, updatedAt: now, source, ...parseScript(text) }
    set({ scripts: { ...get().scripts, [s.id]: s } })
    quiet(storage.saveScript(s))
    return s
  },

  updateScript(id, fn) {
    const cur = get().scripts[id]
    if (!cur) return
    const next = fn(cur)
    if (next === cur) return
    set({ scripts: { ...get().scripts, [id]: next } })
    quiet(storage.saveScript(next))
  },

  deleteScript(id) {
    const { [id]: _s, ...scripts } = get().scripts
    const { [id]: _p, ...progress } = get().progress
    void _s
    void _p
    const runs = get().runs.filter((r) => r.scriptId !== id)
    set({ scripts, progress, runs })
    quiet(storage.deleteScript(id))
    quiet(storage.saveRuns(runs))
  },

  record(scriptId, lineId, rating, accuracy) {
    const prog = get().progress[scriptId] ?? {}
    const next: LineProgress = reviewLine(lineId, prog[lineId], rating, Date.now(), accuracy)
    const p = { ...prog, [lineId]: next }
    const k = todayKey()
    const stats = { daily: { ...get().stats.daily, [k]: (get().stats.daily[k] ?? 0) + 1 } }
    set({ progress: { ...get().progress, [scriptId]: p }, stats })
    quiet(storage.saveProgress(scriptId, p))
    quiet(storage.saveStats(stats))
  },

  saveSetup(scriptId, setup) {
    const setups = { ...get().setups, [scriptId]: setup }
    set({ setups })
    ls.set('cue.setups', setups)
  },

  addRun(run) {
    const runs = [...get().runs, run].slice(-500)
    set({ runs })
    quiet(storage.saveRuns(runs))
  },

  toggleTheme() {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark'
    ls.set('cue.theme', theme)
    set({ theme })
  },
}))
