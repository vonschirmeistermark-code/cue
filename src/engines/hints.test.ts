import { describe, it, expect } from 'vitest'
import { firstLetters, firstWords, hintAt, nextHintLevel, hiddenMask } from './hints'

describe('firstLetters', () => {
  it('reduces each word to its first letter', () => {
    expect(firstLetters('To be or not to be')).toBe('T b o n t b')
  })
  it('keeps punctuation and verse breaks', () => {
    expect(firstLetters('To be, or not to be: that is the question.\nWhether ’tis nobler')).toBe(
      'T b, o n t b: t i t q.\nW ’t n',
    )
  })
  it('handles leading punctuation, dashes and contractions', () => {
    expect(firstLetters('"Out, damned spot!" — out, I say!')).toBe('"O, d s!" — o, I s!')
    expect(firstLetters("I'll go")).toBe('I g')
  })
  it('can drop punctuation', () => {
    expect(firstLetters('To be, or not — to be!', { keepPunctuation: false })).toBe('T b o n t b')
  })
})

describe('hint ladder', () => {
  const line = 'Now is the winter of our discontent made glorious summer by this sun of York'
  it('walks hidden -> letters -> words -> full and stops', () => {
    expect(nextHintLevel('hidden')).toBe('letters')
    expect(nextHintLevel('letters')).toBe('words')
    expect(nextHintLevel('words')).toBe('full')
    expect(nextHintLevel('full')).toBe('full')
  })
  it('renders each level', () => {
    expect(hintAt(line, 'hidden')).toBe('')
    expect(hintAt(line, 1)).toBe('N i t w o o d m g s b t s o Y')
    expect(hintAt(line, 'words')).toBe('Now is the …')
    expect(hintAt(line, 'full')).toBe(line)
  })
  it('first words scales and keeps short lines whole', () => {
    expect(firstWords('Yes.')).toBe('Yes.')
    expect(firstWords('Go, get thee gone')).toBe('Go, get …')
    expect(firstWords('One two three four', 3)).toBe('One two three …')
  })
  it('masks per word', () => {
    expect(hiddenMask('a b\nc')).toBe('▁▁ ▁▁\n▁▁')
  })
})
