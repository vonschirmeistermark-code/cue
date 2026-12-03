// Tauri v2 implementation. Plugins are imported lazily so the web build and tests never load them.
import { baseName, type FileAccess } from './files'

export function createTauriFiles(): FileAccess {
  const dialog = () => import('@tauri-apps/plugin-dialog')
  const fs = () => import('@tauri-apps/plugin-fs')
  const filters = (extensions: string[]) => [
    { name: extensions.map((e) => e.toUpperCase()).join(' / '), extensions },
  ]

  return {
    kind: 'tauri',
    async openFile({ extensions }) {
      const { open } = await dialog()
      const picked = await open({ multiple: false, directory: false, filters: filters(extensions) })
      if (typeof picked !== 'string') return null
      const { readFile } = await fs()
      return { name: baseName(picked), path: picked, bytes: await readFile(picked) }
    },
    async saveFile(path, bytes) {
      const { writeFile } = await fs()
      await writeFile(path, bytes)
    },
    async saveAs(defaultName, bytes, extensions) {
      const { save } = await dialog()
      const path = await save({ defaultPath: defaultName, filters: filters(extensions) })
      if (!path) return null
      const { writeFile } = await fs()
      await writeFile(path, bytes)
      return path
    },
    async readFile(path) {
      const { readFile } = await fs()
      return readFile(path)
    },
  }
}
