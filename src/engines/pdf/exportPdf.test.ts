import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { matchLinesToPdf } from './anchor'
import { exportAnnotatedPdf, readCueNotes, type PdfNote } from './exportPdf'
import { importPdfText } from './importPdf'
import { makeScriptPdf } from './testFixtures'

async function annotSummary(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes)
  return doc.getPages().map((p) => {
    const annots = p.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
    if (!annots) return []
    return annots.asArray().map((_, i) => {
      const d = annots.lookup(i, PDFDict)
      return `${d.lookup(PDFName.of('Subtype'))}:${d.get(PDFName.of('NM'))?.toString()}`
    })
  })
}

describe('exportAnnotatedPdf / readCueNotes', () => {
  it('round-trips notes, is idempotent and keeps foreign annotations', async () => {
    const original = await makeScriptPdf({ foreignNote: true })
    const { pages } = await importPdfText(original)
    const loc = matchLinesToPdf(
      [
        { id: 'line-1', text: 'To be, or not to be, that is the question:' },
        { id: 'line-2', text: 'I humbly thank you; well, well, well.' },
      ],
      pages,
    )
    const notes: PdfNote[] = [
      { id: 'line-1', ...loc.get('line-1')!, text: 'Breathe before "question". Café — ünïcode ✓', author: 'Mark' },
      { id: 'line-2', ...loc.get('line-2')!, text: 'Cold, distant.' },
      { id: 'line-3', pageIndex: 1, text: 'No anchor: goes top-right.' },
    ]

    const first = await exportAnnotatedPdf(original, notes)
    const back = await readCueNotes(first)
    expect(back).toHaveLength(3)
    const b1 = back.find((n) => n.id === 'line-1')!
    expect(b1.text).toBe(notes[0].text)
    expect(b1.author).toBe('Mark')
    expect(b1.pageIndex).toBe(0)
    expect(b1.anchor!.x).toBeCloseTo(notes[0].anchor!.x, 3)
    expect(back.find((n) => n.id === 'line-2')!.pageIndex).toBe(1)
    expect(back.find((n) => n.id === 'line-3')!.anchor).toBeUndefined()

    const s1 = await annotSummary(first)
    expect(s1[0]).toContain('/Text:(preview-1234)')
    expect(s1[0].filter((s) => s.startsWith('/Text:(cue-note-'))).toHaveLength(1)
    expect(s1[0].filter((s) => s.startsWith('/Highlight:(cue-hl-'))).toHaveLength(1)

    // Save again over the already-annotated file with an edited note set.
    const second = await exportAnnotatedPdf(first, [{ ...notes[0], text: 'Edited.' }, notes[1]])
    const s2 = await annotSummary(second)
    expect(s2[0]).toEqual(['/Text:(preview-1234)', '/Text:(cue-note-line-1)', '/Highlight:(cue-hl-line-1)'])
    expect(s2[1]).toEqual(['/Text:(cue-note-line-2)', '/Highlight:(cue-hl-line-2)'])
    const back2 = await readCueNotes(second)
    expect(back2.map((n) => [n.id, n.text])).toEqual([
      ['line-1', 'Edited.'],
      ['line-2', 'Cold, distant.'],
    ])

    // Saving the same notes twice gives the same annotation set.
    const third = await exportAnnotatedPdf(second, [{ ...notes[0], text: 'Edited.' }, notes[1]])
    expect(await annotSummary(third)).toEqual(s2)
    // The re-saved file is still readable by pdf.js with the same text.
    expect((await importPdfText(third)).text).toBe((await importPdfText(original)).text)
  })

  it('removes all Cue notes when given none, and skips empty notes', async () => {
    const original = await makeScriptPdf({ foreignNote: true })
    const withNotes = await exportAnnotatedPdf(original, [
      { id: 'a', pageIndex: 0, text: 'x' },
      { id: 'b', pageIndex: 0, text: '   ' },
    ])
    expect(await readCueNotes(withNotes)).toHaveLength(1)
    const cleared = await exportAnnotatedPdf(withNotes, [])
    expect(await readCueNotes(cleared)).toHaveLength(0)
    expect((await annotSummary(cleared))[0]).toEqual(['/Text:(preview-1234)'])
  })

  it('can skip the highlight', async () => {
    const original = await makeScriptPdf()
    const out = await exportAnnotatedPdf(
      original,
      [{ id: 'a', pageIndex: 0, anchor: { x: 72, y: 700, width: 200, height: 14 }, text: 'n' }],
      { highlight: false },
    )
    expect((await annotSummary(out))[0]).toEqual(['/Text:(cue-note-a)'])
  })
})
