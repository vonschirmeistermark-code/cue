// Finds where each script line sits in the source PDF, so its note can be placed beside it.
import type { PdfTextPage } from './importPdf'

export interface PdfAnchor {
  x: number
  y: number
  width: number
  height: number
}

export interface LineLocation {
  pageIndex: number
  anchor: PdfAnchor
}

/** Lowercase, strip accents/punctuation, unify quotes; returns word tokens. */
export function normaliseTokens(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[‘’‚‛`´]/g, "'")
    .replace(/'/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

interface Tok {
  word: string
  page: number
  line: number
}

const PREFIX_TOKENS = 8
const SEARCH_WINDOW = 600 // tokens to look ahead for a fuzzy match
const SHORT_LINE_WINDOW = 120 // short lines ("Yes.") must be found close to the cursor
const MIN_SCORE = 0.6

/**
 * Matches script lines (in script order) to their position in the PDF.
 * Lines that cannot be found confidently are left out of the map.
 * The anchor covers the PDF lines the script line spans on the page where it starts.
 */
export function matchLinesToPdf(
  lines: { id: string; text: string }[],
  pages: Pick<PdfTextPage, 'pageIndex' | 'lines'>[],
): Map<string, LineLocation> {
  const toks: Tok[] = []
  pages.forEach((p, pi) => {
    p.lines.forEach((l, li) => {
      for (const word of normaliseTokens(l.text)) toks.push({ word, page: pi, line: li })
    })
  })

  const result = new Map<string, LineLocation>()
  let cursor = 0
  for (const line of lines) {
    const words = normaliseTokens(line.text)
    if (!words.length) continue
    const prefix = words.slice(0, PREFIX_TOKENS)
    const short = prefix.length < 3
    const pos =
      findExact(toks, prefix, cursor, short ? SHORT_LINE_WINDOW : toks.length) ??
      (short ? null : findFuzzy(toks, prefix, cursor, SEARCH_WINDOW))
    if (pos == null) continue

    const end = Math.min(toks.length - 1, pos + words.length - 1)
    const startPage = toks[pos].page
    const lineIdx = new Set<number>()
    for (let i = pos; i <= end && toks[i].page === startPage; i++) lineIdx.add(toks[i].line)
    const boxes = [...lineIdx].map((li) => pages[startPage].lines[li])
    const x = Math.min(...boxes.map((b) => b.x))
    const y = Math.min(...boxes.map((b) => b.y))
    const right = Math.max(...boxes.map((b) => b.x + b.width))
    const top = Math.max(...boxes.map((b) => b.y + b.height))
    result.set(line.id, {
      pageIndex: pages[startPage].pageIndex,
      anchor: { x, y, width: right - x, height: top - y },
    })
    cursor = end + 1
  }
  return result
}

function findExact(toks: Tok[], words: string[], from: number, window: number): number | null {
  const last = Math.min(toks.length - words.length, from + window)
  outer: for (let p = from; p <= last; p++) {
    for (let i = 0; i < words.length; i++) if (toks[p + i].word !== words[i]) continue outer
    return p
  }
  return null
}

function findFuzzy(toks: Tok[], words: string[], from: number, window: number): number | null {
  const last = Math.min(toks.length - 1, from + window)
  let best: number | null = null
  let bestScore = MIN_SCORE
  for (let p = from; p <= last; p++) {
    if (!similar(toks[p].word, words[0]) && !similar(toks[p].word, words[1] ?? '')) continue
    let hits = 0
    // Allow one token of drift either way (hyphenation, dropped words).
    let q = p
    for (const w of words) {
      if (q < toks.length && similar(toks[q].word, w)) {
        hits++
        q++
      } else if (q + 1 < toks.length && similar(toks[q + 1].word, w)) {
        hits++
        q += 2
      } else {
        q++
      }
    }
    const score = hits / words.length
    if (score > bestScore) {
      bestScore = score
      best = p
      if (score === 1) break
    }
  }
  return best
}

function similar(a: string, b: string): boolean {
  if (a === b) return true
  if (!a || !b) return false
  if (Math.min(a.length, b.length) < 4) return false
  return editDistance(a, b) <= (Math.max(a.length, b.length) >= 8 ? 2 : 1)
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}
