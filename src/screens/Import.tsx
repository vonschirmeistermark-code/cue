import { useRef, useState } from 'react'
import { Button, Card, TopBar } from '../components/ui'
import { go } from '../router'
import { useStore } from '../store'
import { SAMPLES } from '../lib/samples'
import { parseScript } from '../lib/parser'

const FORMAT_LABEL = { colon: 'NAME: line', period: 'NAME. line', ownline: 'NAME on its own line', unknown: 'not sure yet' }

export function Import() {
  const importScript = useStore((s) => s.importScript)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [source, setSource] = useState<{ kind: 'paste' | 'txt'; name?: string }>({ kind: 'paste' })
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const preview = text.trim() ? parseScript(text) : null
  const speeches = preview?.lines.filter((l) => l.kind === 'speech').length ?? 0

  async function onFile(f: File) {
    setError('')
    if (/\.txt$/i.test(f.name) || f.type.startsWith('text/')) {
      setText(await f.text())
      setTitle((t) => t || f.name.replace(/\.[^.]+$/, ''))
      setSource({ kind: 'txt', name: f.name })
    } else {
      setError('Only .txt files for now. PDF import is on its way.')
    }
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
            if (f) void onFile(f)
          }}
        >
          <div className="flex items-end justify-between">
            <label className="block text-sm text-muted" htmlFor="script">Paste the script, or drop a .txt file here</label>
            <div className="flex gap-2">
              <input ref={fileRef} type="file" accept=".txt,text/plain" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
              <Button variant="quiet" onClick={() => fileRef.current?.click()}>Upload .txt</Button>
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
                setSource({ kind: 'paste' })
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
            onClick={() => {
              const s = importScript(title, text, source)
              go(`/script/${s.id}/review`)
            }}
          >
            Check characters and lines →
          </Button>
        </Card>
      </main>
    </div>
  )
}
