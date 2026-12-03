// Shared text normalisation for the engines.

/** A word as written in the script, with its normalised form for comparison. */
export interface Token {
  raw: string
  norm: string
}

const APOS = /[‘’ʼ`]/g

/** Lowercase, unify apostrophes, strip punctuation (keeps letters, digits and inner apostrophes). */
export function normaliseWord(w: string): string {
  return w
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(APOS, "'")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']+/gu, '')
    .replace(/^'+|'+$/g, '')
}

/** Split text into words, dropping pure-punctuation tokens like "—" or "...". */
export function tokenize(text: string): Token[] {
  return text
    .replace(/[—–]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({ raw, norm: normaliseWord(raw) }))
    .filter((t) => t.norm.length > 0)
}
