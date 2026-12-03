// Web Speech wrappers: text-to-speech for "Run the scene" and recognition for "Say it".
// Both take an injectable environment so they can be unit-tested and swapped for a native Mac backend later.

// ---------- Text to speech ----------

export interface VoiceInfo {
  id: string // voiceURI
  name: string
  lang: string
  isDefault: boolean
  local: boolean
}

export interface SpeakOptions {
  voiceId?: string
  /** 0.5..2, default 1 */
  rate?: number
  pitch?: number
  volume?: number
  signal?: AbortSignal
}

export interface TTS {
  readonly supported: boolean
  /** Resolves once the OS has loaded its voice list (Safari/WKWebView loads it lazily). */
  voices(): Promise<VoiceInfo[]>
  /** Resolves when the utterance ends (or is cancelled/aborted). Never rejects for "interrupted". */
  speak(text: string, opts?: SpeakOptions): Promise<'ended' | 'cancelled'>
  cancel(): void
  pause(): void
  resume(): void
}

interface SynthEnv {
  speechSynthesis?: SpeechSynthesis
  SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance
}

const toInfo = (v: SpeechSynthesisVoice): VoiceInfo => ({
  id: v.voiceURI, name: v.name, lang: v.lang, isDefault: v.default, local: v.localService,
})

/** Rank voices: English first (en-GB preferred), local/enhanced voices before network ones. */
export function sortVoices(voices: VoiceInfo[], preferLang = 'en-GB'): VoiceInfo[] {
  const base = preferLang.split('-')[0]
  const score = (v: VoiceInfo) =>
    (v.lang === preferLang ? 0 : v.lang.startsWith(base) ? 1 : 2) * 10 +
    (/enhanced|premium|siri/i.test(v.name) ? 0 : 1) * 2 + (v.local ? 0 : 1)
  return [...voices].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
}

export function createTTS(env: SynthEnv = globalThis as SynthEnv): TTS {
  const synth = env.speechSynthesis
  const Utter = env.SpeechSynthesisUtterance
  const supported = !!synth && !!Utter
  let cache: SpeechSynthesisVoice[] = []

  const loadVoices = (): Promise<SpeechSynthesisVoice[]> =>
    new Promise((resolve) => {
      if (!synth) return resolve([])
      const now = synth.getVoices()
      if (now.length) return resolve((cache = now))
      const done = () => {
        synth.removeEventListener?.('voiceschanged', done)
        resolve((cache = synth.getVoices()))
      }
      synth.addEventListener?.('voiceschanged', done)
      setTimeout(done, 1500) // some engines never fire the event
    })

  return {
    supported,
    async voices() {
      return sortVoices((await loadVoices()).map(toInfo))
    },
    async speak(text, opts = {}) {
      if (!supported || !text.trim()) return 'ended'
      if (!cache.length) await loadVoices()
      return new Promise((resolve) => {
        const u = new Utter!(text)
        const v = cache.find((x) => x.voiceURI === opts.voiceId)
        if (v) {
          u.voice = v
          u.lang = v.lang
        }
        u.rate = clamp(opts.rate ?? 1, 0.5, 2)
        u.pitch = opts.pitch ?? 1
        u.volume = opts.volume ?? 1
        let settled = false
        const finish = (r: 'ended' | 'cancelled') => {
          if (settled) return
          settled = true
          opts.signal?.removeEventListener('abort', onAbort)
          resolve(r)
        }
        const onAbort = () => {
          synth!.cancel()
          finish('cancelled')
        }
        if (opts.signal?.aborted) return finish('cancelled')
        opts.signal?.addEventListener('abort', onAbort)
        u.onend = () => finish('ended')
        u.onerror = (e) => finish((e as SpeechSynthesisErrorEvent).error === 'interrupted' || (e as SpeechSynthesisErrorEvent).error === 'canceled' ? 'cancelled' : 'ended')
        synth!.speak(u)
      })
    },
    cancel: () => synth?.cancel(),
    pause: () => synth?.pause(),
    resume: () => synth?.resume(),
  }
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

// ---------- Speech recognition ----------

export type RecognitionError =
  | 'unsupported'
  | 'not-allowed' // microphone or speech permission refused
  | 'no-speech'
  | 'network'
  | 'aborted'
  | 'audio-capture'
  | 'other'

export interface RecognitionResult {
  transcript: string
  /** Alternatives the engine offered, best first (we score against the best match). */
  alternatives: string[]
  confidence?: number
}

export interface ListenOptions {
  lang?: string
  /** Called with partial text while the actor speaks. */
  onInterim?: (text: string) => void
  /** Stop listening after this much silence once speech has started (default 1500 ms). */
  silenceMs?: number
  /** Hard cap (default 30 s). */
  maxMs?: number
  signal?: AbortSignal
}

export type ListenOutcome = { ok: true; result: RecognitionResult } | { ok: false; error: RecognitionError; message?: string }

export interface Recognizer {
  readonly supported: boolean
  /** Which backend: the browser's Web Speech API, a native Mac bridge, or none. */
  readonly backend: 'web' | 'native' | 'none'
  listen(opts?: ListenOptions): Promise<ListenOutcome>
  stop(): void
}

type SRConstructor = new () => SpeechRecognitionLike
interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: any) => void) | null
  onerror: ((e: any) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

interface RecEnv {
  SpeechRecognition?: SRConstructor
  webkitSpeechRecognition?: SRConstructor
}

const ERR_MAP: Record<string, RecognitionError> = {
  'not-allowed': 'not-allowed', 'service-not-allowed': 'not-allowed', 'no-speech': 'no-speech',
  network: 'network', aborted: 'aborted', 'audio-capture': 'audio-capture',
}

export function createRecognizer(env: RecEnv = globalThis as RecEnv): Recognizer {
  const Ctor = env.SpeechRecognition ?? env.webkitSpeechRecognition
  if (!Ctor) return unsupportedRecognizer
  let current: SpeechRecognitionLike | null = null

  return {
    supported: true,
    backend: 'web',
    stop: () => current?.stop(),
    listen(opts = {}) {
      return new Promise<ListenOutcome>((resolve) => {
        let rec: SpeechRecognitionLike
        try {
          rec = new Ctor()
        } catch (e) {
          return resolve({ ok: false, error: 'unsupported', message: String(e) })
        }
        current = rec
        rec.lang = opts.lang ?? 'en-GB'
        rec.continuous = true
        rec.interimResults = true
        rec.maxAlternatives = 3
        let finals: string[] = []
        let alts: string[] = []
        let confidence: number | undefined
        let interim = ''
        let error: RecognitionError | null = null
        let silence: ReturnType<typeof setTimeout> | undefined
        const hard = setTimeout(() => rec.stop(), opts.maxMs ?? 30_000)
        const armSilence = () => {
          clearTimeout(silence)
          silence = setTimeout(() => rec.stop(), opts.silenceMs ?? 1500)
        }
        const onAbort = () => rec.abort()
        if (opts.signal?.aborted) return resolve({ ok: false, error: 'aborted' })
        opts.signal?.addEventListener('abort', onAbort)

        rec.onresult = (e: any) => {
          interim = ''
          finals = []
          for (let i = 0; i < e.results.length; i++) {
            const r = e.results[i]
            if (r.isFinal) {
              finals.push(r[0].transcript)
              if (i === e.results.length - 1) {
                alts = Array.from({ length: r.length }, (_, k) => r[k].transcript as string)
                confidence = r[0].confidence
              }
            } else interim += r[0].transcript
          }
          opts.onInterim?.(join([...finals, interim]))
          armSilence()
        }
        rec.onerror = (e: any) => {
          error = ERR_MAP[e?.error] ?? 'other'
        }
        rec.onend = () => {
          clearTimeout(silence)
          clearTimeout(hard)
          opts.signal?.removeEventListener('abort', onAbort)
          current = null
          const transcript = join([...finals, interim])
          if (transcript) {
            const prefix = join(finals.slice(0, -1))
            const alternatives = alts.length > 1 ? alts.map((a) => join([prefix, a])) : [transcript]
            resolve({ ok: true, result: { transcript, alternatives, confidence } })
          } else resolve({ ok: false, error: error ?? 'no-speech' })
        }
        try {
          rec.start()
        } catch (e) {
          clearTimeout(hard)
          resolve({ ok: false, error: 'other', message: String(e) })
        }
      })
    },
  }
}

const join = (parts: string[]) => parts.map((s) => s.trim()).filter(Boolean).join(' ')

export const unsupportedRecognizer: Recognizer = {
  supported: false,
  backend: 'none',
  listen: async () => ({ ok: false, error: 'unsupported' }),
  stop: () => {},
}

/** Plain-English message for each failure, so Say it can fall back to Type it gracefully. */
export function recognitionErrorMessage(err: RecognitionError): string {
  switch (err) {
    case 'unsupported':
      return "Speech recognition isn't available here. Try Type it instead."
    case 'not-allowed':
      return 'Cue needs microphone and speech recognition access. Turn it on in System Settings › Privacy & Security.'
    case 'no-speech':
      return "Didn't catch that. Tap the mic and try again."
    case 'network':
      return 'Speech recognition needs a connection right now. Try Type it while offline.'
    case 'audio-capture':
      return 'No microphone found.'
    case 'aborted':
      return 'Stopped listening.'
    default:
      return 'Something went wrong with speech recognition.'
  }
}

/** Pick the alternative that scores best against the expected line. */
export function bestAlternative(alternatives: string[], score: (s: string) => number): string {
  let best = alternatives[0] ?? ''
  let top = -Infinity
  for (const a of alternatives) {
    const s = score(a)
    if (s > top) {
      top = s
      best = a
    }
  }
  return best
}
