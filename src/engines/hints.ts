import { normaliseWord } from './text'

/** The hint ladder, in order. */
export const HINT_LEVELS = ['hidden', 'letters', 'words', 'full'] as const
export type HintLevel = (typeof HINT_LEVELS)[number]

export function nextHintLevel(level: HintLevel): HintLevel {
  const i = HINT_LEVELS.indexOf(level)
  return HINT_LEVELS[Math.min(i + 1, HINT_LEVELS.length - 1)]
}

/** Map a word to its first letter, keeping surrounding punctuation ("be," -> "b,"). */
function firstLetterOf(word: string): string {
  const m = word.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}])[\p{L}\p{N}'’-]*(.*)$/u)
  if (!m) return word // pure punctuation such as "—"
  return m[1] + m[2] + m[3]
}

export interface FirstLettersOptions {
  /** Keep punctuation attached to words (default true). */
  keepPunctuation?: boolean
}

/**
 * "To be, or not to be" -> "T b, o n t b". Verse line breaks (\n) are kept.
 */
export function firstLetters(text: string, opts: FirstLettersOptions = {}): string {
  const keep = opts.keepPunctuation ?? true
  return text
    .split('\n')
    .map((line) =>
      line
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => {
          if (keep) return firstLetterOf(w)
          const n = normaliseWord(w)
          return n ? w.match(/[\p{L}\p{N}]/u)![0] : ''
        })
        .filter(Boolean)
        .join(' '),
    )
    .join('\n')
}

/** Number of words shown at the "words" rung: a few, scaled to line length. */
export function firstWordsCount(wordCount: number): number {
  if (wordCount <= 3) return 1
  if (wordCount <= 8) return 2
  if (wordCount <= 20) return 3
  return 4
}

/** First few words of the line followed by an ellipsis. */
export function firstWords(text: string, count?: number): string {
  const words = text.split(/(\s+)/) // keep whitespace incl. \n
  const total = words.filter((w) => w.trim()).length
  const n = count ?? firstWordsCount(total)
  if (n >= total) return text
  let seen = 0
  let out = ''
  for (const w of words) {
    if (w.trim()) {
      if (seen === n) break
      seen++
    }
    out += w
  }
  return out.trimEnd() + ' …'
}

/** Placeholder for a hidden line that hints at its length: one bar per word. */
export function hiddenMask(text: string): string {
  return text
    .split('\n')
    .map((l) => l.split(/\s+/).filter(Boolean).map(() => '▁▁').join(' '))
    .join('\n')
}

/** The text to display for a line at a given hint level. */
export function hintAt(text: string, level: HintLevel | number): string {
  const lvl = typeof level === 'number' ? HINT_LEVELS[Math.max(0, Math.min(3, level))] : level
  switch (lvl) {
    case 'hidden':
      return ''
    case 'letters':
      return firstLetters(text)
    case 'words':
      return firstWords(text)
    case 'full':
      return text
  }
}
