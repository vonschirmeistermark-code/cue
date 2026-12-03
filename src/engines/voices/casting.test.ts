import { describe, it, expect } from 'vitest'
import { castVoices, guessFromName, guessTraits, alternativesFor } from './casting'
import { NEURAL_VOICES, neuralVoiceById, describeVoice } from './catalog'

const g = (id: string) => neuralVoiceById(id)!

describe('guessing traits', () => {
  it('reads titles and names', () => {
    expect(guessFromName('LADY MACBETH')).toMatchObject({ gender: 'female', tone: 'grand' })
    expect(guessFromName('KING LEAR')).toMatchObject({ gender: 'male', tone: 'grand' })
    expect(guessFromName('Nurse')).toMatchObject({ gender: 'female', age: 'old', tone: 'comic' })
    expect(guessFromName('OPHELIA').gender).toBe('female')
    expect(guessFromName('Bottom')).toMatchObject({ gender: 'male', tone: 'comic' })
    expect(guessFromName('FIRST WITCH')).toMatchObject({ gender: 'female' })
    expect(guessFromName('Old Gobbo').age).toBe('old')
    expect(guessFromName('ZOG').gender).toBeUndefined()
  })
  it('uses pronouns in stage directions', () => {
    const lines = [
      { kind: 'direction' as const, text: 'Enter ZOG. She looks around, then sits.', sceneId: 's1' },
      { kind: 'direction' as const, text: 'BLIX enters; he is old and hobbles.', sceneId: 's1' },
    ]
    expect(guessTraits({ id: 'z', name: 'ZOG' }, lines).gender).toBe('female')
    expect(guessTraits({ id: 'b', name: 'BLIX' }, lines)).toMatchObject({ gender: 'male', age: 'old' })
  })
})

describe('castVoices', () => {
  const chars = [
    { id: 'h', name: 'HAMLET' },
    { id: 'o', name: 'OPHELIA' },
    { id: 'g', name: 'GERTRUDE' },
    { id: 'c', name: 'CLAUDIUS' },
    { id: 'p', name: 'POLONIUS' },
    { id: 'gd', name: 'GRAVEDIGGER' },
  ]
  const lines = chars.flatMap((c, i) =>
    Array.from({ length: 10 - i }, () => ({ kind: 'speech' as const, characterId: c.id, text: 'A line.', sceneId: 's1' })),
  )

  it('matches gender, skips my character and keeps voices distinct in a scene', () => {
    const { voices } = castVoices(chars, lines, { exclude: ['h'] })
    expect(voices.h).toBeUndefined()
    expect(g(voices.o).gender).toBe('female')
    expect(g(voices.g).gender).toBe('female')
    expect(g(voices.c).gender).toBe('male')
    expect(g(voices.p).gender).toBe('male')
    expect(new Set(Object.values(voices)).size).toBe(5)
    expect(g(voices.o).accent).toBe('british')
  })
  it('is deterministic and respects overrides', () => {
    const a = castVoices(chars, lines)
    expect(castVoices(chars, lines)).toEqual(a)
    const b = castVoices(chars, lines, { overrides: { o: 'kokoro:af_heart' } })
    expect(b.voices.o).toBe('af_heart')
    expect(Object.entries(b.voices).filter(([, v]) => v === 'af_heart')).toHaveLength(1)
  })
  it('reuses voices only across scenes when the cast is bigger than the pool', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: `SOLDIER ${i}` }))
    const ls = many.map((c, i) => ({ kind: 'speech' as const, characterId: c.id, text: 'Hail!', sceneId: i < 15 ? 'a' : 'b' }))
    const { voices } = castVoices(many, ls)
    for (const scene of ['a', 'b']) {
      const inScene = many.filter((_, i) => (i < 15 ? 'a' : 'b') === scene).map((c) => voices[c.id])
      // 15 characters, 9 male voices: men first, then the rest. Never more than needed duplicates.
      expect(new Set(inScene).size).toBe(Math.min(15, NEURAL_VOICES.length))
    }
  })
  it('alternatives put the best fit first', () => {
    const alts = alternativesFor({ gender: 'female', age: 'old', reasons: [] })
    expect(alts[0].gender).toBe('female')
    expect(describeVoice(g('bf_emma'))).toBe('Emma · British woman, warm')
  })
})
