import { render } from 'preact'
import { useEffect, useReducer, useRef, useState } from 'preact/hooks'
import { World } from './render/world.ts'
import { Controls } from './input/controls.ts'
import { SaveManager } from './persistence/manager.ts'
import { ExportButton } from './ui/backup.tsx'
import { Interface } from './ui/interface.tsx'
import './ui/table.css'
import './ui/freight.css'
import './ui/enamel.css'
import './ui/company.css'
import './ui/room.css'

function App() {
  const board = useRef<HTMLCanvasElement>(null)
  const [game, setGame] = useState<Controls>()
  const [saves, setSaves] = useState<SaveManager>()
  const [error, setError] = useState('')
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const canvas = board.current!
    let disposed = false, controls: Controls | undefined
    const book = SaveManager.open()
    void book.then(data => { if (!disposed) setSaves(data) })
    Promise.all([World.create(canvas), book]).then(([world, saves]) => {
      if (disposed) { world.dispose(); return }
      controls = new Controls(canvas, world, () => refresh(null), saves)
      setGame(controls)
    }).catch(reason => setError(String(reason.message ?? reason)))
    return () => { disposed = true; controls?.destroy() }
  }, [])
  return <main class={game?.reduced ? 'reduced' : ''} style={{ '--ui': game?.scale ?? 1 }}>
    <canvas ref={board} class={'board ' + (game?.editor.mode ?? '')} tabIndex={0}
      aria-label="Willowmere railway table" aria-describedby="instructions">
      The railway needs WebGL 2. Find on map lists the stations, tracks and trains.
    </canvas>
    {game ? <Interface game={game}/> :
      <section class="loading plaque" role="status">
        {error || 'Setting up the railway…'}
        {error && saves && <ExportButton saves={saves} original={saves.protectedSave}/>}
        {error && <button class="choice" onClick={() => location.reload()}>Try again</button>}
      </section>}
  </main>
}

render(<App/>, document.getElementById('game')!)
