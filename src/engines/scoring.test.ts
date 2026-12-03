import { describe, it, expect } from 'vitest'
import { scoreAttempt, ratingFromAccuracy, editDistance } from './scoring'
import { tokenize } from './text'

const statuses = (r: ReturnType<typeof scoreAttempt>) => r.words.map((w) => `${w.status}:${w.word}`)

describe('tokenize', () => {
  it('ignores case and punctuation', () => {
    expect(tokenize('To be, OR not — to be!').map((t) => t.norm)).toEqual(['to', 'be', 'or', 'not', 'to', 'be'])
    expect(tokenize('’Tis   nobler...').map((t) => t.norm)).toEqual(['tis', 'nobler'])
  })
})

describe('scoreAttempt', () => {
  const line = 'To be, or not to be: that is the question.'
  it('perfect ignoring punctuation and case', () => {
    const r = scoreAttempt(line, 'to be or not to be that is the question')
    expect(r.accuracy).toBe(100)
    expect(r.words.every((w) => w.status === 'match')).toBe(true)
    expect(r.words[1].word).toBe('be,') // shows the script's own word
  })
  it('a skipped word does not cascade', () => {
    const r = scoreAttempt(line, 'to be or to be that is the question')
    expect(statuses(r)).toEqual([
      'match:To', 'match:be,', 'match:or', 'missing:not', 'match:to', 'match:be:', 'match:that', 'match:is', 'match:the', 'match:question.',
    ])
    expect(r.accuracy).toBe(90)
  })
  it('flags wrong and extra words', () => {
    const r = scoreAttempt('Get thee to a nunnery', 'go get thee to the nunnery')
    expect(statuses(r)).toEqual(['extra:go', 'match:Get', 'match:thee', 'match:to', 'wrong:a', 'match:nunnery'])
    expect(r.words[4].said).toBe('the')
    expect(r.accuracy).toBe(70) // 4/5 matched, minus half an extra
  })
  it('gives half credit for near misses', () => {
    const r = scoreAttempt('Tomorrow and tomorrow and tomorrow', 'tomorow and tomorrow and tomorrow')
    expect(r.words[0]).toMatchObject({ status: 'close', said: 'tomorow' })
    expect(r.accuracy).toBe(90)
    expect(scoreAttempt('Tomorrow', 'tomorow', { allowClose: false }).accuracy).toBe(0)
  })
  it('handles digits said by speech recognisers', () => {
    expect(scoreAttempt('I have two sons', 'I have 2 sons').accuracy).toBe(100)
  })
  it('handles empty input', () => {
    expect(scoreAttempt('Hello there', '').accuracy).toBe(0)
    expect(scoreAttempt('', '').accuracy).toBe(100)
    expect(scoreAttempt('a b', 'x y z w q').accuracy).toBe(0)
  })
  it('suggests a rating', () => {
    expect(ratingFromAccuracy(100)).toBe('got')
    expect(ratingFromAccuracy(80)).toBe('shaky')
    expect(ratingFromAccuracy(40)).toBe('missed')
  })
  it('edit distance', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3)
  })
})
