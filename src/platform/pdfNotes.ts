// The key Mac-app feature: write the actor's notes back onto the PDF they opened.
import type { Line } from '@/lib/types'
import { matchLinesToPdf } from '@/engines/pdf/anchor'
import { exportAnnotatedPdf, readCueNotes, type ExportPdfOptions, type PdfNote } from '@/engines/pdf/exportPdf'
import { importPdfText } from '@/engines/pdf/importPdf'
import type { FileAccess } from './files'

/** Reads the PDF at `path`, replaces Cue's notes on it with `notes`, and writes it back in place. */
export async function saveNotesBackToPdf(
  fa: FileAccess,
  path: string,
  notes: PdfNote[],
  opts?: ExportPdfOptions,
): Promise<void> {
  const original = await fa.readFile(path)
  const updated = await exportAnnotatedPdf(original, notes, opts)
  await fa.saveFile(path, updated)
}

/**
 * Turns script lines with notes into PdfNotes anchored beside where each line appears in the PDF.
 * Lines that can't be located still get a note (on `fallbackPage`, top-right) so nothing is lost.
 */
export async function notesForLines(
  pdfBytes: Uint8Array,
  lines: Pick<Line, 'id' | 'text' | 'note'>[],
  opts: { author?: string; fallbackPage?: number } = {},
): Promise<PdfNote[]> {
  const { pages } = await importPdfText(pdfBytes)
  const located = matchLinesToPdf(lines, pages)
  let lastPage = opts.fallbackPage ?? 0
  const notes: PdfNote[] = []
  for (const line of lines) {
    const loc = located.get(line.id)
    if (loc) lastPage = loc.pageIndex
    if (!line.note?.trim()) continue
    notes.push({
      id: line.id,
      pageIndex: loc?.pageIndex ?? lastPage,
      anchor: loc?.anchor,
      text: line.note,
      author: opts.author,
    })
  }
  return notes
}

/** Convenience: anchor the script's notes and save them onto the PDF at `path`. */
export async function saveLineNotesToPdf(
  fa: FileAccess,
  path: string,
  lines: Pick<Line, 'id' | 'text' | 'note'>[],
  opts?: ExportPdfOptions & { author?: string },
): Promise<number> {
  const original = await fa.readFile(path)
  const notes = await notesForLines(original, lines, { author: opts?.author })
  await fa.saveFile(path, await exportAnnotatedPdf(original, notes, opts))
  return notes.length
}

/** Notes Cue previously wrote onto this PDF, keyed by line id (to restore them on re-open). */
export async function loadNotesFromPdf(bytes: Uint8Array): Promise<Map<string, string>> {
  const notes = await readCueNotes(bytes)
  return new Map(notes.map((n) => [n.id, n.text]))
}
