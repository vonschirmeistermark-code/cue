import { describe, it, expect, vi } from 'vitest'
import { createVoiceEngine } from './voiceEngine'
import type { TTS } from '../speech'
import type { NeuralTTS } from './neuralTTS'

const sys = (): TTS => ({
  supported: true,
  voices: async () => [{ id: 'Daniel', name: 'Daniel', lang: 'en-GB', isDefault: true, local: true }],
  speak: vi.fn(async () => 'ended' as const),
  cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(),
})
const neural = (state: NeuralTTS['state'], fail = false): NeuralTTS => ({
  supported: true, state, progress: 1, load: vi.fn(async () => {}), subscribe: () => () => {},
  voices: async () => [{ id: 'kokoro:bf_emma', name: 'Emma', lang: 'en-GB', isDefault: true, local: true }],
  speak: vi.fn(async () => { if (fail) throw new Error('boom'); return 'ended' as const }),
  prefetch: vi.fn(), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(),
})

describe('voice engine', () => {
  it('routes kokoro voices to the neural engine when ready', async () => {
    const s = sys(); const n = neural('ready')
    const e = createVoiceEngine(s, n)
    await e.speak('Hi', { voiceId: 'kokoro:bm_george' })
    expect(n.speak).toHaveBeenCalled()
    await e.speak('Hi', { voiceId: 'Daniel' })
    expect(s.speak).toHaveBeenCalledWith('Hi', { voiceId: 'Daniel' })
    expect((await e.voices()).map((v) => v.id)).toEqual(['kokoro:bf_emma', 'Daniel'])
  })
  it('falls back to the system voice when natural voices are off or fail', async () => {
    const s = sys()
    await createVoiceEngine(s, neural('off')).speak('Hi', { voiceId: 'kokoro:bf_emma' })
    expect(s.speak).toHaveBeenLastCalledWith('Hi', { voiceId: undefined })
    await createVoiceEngine(s, neural('ready', true)).speak('Yo', { voiceId: 'kokoro:bf_emma' })
    expect(s.speak).toHaveBeenLastCalledWith('Yo', { voiceId: undefined })
    expect((await createVoiceEngine(s, neural('off')).voices()).map((v) => v.id)).toEqual(['Daniel'])
  })
})
