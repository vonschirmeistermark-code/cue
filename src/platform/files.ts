// File access that works in the Tauri Mac app (real paths, save in place)
// and in a plain browser during `npm run dev` (file picker + download).
import { isTauri } from '@tauri-apps/api/core'

export interface OpenedFile {
  name: string
  /** Absolute path on disk (Tauri only). Keep it to save notes back to the same file. */
  path?: string
  bytes: Uint8Array
}

export interface FileAccess {
  kind: 'tauri' | 'web'
  /** Shows an open dialog. Extensions without dots, e.g. ['pdf', 'txt']. Null if cancelled. */
  openFile(opts: { extensions: string[] }): Promise<OpenedFile | null>
  /** Overwrites the file at `path` (web: downloads it under the path's file name). */
  saveFile(path: string, bytes: Uint8Array): Promise<void>
  /** Shows a save dialog; returns the chosen path (web: the file name), or null if cancelled. */
  saveAs(defaultName: string, bytes: Uint8Array, extensions: string[]): Promise<string | null>
  /** Reads a file by path (Tauri only; web throws). */
  readFile(path: string): Promise<Uint8Array>
}

let cached: Promise<FileAccess> | undefined

export function getFileAccess(): Promise<FileAccess> {
  cached ??= isTauri()
    ? import('./tauriFiles').then((m) => m.createTauriFiles())
    : import('./webFiles').then((m) => m.createWebFiles())
  return cached
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path
}
