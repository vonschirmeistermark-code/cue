import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Kbd, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import { sceneRange, wordCount } from '../lib/practice'
import { hintAt, type HintLevel } from '../lib/engine'
import { characterName } from '../lib/scriptOps'
import { formatTime } from '../lib/time'
import type { Line, Rating } from '../lib/types'
import { createTTS, type TTS, type VoiceInfo } from '@/engines/speech'
import { alternativesFor, castVoices, describeVoice, getVoiceEngine, neuralVoiceById, NEURAL_PREFIX, type NeuralTTS, type VoiceEngine } from '@/engines/voices'
import { kokoroDownloaded } from '@/engines/voices/modelStore'

// System voices straight away; swapped for the full engine (with natural voices) once it loads.
let tts: TTS | VoiceEngine = createTTS()
const enginePromise = getVoiceEngine().then((e) => (tts = e))

type Auto = 'off' | 'auto' | number
interface RunSettings {
  voiceId?: string
  rate: number
  auto: Auto
  /** Use the free natural (Kokoro) voices when available. */
  natural?: boolean
  /** Manual voice swaps, per script then per character. */
  cast?: Record<string, Record<string, string>>
}
const loadSettings = (): RunSettings => {
  try {
    return { rate: 1, auto: 'off', ...JSON.parse(localStorage.getItem('cue.run') ?? '{}') }
  } catch {
    return { rate: 1, auto: 'off' }
  }
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<'ended' | 'cancelled'>((res) => {
    const t = setTimeout(() => res('ended'), ms)
    signal.addEventListener('abort', () => {
      clearTimeout(t)
      res('cancelled')
    })
  })

/** Speak a line, or if speech isn't available, give reading time. Never hangs. */
function speakLine(text: string, voiceId: string | undefined, s: RunSettings, signal: AbortSignal): Promise<'ended' | 'cancelled'> {
  const words = wordCount(text)
  if (!tts.supported) return sleep((800 + words * 330) / s.rate, signal)
  // Natural voices may need a moment to generate, so allow them longer before giving up.
  const slack = voiceId?.startsWith(NEURAL_PREFIX) ? 15000 + words * 900 : 4000 + words * 700
  return Promise.race([tts.speak(text, { voiceId, rate: s.rate, signal }), sleep(slack / s.rate, signal)])
}

/** Re-render when the natural voice engine changes state (downloading, ready…). */
function useNeural(): NeuralTTS | null {
  const [neural, setNeural] = useState<NeuralTTS | null>(() => ('neural' in tts ? tts.neural : null))
  const [, bump] = useState(0)
  useEffect(() => {
    let un = () => {}
    void enginePromise.then((e) => {
      setNeural(e.neural)
      if (e.neural) un = e.neural.subscribe(() => bump((n) => n + 1))
    })
    return () => un()
  }, [])
  return neural
}

export function RunScene({ id }: { id: string }) {
  const script = useStore((s) => s.scripts[id])
  const setup = useStore((s) => s.setups[id])
  const record = useStore((s) => s.record)
  const addRun = useStore((s) => s.addRun)
  const runs = useStore((s) => s.runs)

  useEffect(() => {
    if (!script || !setup) go(`/script/${id}/practise`)
  }, [script, setup, id])

  const lines = useMemo(() => {
    if (!script || !setup) return []
    const scenes = sceneRange(script, setup.fromScene, setup.toScene)
    return script.lines.filter((l) => scenes.has(l.sceneId) && (setup.showDirections || l.kind === 'speech'))
  }, [script, setup])
  const mine = useMemo(() => new Set(setup?.characterIds ?? []), [setup])
  const rangeKey = script && setup ? `${script.scenes[setup.fromScene]?.id}..${script.scenes[setup.toScene]?.id}|${setup.characterIds.join(',')}` : ''
  const best = runs.filter((r) => r.scriptId === id && r.sceneId === rangeKey).reduce<number | null>((b, r) => (b === null || r.ms < b ? r.ms : b), null)

  const [settings, setSettings] = useState<RunSettings>(loadSettings)
  const [voices, setVoices] = useState<VoiceInfo[]>([])
  const neural = useNeural()
  const natural = !!neural && neural.state === 'ready' && settings.natural !== false

  // Turn natural voices back on automatically if they were downloaded before.
  useEffect(() => {
    if (!neural || settings.natural === false || neural.state !== 'off') return
    void kokoroDownloaded().then((yes) => {
      if (yes || settings.natural) void neural.load().catch(() => {})
    })
  }, [neural, settings.natural])

  // Auto-cast a voice for every other character, plus any one-tap swaps.
  const overrides = useMemo(() => settings.cast?.[id] ?? {}, [settings.cast, id])
  const casting = useMemo(
    () => (script && setup ? castVoices(script.characters, script.lines, { exclude: setup.characterIds, overrides }) : { voices: {}, traits: {} }),
    [script, setup, overrides],
  )
  const castIds = useMemo(() => {
    const speaking = new Set(lines.filter((l) => l.kind === 'speech').map((l) => l.characterId))
    return (script?.characters ?? []).filter((c) => speaking.has(c.id) && casting.voices[c.id]).map((c) => c.id)
  }, [lines, script, casting])
  const voiceFor = useCallback(
    (characterId?: string) => (natural && characterId && casting.voices[characterId] ? NEURAL_PREFIX + casting.voices[characterId] : settings.voiceId),
    [natural, casting, settings.voiceId],
  )
  const swapVoice = (characterId: string) => {
    const alts = alternativesFor(casting.traits[characterId] ?? { reasons: [] })
    const i = alts.findIndex((v) => v.id === casting.voices[characterId])
    const nextVoice = alts[(i + 1) % alts.length].id
    setSettings({ ...settings, cast: { ...settings.cast, [id]: { ...overrides, [characterId]: nextVoice } } })
    const sample = lines.find((l) => l.kind === 'speech' && l.characterId === characterId)?.text ?? 'Hello.'
    tts.cancel()
    void tts.speak(sample.split(/\s+/).slice(0, 12).join(' '), { voiceId: NEURAL_PREFIX + nextVoice, rate: settings.rate })
  }
  const resetCast = () => {
    const rest = { ...settings.cast }
    delete rest[id]
    setSettings({ ...settings, cast: rest })
  }
  const [pos, setPos] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const [revealed, setRevealed] = useState<Record<string, Rating | 'said'>>({})
  const [level, setLevel] = useState<HintLevel>(0)
  const [acc, setAcc] = useState(0) // ms banked from earlier play stretches
  const [since, setSince] = useState<number | null>(null)
  const [finished, setFinished] = useState<{ ms: number; best: boolean } | null>(null)
  const [, tick] = useState(0)
  const currentRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    void enginePromise.then(() => tts.voices()).then(setVoices)
  }, [natural])
  useEffect(() => {
    try {
      localStorage.setItem('cue.run', JSON.stringify(settings))
    } catch {
      /* storage blocked */
    }
  }, [settings])
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(t)
  }, [playing])
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [pos])

  const elapsed = acc + (since ? Date.now() - since : 0)
  const current: Line | undefined = lines[pos]
  const myTurn = !!current && current.kind === 'speech' && mine.has(current.characterId ?? '')

  const play = useCallback(() => {
    setPlaying(true)
    setSince(Date.now())
    setPos((p) => (p < 0 ? 0 : p))
  }, [])
  const pause = useCallback(() => {
    setPlaying(false)
    tts.cancel()
    setAcc((a) => a + (since ? Date.now() - since : 0))
    setSince(null)
  }, [since])

  const finish = useCallback(() => {
    const ms = acc + (since ? Date.now() - since : 0)
    setPlaying(false)
    setSince(null)
    setAcc(ms)
    setFinished({ ms, best: best === null || ms < best })
    addRun({ scriptId: id, sceneId: rangeKey, ms, at: Date.now() })
  }, [acc, since, best, addRun, id, rangeKey])

  const next = useCallback(() => {
    setLevel(0)
    setPos((p) => p + 1)
  }, [])

  const saidIt = useCallback(
    (r?: Rating) => {
      if (!current || !myTurn) return
      if (r) record(id, current.id, r)
      setRevealed((x) => ({ ...x, [current.id]: r ?? 'said' }))
      if (!playing) play()
      next()
    },
    [current, myTurn, record, id, next, playing, play],
  )

  // Drive the run: speak others, wait on mine.
  useEffect(() => {
    if (!playing || pos < 0) return
    if (pos >= lines.length) {
      finish()
      return
    }
    const line = lines[pos]
    const ac = new AbortController()
    if (line.kind === 'direction') {
      void sleep(900, ac.signal).then((r) => r === 'ended' && next())
    } else if (mine.has(line.characterId ?? '')) {
      if (settings.auto !== 'off') {
        const ms = settings.auto === 'auto' ? 2000 + wordCount(line.text) * 450 : settings.auto * 1000
        void sleep(ms, ac.signal).then((r) => {
          if (r !== 'ended') return
          setRevealed((x) => ({ ...x, [line.id]: 'said' }))
          next()
        })
      }
    } else {
      void speakLine(line.text, voiceFor(line.characterId), settings, ac.signal).then((r) => r === 'ended' && !ac.signal.aborted && next())
    }
    // Get the next couple of lines ready so natural voices start without a pause.
    if ('prefetch' in tts) {
      const engine = tts
      lines
        .slice(pos + 1)
        .filter((l) => l.kind === 'speech' && !mine.has(l.characterId ?? ''))
        .slice(0, 2)
        .forEach((l) => engine.prefetch(l.text, { voiceId: voiceFor(l.characterId), rate: settings.rate }))
    }
    return () => ac.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, playing])

  useEffect(() => () => tts.cancel(), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select') || e.metaKey || e.ctrlKey) return
      if (e.key === 'Escape') return go(`/script/${id}/practise`)
      if (finished) return
      if (e.key === ' ') {
        e.preventDefault()
        if (myTurn) saidIt()
        else if (playing) pause()
        else play()
      } else if (e.key.toLowerCase() === 'p') {
        if (playing) pause()
        else play()
      } else if (e.key.toLowerCase() === 'h' && myTurn) setLevel((l) => Math.min(3, l + 1) as HintLevel)
      else if (myTurn && ['1', '2', '3'].includes(e.key)) saidIt((['got', 'shaky', 'missed'] as Rating[])[Number(e.key) - 1])
      else if (e.key === 'ArrowRight') {
        tts.cancel()
        next()
      } else if (e.key === 'ArrowLeft') {
        tts.cancel()
        setLevel(0)
        setPos((p) => Math.max(0, p - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, myTurn, saidIt, playing, pause, play, next, finished])

  if (!script || !setup) return null

  const restart = () => {
    tts.cancel()
    setPos(-1)
    setPlaying(false)
    setRevealed({})
    setAcc(0)
    setSince(null)
    setFinished(null)
    setLevel(0)
  }

  const visible = lines.slice(0, Math.max(0, pos + 1))

  return (
    <div className="flex min-h-full flex-col">
      <TopBar
        back={`/script/${id}/practise`}
        title={<span className="text-muted">Run the scene · {setup.fromScene === setup.toScene ? script.scenes[setup.fromScene]?.title : `${setup.toScene - setup.fromScene + 1} scenes`}</span>}
      />
      <div className="sticky top-14 z-10 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
          <span className="font-mono text-lg tabular-nums" title="Run time">⏱ {formatTime(elapsed)}</span>
          {best !== null && <span className="text-xs text-muted">Best {formatTime(best)}</span>}
          <span className="flex-1" />
          {!natural && (<label className="flex items-center gap-1.5 text-xs text-muted">
            Voice
            <select
              value={settings.voiceId ?? ''}
              onChange={(e) => setSettings({ ...settings, voiceId: e.target.value || undefined })}
              className="max-w-40 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink"
              disabled={!tts.supported}
            >
              <option value="">System default</option>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>)}
          <label className="flex items-center gap-1.5 text-xs text-muted">
            Speed
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={settings.rate}
              onChange={(e) => setSettings({ ...settings, rate: Number(e.target.value) })}
              className="w-20 accent-[var(--c-spot)]"
            />
            <span className="w-7 tabular-nums">{settings.rate.toFixed(1)}×</span>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted">
            My lines
            <select
              value={String(settings.auto)}
              onChange={(e) => {
                const v = e.target.value
                setSettings({ ...settings, auto: v === 'off' || v === 'auto' ? v : Number(v) })
              }}
              className="rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink"
            >
              <option value="off">Wait for me</option>
              <option value="auto">Auto (by length)</option>
              <option value="3">Auto after 3s</option>
              <option value="5">Auto after 5s</option>
              <option value="8">Auto after 8s</option>
              <option value="12">Auto after 12s</option>
            </select>
          </label>
        </div>
      </div>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-40 pt-6">
        {!tts.supported && <p className="mb-4 rounded-lg bg-raised p-3 text-sm text-muted">Text-to-speech isn’t available here, so other lines are shown for a moment each instead of read aloud.</p>}
        {neural && neural.state !== 'ready' && settings.natural !== false && (
          <div className="mb-4 rounded-xl border border-line bg-surface p-4 text-sm">
            {neural.state === 'loading' ? (
              <>
                <p className="text-muted">Getting natural voices ready… {Math.round(neural.progress * 100)}%</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised">
                  <div className="h-full bg-spot transition-[width] duration-300" style={{ width: `${Math.round(neural.progress * 100)}%` }} />
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="flex-1 text-muted">
                  {neural.state === 'error' ? `Couldn’t load natural voices (${neural.error}). Using system voices.` : 'Natural voices sound far more human, with a different voice for each character. Free, and a one-time 90 MB download.'}
                </p>
                <Button variant="primary" onClick={() => {
                  setSettings({ ...settings, natural: true })
                  void neural.load().catch(() => {})
                }}>
                  {neural.state === 'error' ? 'Try again' : 'Turn on natural voices'}
                </Button>
              </div>
            )}
          </div>
        )}
        {natural && castIds.length > 0 && (
          <div className="mb-4 rounded-xl border border-line bg-surface p-4">
            <div className="mb-2 flex items-center gap-3 text-xs text-muted">
              <span className="flex-1">Voices picked for each character. Tap one to try another.</span>
              {Object.keys(overrides).length > 0 && (
                <button className="hover:text-ink" onClick={resetCast}>↺ Auto</button>
              )}
              <button className="hover:text-ink" onClick={() => setSettings({ ...settings, natural: false })}>Use system voices</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {castIds.map((cid) => {
                const v = neuralVoiceById(casting.voices[cid])
                return (
                  <button
                    key={cid}
                    onClick={() => swapVoice(cid)}
                    title={v ? describeVoice(v) : ''}
                    className="rounded-full border border-line bg-bg/40 px-3 py-1.5 text-left text-xs hover:bg-raised"
                  >
                    <span className="font-semibold uppercase tracking-wider">{characterName(script, cid)}</span>
                    <span className="ml-2 text-muted">{v?.name} {v?.gender === 'female' ? '♀' : '♂'}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {neural && settings.natural === false && (
          <p className="mb-4 text-xs text-muted">
            <button className="underline hover:text-ink" onClick={() => setSettings({ ...settings, natural: true })}>Use natural voices</button>
          </p>
        )}
        {pos < 0 ? (
          <div className="py-20 text-center">
            <p className="font-serif text-2xl">Ready when you are.</p>
            <p className="mt-2 text-sm text-muted">Everyone else’s lines are read aloud. When it’s your turn, say your line, then press Space.</p>
            <Button variant="primary" className="mt-6 !px-6 !py-3" onClick={play}>
              ▶ Start the run <Kbd>Space</Kbd>
            </Button>
          </div>
        ) : (
          <ol className="space-y-4">
            {visible.map((l, i) => {
              const isCur = i === pos
              const isMine = l.kind === 'speech' && mine.has(l.characterId ?? '')
              if (l.kind === 'direction')
                return (
                  <li key={l.id} ref={isCur ? currentRef : undefined} className="font-serif text-sm italic text-muted">
                    [{l.text}]
                  </li>
                )
              const shown = !isMine || revealed[l.id] || !isCur
              return (
                <li
                  key={l.id}
                  ref={isCur ? currentRef : undefined}
                  className={`rounded-xl px-5 py-3 transition-colors duration-150 ${isMine ? 'border-l-4 border-l-spot bg-spot-soft' : ''} ${isCur ? 'ring-1 ring-spot/40' : 'opacity-75'}`}
                >
                  <div className={`text-xs font-semibold uppercase tracking-wider ${isMine ? 'text-spot' : 'text-muted'}`}>
                    {characterName(script, l.characterId)}
                    {isCur && !isMine && playing && <span className="ml-2 normal-case tracking-normal text-faint">speaking…</span>}
                    {revealed[l.id] && revealed[l.id] !== 'said' && (
                      <span className="ml-2">{{ got: '✅', shaky: '🟡', missed: '❌' }[revealed[l.id] as Rating]}</span>
                    )}
                  </div>
                  {shown ? (
                    <p className="mt-1 whitespace-pre-line font-serif text-xl leading-relaxed">{l.text}</p>
                  ) : (
                    <div className="mt-1">
                      {level > 0 ? (
                        <p className="animate-reveal whitespace-pre-line font-serif text-xl leading-relaxed">{hintAt(l.text, level)}</p>
                      ) : (
                        <p className="font-serif text-xl tracking-[0.3em] text-faint">· · ·</p>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button variant="primary" onClick={() => saidIt()}>
                          I’ve said it <Kbd>Space</Kbd>
                        </Button>
                        <Button variant="quiet" onClick={() => setLevel((x) => Math.min(3, x + 1) as HintLevel)}>
                          Hint <Kbd>H</Kbd>
                        </Button>
                        <span className="text-xs text-faint">
                          or mark it <Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd>
                        </span>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}

        {finished && (
          <div className="mt-10 rounded-xl border border-line bg-surface p-6 text-center">
            <p className="font-serif text-2xl font-semibold">{finished.best ? 'New best time!' : 'Run complete.'}</p>
            <p className="mt-2 font-mono text-3xl tabular-nums">{formatTime(finished.ms)}</p>
            {best !== null && !finished.best && <p className="mt-1 text-sm text-muted">Best {formatTime(best)}</p>}
            <div className="mt-5 flex justify-center gap-3">
              <Button variant="primary" onClick={restart}>
                Run it again
              </Button>
              <Button variant="quiet" onClick={() => go(`/script/${id}/practise`)}>
                Back to setup
              </Button>
            </div>
          </div>
        )}
      </main>

      {pos >= 0 && !finished && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-bg/90 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-3 text-xs text-faint">
            <Button onClick={playing ? pause : play}>{playing ? '❚❚ Pause' : '▶ Resume'} <Kbd>P</Kbd></Button>
            <Button variant="quiet" onClick={restart}>
              ↺ Restart
            </Button>
            <span className="flex-1" />
            <span>
              <Kbd>←</Kbd> <Kbd>→</Kbd> back / skip
            </span>
            <span>
              {Math.min(pos + 1, lines.length)} / {lines.length}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
