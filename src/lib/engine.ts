// Thin adapter between the UI and src/engines.
import { hintAt as engineHint } from '@/engines/hints'
import { reviewLine as engineReview, lineStatus, type LineProgress } from '@/engines/srs'
import type { Rating } from './types'

export { firstLetters } from '@/engines/hints'
export { lineStatus, weakLines, requeue, sceneProgress, practiceStats } from '@/engines/srs'
export type { LineProgress }

export type HintLevel = 0 | 1 | 2 | 3 // hidden, first letters, first few words, full

export const hintAt = (text: string, level: HintLevel) => engineHint(text, level)

export const reviewLine = (lineId: string, prev: LineProgress | undefined, rating: Rating, now = Date.now(), accuracy?: number) =>
  engineReview(prev, rating, now, lineId, accuracy != null ? { accuracy } : {})

export const lastRating = (p?: LineProgress): Rating | undefined => p?.history.at(-1)?.rating

export const isSolid = (p?: LineProgress) => lineStatus(p) === 'solid'
