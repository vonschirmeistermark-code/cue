/// <reference lib="webworker" />
// Runs Kokoro off the main thread. If the app hands us downloaded files, we serve
// Hugging Face URLs from memory so it works fully offline.
import { KokoroTTS, TextSplitterStream, env } from 'kokoro-js'
import { HF_BASE, type FromWorker, type ToWorker } from './protocol'

let tts: KokoroTTS | null = null
const cancelled = new Set<number>()
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer)

function serveFrom(files: Record<string, ArrayBuffer>) {
  const realFetch = self.fetch.bind(self)
  self.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith(HF_BASE)) {
      const rel = url.slice(HF_BASE.length).split('?')[0]
      const buf = files[rel]
      if (buf) return new Response(buf.slice(0), { status: 200, headers: { 'content-length': String(buf.byteLength) } })
      if (rel === 'generation_config.json' || rel.endsWith('preprocessor_config.json')) return new Response('Not found', { status: 404 })
    }
    return realFetch(input, init)
  }
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data
  try {
    if (m.type === 'load') {
      if (m.files) serveFrom(m.files)
      if (m.wasmPaths) env.wasmPaths = m.wasmPaths as unknown as string
      tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8',
        device: m.device ?? 'wasm',
        progress_callback: (p: any) => {
          if (p?.status === 'progress') post({ type: 'progress', loaded: p.loaded ?? 0, total: p.total ?? 0, file: p.file })
        },
      })
      post({ type: 'ready' })
    } else if (m.type === 'cancel') {
      cancelled.add(m.id)
    } else if (m.type === 'generate') {
      if (!tts) throw new Error('Voices not loaded yet')
      // Sentence by sentence, so playback starts after the first sentence is ready.
      // (kokoro-js leaves a plain-string stream open, so close our own splitter or the last sentence never comes.)
      const splitter = new TextSplitterStream()
      splitter.push(m.text)
      splitter.close()
      for await (const { audio } of tts.stream(splitter, { voice: m.voice as any, speed: m.speed })) {
        if (cancelled.has(m.id)) break
        const data = new Float32Array(audio.audio)
        post({ type: 'chunk', id: m.id, audio: data, sampleRate: audio.sampling_rate }, [data.buffer])
      }
      cancelled.delete(m.id)
      post({ type: 'done', id: m.id })
    }
  } catch (err) {
    post({ type: 'error', id: (m as { id?: number }).id, message: err instanceof Error ? err.message : String(err) })
  }
}
