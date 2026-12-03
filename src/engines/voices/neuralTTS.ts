// Natural (neural) voices: Kokoro running locally, behind the same TTS interface as system voices.
import type { SpeakOptions, TTS, VoiceInfo } from '../speech'
import { NEURAL_PREFIX, NEURAL_VOICES, describeVoice, neuralVoiceById } from './catalog'

/** Produces audio for a line, sentence by sentence. The real one is a Web Worker running Kokoro. */
export interface NeuralBackend {
  load(onProgress: (fraction: number) => void): Promise<void>
  generate(text: string, voice: string, speed: number, signal: AbortSignal): AsyncIterable<{ audio: Float32Array; sampleRate: number }>
}

/** Plays audio chunks back to back. The real one uses Web Audio. */
export interface AudioPlayer {
  play(audio: Float32Array, sampleRate: number, signal: AbortSignal): Promise<void>
  stop(): void
}

export type NeuralState = 'off' | 'loading' | 'ready' | 'error'

export interface NeuralTTS extends TTS {
  readonly state: NeuralState
  readonly progress: number
  readonly error?: string
  /** Download (first time) and start the voice model. Safe to call repeatedly. */
  load(): Promise<void>
  /** Generate a line ahead of time so it starts instantly when its turn comes. */
  prefetch(text: string, opts?: SpeakOptions): void
  subscribe(fn: () => void): () => void
}

type Chunk = { audio: Float32Array; sampleRate: number }

const key = (text: string, voice: string, speed: number) => `${voice}|${speed.toFixed(2)}|${text}`
const stripPrefix = (id: string) => id.replace(NEURAL_PREFIX, '')

export function createNeuralTTS(backend: NeuralBackend, player: AudioPlayer, opts: { defaultVoice?: string; cacheSize?: number } = {}): NeuralTTS {
  let state: NeuralState = 'off'
  let progress = 0
  let error: string | undefined
  let loading: Promise<void> | null = null
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((f) => f())
  const current = new Set<AbortController>()
  // Prefetched or in-flight generations. Chunks arrive while earlier ones play.
  interface Entry {
    chunks: Chunk[]
    finished: boolean
    failed?: unknown
    waiters: Set<() => void>
    ac: AbortController
  }
  const cache = new Map<string, Entry>()
  const cacheSize = opts.cacheSize ?? 6
  const defaultVoice = opts.defaultVoice ?? 'bf_emma'

  function start(text: string, voice: string, speed: number): Entry {
    const k = key(text, voice, speed)
    const hit = cache.get(k)
    if (hit && !hit.failed && !hit.ac.signal.aborted) {
      cache.delete(k)
      cache.set(k, hit) // LRU bump
      return hit
    }
    const e: Entry = { chunks: [], finished: false, waiters: new Set(), ac: new AbortController() }
    const wake = () => {
      e.waiters.forEach((w) => w())
      e.waiters.clear()
    }
    void (async () => {
      try {
        for await (const c of backend.generate(text, voice, speed, e.ac.signal)) {
          e.chunks.push(c)
          wake()
        }
      } catch (err) {
        e.failed = err
        cache.delete(k)
      } finally {
        e.finished = true
        wake()
      }
    })()
    cache.set(k, e)
    while (cache.size > cacheSize) {
      const [oldKey, old] = cache.entries().next().value!
      old.ac.abort()
      cache.delete(oldKey)
    }
    return e
  }

  const tts: NeuralTTS = {
    supported: true,
    get state() {
      return state
    },
    get progress() {
      return progress
    },
    get error() {
      return error
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    load() {
      if (state === 'ready') return Promise.resolve()
      if (loading) return loading
      state = 'loading'
      error = undefined
      emit()
      loading = backend
        .load((f) => {
          progress = f
          emit()
        })
        .then(() => {
          state = 'ready'
          progress = 1
          emit()
        })
        .catch((e) => {
          state = 'error'
          error = e instanceof Error ? e.message : String(e)
          loading = null
          emit()
          throw e
        })
      return loading
    },
    async voices(): Promise<VoiceInfo[]> {
      return NEURAL_VOICES.map((v) => ({
        id: NEURAL_PREFIX + v.id,
        name: describeVoice(v),
        lang: v.accent === 'british' ? 'en-GB' : 'en-US',
        isDefault: v.id === defaultVoice,
        local: true,
      }))
    },
    prefetch(text, o = {}) {
      if (state !== 'ready' || !text.trim()) return
      start(text, voiceOf(o.voiceId), o.rate ?? 1)
    },
    async speak(text, o = {}) {
      if (!text.trim()) return 'ended'
      if (state !== 'ready') await tts.load()
      const ac = new AbortController()
      current.add(ac)
      const onAbort = () => ac.abort()
      o.signal?.addEventListener('abort', onAbort)
      try {
        const entry = start(text, voiceOf(o.voiceId), o.rate ?? 1)
        let i = 0
        while (!ac.signal.aborted) {
          if (i < entry.chunks.length) {
            await player.play(entry.chunks[i].audio, entry.chunks[i].sampleRate, ac.signal)
            i++
          } else if (entry.finished) {
            if (entry.failed) throw entry.failed
            break
          } else {
            await new Promise<void>((res) => {
              entry.waiters.add(res)
              ac.signal.addEventListener('abort', () => res(), { once: true })
            })
          }
        }
        return ac.signal.aborted ? 'cancelled' : 'ended'
      } finally {
        o.signal?.removeEventListener('abort', onAbort)
        current.delete(ac)
      }
    },
    cancel() {
      current.forEach((ac) => ac.abort())
      player.stop()
    },
    pause() {
      tts.cancel()
    },
    resume() {},
  }

  function voiceOf(id?: string) {
    const v = id && neuralVoiceById(stripPrefix(id))
    return v ? v.id : defaultVoice
  }

  return tts
}

/** Web Audio player: one shared AudioContext, created on first use (after a user gesture). */
export function createWebAudioPlayer(): AudioPlayer {
  let ctx: AudioContext | null = null
  let src: AudioBufferSourceNode | null = null
  return {
    play(audio, sampleRate, signal) {
      return new Promise<void>((resolve) => {
        if (signal.aborted) return resolve()
        ctx ??= new AudioContext()
        void ctx.resume()
        const buf = ctx.createBuffer(1, audio.length, sampleRate)
        buf.getChannelData(0).set(audio)
        const node = ctx.createBufferSource()
        node.buffer = buf
        node.connect(ctx.destination)
        src = node
        const done = () => {
          signal.removeEventListener('abort', stop)
          if (src === node) src = null
          resolve()
        }
        const stop = () => {
          try {
            node.stop()
          } catch {
            /* already stopped */
          }
          done()
        }
        node.onended = done
        signal.addEventListener('abort', stop, { once: true })
        node.start()
      })
    },
    stop() {
      try {
        src?.stop()
      } catch {
        /* not playing */
      }
      src = null
    },
  }
}
