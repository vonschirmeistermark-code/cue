import { describe, expect, it } from 'vitest'
import { groupIntoLines, importPdfText, pagesToText } from './importPdf'
import { makeScriptPdf, SCRIPT_PAGES } from './testFixtures'

describe('importPdfText', () => {
  it('extracts visual lines in reading order with positions', async () => {
    const bytes = await makeScriptPdf()
    const res = await importPdfText(bytes)
    expect(res.pages).toHaveLength(2)
    expect(res.pages[0].lines.map((l) => l.text)).toEqual(SCRIPT_PAGES[0])
    expect(res.pages[1].lines.map((l) => l.text)).toEqual(SCRIPT_PAGES[1])
    expect(res.text).toBe(SCRIPT_PAGES.map((p) => p.join('\n')).join('\n\n'))

    const hamlet = res.pages[0].lines[2]
    expect(hamlet.x).toBeCloseTo(72, 0)
    expect(hamlet.y).toBeLessThan(720 - 18 * 2)
    expect(hamlet.y + hamlet.height).toBeGreaterThan(720 - 18 * 2)
    expect(hamlet.width).toBeGreaterThan(200)
    // Lines go top to bottom.
    const ys = res.pages[0].lines.map((l) => l.y)
    expect([...ys].sort((a, b) => b - a)).toEqual(ys)
  })

  it('does not detach the caller\'s buffer', async () => {
    const bytes = await makeScriptPdf()
    await importPdfText(bytes)
    expect(bytes.byteLength).toBeGreaterThan(0)
  })

  it('can insert blank lines at large vertical gaps', async () => {
    const lines = groupIntoLines([
      { str: 'HAMLET', x: 200, baseline: 700, width: 50, size: 12 },
      { str: 'Words.', x: 72, baseline: 686, width: 40, size: 12 },
      { str: 'OPHELIA', x: 200, baseline: 640, width: 50, size: 12 },
    ])
    expect(lines.map((l) => l.text)).toEqual(['HAMLET', 'Words.', 'OPHELIA'])
    const pages = [{ pageIndex: 0, width: 612, height: 792, lines }]
    expect(pagesToText(pages, {})).toBe('HAMLET\nWords.\nOPHELIA')
    expect(pagesToText(pages, { blankLineOnGap: true })).toBe('HAMLET\nWords.\n\nOPHELIA')
  })

  it('merges runs on the same baseline and orders them by x', () => {
    const lines = groupIntoLines([
      { str: 'not to be', x: 150, baseline: 500.5, width: 50, size: 12 },
      { str: 'To be, or', x: 72, baseline: 500, width: 70, size: 12 },
    ])
    expect(lines).toHaveLength(1)
    expect(lines[0].text).toBe('To be, or not to be')
  })
})
