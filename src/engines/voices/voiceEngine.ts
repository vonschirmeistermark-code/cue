// One TTS for the app: natural (Kokoro) voices when they're on, system voices otherwise.
// Voice ids starting "kokoro:" go to Kokoro; anything else goes to the system voice.
import { createTTS, type SpeakOptions, type TTS, type VoiceInfo } from '../speech'
import { NEURAL_PREFIX } from './catalog'
import type { NeuralTTS } from './neuralTTS'

export interface VoiceEngine extends TTS {
  readonly neural: NeuralTTS | null
  /** True when natural voices are loaded and will be used. */
  readonly natural: boolean
  prefetch(text: string, opts?: SpeakOptions): void
}

export function createVoiceEngine(system: TTS, neural: NeuralTTS | null): VoiceEngine {
  const routeNeural = (id?: string) => !!neural && neural.state === 'ready' && (!id || id.startsWith(NEURAL_PREFIX))
  return {
    get supported() {
      return system.supported || !!neural
    },
    neural,
    get natural() {
      return !!neural && neural.state === 'ready'
    },
    async voices(): Promise<VoiceInfo[]> {
      const sys = await system.voices()
      return neural && neural.state === 'ready' ? [...(await neural.voices()), ...sys] : sys
    },
    async speak(text, opts = {}) {
      if (routeNeural(opts.voiceId)) {
        try {
          return await neural!.speak(text, opts)
        } catch {
          /* fall through to the system voice */
        }
      }
      const voiceId = opts.voiceId?.startsWith(NEURAL_PREFIX) ? undefined : opts.voiceId
      return system.speak(text, { ...opts, voiceId })
    },
    prefetch(text, opts = {}) {
      if (routeNeural(opts.voiceId)) neural!.prefetch(text, opts)
    },
    cancel() {
      neural?.cancel()
      system.cancel()
    },
    pause() {
      neural?.pause()
      system.pause()
    },
    resume() {
      neural?.resume()
      system.resume()
    },
  }
}

let shared: VoiceEngine | null = null

/** The app-wide engine. Natural voices are created lazily (the model only downloads when asked). */
export async function getVoiceEngine(): Promise<VoiceEngine> {
  if (shared) return shared
  // The Claude artifact preview can't download the model, so it only gets system voices.
  if (import.meta.env.VITE_ARTIFACT === '1') return (shared = createVoiceEngine(createTTS(), null))
  const [{ createNeuralTTS, createWebAudioPlayer }, { createWorkerBackend }] = await Promise.all([import('./neuralTTS'), import('./workerBackend')])
  const neural = typeof Worker !== 'undefined' && typeof AudioContext !== 'undefined' ? createNeuralTTS(createWorkerBackend(), createWebAudioPlayer()) : null
  shared = createVoiceEngine(createTTS(), neural)
  return shared
}
