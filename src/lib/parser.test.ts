import { describe, expect, it } from 'vitest'
import { extractInline, parseHeading, parseScript } from './parser'
import { SAMPLE_COLON, SAMPLE_OWNLINE, SAMPLE_PERIOD } from './samples'

const speeches = (r: ReturnType<typeof parseScript>) =>
  r.lines
    .filter((l) => l.kind === 'speech')
    .map((l) => ({ who: r.characters.find((c) => c.id === l.characterId)!.name, text: l.text, notes: l.inlineDirections }))

describe('headings', () => {
  it('parses act/scene variants', () => {
    expect(parseHeading('ACT I')).toEqual({ act: 'I' })
    expect(parseHeading("SCENE II. Capulet's orchard.")).toEqual({ scene: 'II', rest: "Capulet's orchard." })
    expect(parseHeading('ACT 1, SCENE 7')).toMatchObject({ act: '1', scene: '7' })
    expect(parseHeading('Act One')).toEqual({ act: 'One' })
    expect(parseHeading('Prologue')).toEqual({ label: 'Prologue' })
    expect(parseHeading('Scene of the crime is here')).toBeNull()
  })
})

describe('inline directions', () => {
  it('pulls bracketed text out of a speech', () => {
    expect(extractInline('(aside) Hello there [laughs]')).toEqual({ text: 'Hello there', notes: ['aside', 'laughs'] })
    expect(extractInline('I _whispers_ know')).toEqual({ text: 'I know', notes: ['whispers'] })
  })
})

describe('NAME: line format', () => {
  const r = parseScript(SAMPLE_COLON)
  it('detects the format and characters', () => {
    expect(r.format).toBe('colon')
    expect(r.characters.map((c) => c.name)).toEqual(
      expect.arrayContaining(['QUINCE', 'BOTTOM', 'Bottom', 'FLUTE', 'SNOUT', 'STARVELING']),
    )
  })
  it('splits into scenes from headings', () => {
    expect(r.scenes.map((s) => s.title)).toEqual([
      "Act I, Scene II — Athens. Quince's house",
      'Act III, Scene I — A wood near Athens',
    ])
  })
  it('keeps stage directions separate', () => {
    const s = speeches(r)
    const bottom = s.find((x) => x.text.startsWith('That will ask'))!
    expect(bottom.text).not.toContain('To the others')
    expect(bottom.notes).toEqual(['To the others'])
    expect(r.lines.filter((l) => l.kind === 'direction').map((l) => l.text)).toContain(
      'Enter QUINCE, SNUG, BOTTOM, FLUTE, SNOUT, and STARVELING',
    )
  })
  it('counts speeches', () => {
    expect(speeches(r).filter((x) => x.who === 'BOTTOM')).toHaveLength(11)
  })
})

describe('NAME. line format', () => {
  const r = parseScript(SAMPLE_PERIOD)
  it('detects format and joins verse', () => {
    expect(r.format).toBe('period')
    expect(r.characters.map((c) => c.name)).toEqual(['ROMEO', 'JULIET', 'NURSE'])
    const s = speeches(r)
    expect(s[0]).toMatchObject({ who: 'ROMEO', text: 'He jests at scars that never felt a wound.' })
    // verse after the mid-speech direction resumes Romeo
    expect(s[1].who).toBe('ROMEO')
    expect(s[1].text.split('\n')).toHaveLength(5)
    expect(s.find((x) => x.text.startsWith("'Tis but"))!.text.split('\n')).toHaveLength(7)
    expect(s.find((x) => x.text.startsWith('Shall I hear'))!.notes).toEqual(['Aside'])
  })
  it('treats Enter/Exit as directions', () => {
    const dirs = r.lines.filter((l) => l.kind === 'direction').map((l) => l.text)
    expect(dirs).toContain('Enter Romeo.')
    expect(dirs).toContain('Exit.')
    expect(dirs).toContain('Juliet appears above at a window.')
  })
})

describe('NAME on its own line format', () => {
  const r = parseScript(SAMPLE_OWNLINE)
  it('detects format and speeches', () => {
    expect(r.format).toBe('ownline')
    expect(r.characters.map((c) => c.name)).toEqual(['MACBETH', 'LADY MACBETH'])
    const s = speeches(r)
    expect(s).toHaveLength(10)
    expect(s[0]).toMatchObject({ who: 'MACBETH', text: 'How now! what news?' })
    expect(s[4].text.split('\n')).toHaveLength(5)
  })
  it('turns a parenthetical under the name into a note', () => {
    const s = speeches(r).find((x) => x.text.startsWith('What beast'))!
    expect(s.notes).toEqual(['scornfully'])
  })
  it('uses the combined act/scene heading', () => {
    expect(r.scenes.map((s) => s.title)).toEqual(['Act 1, Scene 7'])
    expect(r.lines.at(-1)).toMatchObject({ kind: 'direction', text: 'They exit.' })
  })
})

describe('edge cases', () => {
  it('handles a script with no headings', () => {
    const r = parseScript('ANNA: Hi.\nBEN: Hello.\nANNA: Bye.')
    expect(r.scenes).toEqual([{ id: 's1', title: 'Whole script' }])
    expect(r.lines).toHaveLength(3)
  })
  it('handles colon names with text on the next line', () => {
    const r = parseScript('ANNA:\nHi there.\n\nBEN:\nHello.')
    expect(speeches(r).map((x) => x.who + '|' + x.text)).toEqual(['ANNA|Hi there.', 'BEN|Hello.'])
  })
  it('reads mixed-case own-line names with a period (Gutenberg style)', () => {
    const r = parseScript('Hamlet.\nTo be, or not to be.\n\nOphelia.\nGood my lord.\n\nHamlet.\nI humbly thank you.')
    expect(r.characters.map((c) => c.name)).toEqual(['Hamlet', 'Ophelia'])
  })
  it('handles multi-line bracket directions', () => {
    const r = parseScript('ANNA: Hi.\n[She crosses to the window\nand looks out.]\nBEN: What?')
    expect(r.lines[1]).toMatchObject({ kind: 'direction', text: 'She crosses to the window and looks out.' })
  })
  it('handles an empty script', () => {
    expect(parseScript('').lines).toEqual([])
  })
})
