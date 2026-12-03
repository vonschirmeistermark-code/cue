// Messages between the app and the Kokoro worker.
export const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
export const HF_BASE = `https://huggingface.co/${KOKORO_MODEL}/resolve/main/`
/** Files Kokoro needs for dtype q8 (~92 MB model), relative to HF_BASE. Voices are added per voice. */
export const MODEL_FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx']
export const voiceFile = (id: string) => `voices/${id}.bin`

export type ToWorker =
  | { type: 'load'; files?: Record<string, ArrayBuffer>; wasmPaths?: { mjs: string; wasm: string }; device?: 'wasm' | 'webgpu' }
  | { type: 'generate'; id: number; text: string; voice: string; speed: number }
  | { type: 'cancel'; id: number }

export type FromWorker =
  | { type: 'progress'; loaded: number; total: number; file?: string }
  | { type: 'ready' }
  | { type: 'error'; id?: number; message: string }
  | { type: 'chunk'; id: number; audio: Float32Array; sampleRate: number }
  | { type: 'done'; id: number }
