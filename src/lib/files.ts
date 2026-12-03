// App-side glue for opening scripts from files and writing notes back onto PDFs.
import { getFileAccess, baseName, type OpenedFile } from '@/platform/files'
import { loadNotesFromPdf, notesForLines } from '@/platform/pdfNotes'
import { importPdfText } from '@/engines/pdf/importPdf'
import { exportAnnotatedPdf } from '@/engines/pdf/exportPdf'
import { storage } from './storage'
import type { Script } from './types'

export interface LoadedFile {
  name: string
  path?: string
  kind: 'pdf' | 'txt'
  text: string
  bytes?: Uint8Array
}

export const isPdf = (name: string) => /\.pdf$/i.test(name)

export async function readOpened(f: OpenedFile): Promise<LoadedFile> {
  if (isPdf(f.name)) {
    const { text } = await importPdfText(f.bytes, { blankLineOnGap: true })
    return { name: f.name, path: f.path, kind: 'pdf', text, bytes: f.bytes }
  }
  return { name: f.name, path: f.path, kind: 'txt', text: new TextDecoder().decode(f.bytes) }
}

export async function pickScriptFile(): Promise<LoadedFile | null> {
  const fa = await getFileAccess()
  const f = await fa.openFile({ extensions: ['pdf', 'txt'] })
  return f ? readOpened(f) : null
}

export async function openPath(path: string): Promise<LoadedFile> {
  const fa = await getFileAccess()
  return readOpened({ name: baseName(path), path, bytes: await fa.readFile(path) })
}

/** After a PDF script is created: keep the original, and pull back any notes Cue saved on it before. */
export async function attachPdf(script: Script, bytes: Uint8Array): Promise<Script> {
  await storage.saveSourceFile(script.id, bytes)
  const notes = await loadNotesFromPdf(bytes).catch(() => new Map<string, string>())
  if (!notes.size) return script
  return { ...script, lines: script.lines.map((l) => (notes.has(l.id) ? { ...l, note: notes.get(l.id) } : l)) }
}

/**
 * Write the script's line notes onto its PDF. In the Mac app this overwrites the PDF the script was opened from;
 * in a browser it downloads an annotated copy. Returns how many notes were written and where.
 */
export async function saveNotesToPdf(script: Script): Promise<{ count: number; where: string }> {
  const fa = await getFileAccess()
  const lines = script.lines
  const path = script.source?.path
  let original: Uint8Array | undefined
  if (fa.kind === 'tauri' && path) original = await fa.readFile(path).catch(() => undefined)
  original ??= await storage.loadSourceFile(script.id)
  if (!original) throw new Error('The original PDF for this script is missing. Open it again from the library.')
  const notes = await notesForLines(original, lines)
  const out = await exportAnnotatedPdf(original, notes)
  if (fa.kind === 'tauri' && path) {
    await fa.saveFile(path, out)
    await storage.saveSourceFile(script.id, out)
    return { count: notes.length, where: baseName(path) }
  }
  const name = (script.source?.name ?? `${script.title}.pdf`).replace(/\.pdf$/i, '') + ' (notes).pdf'
  const saved = await fa.saveAs(name, out, ['pdf'])
  return { count: notes.length, where: saved ?? name }
}
