import { useState } from 'react'
import { Button, Card, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import { SAMPLES } from '../lib/samples'
import { parseScript } from '../lib/parser'
import type { LoadedFile } from '../lib/files'

// PDF support (pdf.js) loads only when a file is opened.
const files = () => import('../lib/files')

const FORMAT_LABEL = { colon: 'NAME: line', period: 'NAME. line', ownline: 'NAME on its own line', unknown: 'not sure yet' }

export function Import() {
  const importScript = useStore((s) => s.importScript)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState<LoadedFile | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = useStore((s) => s.updateScript)

  const preview = text.trim() ? parseScript(text) : null
  const speeches = preview?.lines.filter((l) => l.kind === 'speech').length ?? 0

  function applyFile(f: LoadedFile | null) {
    if (!f) return
    setFile(f)
    setText(f.text)
    setTitle((t) => t || f.name.replace(/\.[^.]+$/, ''))
    if (!f.text.trim()) setError('No text found in that file. If it’s a scanned PDF, it has no text layer to read.')
  }

  async function load(get: () => Promise<LoadedFile | null>) {
    setError('')
    setBusy(true)
    try {
      applyFile(await get())
    } catch (e) {
      setError(`Couldn’t read that file. ${(e as Error).message ?? ''}`)
    } finally {
      setBusy(false)
    }
  }

  async function create() {
    const source = file ? { kind: file.kind, name: file.name, path: file.path } : { kind: 'paste' as const }
    const s = importScript(title, text, source)
    if (file?.kind === 'pdf' && file.bytes) {
      const withNotes = await (await files()).attachPdf(s, file.bytes)
      if (withNotes !== s) update(s.id, () => withNotes)
    }
    go(`/script/${s.id}/review`)
  }

  return (
    <div className="min-h-full">
      <TopBar back="/" title="New script" />
      <main className="mx-auto max-w-4xl px-5 py-8">
        <label className="block text-sm text-muted" htmlFor="title">Title</label>
        <input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Our Town, spring production"
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 font-serif text-xl placeholder:text-faint"
        />
        <div
          className="mt-6"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const f = e.dataTransfer.files[0]
            if (f) void load(async () => (await files()).readOpened({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))
          }}
        >
          <div className="flex items-end justify-between">
            <label className="block text-sm text-muted" htmlFor="script">Paste the script, or drop a PDF or .txt file here</label>
            <div className="flex items-center gap-2">
              {file && <span className="text-xs text-faint">{file.name}</span>}
              <Button variant="quiet" disabled={busy} onClick={() => load(async () => (await files()).pickScriptFile())}>{busy ? 'Reading…' : 'Open PDF or .txt…'}</Button>
            </div>
          </div>
          <textarea
            id="script"
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            placeholder={'HAMLET: To be, or not to be, that is the question.\nOPHELIA: Good my lord, how does your honour?'}
            className="mt-1 h-[52vh] w-full resize-y rounded-lg border border-line bg-surface p-4 font-serif text-base leading-relaxed placeholder:text-faint"
          />
        </div>
        {error && <p className="mt-2 text-sm text-missed">{error}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>Try a sample:</span>
          {SAMPLES.map((s) => (
            <button
              key={s.title}
              className="rounded-full border border-line px-2.5 py-0.5 hover:border-spot hover:text-ink"
              onClick={() => {
                setText(s.text)
                setTitle(s.title)
                setFile(null)
              }}
            >
              {s.title} <span className="text-faint">({s.format})</span>
            </button>
          ))}
        </div>
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 p-4">
          <p className="text-sm text-muted">
            {preview ? (
              <>
                Found <b className="text-ink">{preview.characters.length}</b> characters, <b className="text-ink">{speeches}</b> speeches,{' '}
                <b className="text-ink">{preview.scenes.length}</b> scene{preview.scenes.length === 1 ? '' : 's'}. Format: {FORMAT_LABEL[preview.format]}.
              </>
            ) : (
              'Nothing pasted yet.'
            )}
          </p>
          <Button
            variant="primary"
            disabled={!preview || speeches === 0}
            onClick={() => void create()}
          >
            Check characters and lines →
          </Button>
        </Card>
      </main>
    </div>
  )
}
