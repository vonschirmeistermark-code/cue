import { tokenize } from './text'

export type WordStatus = 'match' | 'missing' | 'extra' | 'wrong' | 'close'

export interface ScoredWord {
  /** The word as shown: the script's word for match/missing/wrong/close, the attempt's for extra. */
  word: string
  status: WordStatus
  /** For wrong/close: what the actor said or typed instead. */
  said?: string
}

export interface ScoreResult {
  /** 0..100, whole number. Share of script words matched (close counts half), penalised for extra words. */
  accuracy: number
  words: ScoredWord[]
  matched: number
  expectedCount: number
  extraCount: number
}

export interface ScoreOptions {
  /** Count near-misses (small typos, "gonna"/"going") as half right. Default true. */
  allowClose?: boolean
  /** Weight of each extra word as a penalty, relative to a missed word. Default 0.5. */
  extraPenalty?: number
}

/** Levenshtein distance, small strings only. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** Words that speech recognisers and typists commonly swap. */
const EQUIV: Record<string, string> = {
  thee: 'the', tis: "'tis", "o'er": 'over', ok: 'okay', till: 'til',
  '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten',
}
const canon = (w: string) => EQUIV[w] ?? w.replace(/'/g, '')

export function isClose(expected: string, actual: string): boolean {
  const a = canon(expected)
  const b = canon(actual)
  if (a === b) return true
  const d = editDistance(a, b)
  const len = Math.max(a.length, b.length)
  return len >= 4 ? d <= Math.max(1, Math.floor(len / 4)) : false
}

/**
 * Word-by-word diff of an attempt against the real line, ignoring case and punctuation.
 * Uses an alignment (weighted edit distance) so a skipped word doesn't cascade into every word after it.
 */
export function scoreAttempt(expected: string, actual: string, opts: ScoreOptions = {}): ScoreResult {
  const allowClose = opts.allowClose ?? true
  const extraPenalty = opts.extraPenalty ?? 0.5
  const E = tokenize(expected)
  const A = tokenize(actual)
  const n = E.length
  const m = A.length

  // cost of aligning E[i] with A[j]
  const subCost = (i: number, j: number) => {
    if (canon(E[i].norm) === canon(A[j].norm)) return 0
    if (allowClose && isClose(E[i].norm, A[j].norm)) return 0.5
    return 1.5 // prefer delete+insert (cost 2) only when truly unrelated
  }
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = 1; i <= n; i++) dp[i][0] = i
  for (let j = 1; j <= m; j++) dp[0][j] = j
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + subCost(i - 1, j - 1))

  const words: ScoredWord[] = []
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + subCost(i - 1, j - 1)) {
      const c = subCost(i - 1, j - 1)
      const e = E[i - 1]
      const a = A[j - 1]
      words.push(
        c === 0 ? { word: e.raw, status: 'match' } : { word: e.raw, status: c === 0.5 ? 'close' : 'wrong', said: a.raw },
      )
      i--
      j--
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      words.push({ word: E[i - 1].raw, status: 'missing' })
      i--
    } else {
      words.push({ word: A[j - 1].raw, status: 'extra' })
      j--
    }
  }
  words.reverse()

  const matched = words.filter((w) => w.status === 'match').length
  const close = words.filter((w) => w.status === 'close').length
  const extraCount = words.filter((w) => w.status === 'extra').length
  let accuracy: number
  if (n === 0) accuracy = m === 0 ? 100 : 0
  else accuracy = Math.round(Math.max(0, ((matched + close * 0.5 - extraCount * extraPenalty) / n) * 100))
  return { accuracy, words, matched, expectedCount: n, extraCount }
}

/** Suggested self-rating from an accuracy score. */
export function ratingFromAccuracy(accuracy: number): 'got' | 'shaky' | 'missed' {
  if (accuracy >= 95) return 'got'
  if (accuracy >= 70) return 'shaky'
  return 'missed'
}
