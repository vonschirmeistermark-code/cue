// Browser fallback for `npm run dev`: <input type=file> to open, a download to save.
import { baseName, type FileAccess } from './files'

function download(name: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer])
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function createWebFiles(): FileAccess {
  return {
    kind: 'web',
    openFile({ extensions }) {
      return new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = extensions.map((e) => '.' + e.replace(/^\./, '')).join(',')
        input.style.display = 'none'
        let settled = false
        const done = (v: Awaited<ReturnType<FileAccess['openFile']>>) => {
          if (settled) return
          settled = true
          input.remove()
          resolve(v)
        }
        input.addEventListener('change', async () => {
          const file = input.files?.[0]
          if (!file) return done(null)
          done({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
        })
        input.addEventListener('cancel', () => done(null))
        document.body.appendChild(input)
        input.click()
      })
    },
    async saveFile(path, bytes) {
      download(baseName(path), bytes)
    },
    async saveAs(defaultName, bytes) {
      download(defaultName, bytes)
      return defaultName
    },
    async readFile() {
      throw new Error('Reading files by path is only available in the Mac app.')
    },
  }
}
