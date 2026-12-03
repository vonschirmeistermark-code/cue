import { lastRating, type LineProgress } from './engine'
import type { Line, Script } from './types'

export interface PracticeItem {
  line: Line
  /** The line before mine (the cue). Undefined when my line opens the scene. */
  cue?: Line
  /** Stage directions between the cue and my line. */
  directions: Line[]
  sceneIndex: number
}

export function sceneRange(script: Script, from: number, to: number): Set<string> {
  const a = Math.max(0, Math.min(from, to))
  const b = Math.min(script.scenes.length - 1, Math.max(from, to))
  return new Set(script.scenes.slice(a, b + 1).map((s) => s.id))
}

export function buildItems(script: Script, characterIds: string[], from: number, to: number): PracticeItem[] {
  const mine = new Set(characterIds)
  const scenes = sceneRange(script, from, to)
  const sceneIdx = new Map(script.scenes.map((s, i) => [s.id, i]))
  const items: PracticeItem[] = []
  let cue: Line | undefined
  let dirs: Line[] = []
  let scene = ''
  for (const l of script.lines) {
    if (l.sceneId !== scene) {
      scene = l.sceneId
      cue = undefined
      dirs = []
    }
    if (!scenes.has(l.sceneId)) continue
    if (l.kind === 'direction') {
      dirs.push(l)
      continue
    }
    if (l.characterId && mine.has(l.characterId)) {
      items.push({ line: l, cue, directions: dirs, sceneIndex: sceneIdx.get(l.sceneId) ?? 0 })
    }
    cue = l
    dirs = []
  }
  return items
}

/** Lines last marked shaky or missed, most overdue first. */
export function weakItems(items: PracticeItem[], progress: Record<string, LineProgress>): PracticeItem[] {
  return items
    .filter((it) => {
      const r = lastRating(progress[it.line.id])
      return r === 'shaky' || r === 'missed'
    })
    .sort((a, b) => (progress[a.line.id]?.due ?? 0) - (progress[b.line.id]?.due ?? 0))
}

export function wordCount(text: string): number {
  return (text.match(/[A-Za-zÀ-ÿ0-9']+/g) ?? []).length
}

/** The end of a long cue: actors learn the last words. */
export function cueTail(text: string, words = 24): { tail: string; cut: boolean } {
  const parts = text.split(/(\s+)/)
  const wordsOnly = parts.filter((p) => p.trim())
  if (wordsOnly.length <= words) return { tail: text, cut: false }
  let seen = 0
  let i = parts.length
  while (i > 0 && seen < words) {
    i--
    if (parts[i].trim()) seen++
  }
  return { tail: parts.slice(i).join('').trimStart(), cut: true }
}
