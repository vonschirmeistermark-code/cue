import { SaveNotesButton } from '../components/SaveNotes'
import { useState } from 'react'
import { Bar, Button, Card, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore, type Mode, type PracticeSetup } from '../store'
import { lineCounts } from '../lib/scriptOps'
import { buildItems, weakItems } from '../lib/practice'
import { isSolid } from '../lib/engine'

const EMPTY = {}

const MODES: { id: Mode; name: string; desc: string; ready: boolean }[] = [
  { id: 'cue', name: 'Cue', desc: 'See the cue, say your line, reveal and mark it.', ready: true },
  { id: 'letters', name: 'First letters', desc: 'Start with the first letter of each word as a hint.', ready: true },
  { id: 'weak', name: 'Weak lines', desc: 'Only the lines you marked shaky or missed.', ready: true },
  { id: 'type', name: 'Type it', desc: 'Type your line and see a word-by-word score.', ready: true },
  { id: 'say', name: 'Say it', desc: 'Say your line out loud and get scored.', ready: true },
  { id: 'run', name: 'Run the scene', desc: 'Everyone else is read aloud; it pauses for you. Timed.', ready: true },
]

export function Setup({ id }: { id: string }) {
  const script = useStore((s) => s.scripts[id])
  const saved = useStore((s) => s.setups[id])
  const saveSetup = useStore((s) => s.saveSetup)
  const progress = useStore((s) => s.progress[id]) ?? EMPTY
  const counts = script ? lineCounts(script) : new Map<string, number>()
  const sorted = script ? [...script.characters].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)) : []
  const [setup, setSetup] = useState<PracticeSetup>(
    () =>
      saved ?? {
        characterIds: [],
        fromScene: 0,
        toScene: Math.max(0, (script?.scenes.length ?? 1) - 1),
        showDirections: true,
        mode: 'cue',
      },
  )
  if (!script) return null
  const patch = (p: Partial<PracticeSetup>) => setSetup({ ...setup, ...p })
  const last = script.scenes.length - 1
  const from = Math.min(setup.fromScene, last)
  const to = Math.min(setup.toScene, last)
  const items = buildItems(script, setup.characterIds, from, to)
  const count = setup.mode === 'weak' ? weakItems(items, progress).length : items.length
  const allItems = buildItems(script, setup.characterIds, 0, last)

  const start = () => {
    saveSetup(id, { ...setup, fromScene: from, toScene: to })
    go(`/script/${id}/${setup.mode === 'run' ? 'run' : 'drill'}`)
  }

  return (
    <div className="min-h-full">
      <TopBar back="/" title={<span className="font-serif text-base">{script.title}</span>} right={
          <>
            <SaveNotesButton script={script} />
            <Button onClick={() => go(`/script/${id}/review`)}>Edit script</Button>
          </>
        } />
      <main className="mx-auto grid max-w-6xl gap-6 px-5 py-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Who are you playing?</h2>
            <p className="mt-1 text-sm text-faint">Pick more than one if you’re doubling.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {sorted.map((c) => {
                const on = setup.characterIds.includes(c.id)
                return (
                  <button
                    key={c.id}
                    onClick={() => patch({ characterIds: on ? setup.characterIds.filter((x) => x !== c.id) : [...setup.characterIds, c.id] })}
                    className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors duration-100 ${on ? 'border-spot bg-spot-soft text-spot' : 'border-line hover:border-muted'}`}
                    aria-pressed={on}
                  >
                    {c.name} <span className="ml-1 text-xs opacity-60">{counts.get(c.id) ?? 0}</span>
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Which part of the play?</h2>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <Button variant={from === 0 && to === last ? 'primary' : 'ghost'} onClick={() => patch({ fromScene: 0, toScene: last })}>
                Whole play
              </Button>
              <span className="ml-2 text-muted">From</span>
              <SceneSelect value={from} scenes={script.scenes} onChange={(v) => patch({ fromScene: v, toScene: Math.max(v, to) })} />
              <span className="text-muted">to</span>
              <SceneSelect value={to} scenes={script.scenes} onChange={(v) => patch({ toScene: v, fromScene: Math.min(v, from) })} />
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-[var(--c-spot)]" checked={setup.showDirections} onChange={(e) => patch({ showDirections: e.target.checked })} />
              Show stage directions
            </label>
          </section>

          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">How do you want to practise?</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  disabled={!m.ready}
                  onClick={() => patch({ mode: m.id })}
                  className={`rounded-xl border p-4 text-left transition-colors duration-100 disabled:opacity-45 ${setup.mode === m.id ? 'border-spot bg-spot-soft' : 'border-line bg-surface hover:border-muted'}`}
                >
                  <div className="font-medium">{m.name}{!m.ready && <span className="ml-2 text-xs text-faint">soon</span>}</div>
                  <div className="mt-1 text-sm text-muted">{m.desc}</div>
                </button>
              ))}
            </div>
          </section>

          <div className="flex items-center gap-4">
            <Button variant="primary" className="!px-6 !py-3 text-base" disabled={count === 0} onClick={start}>
              Start · {count} line{count === 1 ? '' : 's'}
            </Button>
            {setup.characterIds.length === 0 && <span className="text-sm text-muted">Pick a character first.</span>}
            {setup.characterIds.length > 0 && count === 0 && setup.mode === 'weak' && <span className="text-sm text-muted">No weak lines here. Nice.</span>}
          </div>
        </div>

        <aside>
          <Card className="p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Scene progress</h2>
            {setup.characterIds.length === 0 ? (
              <p className="mt-3 text-sm text-faint">Pick a character to see how solid each scene is.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {script.scenes.map((s, i) => {
                  const mine = allItems.filter((it) => it.sceneIndex === i)
                  if (!mine.length) return null
                  const solid = mine.filter((it) => isSolid(progress[it.line.id])).length
                  return (
                    <li key={s.id}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="truncate">{s.title}</span>
                        <span className="tabular-nums text-muted">{solid}/{mine.length}</span>
                      </div>
                      <Bar value={solid / mine.length} className="mt-1" />
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </aside>
      </main>
    </div>
  )
}

function SceneSelect({ value, scenes, onChange }: { value: number; scenes: { id: string; title: string }[]; onChange: (v: number) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} className="max-w-56 rounded-lg border border-line bg-surface px-2 py-2 text-sm">
      {scenes.map((s, i) => (
        <option key={s.id} value={i}>
          {i + 1}. {s.title}
        </option>
      ))}
    </select>
  )
}
