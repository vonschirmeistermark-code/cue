import { useEffect } from 'react'
import { useRoute } from './router'
import { listenForOpenedFiles } from './lib/macOpen'
import { useStore } from './store'
import { Library } from './screens/Library'
import { Import } from './screens/Import'
import { Review } from './screens/Review'
import { Setup } from './screens/Setup'
import { Practice } from './screens/Practice'
import { RunScene } from './screens/RunScene'

export default function App() {
  const loaded = useStore((s) => s.loaded)
  const init = useStore((s) => s.init)
  const theme = useStore((s) => s.theme)
  const route = useRoute()

  useEffect(() => {
    let un: (() => void) | undefined
    void init().then(async () => {
      un = await listenForOpenedFiles()
    })
    return () => un?.()
  }, [init])
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light')
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  if (!loaded) return null
  const [a, id, b] = route
  if (a === 'import') return <Import />
  if (a === 'script' && id) {
    if (b === 'review') return <Review id={id} />
    if (b === 'practise') return <Setup id={id} />
    if (b === 'drill') return <Practice id={id} />
    if (b === 'run') return <RunScene id={id} />
  }
  return <Library />
}
