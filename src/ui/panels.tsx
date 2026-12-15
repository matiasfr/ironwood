import { useEffect, useRef, useState } from 'preact/hooks'
import { actionNames, type Binding, type Controls, defaults, keyName, type Panel } from '../input/controls.ts'
import { anchor, incident } from '../sim/network.ts'
import { table } from '../content/table.ts'
import { Icon } from './icons.tsx'

function Network({ game }: { game: Controls }) {
  const [query, search] = useState('')
  const s = game.session, ed = game.editor
  const train = game.world.locomotive
  const nodes = [
    { name: 'Chestnut', desc: 'Steam engine · Two wagons', at: { x: train.x * 1000, y: train.y * 1000 } },
    ...table.stops.map(stop => ({ name: stop.name, desc: 'Station', at: anchor(s.plan, stop.id) })),
    ...ed.open.map(n => ({ name: ed.describe(n.id), desc: 'Open end', at: n })),
    ...s.plan.anchors.filter(a => incident(s.plan, a.id).length > 2)
      .map((a, i) => ({ name: 'Junction ' + (i + 1), desc: ed.describe(a.id), at: a })),
  ]
  const matches = (name: string) => name.toLowerCase().includes(query.toLowerCase())
  return <>
    <p>{s.routes.length ? 'Alderbrook → Pine Ridge → Alderbrook' : 'An open track prevents the train returning to Alderbrook.'}</p>
    {s.routes.map((r, i) => <button key={i} class="row" disabled={!s.planning} aria-pressed={i === s.choice}
      onClick={() => s.choose(i)}>Route {i + 1} · {(r.length / 1000).toFixed(1)} m
      {i === s.choice && <Icon name="check"/>}</button>)}
    <label>Find a station, train or junction
      <input type="search" value={query} onInput={ev => search(ev.currentTarget.value)} placeholder="Search railway"/>
    </label>
    <ul>{nodes.filter(n => matches(n.name + n.desc)).map(node => <li key={node.name}>
      <button class="row" onClick={() => game.focus(node.at)}><span>{node.name}<small>{node.desc}</small></span><Icon name="fit"/></button>
    </li>)}</ul>
    <h3>Track sections</h3>
    <ul>{s.plan.edges.filter(e => matches(e.name)).map(edge =>
      <li key={edge.id}><button class="row" onClick={() => game.focus(edge.samples[Math.floor(edge.samples.length / 2)]!)}>
        <span>{edge.name}<small>{edge.fixed ? 'Fixed' : 'Editable'} · {(edge.length / 1000).toFixed(1)} m
        {s.routes[s.choice]?.edges.includes(edge.id) && ' · On route'}</small></span><Icon name="fit"/>
      </button></li>)}</ul>
  </>
}

function Settings({ game }: { game: Controls }) {
  return <>
    <label>Interface size
      <select value={game.scale} onChange={e => { game.scale = +e.currentTarget.value; game.updateUI() }}>
        {[0.9, 1, 1.15, 1.3].map(s => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
      </select>
    </label>
    <label>Reduce motion<input type="checkbox" checked={game.reduced} onChange={() => {
      game.reduced = !game.reduced
      game.updateUI()
    }}/></label>
    <label>Snap rotation to 45°<input type="checkbox" checked={game.view.snap} onChange={() => {
      game.view.snap = !game.view.snap
      game.updateUI()
    }}/></label>
    <h3>Sound</h3>
    {!game.sound.available ? <p>This browser has no audio output. You can still play using the visual cues.</p> : <>
    <label>Mute all<input type="checkbox" checked={game.sound.muted} onChange={() => game.mute()}/></label>
    {(['controls', 'train', 'whistle'] as const).map(channel =>
      <label key={channel}>{{ controls: 'Lever and track', train: 'Wheels and steam', whistle: 'Whistles and bells' }[channel]}
        <input type="range" min="0" max="100" value={Math.round(game.sound.levels[channel] * 100)}
          onInput={e => { game.sound.levels[channel] = +e.currentTarget.value / 100; game.sound.mix(); game.updateUI() }}/>
      </label>)}
    </>}
    <h3>Keyboard controls</h3>
    <p>Choose an action and press a new key. Assigning a used key swaps the two actions.</p>
    {(Object.keys(defaults) as Binding[]).map(key =>
      <button key={key} class="row" onClick={() => { game.rebinding = key; game.updateUI() }}>
        {actionNames[key]}<kbd>{game.rebinding === key ? 'Press a key' : keyName(game.bindings[key])}</kbd>
      </button>)}
    <button class="choice" onClick={() => { game.bindings = { ...defaults }; game.updateUI() }}>Reset keys</button>
  </>
}

function Help({ game }: { game: Controls }) {
  const key = (k: Binding) => <kbd>{keyName(game.bindings[k])}</kbd>
  return <>
    <h3>Close the gap</h3>
    <p>Choose <b>Lay track</b>. Tap both marked ends or drag between them. Pull the centre handle to bend the line, then confirm.</p>
    <p>To build by keyboard, press {key('snap')} to cycle through snap points. Use Enter to select each end,
      arrows to bend, and Enter to confirm. Use {key('handle')} to select another handle, then nudge with arrows.
      Arrows move the map cursor before drawing. Hold Shift for small steps.</p>
    <h3>Watch the circuit</h3>
    <p>Pull the brass lever or press {key('dispatch')}. Chestnut will stop at Pine Ridge and return to Alderbrook.
      Pause to look around. End run returns the train to the depot.</p>
    <p>{key('follow')} follows Chestnut. Rotate with {key('left')} and {key('right')}, Shift-drag or twist two fingers.
      Pinch or scroll to zoom. Pan with the hand tool, middle mouse or arrows in Pan mode. Use {key('home')} to fit the table.</p>
    <h3>Try a different line</h3>
    <p><b>Junction</b> suggests a passing loop. You can also start or finish a new line on an editable rail.
      Change routes above the table or in the railway list. Platforms, depot, tunnel and bridges are fixed.</p>
    <p>Choose <b>Adjust</b> or <b>Remove</b> and select a section. Cancel with Escape or right click.
      Undo with Ctrl+Z, redo with Ctrl+Y. Reset can be undone too.</p>
  </>
}

export function Drawer({ game, panel }: { game: Controls; panel: Panel }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    const before = document.activeElement
    d.showModal()
    return () => {
      d.close()
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])
  return <dialog ref={ref} aria-labelledby="drawer-title" onCancel={e => {
    e.preventDefault()
    game.togglePanel()
  }} onClick={e => { if (e.target === ref.current) game.togglePanel() }}>
    <section>
      <header><h2 id="drawer-title">{{ network: 'Railway list', settings: 'Settings', help: 'How to play' }[panel]}</h2>
        <button aria-label="Close panel" onClick={() => game.togglePanel()}><Icon name="close"/></button></header>
      <div class="paper">
        {panel === 'network' ? <Network game={game}/> : panel === 'settings' ? <Settings game={game}/> : <Help game={game}/>}
      </div>
    </section>
  </dialog>
}
