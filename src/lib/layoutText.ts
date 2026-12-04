// Turns positioned text lines (from OCR of a scanned script) into plain text the parser understands.
// Keeps indentation (stage directions and wrapped lines are usually indented) and drops running page headers.

export interface PosLine {
  text: string
  /** Left edge, in page pixels. */
  x: number
  /** Top edge, in page pixels. */
  y: number
  /** Line height, in page pixels. */
  h: number
}

export interface PosPage {
  lines: PosLine[]
}

/** "34 BLOODSPORT: AFTER HELEN OF TROY" and "PROLOGUE 7" both become "BLOODSPORT: AFTER HELEN OF TROY" / "PROLOGUE". */
const headerKey = (t: string) =>
  t
    .replace(/^\s*\d{1,4}\s+|\s+\d{1,4}\s*$/g, '')
    .replace(/[^A-Za-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()

const hasPageNumber = (t: string) => /^\s*\d{1,4}\s+\S|\S\s+\d{1,4}\s*$/.test(t) || /^\s*\d{1,4}\s*$/.test(t)

/** Indices of lines that are running headers/footers: short, carry a page number, at the top or bottom of the page. */
function headerLines(pages: PosPage[]): Set<string> {
  const counts = new Map<string, number>()
  const cand: { p: number; i: number; key: string }[] = []
  pages.forEach((pg, p) => {
    const n = pg.lines.length
    for (const i of [0, 1, n - 1]) {
      const l = pg.lines[i]
      if (!l || i >= n) continue
      const words = l.text.trim().split(/\s+/).length
      if (words > 9 || !hasPageNumber(l.text)) continue
      const key = headerKey(l.text)
      cand.push({ p, i, key })
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  })
  const out = new Set<string>()
  const keys = new Set<string>()
  for (const c of cand)
    if (c.key === '' || (counts.get(c.key) ?? 0) >= 2) {
      out.add(`${c.p}:${c.i}`)
      if (c.key) keys.add(c.key)
    }
  // The same header with its page number lost to OCR (only after that header has started appearing).
  const firstSeen = new Map<string, number>()
  for (const c of cand) if (keys.has(c.key) && !firstSeen.has(c.key)) firstSeen.set(c.key, c.p)
  pages.forEach((pg, p) => {
    const l = pg.lines[0]
    const k = l ? headerKey(l.text) : ''
    if (l && keys.has(k) && p > (firstSeen.get(k) ?? Infinity) && l.text.trim().split(/\s+/).length <= 9) out.add(`${p}:0`)
  })
  return out
}

/** A line that opens with a speaker name in capitals: "HELEN. ", "LADY M: ". */
const SPEAKER_START = /^[A-Z][A-Z'’\- ]{1,30}[.:]\s/

/** Specks from the scan margin that OCR reads as characters: "| Scene Five", "Helen. ©", "What? i". */
export function clean(t: string): string {
  t = t.trim()
  // A capital I read as a bracket: "[think it was chaos" (but not a real "(aside)").
  if (/^[[(|]\s*[a-z]/.test(t) && !/[\])]/.test(t)) t = t.replace(/^[[(|]\s*/, 'I ')
  return t
    .replace(/^[|©®¢¦]+\s*/, '')
    .replace(/^[a-z]\s+(?=[A-Z]{2,}[.:]\s)/, '')
    .replace(/([.!?…—–-]["'”’)]?)\s+(?:[^\sA-Za-z0-9]{1,2}|[a-z0-9])$/, '$1')
    .replace(/\s+[|©®¢¦]+$/, '')
    .trim()
}

/**
 * Indented lines get a leading "    " so the parser can tell a stage direction or a wrapped line from a new speech.
 * Large vertical gaps (scene breaks) become blank lines.
 */
export function layoutToText(pages: PosPage[]): string {
  const skip = headerLines(pages)
  const out: string[] = []
  pages.forEach((pg, p) => {
    const lines = pg.lines.filter((l, i) => l.text.trim() && !skip.has(`${p}:${i}`))
    if (!lines.length) return
    const heights = lines.map((l) => l.h).sort((a, b) => a - b)
    const lineH = heights[Math.floor(heights.length / 2)] || 20
    // Pitch between consecutive lines, to spot unusually big gaps.
    const pitches = lines.slice(1).map((l, i) => l.y - lines[i].y).filter((d) => d > 0).sort((a, b) => a - b)
    const pitch = pitches[Math.floor(pitches.length / 2)] || lineH * 1.6
    const indentStep = Math.max(8, lineH * 0.6)
    // The left margin drifts on a skewed scan, so compare each line to the nearest unindented line above it.
    const speakerXs = lines.filter((l) => SPEAKER_START.test(clean(l.text))).map((l) => l.x).sort((a, b) => a - b)
    let margin = speakerXs.length >= 2 ? speakerXs[Math.floor(speakerXs.length / 2)] : Math.min(...lines.slice(0, 6).map((l) => l.x))
    lines.forEach((l, i) => {
      if (i > 0 && l.y - lines[i - 1].y > pitch * 1.6) out.push('')
      const speakerLine = SPEAKER_START.test(clean(l.text))
      const indented = !speakerLine && l.x - margin > indentStep
      if (speakerLine || (!indented && Math.abs(l.x - margin) <= indentStep)) margin = l.x
      const t = clean(l.text)
      if (t) out.push((indented ? '    ' : '') + t)
    })
  })
  return out.join('\n')
}
