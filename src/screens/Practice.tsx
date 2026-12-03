import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Kbd, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import { buildItems, cueTail, weakItems, wordCount, type PracticeItem } from '../lib/practice'
import { hintAt, requeue, type HintLevel } from '../lib/engine'
import { characterName, updateLine } from '../lib/scriptOps'
import type { Rating, Script } from '../lib/types'
import { scoreAttempt, ratingFromAccuracy, type ScoreResult } from '@/engines/scoring'
import { createRecognizer, recognitionErrorMessage, bestAlternative } from '@/engines/speech'
import { NoteField } from './Review'
import { formatTime } from '../lib/time'

const RATINGS: { r: Rating; label: string; icon: string; key: string; cls: string; on: string }[] = [
  { r: 'got', label: 'Got it', icon: '✅', key: '1', cls: 'hover:border-got hover:bg-got/10', on: 'border-got bg-got/10' },
  { r: 'shaky', label: 'Shaky', icon: '🟡', key: '2', cls: 'hover:border-shaky hover:bg-shaky/10', on: 'border-shaky bg-shaky/10' },
  { r: 'missed', label: 'Missed', icon: '❌', key: '3', cls: 'hover:border-missed hover:bg-missed/10', on: 'border-missed bg-missed/10' },
]
const LEVEL_NAMES = ['Hidden', 'First letters', 'First few words', 'Full line']

let recognizer: ReturnType<typeof createRecognizer> | null = null
const getRecognizer = () => (recognizer ??= createRecognizer())

export function Practice({ id }: { id: string }) {
  const [run, setRun] = useState(0)
  const hasSetup = useStore((s) => !!s.setups[id] && !!s.scripts[id])
  useEffect(() => {
    if (!hasSetup) go(`/script/${id}/practise`)
  }, [hasSetup, id])
  if (!hasSetup) return null
  return <Drill key={run} id={id} restart={() => setRun((r) => r + 1)} />
}

function Drill({ id, restart }: { id: string; restart: () => void }) {
  const script = useStore((s) => s.scripts[id])
  const setup = useStore((s) => s.setups[id])
  const record = useStore((s) => s.record)
  const update = useStore((s) => s.updateScript)
  const mode = setup.mode

  // The queue is fixed at the start; in Weak lines mode missed/shaky lines are re-queued a few lines later.
  const [queue, setQueue] = useState<PracticeItem[]>(() => {
    const items = buildItems(script, setup.characterIds, setup.fromScene, setup.toScene)
    return mode === 'weak' ? weakItems(items, useStore.getState().progress[id] ?? {}) : items
  })
  const startLevel: HintLevel = mode === 'letters' ? 1 : 0
  const [idx, setIdx] = useState(0)
  const [level, setLevel] = useState<HintLevel>(startLevel)
  const [results, setResults] = useState<Record<string, Rating>>({})
  const [noting, setNoting] = useState(false)
  const [showFullCue, setShowFullCue] = useState(false)
  const [score, setScore] = useState<ScoreResult | null>(null)
  const [startedAt] = useState(() => Date.now())
  const [finishedAt, setFinishedAt] = useState<number | null>(null)
  const done = idx >= queue.length
  const answering = mode === 'type' || mode === 'say'

  const goTo = useCallback(
    (n: number) => {
      setIdx(Math.max(0, Math.min(queue.length, n)))
      setLevel(startLevel)
      setNoting(false)
      setShowFullCue(false)
      setScore(null)
    },
    [queue.length, startLevel],
  )

  const rate = useCallback(
    (r: Rating) => {
      const item = queue[idx]
      if (!item) return
      record(id, item.line.id, r, score?.accuracy)
      setResults((x) => ({ ...x, [item.line.id]: r }))
      if (mode === 'weak' && r !== 'got') {
        // Bring it back a few lines later in this session.
        const rest = queue.slice(idx)
        const ids = requeue(rest.map((q) => q.line.id), r)
        const byId = new Map(rest.map((q) => [q.line.id, q]))
        const next = [...queue.slice(0, idx + 1), ...ids.map((x) => byId.get(x)!)]
        setQueue(next)
      }
      if (idx + 1 >= queue.length && !(mode === 'weak' && r !== 'got')) setFinishedAt(Date.now())
      goTo(idx + 1)
    },
    [queue, idx, id, record, goTo, mode, score],
  )

  const submitAttempt = useCallback(
    (attempt: string) => {
      const item = queue[idx]
      if (!item) return
      setScore(scoreAttempt(item.line.text, attempt))
      setLevel(3)
    },
    [queue, idx],
  )

  const stateRef = useRef({ level, done, score })
  stateRef.current = { level, done, score }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return
      const { level, done, score } = stateRef.current
      if (e.key === 'Escape') return go(`/script/${id}/practise`)
      if (e.key === 'ArrowLeft') return goTo(idx - 1)
      if (e.key === 'ArrowRight') return goTo(idx + 1)
      if (done) return
      if (e.key === ' ') {
        e.preventDefault()
        setLevel(3)
      } else if (e.key.toLowerCase() === 'h') setLevel((l) => Math.min(3, l + 1) as HintLevel)
      else if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        setNoting(true)
      } else if (e.key === 'Enter' && score) rate(ratingFromAccuracy(score.accuracy))
      else if (level === 3 && ['1', '2', '3'].includes(e.key)) rate(RATINGS[Number(e.key) - 1].r)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, idx, goTo, rate])

  const item = queue[idx]
  const scene = item ? script.scenes[item.sceneIndex] : undefined
  const suggested = score ? ratingFromAccuracy(score.accuracy) : null

  return (
    <div className="flex min-h-full flex-col">
      <TopBar back={`/script/${id}/practise`} title={<span className="text-muted">{scene?.title ?? script.title}</span>} />
      <div className="h-0.5 bg-raised">
        <div className="h-full bg-spot transition-[width] duration-200" style={{ width: `${(Math.min(idx, queue.length) / Math.max(1, queue.length)) * 100}%` }} />
      </div>
      {done ? (
        <Summary queue={queue} results={results} restart={restart} id={id} ms={(finishedAt ?? Date.now()) - startedAt} />
      ) : (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-8 pt-8">
          <div className="mb-4 flex justify-between text-xs tabular-nums text-faint">
            <span>
              {idx + 1} of {queue.length}
            </span>
            <Elapsed since={startedAt} />
          </div>

          <Cue item={item} script={script} showDirections={setup.showDirections} full={showFullCue} onFull={() => setShowFullCue(true)} />

          <section
            className="mt-6 rounded-xl border border-l-4 border-spot/30 border-l-spot bg-spot-soft px-6 py-5"
            onClick={() => !answering && level < 3 && setLevel(3)}
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-spot">{characterName(script, item.line.characterId)} · you</span>
              <span className="text-xs text-faint">{score ? `${score.accuracy}% accurate` : LEVEL_NAMES[level]}</span>
            </div>
            {setup.showDirections && item.line.inlineDirections?.length ? (
              <p className="mt-2 font-serif text-sm italic text-muted">({item.line.inlineDirections.join('; ')})</p>
            ) : null}
            {score ? (
              <Diff score={score} />
            ) : level === 0 ? (
              answering ? null : (
                <button className="mt-3 block w-full cursor-pointer py-4 text-left text-muted" aria-label="Reveal line">
                  <span className="font-serif text-2xl tracking-[0.3em] text-faint">· · ·</span>
                  <span className="ml-3 text-sm">
                    {wordCount(item.line.text)} words. Say it, then press <Kbd>Space</Kbd>
                  </span>
                </button>
              )
            ) : (
              <p key={level} className="animate-reveal mt-3 whitespace-pre-line font-serif text-[26px] leading-snug">
                {hintAt(item.line.text, level)}
              </p>
            )}
            {answering && !score && (
              <div onClick={(e) => e.stopPropagation()}>
                {mode === 'type' ? <TypeBox key={item.line.id} onSubmit={submitAttempt} /> : <SayBox key={item.line.id} expected={item.line.text} onResult={submitAttempt} />}
              </div>
            )}
            {(noting || item.line.note) && (
              <div onClick={(e) => e.stopPropagation()}>
                <NoteField
                  key={item.line.id}
                  value={item.line.note ?? ''}
                  autoFocus={noting}
                  onSave={(v) => {
                    update(id, (s) => updateLine(s, item.line.id, { note: v || undefined }))
                    setNoting(false)
                  }}
                />
              </div>
            )}
          </section>

          <div className="mt-auto pt-8">
            {level < 3 ? (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button className="!px-5 !py-3" onClick={() => setLevel((l) => Math.min(3, l + 1) as HintLevel)}>
                  Hint <Kbd>H</Kbd>
                </Button>
                <Button variant={answering ? 'ghost' : 'primary'} className="!px-6 !py-3" onClick={() => setLevel(3)}>
                  {answering ? 'Give up, show me' : 'Reveal'} <Kbd>Space</Kbd>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {RATINGS.map((x) => (
                  <button
                    key={x.r}
                    onClick={() => rate(x.r)}
                    className={`flex flex-col items-center gap-1 rounded-xl border bg-surface py-4 transition-colors duration-100 ${suggested === x.r ? x.on : 'border-line'} ${x.cls}`}
                  >
                    <span className="text-xl">{x.icon}</span>
                    <span className="text-sm font-medium">{x.label}</span>
                    <span className="flex gap-1">
                      <Kbd>{x.key}</Kbd>
                      {suggested === x.r && <Kbd>Enter</Kbd>}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="mt-5 flex items-center justify-between text-xs text-faint">
              <button className="hover:text-ink disabled:opacity-30" disabled={idx === 0} onClick={() => goTo(idx - 1)}>
                ← Previous
              </button>
              <span className="hidden gap-3 md:flex">
                <span>
                  <Kbd>N</Kbd> note
                </span>
                <span>
                  <Kbd>Esc</Kbd> stop
                </span>
              </span>
              <button className="hover:text-ink" onClick={() => goTo(idx + 1)}>
                Skip →
              </button>
            </div>
          </div>
        </main>
      )}
    </div>
  )
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return <span title="Time this session">⏱ {formatTime(now - since)}</span>
}

function TypeBox({ onSubmit }: { onSubmit: (s: string) => void }) {
  const [v, setV] = useState('')
  return (
    <div className="mt-3">
      <textarea
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (v.trim()) onSubmit(v)
          }
          if (e.key === 'Escape') e.currentTarget.blur()
        }}
        rows={3}
        placeholder="Type your line…"
        className="w-full resize-y rounded-lg border border-line bg-bg/60 p-3 font-serif text-xl leading-snug placeholder:text-faint"
      />
      <div className="mt-2 flex items-center justify-between text-xs text-faint">
        <span>Punctuation and capitals don’t count.</span>
        <Button variant="primary" disabled={!v.trim()} onClick={() => onSubmit(v)}>
          Check <Kbd>Enter</Kbd>
        </Button>
      </div>
    </div>
  )
}

function SayBox({ expected, onResult }: { expected: string; onResult: (s: string) => void }) {
  const rec = getRecognizer()
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(rec.supported ? '' : recognitionErrorMessage('unsupported'))
  const [typing, setTyping] = useState(!rec.supported)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  async function listen() {
    setError('')
    setInterim('')
    setListening(true)
    abort.current = new AbortController()
    const out = await rec.listen({ lang: 'en-GB', onInterim: setInterim, signal: abort.current.signal })
    setListening(false)
    if (out.ok) {
      const alts = out.result.alternatives.length ? out.result.alternatives : [out.result.transcript]
      onResult(bestAlternative(alts, (a) => scoreAttempt(expected, a).accuracy))
    } else if (out.error !== 'aborted') {
      setError(recognitionErrorMessage(out.error))
      if (out.error === 'unsupported' || out.error === 'not-allowed' || out.error === 'audio-capture') setTyping(true)
    }
  }

  if (typing)
    return (
      <div>
        {error && <p className="mt-3 text-sm text-muted">{error}</p>}
        <TypeBox onSubmit={onResult} />
      </div>
    )
  return (
    <div className="mt-3 flex flex-col items-start gap-3">
      <div className="flex items-center gap-3">
        <Button variant={listening ? 'danger' : 'primary'} className="!px-5 !py-3" onClick={() => (listening ? rec.stop() : void listen())}>
          {listening ? '■ Stop' : '🎙 Say your line'}
        </Button>
        <button className="text-xs text-faint hover:text-ink" onClick={() => setTyping(true)}>
          Type it instead
        </button>
      </div>
      {listening && <p className="font-serif text-lg italic text-muted">{interim || 'Listening…'}</p>}
      {error && <p className="text-sm text-missed">{error}</p>}
    </div>
  )
}

function Diff({ score }: { score: ScoreResult }) {
  const cls = {
    match: 'text-ink',
    close: 'text-shaky underline decoration-dotted underline-offset-4',
    wrong: 'text-missed line-through decoration-1',
    missing: 'text-missed/80 bg-missed/10 rounded px-0.5',
    extra: 'text-faint line-through',
  }
  return (
    <div className="animate-reveal mt-3">
      <p className="font-serif text-[24px] leading-snug">
        {score.words.map((w, i) => (
          <span key={i}>
            <span className={cls[w.status]} title={w.said ? `You said “${w.said}”` : w.status}>
              {w.word}
            </span>
            {w.status === 'wrong' && w.said && <span className="ml-1 text-base text-faint">({w.said})</span>}{' '}
          </span>
        ))}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
          <div
            className={`h-full rounded-full ${score.accuracy >= 95 ? 'bg-got' : score.accuracy >= 70 ? 'bg-shaky' : 'bg-missed'}`}
            style={{ width: `${score.accuracy}%` }}
          />
        </div>
        <span className="text-sm font-semibold tabular-nums">{score.accuracy}%</span>
      </div>
      <p className="mt-2 text-xs text-faint">
        <span className="text-missed">Red</span> = missing or wrong, <span className="text-shaky">amber</span> = nearly, struck-through grey = extra words.
      </p>
    </div>
  )
}

function Cue({ item, script, showDirections, full, onFull }: { item: PracticeItem; script: Script; showDirections: boolean; full: boolean; onFull: () => void }) {
  const cue = item.cue
  const { tail, cut } = cue ? cueTail(cue.text) : { tail: '', cut: false }
  return (
    <section>
      {cue ? (
        <>
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">
            {characterName(script, cue.characterId)}
            {cue.characterId === item.line.characterId && <span className="ml-2 normal-case tracking-normal text-faint">(your previous line)</span>}
          </div>
          <p className="mt-2 whitespace-pre-line font-serif text-xl leading-relaxed text-ink/90">
            {cut && !full ? (
              <>
                <button onClick={onFull} className="mr-1 text-faint hover:text-ink" title="Show the whole cue">
                  …
                </button>
                {tail}
              </>
            ) : (
              cue.text
            )}
          </p>
        </>
      ) : (
        <p className="font-serif text-lg italic text-muted">Your line opens the scene.</p>
      )}
      {showDirections &&
        item.directions.map((d) => (
          <p key={d.id} className="mt-3 font-serif text-sm italic text-muted">
            [{d.text}]
          </p>
        ))}
    </section>
  )
}

function Summary({ queue, results, id, restart, ms }: { queue: PracticeItem[]; results: Record<string, Rating>; restart: () => void; id: string; ms: number }) {
  const tally = useMemo(() => {
    const t = { got: 0, shaky: 0, missed: 0 }
    for (const r of Object.values(results)) t[r]++
    return t
  }, [results])
  const weak = new Set(queue.filter((q) => results[q.line.id] && results[q.line.id] !== 'got').map((q) => q.line.id))
  const saveSetup = useStore((s) => s.saveSetup)
  const setup = useStore((s) => s.setups[id])
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-16 text-center">
      <p className="font-serif text-3xl font-semibold">Done.</p>
      <p className="mt-2 text-sm text-muted">⏱ {formatTime(ms)}</p>
      <div className="mt-8 grid grid-cols-3 gap-3">
        {RATINGS.map((x) => (
          <div key={x.r} className="rounded-xl border border-line bg-surface py-4">
            <div className="text-2xl">{x.icon}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{tally[x.r]}</div>
            <div className="text-xs text-muted">{x.label}</div>
          </div>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {weak.size > 0 && (
          <Button
            variant="primary"
            onClick={() => {
              saveSetup(id, { ...setup, mode: 'weak' })
              restart()
            }}
          >
            Drill the {weak.size} weak line{weak.size === 1 ? '' : 's'}
          </Button>
        )}
        <Button onClick={restart}>Go again</Button>
        <Button variant="quiet" onClick={() => go(`/script/${id}/practise`)}>
          Back to setup
        </Button>
      </div>
    </main>
  )
}
