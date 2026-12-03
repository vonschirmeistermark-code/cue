import { describe, expect, it } from 'vitest'
import { matchLinesToPdf, normaliseTokens } from './anchor'
import { importPdfText } from './importPdf'
import { makeScriptPdf } from './testFixtures'

describe('normaliseTokens', () => {
  it('strips punctuation, case, accents and curly quotes', () => {
    expect(normaliseTokens('Whether ‘tis NOBLER — café!')).toEqual(['whether', 'tis', 'nobler', 'cafe'])
  })
})

describe('matchLinesToPdf', () => {
  it('places script lines where they appear in the PDF', async () => {
    const { pages } = await importPdfText(await makeScriptPdf())
    const lines = [
      { id: 'l1', text: 'To be, or not to be, that is the question:\nWhether ’tis nobler in the mind to suffer\nThe slings and arrows of outrageous fortune,' },
      { id: 'l2', text: 'Good my lord, how does your honour for this many a day?' },
      { id: 'l3', text: 'I humbly thank you; well, well, well.' },
      { id: 'missing', text: 'Something that is not in the PDF at all, nowhere.' },
      { id: 'l4', text: 'My lord, I have remembrances of yours' },
    ]
    const m = matchLinesToPdf(lines, pages)
    expect(m.get('missing')).toBeUndefined()

    const l1 = m.get('l1')!
    expect(l1.pageIndex).toBe(0)
    const p0 = pages[0].lines
    // Spans the three verse lines (indices 2..4).
    expect(l1.anchor.y).toBeCloseTo(p0[4].y, 3)
    expect(l1.anchor.y + l1.anchor.height).toBeCloseTo(p0[2].y + p0[2].height, 3)

    const l2 = m.get('l2')!
    expect(l2.pageIndex).toBe(0)
    expect(l2.anchor.y).toBeCloseTo(p0[6].y, 3)

    expect(m.get('l3')!.pageIndex).toBe(1)
    expect(m.get('l3')!.anchor.y).toBeCloseTo(pages[1].lines[0].y, 3)
    expect(m.get('l4')!.anchor.y).toBeCloseTo(pages[1].lines[1].y, 3)
  })

  it('tolerates small typos and keeps order for repeated short lines', () => {
    const mk = (texts: string[]) => [
      { pageIndex: 0, lines: texts.map((text, i) => ({ text, x: 0, y: 700 - i * 20, width: 100, height: 14 })) },
    ]
    const pages = mk(['A: Yes.', 'B: The slings and arrows of outrageous fortune', 'A: Yes.'])
    const m = matchLinesToPdf(
      [
        { id: 'a', text: 'Yes.' },
        { id: 'b', text: 'The slings and arows of outragous fortune' },
        { id: 'c', text: 'Yes.' },
      ],
      pages,
    )
    expect(m.get('a')!.anchor.y).toBe(700)
    expect(m.get('b')!.anchor.y).toBe(680)
    expect(m.get('c')!.anchor.y).toBe(660)
  })
})
