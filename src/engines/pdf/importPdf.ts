// Extracts text from a PDF with pdf.js, grouped into visual lines with their positions.
//
// Coordinates are PDF user space (origin bottom-left, points), the same space pdf-lib
// uses, so a line's box can be passed straight to exportAnnotatedPdf as a note anchor.
//
// We use the legacy build: it runs in Node (vitest) and in older WKWebView (macOS 12).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'

export interface PdfTextLine {
  text: string
  /** Left edge, PDF user space. */
  x: number
  /** Bottom edge (baseline minus descent), PDF user space. */
  y: number
  width: number
  height: number
}

export interface PdfTextPage {
  pageIndex: number
  /** Page size in points (unrotated), handy for placing notes. */
  width: number
  height: number
  lines: PdfTextLine[]
}

export interface PdfTextResult {
  /** All lines joined by \n, with a blank line between pages. Feed this to the script parser. */
  text: string
  pages: PdfTextPage[]
}

export interface ImportPdfOptions {
  /**
   * Insert a blank line in `text` where the vertical gap between two lines is clearly
   * bigger than normal line spacing (helps parse "speaker on its own line" layouts).
   * Default false: lines are joined with a single \n.
   */
  blankLineOnGap?: boolean
}

const isNode = !!(globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node

let workerConfigured = false

/**
 * Point pdf.js at its worker. Call once at app start-up with a URL, e.g.
 *   import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
 *   setPdfWorker(workerUrl)
 * If never called, importPdfText resolves the bundled worker itself (browser / Tauri),
 * and in Node pdf.js runs without a worker.
 */
export function setPdfWorker(workerSrc: string): void {
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  workerConfigured = true
}

async function ensureWorker(): Promise<void> {
  if (workerConfigured || isNode || pdfjs.GlobalWorkerOptions.workerSrc) return
  const mod = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')) as { default: string }
  setPdfWorker(mod.default)
}

interface RawItem {
  str: string
  x: number
  baseline: number
  width: number
  size: number
}

export async function importPdfText(
  bytes: Uint8Array,
  opts: ImportPdfOptions = {},
): Promise<PdfTextResult> {
  await ensureWorker()
  // pdf.js transfers (detaches) the buffer it is given, so hand it a copy.
  const data = bytes.slice()
  const task = pdfjs.getDocument({ data, verbosity: 0 })
  const doc = await task.promise
  try {
    const pages: PdfTextPage[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const [vx0, vy0, vx1, vy1] = page.view
      const content = await page.getTextContent()
      const items: RawItem[] = []
      for (const it of content.items) {
        if (!('str' in it)) continue
        if (!it.str || !it.str.trim()) continue
        const [a, b, c, d, e, f] = it.transform as number[]
        // Font size from the text matrix; works for unrotated and scaled text.
        const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height || 10
        items.push({ str: it.str, x: e, baseline: f, width: it.width, size })
      }
      pages.push({
        pageIndex: i - 1,
        width: vx1 - vx0,
        height: vy1 - vy0,
        lines: groupIntoLines(items),
      })
      page.cleanup()
    }
    return { text: pagesToText(pages, opts), pages }
  } finally {
    await task.destroy()
  }
}

/** Groups text items into visual lines: top-to-bottom, then left-to-right. */
export function groupIntoLines(items: RawItem[]): PdfTextLine[] {
  const sorted = [...items].sort((p, q) => q.baseline - p.baseline || p.x - q.x)
  const rows: RawItem[][] = []
  for (const item of sorted) {
    const row = rows[rows.length - 1]
    if (row) {
      const ref = row[0]
      const tol = Math.max(2, 0.5 * Math.min(ref.size, item.size))
      if (Math.abs(ref.baseline - item.baseline) <= tol) {
        row.push(item)
        continue
      }
    }
    rows.push([item])
  }
  return rows.map((row) => {
    row.sort((p, q) => p.x - q.x)
    let text = ''
    let prevEnd = -Infinity
    for (const it of row) {
      const gap = it.x - prevEnd
      if (text && gap > 0.15 * it.size && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' '
      text += it.str
      prevEnd = it.x + it.width
    }
    const size = Math.max(...row.map((r) => r.size))
    const baseline = Math.min(...row.map((r) => r.baseline))
    const x = Math.min(...row.map((r) => r.x))
    const right = Math.max(...row.map((r) => r.x + r.width))
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      x,
      y: baseline - 0.25 * size,
      width: right - x,
      height: 1.2 * size,
    }
  })
}

export function pagesToText(pages: PdfTextPage[], opts: ImportPdfOptions): string {
  return pages
    .map((p) => {
      if (!opts.blankLineOnGap) return p.lines.map((l) => l.text).join('\n')
      const gaps: number[] = []
      for (let i = 1; i < p.lines.length; i++) gaps.push(p.lines[i - 1].y - p.lines[i].y)
      const typical = median(gaps.filter((g) => g > 0))
      let out = ''
      p.lines.forEach((l, i) => {
        if (i > 0) out += gaps[i - 1] > typical * 1.6 ? '\n\n' : '\n'
        out += l.text
      })
      return out
    })
    .join('\n\n')
}

function median(xs: number[]): number {
  if (!xs.length) return Infinity
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor((s.length - 1) / 2)]
}
