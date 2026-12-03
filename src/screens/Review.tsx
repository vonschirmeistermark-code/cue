import { useMemo, useState } from 'react'
import { SaveNotesButton } from '../components/SaveNotes'
import { Button, Card, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import {
  addCharacter,
  deleteLine,
  joinWithPrevious,
  lineCounts,
  mergeCharacters,
  mergeSceneIntoPrevious,
  reassignLine,
  renameCharacter,
  renameScene,
  splitSceneAt,
  suggestMerges,
  updateLine,
} from '../lib/scriptOps'
import type { Line, Script } from '../lib/types'

export function Review({ id }: { id: string }) {
  const script = useStore((s) => s.scripts[id])
  const update = useStore((s) => s.updateScript)
  const [sceneIdx, setSceneIdx] = useState(0)

  if (!script) return <Missing />
  const apply = (fn: (s: Script) => Script) => update(id, fn)
  const idx = Math.min(sceneIdx, script.scenes.length - 1)
  const scene = script.scenes[idx]

  return (
    <div className="min-h-full">
      <TopBar
        back="/"
        title={<span className="font-serif text-base">{script.title}</span>}
        right={
          <>
            <SaveNotesButton script={script} />
            <Button variant="primary" onClick={() => go(`/script/${id}/practise`)}>Practise →</Button>
          </>
        }
      />
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-6 lg:grid-cols-[300px_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Characters script={script} apply={apply} />
        </aside>
        <main>
          <SceneBar script={script} idx={idx} setIdx={setSceneIdx} apply={apply} />
          <ol className="mt-4 space-y-1">
            {script.lines.filter((l) => l.sceneId === scene.id).map((l, i) => (
              <LineRow key={l.id} line={l} script={script} apply={apply} first={i === 0} />
            ))}
          </ol>
          <div className="mt-6 flex justify-between">
            <Button disabled={idx === 0} onClick={() => setSceneIdx(idx - 1)}>← Previous scene</Button>
            <Button disabled={idx >= script.scenes.length - 1} onClick={() => setSceneIdx(idx + 1)}>Next scene →</Button>
          </div>
        </main>
      </div>
    </div>
  )
}

function Missing() {
  return (
    <div>
      <TopBar back="/" />
      <p className="p-10 text-muted">That script isn’t here any more.</p>
    </div>
  )
}

function Characters({ script, apply }: { script: Script; apply: (fn: (s: Script) => Script) => void }) {
  const counts = lineCounts(script)
  const [selected, setSelected] = useState<string[]>([])
  const [renaming, setRenaming] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<string[]>([])
  const suggestions = useMemo(() => suggestMerges(script), [script])
  const sorted = [...script.characters].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
  const visibleSug = suggestions.filter(([a, b]) => !dismissed.includes(a.id + b.id))

  return (
    <Card className="p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Characters</h2>
      {visibleSug.map(([a, b]) => (
        <div key={a.id + b.id} className="mt-3 rounded-lg border border-spot/30 bg-spot-soft p-3 text-sm">
          <b>{a.name}</b> and <b>{b.name}</b> look like the same person.
          <div className="mt-2 flex gap-2">
            <Button variant="primary" className="!px-2.5 !py-1 text-xs" onClick={() => apply((s) => mergeCharacters(s, [b.id], a.id))}>
              Merge into {a.name}
            </Button>
            <Button variant="quiet" className="!px-2.5 !py-1 text-xs" onClick={() => setDismissed([...dismissed, a.id + b.id])}>
              Not the same
            </Button>
          </div>
        </div>
      ))}
      <ul className="mt-3 divide-y divide-line">
        {sorted.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-1.5">
            <input
              type="checkbox"
              aria-label={`Select ${c.name}`}
              className="accent-[var(--c-spot)]"
              checked={selected.includes(c.id)}
              onChange={(e) => setSelected(e.target.checked ? [...selected, c.id] : selected.filter((x) => x !== c.id))}
            />
            {renaming === c.id ? (
              <input
                autoFocus
                defaultValue={c.name}
                className="min-w-0 flex-1 rounded border border-line bg-bg px-1.5 py-0.5 text-sm"
                onBlur={(e) => {
                  const n = e.currentTarget.value.trim()
                  if (n) apply((s) => renameCharacter(s, c.id, n))
                  setRenaming(null)
                }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            ) : (
              <button className="min-w-0 flex-1 truncate text-left text-sm hover:text-spot" title="Rename" onClick={() => setRenaming(c.id)}>
                {c.name}
              </button>
            )}
            <span className="text-xs tabular-nums text-muted">{counts.get(c.id) ?? 0}</span>
          </li>
        ))}
      </ul>
      {selected.length >= 2 && (
        <div className="mt-3 rounded-lg bg-raised p-3 text-sm">
          Merge {selected.length} characters into:
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selected.map((sid) => (
              <Button
                key={sid}
                className="!px-2.5 !py-1 text-xs"
                onClick={() => {
                  apply((s) => mergeCharacters(s, selected, sid))
                  setSelected([])
                }}
              >
                {script.characters.find((c) => c.id === sid)?.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <button
        className="mt-3 text-xs text-muted hover:text-ink"
        onClick={() => apply((s) => addCharacter(s, 'NEW CHARACTER').script)}
      >
        + Add a character
      </button>
      <p className="mt-3 text-xs leading-relaxed text-faint">Click a name to rename it. Tick two or more to merge them.</p>
    </Card>
  )
}

function SceneBar({ script, idx, setIdx, apply }: { script: Script; idx: number; setIdx: (n: number) => void; apply: (fn: (s: Script) => Script) => void }) {
  const scene = script.scenes[idx]
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={idx}
        onChange={(e) => setIdx(Number(e.target.value))}
        className="rounded-lg border border-line bg-surface px-2 py-2 text-sm"
        aria-label="Scene"
      >
        {script.scenes.map((s, i) => (
          <option key={s.id} value={i}>
            {i + 1}. {s.title}
          </option>
        ))}
      </select>
      <input
        key={scene.id}
        defaultValue={scene.title}
        aria-label="Scene title"
        className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 font-serif text-xl font-semibold hover:border-line focus:border-line"
        onBlur={(e) => {
          const t = e.currentTarget.value.trim()
          if (t && t !== scene.title) apply((s) => renameScene(s, scene.id, t))
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {idx > 0 && (
        <Button
          variant="quiet"
          onClick={() => {
            apply((s) => mergeSceneIntoPrevious(s, scene.id))
            setIdx(idx - 1)
          }}
        >
          Join with previous scene
        </Button>
      )}
    </div>
  )
}

function LineRow({ line, script, apply, first }: { line: Line; script: Script; apply: (fn: (s: Script) => Script) => void; first: boolean }) {
  const [editing, setEditing] = useState(false)
  const [noting, setNoting] = useState(false)
  const isDir = line.kind === 'direction'
  return (
    <li className="group grid grid-cols-[170px_1fr] gap-3 rounded-lg px-2 py-2 hover:bg-surface">
      <select
        value={line.characterId ?? ''}
        onChange={(e) => apply((s) => reassignLine(s, line.id, e.target.value || null))}
        className={`h-8 self-start rounded-md border border-transparent bg-transparent px-1 text-xs font-semibold uppercase tracking-wide hover:border-line ${isDir ? 'text-faint' : 'text-muted'}`}
        aria-label="Speaker"
      >
        <option value="">Stage direction</option>
        {script.characters.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <div className="min-w-0">
        {editing ? (
          <textarea
            autoFocus
            defaultValue={line.text}
            rows={Math.max(2, line.text.split('\n').length)}
            className="w-full rounded-md border border-line bg-bg p-2 font-serif text-base leading-relaxed"
            onBlur={(e) => {
              const t = e.currentTarget.value.trim()
              if (t && t !== line.text) apply((s) => updateLine(s, line.id, { text: t }))
              setEditing(false)
            }}
          />
        ) : (
          <p className={`whitespace-pre-line font-serif leading-relaxed ${isDir ? 'text-sm italic text-muted' : 'text-[17px]'}`}>
            {line.inlineDirections?.length ? <span className="mr-1 text-sm italic text-muted">({line.inlineDirections.join('; ')})</span> : null}
            {line.text}
          </p>
        )}
        {(noting || line.note) && (
          <NoteField
            value={line.note ?? ''}
            autoFocus={noting}
            onSave={(v) => {
              apply((s) => updateLine(s, line.id, { note: v || undefined }))
              setNoting(false)
            }}
          />
        )}
        <div className="mt-1 flex flex-wrap gap-1 opacity-0 transition-opacity duration-100 group-focus-within:opacity-100 group-hover:opacity-100">
          <Mini onClick={() => setEditing(true)}>Edit text</Mini>
          <Mini onClick={() => setNoting(true)}>📝 Note</Mini>
          {!first && <Mini onClick={() => apply((s) => joinWithPrevious(s, line.id))}>Join with line above</Mini>}
          {!first && <Mini onClick={() => apply((s) => splitSceneAt(s, line.id))}>New scene starts here</Mini>}
          <Mini onClick={() => apply((s) => deleteLine(s, line.id))}>Delete</Mini>
        </div>
      </div>
    </li>
  )
}

function Mini(props: { onClick: () => void; children: React.ReactNode }) {
  return <button {...props} className="rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-raised hover:text-ink" />
}

export function NoteField({ value, onSave, autoFocus }: { value: string; onSave: (v: string) => void; autoFocus?: boolean }) {
  return (
    <textarea
      autoFocus={autoFocus}
      defaultValue={value}
      placeholder="Blocking, intention, a reminder…"
      rows={Math.max(1, value.split('\n').length)}
      className="mt-1.5 w-full rounded-md border border-spot/25 bg-spot-soft px-2 py-1 font-sans text-sm text-ink placeholder:text-faint"
      onBlur={(e) => onSave(e.currentTarget.value.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.blur()
        e.stopPropagation()
      }}
    />
  )
}
