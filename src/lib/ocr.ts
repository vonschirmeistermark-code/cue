// Reads scanned PDFs (pages that are only images) with Tesseract OCR, entirely on this machine.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createWorker, OEM } from 'tesseract.js'
import { layoutToText, type PosPage } from './layoutText'

export interface OcrProgress {
  page: number
  pages: number
}

const asset = (name: string) => new URL(`./ocr/${name}`, document.baseURI).href

const simdSupported = () => {
  try {
    // A tiny module using a v128 instruction; validates only where WebAssembly SIMD exists.
    return WebAssembly.validate(
      new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]),
    )
  } catch {
    return false
  }
}

/** Renders each page and recognises its text. Call importPdfText first so pdf.js's worker is set up. */
export async function ocrPdf(bytes: Uint8Array, onProgress?: (p: OcrProgress) => void, signal?: AbortSignal): Promise<string> {
  const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 })
  const doc = await task.promise
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: asset('worker.min.js'),
    corePath: asset(simdSupported() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'),
    langPath: asset(''),
    gzip: true,
    cacheMethod: 'none',
  })
  try {
    const pages: PosPage[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      onProgress?.({ page: i, pages: doc.numPages })
      const page = await doc.getPage(i)
      // About 150 dpi on A4: enough for Tesseract, quick to render.
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      const { data } = await worker.recognize(canvas, {}, { blocks: true })
      pages.push({
        lines: (data.blocks ?? []).flatMap((b) =>
          b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text.trimEnd(), x: l.bbox.x0, y: l.bbox.y0, h: l.bbox.y1 - l.bbox.y0 }))),
        ),
      })
      page.cleanup()
      canvas.width = canvas.height = 0
    }
    onProgress?.({ page: doc.numPages, pages: doc.numPages })
    return layoutToText(pages)
  } finally {
    await worker.terminate()
    await task.destroy()
  }
}
