// Writes the actor's notes onto a PDF as real annotations (sticky notes + optional highlight),
// and reads them back. Cue-made annotations carry an /NM starting with "cue-", so re-saving
// replaces them instead of duplicating, and annotations made elsewhere (e.g. Preview) survive.
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  type PDFContext,
  type PDFObject,
  type PDFPage,
} from 'pdf-lib'
import type { PdfAnchor } from './anchor'

export interface PdfNote {
  /** Stable id (e.g. the Line id). Stored as /NM "cue-note-<id>". */
  id: string
  pageIndex: number
  /** Box of the line the note belongs to, PDF user space. */
  anchor?: PdfAnchor
  text: string
  author?: string
}

export interface ExportPdfOptions {
  /** Draw a light highlight over the anchored line. Default true. */
  highlight?: boolean
  /** Highlight / note colour as RGB 0..1. Default warm yellow. */
  color?: [number, number, number]
  /** Default author (/T) when a note has none. Default "Cue". */
  author?: string
}

export const CUE_PREFIX = 'cue-'
const NOTE_PREFIX = 'cue-note-'
const HL_PREFIX = 'cue-hl-'
const ICON = 20
const CUE_ANCHOR = PDFName.of('CueAnchor')

const N = {
  Annots: PDFName.of('Annots'),
  NM: PDFName.of('NM'),
  Parent: PDFName.of('Parent'),
  Popup: PDFName.of('Popup'),
  Subtype: PDFName.of('Subtype'),
  Contents: PDFName.of('Contents'),
  T: PDFName.of('T'),
}

function textOf(obj: PDFObject | undefined): string | undefined {
  if (obj instanceof PDFString || obj instanceof PDFHexString) return obj.decodeText()
  return undefined
}

function nmOf(dict: PDFDict): string | undefined {
  return textOf(dict.lookup(N.NM))
}

/** Removes every Cue annotation (and any popup attached to one) from the page. */
function removeCueAnnots(page: PDFPage, context: PDFContext): void {
  const annots = page.node.lookupMaybe(N.Annots, PDFArray)
  if (!annots) return
  const removed = new Set<string>()
  const dictAt = (i: number) => {
    const raw = annots.get(i)
    const dict = raw instanceof PDFRef ? context.lookup(raw) : raw
    return { raw, dict: dict instanceof PDFDict ? dict : undefined }
  }
  for (let i = 0; i < annots.size(); i++) {
    const { raw, dict } = dictAt(i)
    if (dict && nmOf(dict)?.startsWith(CUE_PREFIX) && raw instanceof PDFRef) removed.add(raw.toString())
  }
  for (let i = annots.size() - 1; i >= 0; i--) {
    const { raw, dict } = dictAt(i)
    if (!dict) continue
    const parent = dict.get(N.Parent)
    const isCue = nmOf(dict)?.startsWith(CUE_PREFIX)
    const isCuePopup = parent instanceof PDFRef && removed.has(parent.toString())
    if (isCue || isCuePopup) {
      annots.remove(i)
      if (raw instanceof PDFRef) context.delete(raw)
    }
  }
}

function overlaps(a: number[], b: number[]): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

export async function exportAnnotatedPdf(
  original: Uint8Array,
  notes: PdfNote[],
  opts: ExportPdfOptions = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false })
  const { context } = doc
  const pages = doc.getPages()
  const color = opts.color ?? [1, 0.82, 0.2]
  const highlight = opts.highlight ?? true
  const now = PDFString.fromDate(new Date())

  for (const page of pages) removeCueAnnots(page, context)

  const placed = new Map<number, number[][]>()
  for (const note of notes) {
    const text = note.text.trim()
    if (!text) continue
    const page = pages[note.pageIndex]
    if (!page) continue
    const box = page.getCropBox()
    const pageRight = box.x + box.width
    const pageTop = box.y + box.height
    const used = placed.get(note.pageIndex) ?? []
    placed.set(note.pageIndex, used)

    // Sticky-note icon: just right of the line, kept on the page; else top-right corner.
    const a = note.anchor
    let x = a ? Math.min(a.x + a.width + 4, pageRight - ICON - 2) : pageRight - ICON - 8
    let y = a ? a.y + a.height - ICON : pageTop - ICON - 8
    x = Math.max(box.x, x)
    y = Math.max(box.y, Math.min(y, pageTop - ICON))
    let rect = [x, y, x + ICON, y + ICON]
    for (let tries = 0; tries < 40 && used.some((r) => overlaps(r, rect)); tries++) {
      y = y - ICON - 2 < box.y ? pageTop - ICON : y - ICON - 2
      rect = [x, y, x + ICON, y + ICON]
    }
    used.push(rect)

    const author = PDFHexString.fromText(note.author ?? opts.author ?? 'Cue')
    const contents = PDFHexString.fromText(text)
    const noteDict = context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: rect,
      Contents: contents,
      T: author,
      NM: PDFString.of(NOTE_PREFIX + note.id),
      M: now,
      Name: 'Comment',
      C: color,
      F: 4, // print
      Open: false,
      P: page.ref,
    })
    if (a) noteDict.set(CUE_ANCHOR, context.obj([a.x, a.y, a.width, a.height]))
    page.node.addAnnot(context.register(noteDict))

    if (highlight && a && a.width > 0 && a.height > 0) {
      const x1 = a.x
      const y1 = a.y
      const x2 = a.x + a.width
      const y2 = a.y + a.height
      const ap = context.stream(`q /GS0 gs ${color.join(' ')} rg ${x1} ${y1} ${a.width} ${a.height} re f Q`, {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [x1, y1, x2, y2],
        Resources: { ExtGState: { GS0: { Type: 'ExtGState', BM: 'Multiply', ca: 0.35, CA: 0.35 } } },
      })
      const hlDict = context.obj({
        Type: 'Annot',
        Subtype: 'Highlight',
        Rect: [x1, y1, x2, y2],
        QuadPoints: [x1, y2, x2, y2, x1, y1, x2, y1],
        Contents: contents,
        T: author,
        NM: PDFString.of(HL_PREFIX + note.id),
        M: now,
        C: color,
        CA: 0.35,
        F: 4,
        P: page.ref,
        AP: { N: context.register(ap) },
      })
      page.node.addAnnot(context.register(hlDict))
    }
  }

  return doc.save()
}

/** Reads back the notes Cue wrote (sticky notes with /NM "cue-note-…"). */
export async function readCueNotes(bytes: Uint8Array): Promise<PdfNote[]> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  const notes: PdfNote[] = []
  doc.getPages().forEach((page, pageIndex) => {
    const annots = page.node.lookupMaybe(N.Annots, PDFArray)
    if (!annots) return
    for (let i = 0; i < annots.size(); i++) {
      const dict = annots.lookup(i)
      if (!(dict instanceof PDFDict)) continue
      const nm = nmOf(dict)
      if (!nm?.startsWith(NOTE_PREFIX)) continue
      if (dict.lookup(N.Subtype) !== PDFName.of('Text')) continue
      const note: PdfNote = {
        id: nm.slice(NOTE_PREFIX.length),
        pageIndex,
        text: textOf(dict.lookup(N.Contents)) ?? '',
      }
      const author = textOf(dict.lookup(N.T))
      if (author) note.author = author
      const anc = dict.lookup(CUE_ANCHOR)
      if (anc instanceof PDFArray && anc.size() === 4) {
        const [x, y, width, height] = anc.asArray().map((n) => (n instanceof PDFNumber ? n.asNumber() : 0))
        note.anchor = { x, y, width, height }
      }
      notes.push(note)
    }
  })
  return notes
}
