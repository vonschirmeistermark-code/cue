import { useState } from 'react'
import { Button } from './ui'
import type { Script } from '../lib/types'

/** Writes the script's line notes back onto the PDF it came from. */
export function SaveNotesButton({ script }: { script: Script }) {
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [busy, setBusy] = useState(false)
  if (script.source?.kind !== 'pdf') return null
  if (import.meta.env.VITE_ARTIFACT === '1')
    return (
      <span className="text-xs text-faint" title="Saving files is blocked in this preview. It works in the Mac app.">
        Saving to PDF works in the Mac app
      </span>
    )
  const noteCount = script.lines.filter((l) => l.note?.trim()).length
  return (
    <div className="flex items-center gap-2">
      {status && <span className={`max-w-64 truncate text-xs ${status.ok ? 'text-got' : 'text-missed'}`} title={status.msg}>{status.msg}</span>}
      <Button
        disabled={busy}
        title={`Write ${noteCount} note${noteCount === 1 ? '' : 's'} onto the PDF`}
        onClick={async () => {
          setBusy(true)
          setStatus(null)
          try {
            const r = await (await import('../lib/files')).saveNotesToPdf(script)
            setStatus({ ok: true, msg: `Saved ${r.count} note${r.count === 1 ? '' : 's'} to ${r.where}` })
          } catch (e) {
            setStatus({ ok: false, msg: (e as Error).message || 'Couldn’t save to the PDF.' })
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Saving…' : '📝 Save notes to PDF'}
      </Button>
    </div>
  )
}
