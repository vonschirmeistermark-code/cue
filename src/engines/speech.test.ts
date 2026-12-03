import { describe, it, expect, vi } from 'vitest'
import { createTTS, createRecognizer, sortVoices, bestAlternative, recognitionErrorMessage } from './speech'
import { scoreAttempt } from './scoring'

class FakeUtter {
  voice: any = null; lang = ''; rate = 1; pitch = 1; volume = 1
  onend: any = null; onerror: any = null
  text: string
  constructor(text: string) { this.text = text }
}
function fakeSynth(voices: any[]) {
  const spoken: FakeUtter[] = []
  return {
    spoken,
    synth: {
      getVoices: () => voices,
      addEventListener: () => {}, removeEventListener: () => {},
      speak: (u: FakeUtter) => { spoken.push(u); setTimeout(() => u.onend?.(), 0) },
      cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(),
    },
  }
}
const V = (name: string, lang: string, local = true) => ({ voiceURI: name, name, lang, default: false, localService: local })

describe('TTS', () => {
  it('reports unsupported and resolves harmlessly', async () => {
    const t = createTTS({})
    expect(t.supported).toBe(false)
    expect(await t.speak('hi')).toBe('ended')
  })
  it('speaks with chosen voice and clamped rate', async () => {
    const { synth, spoken } = fakeSynth([V('Daniel', 'en-GB'), V('Alex', 'en-US')])
    const t = createTTS({ speechSynthesis: synth as any, SpeechSynthesisUtterance: FakeUtter as any })
    const vs = await t.voices()
    expect(vs[0].name).toBe('Daniel')
    expect(await t.speak('Hello', { voiceId: 'Alex', rate: 5 })).toBe('ended')
    expect(spoken[0].voice.name).toBe('Alex')
    expect(spoken[0].rate).toBe(2)
  })
  it('abort cancels', async () => {
    const { synth } = fakeSynth([V('Daniel', 'en-GB')])
    synth.speak = () => {} // never ends
    const t = createTTS({ speechSynthesis: synth as any, SpeechSynthesisUtterance: FakeUtter as any })
    const ac = new AbortController()
    const p = t.speak('Long speech', { signal: ac.signal })
    await new Promise((r) => setTimeout(r, 0))
    ac.abort()
    expect(await p).toBe('cancelled')
    expect(synth.cancel).toHaveBeenCalled()
  })
  it('sorts voices: en-GB, enhanced, local first', () => {
    const vs = sortVoices([
      { id: '1', name: 'Amelie', lang: 'fr-FR', isDefault: false, local: true },
      { id: '2', name: 'Alex', lang: 'en-US', isDefault: false, local: true },
      { id: '3', name: 'Daniel', lang: 'en-GB', isDefault: false, local: true },
      { id: '4', name: 'Serena (Enhanced)', lang: 'en-GB', isDefault: false, local: true },
    ])
    expect(vs.map((v) => v.name)).toEqual(['Serena (Enhanced)', 'Daniel', 'Alex', 'Amelie'])
  })
})

function fakeRecClass(script: (rec: any) => void) {
  return class {
    lang = ''; continuous = false; interimResults = false; maxAlternatives = 1
    onresult: any = null; onerror: any = null; onend: any = null
    start() { setTimeout(() => script(this), 0) }
    stop() { this.onend?.() }
    abort() { this.onerror?.({ error: 'aborted' }); this.onend?.() }
  }
}
const res = (isFinal: boolean, ...alts: string[]) => Object.assign(alts.map((t) => ({ transcript: t, confidence: 0.9 })), { isFinal })

describe('Recognizer', () => {
  it('falls back gracefully when unsupported', async () => {
    const r = createRecognizer({})
    expect(r.supported).toBe(false)
    expect(await r.listen()).toEqual({ ok: false, error: 'unsupported' })
    expect(recognitionErrorMessage('unsupported')).toMatch(/Type it/)
  })
  it('collects interim and final results, with alternatives', async () => {
    const interim: string[] = []
    const Rec = fakeRecClass((rec) => {
      rec.onresult({ results: [res(false, 'to be')] })
      rec.onresult({ results: [res(true, 'to be or not'), res(true, 'to bee', 'to be')] })
      rec.onend()
    })
    const r = createRecognizer({ webkitSpeechRecognition: Rec as any })
    const out = await r.listen({ onInterim: (t) => interim.push(t) })
    expect(interim[0]).toBe('to be')
    expect(out).toEqual({ ok: true, result: { transcript: 'to be or not to bee', alternatives: ['to be or not to bee', 'to be or not to be'], confidence: 0.9 } })
    if (out.ok) {
      const best = bestAlternative(out.result.alternatives, (s) => scoreAttempt('To be or not to be', s).accuracy)
      expect(best).toBe('to be or not to be')
    }
  })
  it('maps permission errors', async () => {
    const Rec = fakeRecClass((rec) => { rec.onerror({ error: 'not-allowed' }); rec.onend() })
    expect(await createRecognizer({ SpeechRecognition: Rec as any }).listen()).toEqual({ ok: false, error: 'not-allowed' })
  })
  it('stops after silence', async () => {
    vi.useFakeTimers()
    const Rec = fakeRecClass((rec) => rec.onresult({ results: [res(true, 'hello')] }))
    const p = createRecognizer({ SpeechRecognition: Rec as any }).listen({ silenceMs: 1000 })
    await vi.advanceTimersByTimeAsync(1100)
    expect(await p).toMatchObject({ ok: true, result: { transcript: 'hello' } })
    vi.useRealTimers()
  })
})
