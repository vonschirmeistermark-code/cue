// The real NeuralBackend: Kokoro in a Web Worker, fed with files from disk in the Mac app.
import type { NeuralBackend } from './neuralTTS'
import type { FromWorker, ToWorker } from './protocol'
import { loadKokoroFiles } from './modelStore'
// The ONNX runtime's WebAssembly, bundled with the app so voices work offline (not loaded from a CDN).
// onnxruntime-web doesn't export these files, so they're imported by path.
import ortMjs from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs?url'
import ortWasm from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'

type GetFiles = (onProgress: (f: number) => void) => Promise<Record<string, ArrayBuffer> | null>

/** `getFiles` supplies the model from disk (Mac app); null means let Kokoro download and cache it itself. */
export function createWorkerBackend(getFiles: GetFiles = loadKokoroFiles): NeuralBackend {
  let worker: Worker | null = null
  let nextId = 1
  const handlers = new Map<number, (m: FromWorker) => void>()

  const send = (m: ToWorker, transfer: Transferable[] = []) => worker!.postMessage(m, transfer)

  return {
    async load(onProgress) {
      // Downloading is ~95% of first-run time; model start-up is the rest.
      const files = await getFiles((f) => onProgress(f * 0.95))
      worker ??= new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' })
      await new Promise<void>((resolve, reject) => {
        worker!.onmessage = (e: MessageEvent<FromWorker>) => {
          const m = e.data
          if (m.type === 'ready') resolve()
          else if (m.type === 'progress' && !files && m.total) onProgress(Math.min(0.95, m.loaded / m.total) * 0.95)
          else if (m.type === 'error' && m.id === undefined) reject(new Error(m.message))
          else if ('id' in m && m.id !== undefined) handlers.get(m.id)?.(m)
        }
        worker!.onerror = (e) => reject(new Error(e.message || 'Voice engine failed to start'))
        const abs = (u: string) => new URL(u, location.href).href
        send({ type: 'load', files: files ?? undefined, wasmPaths: { mjs: abs(ortMjs), wasm: abs(ortWasm) } }, files ? Object.values(files) : [])
      })
      onProgress(1)
    },
    async *generate(text, voice, speed, signal) {
      if (!worker) throw new Error('Voices not loaded')
      const id = nextId++
      const queue: FromWorker[] = []
      let wake: (() => void) | null = null
      handlers.set(id, (m) => {
        queue.push(m)
        wake?.()
      })
      const onAbort = () => {
        send({ type: 'cancel', id })
        wake?.()
      }
      signal.addEventListener('abort', onAbort, { once: true })
      send({ type: 'generate', id, text, voice, speed })
      try {
        while (!signal.aborted) {
          const m = queue.shift()
          if (!m) {
            await new Promise<void>((r) => (wake = r))
            wake = null
            continue
          }
          if (m.type === 'chunk') yield { audio: m.audio, sampleRate: m.sampleRate }
          else if (m.type === 'done') return
          else if (m.type === 'error') throw new Error(m.message)
        }
      } finally {
        handlers.delete(id)
        signal.removeEventListener('abort', onAbort)
      }
    },
  }
}
