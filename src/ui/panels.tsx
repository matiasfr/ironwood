import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { actionNames, type Binding, type Controls, defaults, keyName, type Panel } from '../input/controls.ts'
import { company } from '../content/company.ts'
import { engineName } from '../content/freight.ts'
import { SaveBanner } from './backup.tsx'
import { CompanyBook } from './company.tsx'
import { Orders } from './orders.tsx'
import { ReceiptSlip } from './receipt.tsx'
import { Directory } from './directory.tsx'
import { buildDiagnostics, type FrameSummary, runSpinBenchmark } from './diagnostics.ts'
import { Icon } from './icons.tsx'

function Settings({ game }: { game: Controls }) {
  const [diagText, setDiagText] = useState('')
  const [diagStatus, setDiagStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [spin, setSpin] = useState<FrameSummary | undefined>(undefined)

  const exportDiag = async (spinSummary = spin) => {
    setBusy(true)
    setDiagStatus('Collecting diagnostics…')
    try {
      const report = await buildDiagnostics(game, spinSummary)
      const json = JSON.stringify(report, null, 2)
      setDiagText(json)
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(json)
          setDiagStatus(`Copied (${report.frameTiming.recent.fps} fps, p95 ${report.frameTiming.recent.p95Ms} ms)`)
          return
        } catch {
          // iOS Safari may block async clipboard writes; keep textarea ready for one-tap copy.
        }
      }
      setDiagStatus('Ready below — select all and copy')
    } finally {
      setBusy(false)
    }
  }

  const runSpin = async () => {
    setBusy(true)
    setDiagStatus('Running 5s orbit check…')
    try {
      const summary = await runSpinBenchmark(game, 5000)
      setSpin(summary)
      await exportDiag(summary)
    } finally {
      setBusy(false)
    }
  }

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
    <label>Dusk lamps<input type="checkbox" checked={game.world.dusk} onChange={() => game.dusk()}/></label>
    <button class="row" onClick={() => game.openRoom('backups')}>Save &amp; export <Icon name="receipt"/></button>
    <button class="row" onClick={() => game.openRoom()}>Hobby Room <Icon name="cup"/></button>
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
        {key === 'follow' ? 'Follow ' + engineName(game.session.state, game.selected.id) : actionNames[key]}
        <kbd>{game.rebinding === key ? 'Press a key' : keyName(game.bindings[key])}</kbd>
      </button>)}
    <button class="choice" onClick={() => { game.bindings = { ...defaults }; game.updateUI() }}>Reset keys</button>
    <h3>Device diagnostics</h3>
    <p>Export graphics, WebGPU/WebGL caps, frame pacing, audio state and replay hash for iPad or desktop checks.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      <button type="button" class="choice" disabled={busy} onClick={() => void exportDiag()}>Copy diagnostics</button>
      <button type="button" class="choice" disabled={busy} onClick={() => void runSpin()}>Run 5s spin check</button>
    </div>
    {diagStatus && <p role="status" style={{ marginTop: '8px', fontSize: '0.9em' }}>{diagStatus}</p>}
    {diagText && <textarea readOnly value={diagText} rows={7} aria-label="Diagnostics JSON"
      onFocus={e => e.currentTarget.select()}
      style={{ width: '100%', marginTop: '8px', font: '12px/1.35 ui-monospace, monospace', background: '#fff9e7', color: '#233c35', border: '1px solid #b5935f', borderRadius: '6px', padding: '8px' }}/>}
  </>
}

function Help({ game }: { game: Controls }) {
  const key = (k: Binding) => <kbd>{keyName(game.bindings[k])}</kbd>
  return <>
    <h3>Close the gap</h3>
    <p>Choose <b>Lay track</b>. Tap both marked ends or drag between them. Pull the centre handle to bend the line, then confirm.</p>
    <p>Tap away from a preview, right-click or press Escape to discard it. Drag away from the handles to pan.
      Only <b>Confirm</b> builds the track. To keep building from a new end, tap the ringed + or press {key('snap')} and Enter.</p>
    <p><b>Auto-route</b> bends around obstacles as you draw. Tap it or press {key('routing')} to switch to <b>Manual</b> and back
      with the same endpoints. If the line stays red, move an end or start a shorter section.</p>
    <p>You can build under a train. If its rails change, the ticket names its return stop before you confirm.
      The train keeps its cargo and earns nothing for the move.</p>
    <p>To build by keyboard, press {key('snap')} to cycle through snap points. Use Enter to select each end,
      arrows to bend, and Enter to confirm. Use {key('handle')} to select another handle, then nudge with arrows.
      Arrows move the map cursor before drawing. Hold Shift for small steps.</p>
    <h3>Work the timber line</h3>
    <p>Select <b>Sawmill</b> or {key('mill')}. Choose a surveyed plot on the table, or use the arrows, then confirm.
      You can move it for free between days. Alderbrook grows logs. The mill cuts one log into one bundle of lumber.
      Pine Ridge pays extra for the finished load.</p>
    <p>Use <b>Orders</b> or {key('orders')} to set each engine’s repeating calls and compare costs.
      Buy a wagon to carry more at a time, or commission Kestrel to work the opposite way.
      The station roads let trains pass. Both trains share the river crossing and the tunnel.</p>
    <h3>Grow the railway</h3>
    <p>Meet each era’s valuation target over three days. Cash buys rolling stock and a day’s hire in the
      <b> Catalogue</b> {key('catalogue')}. The optional event pays extra cash for meeting its objective on day three.</p>
    <p>Pin a new badge or rank one up in place from bronze to silver to gold. A full strip still lets
      you replace a badge. Skip a pick for ${company.skipCash} in operating cash.</p>
    <p>Open the wooden strip {key('badges')} to move your badges. A tick means the railway can earn the effect.
      Station Master repeats the Prestige multiplier on its left. At gold it repeats both neighbours.</p>
    <p>For Scenic Route, preview the inland curve in the catalogue. A loaded train must pass both
      the folly and the lake.</p>
    <h3>Connect Copper Quay</h3>
    <p>In 1870 you gain Slot IV and two picks each morning. Keep running the original loop or tap
      <b> Copper Quay</b> and <b>Show connection</b>. Join one pair of brass pins, confirm, then join the
      second pair across the river. Adjust either curve before confirming.</p>
    <p>Choose <b>Serve quay</b> and check <b>Orders</b>. Both trains can sell lumber for a
      ${company.quay.premium} export premium per bundle. Loaded wagons keep their buyer.</p>
    <h3>Watch the working day</h3>
    <p>Pull the brass lever or press {key('dispatch')}. The trains run themselves from six to six.
      Speed up with {key('double')} or {key('fast')}. Pause to inspect the table. Orders and construction resume after sunset.</p>
    <p>A clock means the train is waiting for goods. A signal means another train has the track or the loading crew.
      Trains keep their loads and positions overnight. Open the last receipt with {key('receipt')}.</p>
    <p>Cash funds construction. Valuation measures growth. Each delivery pays once. Running costs follow the engine,
      and shared upkeep comes off once at sunset. New purchases refund in full during planning. Older equipment sells for 75%.</p>
    <p>{key('follow')} follows the selected engine. Rotate with {key('left')} and {key('right')}, Shift-drag or twist two fingers.
      Pinch or scroll to zoom. Pan with the hand tool, middle mouse or arrows in Pan mode. Use {key('home')} to fit the table.</p>
    <p>Open the Hobby Room from the accounts plate to change company, review service records or back up the game.
      Confirmed actions save locally. Reopening a trip pauses near the last saved tick.</p>
    <p>{game.session.sandbox ? 'Sandbox has unlimited rewinds and no defeat.' :
      game.session.mode.name + ' allows ' + game.session.mode.rewinds + (game.session.mode.rewinds === 1 ? ' rewind' : ' rewinds') +
      ' per era and ' + game.session.mode.rescues + (game.session.mode.rescues === 1 ? ' rescue' : ' rescues') + ' per campaign. A rescue has no new grant, draft or event.'}</p>
    <h3>Visit a station</h3>
    <p>Tap a station, its platform or its nameplate to open its plaque. <b>Watch platform</b> frames the arrival,
      <b> Peek inside</b> lifts the roof and <b>Ring bell</b> does what it says. Tap an engine for a whistle, and again to follow.
      The lantern lights the lamps at any hour. Escape closes the plaque.</p>
    <h3>Try a different line</h3>
    <p><b>Junction</b> suggests a passing loop. You can also start or finish a new line on an editable rail.
      Use <b>Find</b> or {key('network')} to search the map and choose a dispatch route. Station platforms, the depot approach, tunnel, footbridge and Brook bridge stay fixed.</p>
    <p>Choose <b>Adjust</b> or <b>Remove</b> and select a section. Cancel with Escape or right click.
      Undo with Ctrl+Z, redo with Ctrl+Y. Reset can be undone too.</p>
  </>
}

export function Drawer({ game, panel }: { game: Controls; panel: Panel }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    const before = document.activeElement
    d.showModal()
    const viewport = window.visualViewport
    // Keep the search and first result above an on-screen keyboard.
    const fitDirectory = () => {
      if (!viewport || panel !== 'network') return
      d.style.setProperty('--available', viewport.height + 'px')
      d.style.setProperty('--offset', viewport.offsetTop + 'px')
      d.toggleAttribute('data-short', viewport.height < 300)
    }
    if (panel === 'network') {
      fitDirectory()
      viewport?.addEventListener('resize', fitDirectory)
      viewport?.addEventListener('scroll', fitDirectory)
      if (game.searchOnOpen) d.querySelector('input')?.focus({ preventScroll: true })
    }
    return () => {
      viewport?.removeEventListener('resize', fitDirectory)
      viewport?.removeEventListener('scroll', fitDirectory)
      d.close()
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])
  return <dialog ref={ref} class={panel === 'network' ? 'directory' : panel} aria-labelledby="drawer-title" onCancel={e => {
    e.preventDefault()
    game.togglePanel()
  }} onClick={e => { if (e.target === ref.current) game.togglePanel() }}>
    <section>
      <SaveBanner game={game}/>
      {panel === 'receipt' ? <>
        <button class="close-slip" aria-label="Close panel" onClick={() => game.togglePanel()}><Icon name="close" size={18}/></button>
        <ReceiptSlip game={game}/>
      </> : <>
      <header><h2 id="drawer-title">{panel === 'orders' && <Icon name="train" size={24}/>} {panel === 'network' && <Icon name="network" size={24}/>}
        {{ catalogue: 'Equipment catalogue', badges: 'Company badges', network: 'Find on map', settings: 'Settings', help: 'How to play', orders: game.session.planning ? 'Train orders' : 'Manifest' }[panel]}</h2>
        <button aria-label="Close panel" onClick={() => game.togglePanel()}><Icon name="close"/></button></header>
      <div class="paper">
        {panel === 'catalogue' || panel === 'badges' ? <CompanyBook game={game} panel={panel}/> :
          panel === 'network' ? <Directory game={game}/> : panel === 'orders' ? <Orders game={game}/> :
          panel === 'settings' ? <Settings game={game}/> : <Help game={game}/>}
      </div>
      </>}
    </section>
  </dialog>
}
