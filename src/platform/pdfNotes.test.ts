import { describe, expect, it } from 'vitest'
import { makeScriptPdf } from '@/engines/pdf/testFixtures'
import { loadNotesFromPdf, saveLineNotesToPdf } from './pdfNotes'
import type { FileAccess } from './files'

function memoryFs(initial: Record<string, Uint8Array>): FileAccess & { files: Record<string, Uint8Array> } {
  const files = { ...initial }
  return {
    kind: 'tauri',
    files,
    openFile: async () => null,
    saveFile: async (path, bytes) => void (files[path] = bytes),
    saveAs: async () => null,
    readFile: async (path) => files[path],
  }
}

describe('saveLineNotesToPdf', () => {
  it('writes notes back to the same path and they re-open', async () => {
    const fa = memoryFs({ '/s.pdf': await makeScriptPdf({ foreignNote: true }) })
    const lines = [
      { id: 'l1', text: 'To be, or not to be, that is the question:', note: 'Slow.' },
      { id: 'l2', text: 'Good my lord,' },
      { id: 'l3', text: 'I humbly thank you; well, well, well.', note: 'Cold.' },
    ]
    expect(await saveLineNotesToPdf(fa, '/s.pdf', lines)).toBe(2)
    expect(await saveLineNotesToPdf(fa, '/s.pdf', lines)).toBe(2)
    const back = await loadNotesFromPdf(fa.files['/s.pdf'])
    expect([...back]).toEqual([
      ['l1', 'Slow.'],
      ['l3', 'Cold.'],
    ])
  })
})
