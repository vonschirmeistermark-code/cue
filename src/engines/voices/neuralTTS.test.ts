import { describe, it, expect, vi } from 'vitest'
import { createNeuralTTS, type AudioPlayer, type NeuralBackend } from './neuralTTS'

function fakes(opts: { failLoad?: boolean; chunkDelay?: number } = {}) {
  const generated: string[] = []
  const played: string[] = []
  const backend: NeuralBackend = {
    async load(onProgress) {
      onProgress(0.5)
      if (opts.failLoad) throw new Error('offline')
      onProgress(1)
    },
    async *generate(text, voice, speed, signal) {
      generated.push(`${voice}@${speed}:${text}`)
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (signal.aborted) return
        await new Promise((r) => setTimeout(r, opts.chunkDelay ?? 1))
        const a = new Float32Array(4)
        ;(a as any).label = sentence
        yield { audio: a, sampleRate: 24000 }
      }
    },
  }
  const player: AudioPlayer = {
    async play(audio, _sr, signal) {
      if (signal.aborted) return
      played.push((audio as any).label)
      await new Promise((r) => setTimeout(r, 2))
    },
    stop: vi.fn(),
  }
  return { backend, player, generated, played }
}

describe('neural TTS', () => {
  it('loads with progress, lists tagged voices', async () => {
    const f = fakes()
    const tts = createNeuralTTS(f.backend, f.player)
    const seen: number[] = []
    tts.subscribe(() => seen.push(tts.progress))
    expect(tts.state).toBe('off')
    await tts.load()
    expect(tts.state).toBe('ready')
    expect(seen).toContain(0.5)
    const vs = await tts.voices()
    expect(vs.length).toBe(20)
    expect(vs[0].id).toBe('kokoro:bf_emma')
  })
  it('plays every sentence in order with the chosen voice and speed', async () => {
    const f = fakes()
    const tts = createNeuralTTS(f.backend, f.player)
    expect(await tts.speak('Hello there. How are you? Fine!', { voiceId: 'kokoro:bm_george', rate: 1.2 })).toBe('ended')
    expect(f.generated).toEqual(['bm_george@1.2:Hello there. How are you? Fine!'])
    expect(f.played).toEqual(['Hello there.', 'How are you?', 'Fine!'])
  })
  it('prefetch generates once and speak reuses it', async () => {
    const f = fakes()
    const tts = createNeuralTTS(f.backend, f.player)
    await tts.load()
    tts.prefetch('Next line.', { voiceId: 'kokoro:bf_lily' })
    await new Promise((r) => setTimeout(r, 10))
    await tts.speak('Next line.', { voiceId: 'kokoro:bf_lily' })
    expect(f.generated).toHaveLength(1)
    expect(f.played).toEqual(['Next line.'])
  })
  it('cancel stops mid-line', async () => {
    const f = fakes({ chunkDelay: 20 })
    const tts = createNeuralTTS(f.backend, f.player)
    await tts.load()
    const ac = new AbortController()
    const p = tts.speak('One. Two. Three. Four.', { signal: ac.signal })
    await new Promise((r) => setTimeout(r, 30))
    ac.abort()
    expect(await p).toBe('cancelled')
    expect(f.played.length).toBeLessThan(4)
  })
  it('unknown voice falls back to the default; load errors surface', async () => {
    const f = fakes()
    const tts = createNeuralTTS(f.backend, f.player)
    await tts.speak('Hi.', { voiceId: 'Samantha' })
    expect(f.generated[0]).toMatch(/^bf_emma@1:/)
    const bad = createNeuralTTS(fakes({ failLoad: true }).backend, f.player)
    await expect(bad.load()).rejects.toThrow('offline')
    expect(bad.state).toBe('error')
    expect(bad.error).toBe('offline')
  })
})
