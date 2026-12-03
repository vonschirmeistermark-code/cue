import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Kbd, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import { buildItems, cueTail, weakItems, wordCount, type PracticeItem } from '../lib/practice'
import { hintAt, type HintLevel } from '../lib/engine'
import { characterName, updateLine } from '../lib/scriptOps'
import type { Rating, Script } from '../lib/types'
import { NoteField } from './Review'

const RATINGS: { r: Rating; label: string; icon: string; key: string; cls: string }[] = [
  { r: 'got', label: 'Got it', icon: '✅', key: '1', cls: 'hover:border-got hover:bg-got/10' },
  { r: 'shaky', label: 'Shaky', icon: '🟡', key: '2', cls: 'hover:border-shaky hover:bg-shaky/10' },
  { r: 'missed', label: 'Missed', icon: '❌', key: '3', cls: 'hover:border-missed hover:bg-missed/10' },
]
const LEVEL_NAMES = ['Hidden', 'First letters', 'First few words', 'Full line']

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

  // Freeze the queue at the start so weak-lines mode doesn't shrink under us.
  const [queue] = useState<PracticeItem[]>(() => {
    if (!script || !setup) return []
    const items = buildItems(script, setup.characterIds, setup.fromScene, setup.toScene)
    return setup.mode === 'weak' ? weakItems(items, useStore.getState().progress[id] ?? {}) : items
  })
  const startLevel: HintLevel = setup?.mode === 'letters' ? 1 : 0
  const [idx, setIdx] = useState(0)
  const [level, setLevel] = useState<HintLevel>(startLevel)
  const [results, setResults] = useState<Record<string, Rating>>({})
  const [noting, setNoting] = useState(false)
  const [showFullCue, setShowFullCue] = useState(false)
  const done = idx >= queue.length

  const goTo = useCallback(
    (n: number) => {
      setIdx(Math.max(0, Math.min(queue.length, n)))
      setLevel(startLevel)
      setNoting(false)
      setShowFullCue(false)
    },
    [queue.length, startLevel],
  )

  const rate = useCallback(
    (r: Rating) => {
      const item = queue[idx]
      if (!item) return
      record(id, item.line.id, r)
      setResults((x) => ({ ...x, [item.line.id]: r }))
      goTo(idx + 1)
    },
    [queue, idx, id, record, goTo],
  )

  const stateRef = useRef({ level, done, noting })
  stateRef.current = { level, done, noting }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return
      const { level, done } = stateRef.current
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
      } else if (level === 3 && ['1', '2', '3'].includes(e.key)) rate(RATINGS[Number(e.key) - 1].r)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, idx, goTo, rate])

  if (!script || !setup) return null

  const item = queue[idx]
  const scene = item ? script.scenes[item.sceneIndex] : undefined

  return (
    <div className="flex min-h-full flex-col">
      <TopBar back={`/script/${id}/practise`} title={<span className="text-muted">{scene?.title ?? script.title}</span>} />
      <div className="h-0.5 bg-raised">
        <div className="h-full bg-spot transition-[width] duration-200" style={{ width: `${(Math.min(idx, queue.length) / Math.max(1, queue.length)) * 100}%` }} />
      </div>
      {done ? (
        <Summary queue={queue} results={results} restart={restart} id={id} />
      ) : (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-8 pt-8">
          <div className="mb-4 text-xs tabular-nums text-faint">
            {idx + 1} of {queue.length}
          </div>

          <Cue item={item} script={script} showDirections={setup.showDirections} full={showFullCue} onFull={() => setShowFullCue(true)} />

          <section
            className="mt-6 rounded-xl border border-spot/30 border-l-4 border-l-spot bg-spot-soft px-6 py-5"
            onClick={() => level < 3 && setLevel(3)}
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-spot">
                {characterName(script, item.line.characterId)} · you
              </span>
              <span className="text-xs text-faint">{LEVEL_NAMES[level]}</span>
            </div>
            {setup.showDirections && item.line.inlineDirections?.length ? (
              <p className="mt-2 font-serif text-sm italic text-muted">({item.line.inlineDirections.join('; ')})</p>
            ) : null}
            {level === 0 ? (
              <button className="mt-3 block w-full cursor-pointer py-4 text-left text-muted" aria-label="Reveal line">
                <span className="font-serif text-2xl tracking-[0.3em] text-faint">· · ·</span>
                <span className="ml-3 text-sm">{wordCount(item.line.text)} words. Say it, then press <Kbd>Space</Kbd></span>
              </button>
            ) : (
              <p key={level} className="animate-reveal mt-3 whitespace-pre-line font-serif text-[26px] leading-snug">
                {hintAt(item.line.text, level)}
              </p>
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
                <Button variant="primary" className="!px-6 !py-3" onClick={() => setLevel(3)}>
                  Reveal <Kbd>Space</Kbd>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {RATINGS.map((x) => (
                  <button
                    key={x.r}
                    onClick={() => rate(x.r)}
                    className={`flex flex-col items-center gap-1 rounded-xl border border-line bg-surface py-4 transition-colors duration-100 ${x.cls}`}
                  >
                    <span className="text-xl">{x.icon}</span>
                    <span className="text-sm font-medium">{x.label}</span>
                    <Kbd>{x.key}</Kbd>
                  </button>
                ))}
              </div>
            )}
            <div className="mt-5 flex items-center justify-between text-xs text-faint">
              <button className="hover:text-ink disabled:opacity-30" disabled={idx === 0} onClick={() => goTo(idx - 1)}>
                ← Previous
              </button>
              <span className="hidden gap-3 md:flex">
                <span><Kbd>N</Kbd> note</span>
                <span><Kbd>Esc</Kbd> stop</span>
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
                <button onClick={onFull} className="mr-1 text-faint hover:text-ink" title="Show the whole cue">…</button>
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

function Summary({ queue, results, id, restart }: { queue: PracticeItem[]; results: Record<string, Rating>; restart: () => void; id: string }) {
  const tally = useMemo(() => {
    const t = { got: 0, shaky: 0, missed: 0 }
    for (const r of Object.values(results)) t[r]++
    return t
  }, [results])
  const weak = queue.filter((q) => results[q.line.id] && results[q.line.id] !== 'got')
  const saveSetup = useStore((s) => s.saveSetup)
  const setup = useStore((s) => s.setups[id])
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-16 text-center">
      <p className="font-serif text-3xl font-semibold">Scene done.</p>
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
        {weak.length > 0 && (
          <Button
            variant="primary"
            onClick={() => {
              saveSetup(id, { ...setup, mode: 'weak' })
              restart()
            }}
          >
            Drill the {weak.length} weak line{weak.length === 1 ? '' : 's'}
          </Button>
        )}
        <Button onClick={restart}>Go again</Button>
        <Button variant="quiet" onClick={() => go(`/script/${id}/practise`)}>Back to setup</Button>
      </div>
    </main>
  )
}
