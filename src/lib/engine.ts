// Adapter between the UI and the engine modules (src/engines, built in parallel).
// Until those land, small fallbacks live here; swap the imports when they do.
import type { Rating } from './types'

export type HintLevel = 0 | 1 | 2 | 3 // hidden, first letters, first few words, full

const WORD = /[A-Za-zÀ-ÿ0-9]+(?:['’][A-Za-zÀ-ÿ]+)*/g

export function firstLetters(text: string): string {
  return text.replace(WORD, (w) => w[0])
}

/** Level 2: the first few words, the rest as first letters. */
export function hintAt(text: string, level: HintLevel): string {
  if (level === 0) return ''
  if (level === 3) return text
  if (level === 1) return firstLetters(text)
  const total = (text.match(WORD) ?? []).length
  const keep = Math.min(6, Math.max(2, Math.ceil(total / 4)))
  let n = 0
  return text.replace(WORD, (w) => (++n <= keep ? w : w[0]))
}

export interface LineProgress {
  lineId: string
  history: { rating: Rating; at: number }[]
  ease: number
  intervalDays: number
  due: number
  lastPractised: number
}

const DAY = 86_400_000

/** Simple spaced repetition: misses come back now, shaky soon, solid lines spread out. */
export function reviewLine(lineId: string, prev: LineProgress | undefined, rating: Rating, now = Date.now()): LineProgress {
  const p: LineProgress = prev ?? { lineId, history: [], ease: 2.3, intervalDays: 0, due: now, lastPractised: now }
  let { ease, intervalDays } = p
  if (rating === 'missed') {
    ease = Math.max(1.3, ease - 0.3)
    intervalDays = 0
  } else if (rating === 'shaky') {
    ease = Math.max(1.3, ease - 0.15)
    intervalDays = Math.max(0.25, intervalDays * 0.5)
  } else {
    intervalDays = intervalDays < 1 ? 1 : intervalDays * ease
  }
  return {
    lineId,
    history: [...p.history, { rating, at: now }].slice(-50),
    ease,
    intervalDays,
    due: now + intervalDays * DAY,
    lastPractised: now,
  }
}

export const lastRating = (p?: LineProgress): Rating | undefined => p?.history.at(-1)?.rating
