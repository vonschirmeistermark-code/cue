import { describe, expect, it } from 'vitest'
import { parseScript } from './parser'
import { SAMPLE_COLON } from './samples'
import {
  joinWithPrevious,
  lineCounts,
  mergeCharacters,
  mergeSceneIntoPrevious,
  reassignLine,
  splitSceneAt,
  suggestMerges,
} from './scriptOps'
import type { Script } from './types'

const make = (text: string): Script => ({ id: 'x', title: 't', createdAt: 0, updatedAt: 0, ...parseScript(text) })

describe('script ops', () => {
  const s = make(SAMPLE_COLON)
  const id = (n: string) => s.characters.find((c) => c.name === n)!.id

  it('suggests and merges BOTTOM / Bottom', () => {
    const sug = suggestMerges(s)
    expect(sug.map(([a, b]) => [a.name, b.name])).toContainEqual(['BOTTOM', 'Bottom'])
    const m = mergeCharacters(s, [id('Bottom')], id('BOTTOM'))
    expect(m.characters.find((c) => c.name === 'Bottom')).toBeUndefined()
    expect(lineCounts(m).get(id('BOTTOM'))).toBe(12)
  })

  it('suggests abbreviations', () => {
    const t = make('HAMLET: a\nHAM: b\nHAMLET: c\nHORATIO: d')
    expect(suggestMerges(t).map(([a, b]) => [a.name, b.name])).toEqual([['HAMLET', 'HAM']])
  })

  it('reassigns a line to another speaker or to a direction', () => {
    const line = s.lines.find((l) => l.text === 'Here, Peter Quince.')!
    const r = reassignLine(s, line.id, id('SNOUT'))
    expect(r.lines.find((l) => l.id === line.id)!.characterId).toBe(id('SNOUT'))
    const d = reassignLine(s, line.id, null)
    expect(d.lines.find((l) => l.id === line.id)).toMatchObject({ kind: 'direction' })
    expect(d.lines.find((l) => l.id === line.id)!.characterId).toBeUndefined()
  })

  it('joins a split speech', () => {
    const t = make('ANNA: one\nBEN: two\nANNA: three')
    const j = joinWithPrevious(t, t.lines[1].id)
    expect(j.lines).toHaveLength(2)
    expect(j.lines[0].text).toBe('one\ntwo')
  })

  it('splits and re-merges scenes', () => {
    const t = make('ANNA: one\nBEN: two\nANNA: three')
    const sp = splitSceneAt(t, t.lines[1].id, 'Scene 2')
    expect(sp.scenes.map((x) => x.title)).toEqual(['Whole script', 'Scene 2'])
    expect(sp.lines.map((l) => l.sceneId)).toEqual([sp.scenes[0].id, sp.scenes[1].id, sp.scenes[1].id])
    const back = mergeSceneIntoPrevious(sp, sp.scenes[1].id)
    expect(back.scenes).toHaveLength(1)
    expect(new Set(back.lines.map((l) => l.sceneId)).size).toBe(1)
  })
})
