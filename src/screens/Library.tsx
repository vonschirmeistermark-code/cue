import { useMemo, useState } from 'react'
import { Button, Card, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import { lineCounts } from '../lib/scriptOps'
import { SAMPLES } from '../lib/samples'

export function Library() {
  const all = useStore((s) => s.scripts)
  const scripts = useMemo(() => Object.values(all).sort((a, b) => b.updatedAt - a.updatedAt), [all])
  const updateScript = useStore((s) => s.updateScript)
  const deleteScript = useStore((s) => s.deleteScript)
  const importScript = useStore((s) => s.importScript)
  const storageOk = useStore((s) => s.storageOk)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  return (
    <div className="min-h-full">
      <TopBar right={<Button variant="primary" onClick={() => go('/import')}>+ New script</Button>} />
      <main className="mx-auto max-w-6xl px-5 py-10">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Your scripts</h1>
        {!storageOk && (
          <p className="mt-3 rounded-lg bg-raised px-3 py-2 text-sm text-muted">This preview can’t save, so scripts and progress last only until you close it.</p>
        )}
        {scripts.length === 0 ? (
          <Card className="mt-8 p-8">
            <p className="font-serif text-xl">No scripts yet.</p>
            <p className="mt-2 text-muted">Paste or upload a script to start, or try one of these Shakespeare scenes.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => go('/import')}>Import a script</Button>
              {SAMPLES.map((s) => (
                <Button key={s.title} onClick={() => go(`/script/${importScript(s.title, s.text, { kind: 'paste' }).id}/review`)}>
                  {s.title}
                </Button>
              ))}
            </div>
          </Card>
        ) : (
          <ul className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {scripts.map((s) => {
              const counts = lineCounts(s)
              const speeches = [...counts.values()].reduce((a, b) => a + b, 0)
              return (
                <li key={s.id}>
                  <Card className="flex h-full flex-col p-5">
                    {renaming === s.id ? (
                      <input
                        autoFocus
                        defaultValue={s.title}
                        className="w-full rounded-md border border-line bg-bg px-2 py-1 font-serif text-xl"
                        onBlur={(e) => {
                          const t = e.currentTarget.value.trim()
                          if (t) updateScript(s.id, (x) => ({ ...x, title: t, updatedAt: Date.now() }))
                          setRenaming(null)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') setRenaming(null)
                        }}
                      />
                    ) : (
                      <button className="text-left font-serif text-xl font-semibold hover:text-spot" onClick={() => go(`/script/${s.id}/practise`)}>
                        {s.title}
                      </button>
                    )}
                    <p className="mt-1 text-sm text-muted">
                      {s.characters.length} characters · {s.scenes.length} scene{s.scenes.length === 1 ? '' : 's'} · {speeches} speeches
                    </p>
                    <p className="mt-0.5 text-xs text-faint">Edited {new Date(s.updatedAt).toLocaleDateString()}</p>
                    <div className="mt-auto flex flex-wrap gap-2 pt-5">
                      <Button variant="primary" onClick={() => go(`/script/${s.id}/practise`)}>Practise</Button>
                      <Button onClick={() => go(`/script/${s.id}/review`)}>Edit script</Button>
                      <Button variant="quiet" onClick={() => setRenaming(s.id)}>Rename</Button>
                      {confirmDelete === s.id ? (
                        <Button variant="danger" onClick={() => deleteScript(s.id)} onBlur={() => setConfirmDelete(null)} autoFocus>
                          Delete for good?
                        </Button>
                      ) : (
                        <Button variant="quiet" onClick={() => setConfirmDelete(s.id)}>Delete</Button>
                      )}
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}
