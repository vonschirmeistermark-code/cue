// Keeps the Kokoro files on disk in the Mac app (~/Library/Application Support/app.cue.lines/kokoro),
// so the ~90 MB download happens once and Natural voices then work offline.
// In a plain browser (npm run dev) we return null and Kokoro uses the browser's own cache.
import { HF_BASE, MODEL_FILES, voiceFile } from './protocol'
import { NEURAL_VOICES } from './catalog'

const DIR = 'kokoro-v1'
export const ALL_FILES = [...MODEL_FILES, ...NEURAL_VOICES.map((v) => voiceFile(v.id))]

export async function isTauriApp(): Promise<boolean> {
  try {
    const { isTauri } = await import('@tauri-apps/api/core')
    return isTauri()
  } catch {
    return false
  }
}

async function download(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}) for ${url.split('/').pop()}`)
  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    size += value.length
    onBytes(value.length)
  }
  const out = new Uint8Array(size)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out.buffer
}

/** Approximate total download, for progress before Content-Length is known. */
const EXPECTED_BYTES = 92_400_000 + 3_000_000 + NEURAL_VOICES.length * 522_240

/**
 * Mac app: returns every Kokoro file as bytes, downloading what's missing (with progress 0..1).
 * Browser: returns null.
 */
export async function loadKokoroFiles(onProgress: (f: number) => void): Promise<Record<string, ArrayBuffer> | null> {
  if (!(await isTauriApp())) return null
  const fs = await import('@tauri-apps/plugin-fs')
  const base = { baseDir: fs.BaseDirectory.AppLocalData }
  await fs.mkdir(`${DIR}/onnx`, { ...base, recursive: true })
  await fs.mkdir(`${DIR}/voices`, { ...base, recursive: true })

  const files: Record<string, ArrayBuffer> = {}
  let got = 0
  const tick = (n: number) => {
    got += n
    onProgress(Math.min(0.99, got / EXPECTED_BYTES))
  }
  for (const rel of ALL_FILES) {
    const path = `${DIR}/${rel}`
    if (await fs.exists(path, base)) {
      const bytes = await fs.readFile(path, base)
      files[rel] = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      tick(bytes.byteLength)
      continue
    }
    const buf = await download(HF_BASE + rel, tick)
    // Write to a temp name first so a half-finished download is never mistaken for a good file.
    await fs.writeFile(`${path}.part`, new Uint8Array(buf), base)
    await fs.rename(`${path}.part`, path, { oldPathBaseDir: base.baseDir, newPathBaseDir: base.baseDir })
    files[rel] = buf
  }
  onProgress(1)
  return files
}

export async function kokoroDownloaded(): Promise<boolean> {
  if (!(await isTauriApp())) return false
  const fs = await import('@tauri-apps/plugin-fs')
  return fs.exists(`${DIR}/${MODEL_FILES[MODEL_FILES.length - 1]}`, { baseDir: fs.BaseDirectory.AppLocalData })
}
