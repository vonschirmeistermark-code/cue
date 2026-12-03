// Builds small script PDFs in tests. Not used by the app.
import { PDFDocument, PDFHexString, PDFString, StandardFonts } from 'pdf-lib'

export const SCRIPT_PAGES: string[][] = [
  [
    'ACT III, SCENE I. A room in the castle.',
    'Enter HAMLET.',
    'HAMLET: To be, or not to be, that is the question:',
    "Whether 'tis nobler in the mind to suffer",
    'The slings and arrows of outrageous fortune,',
    'OPHELIA: Good my lord,',
    'How does your honour for this many a day?',
  ],
  [
    'HAMLET: I humbly thank you; well, well, well.',
    'OPHELIA: My lord, I have remembrances of yours,',
    'Exit OPHELIA.',
  ],
]

/** A two-page script PDF; optionally with a pre-existing non-Cue sticky note (as Preview would add). */
export async function makeScriptPdf(opts: { foreignNote?: boolean } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const lines of SCRIPT_PAGES) {
    const page = doc.addPage([612, 792])
    let y = 720
    for (const line of lines) {
      // Draw speaker and speech as separate runs, like many real script PDFs.
      const m = /^([A-Z]+:)\s(.*)$/.exec(line)
      if (m) {
        page.drawText(m[1], { x: 72, y, size: 12, font })
        page.drawText(m[2], { x: 72 + font.widthOfTextAtSize(m[1] + ' ', 12), y, size: 12, font })
      } else {
        page.drawText(line, { x: 72, y, size: 12, font })
      }
      y -= 18
    }
  }
  if (opts.foreignNote) {
    const page = doc.getPage(0)
    const annot = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [500, 700, 520, 720],
      Contents: PDFHexString.fromText('Director: slower here'),
      T: PDFString.of('Mark'),
      NM: PDFString.of('preview-1234'),
    })
    page.node.addAnnot(doc.context.register(annot))
  }
  return doc.save()
}
