import { useLayoutEffect, useRef } from 'preact/hooks'
import { type Controls } from '../input/controls.ts'
import { marker } from '../input/editor.ts'
import { type Point, dist2 } from '../sim/geometry.ts'
import { anchor, incident, location, section } from '../sim/network.ts'
import { company } from '../content/company.ts'
import { engineName, freight, millSites } from '../content/freight.ts'
import { totals, type Delivery, type Settlement } from '../sim/ledger.ts'
import { trainStatus } from '../session/journey.ts'
import { delay, nextBlock } from '../sim/day.ts'
import { seconds } from '../sim/receipt.ts'
import { cashDelta, serviceIcon, signed, stopDetails } from './working.tsx'
import { stationOf, table } from '../content/table.ts'
import { stationPoint } from '../render/landmarks.ts'
import { Icon } from './icons.tsx'

const place = (el: HTMLElement, p?: Point) => {
  const hidden = p === undefined
  if (el.hidden !== hidden) el.hidden = hidden
  if (!p) return
  const transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px) translate(-50%,-50%)'
  if (el.style.transform !== transform) el.style.transform = transform
}

function drawPath(path: SVGPathElement, d: string) {
  if (path.getAttribute('d') !== d) path.setAttribute('d', d)
}

export function MapLayer({ game }: { game: Controls }) {
  const root = useRef<HTMLDivElement>(null)
  const ed = game.editor, v = game.view, s = game.session
  const preview = ed.curve
  const plots = game.site ? millSites : []
  const mill = s.state.mill && freight.sites[s.state.mill]
  // Keep one recent payment per receiving yard. Both can settle on the
  // same tick. Only the ledger decides what was received and how much.
  const payments = s.run && !s.completed ? (['mill', 'pine', 'quay'] as const).flatMap(to => {
    const payment = s.run!.ledger.entries.findLast((e): e is Delivery =>
      e.kind === 'freight' && e.to === to && s.ticks - e.tick <= Math.max(23, s.speed * 14))
    return payment ? [payment] : []
  }) : []
  // Quote the after-cost valuation from the same trace as the receipt.
  // A factor alongside gross cash would imply it multiplies the whole fare.
  const trace: Settlement[] = []
  if (s.run && payments.some(d => d.hits?.some(h => h.factor > 1))) totals(s.run.ledger.entries, trace)
  const waiting = s.run && !s.completed ? s.trains.filter(t =>
    t.activity === 'supply' || t.activity === 'traffic' || t.activity === 'queued') : []
  const pins = s.planning && !game.site && !ed.edit && ed.mode !== 'adjust' && ed.mode !== 'remove' ? ed.open : []
  const junctions = s.planning && !game.site && !ed.edit && !v.follow ? ed.plan.anchors.filter(a => incident(ed.plan, a.id).length > 2) : []
  const handles = ed.handles()
  const gap = pins.some(p => p.id === 'west') && pins.some(p => p.id === 'east')
  const selected = s.routes[s.choice]
  // The sections only this route uses, each in the direction of travel.
  const branches: Point[][] = []
  if (s.planning && !ed.pending && selected) {
    let last = 'alder'
    for (const id of selected.edges) {
      const edge = section(s.plan, id), forward = edge.a === last
      last = forward ? edge.b : edge.a
      if (s.routes.some(r => !r.edges.includes(id))) branches.push(forward ? edge.samples : edge.samples.toReversed())
    }
  }
  const flourish = game.flourish
  const tracing = flourish?.kind === 'complete' && !game.reduced && s.planning && selected
  useLayoutEffect(() => {
    if (!root.current) return
    const r = root.current
    const labels = r.querySelectorAll<HTMLElement>('.station-target')
    const plotsEl = r.querySelectorAll<HTMLElement>('.plot-pin')
    const millEl = r.querySelector<HTMLElement>('.mill-label')
    const labelsEast = r.querySelectorAll<HTMLElement>('.landmark')
    const paymentEls = r.querySelectorAll<HTMLElement>('.payment')
    const waitEls = r.querySelectorAll<HTMLElement>('.wait-sign')
    const ends = r.querySelectorAll<HTMLElement>('.end-pin')
    const switches = r.querySelectorAll<HTMLElement>('.switch')
    const knobs = r.querySelectorAll<HTMLElement>('.knob')
    const markerEls = r.querySelectorAll<HTMLElement>('.train-marker')
    const cursor = r.querySelector<HTMLElement>('.map-cursor')!
    const previewPath = r.querySelector<SVGPathElement>('.preview-path')!
    const previewOutline = r.querySelector<SVGPathElement>('.preview-shadow')!
    const line = r.querySelector<SVGPathElement>('.hint-line')!
    const lineShadow = r.querySelector<SVGPathElement>('.hint-shadow')!
    const route = r.querySelector<SVGPathElement>('.route')!
    const trace = r.querySelectorAll<SVGPathElement>('.trace path')
    const command = (p: Point, i: number) => {
      const m = marker(v, p)
      return (i ? 'L' : 'M') + m.x.toFixed(1) + ' ' + m.y.toFixed(1)
    }
    let last = ''
    const draw = () => {
      // In follow view the train is already centred. Keep the overlay
      // dormant unless editing or showing the distant direction marker.
      const hide = v.follow && !game.world.overview && !pins.length && !ed.pending && !ed.cursor && !game.station && !game.millSelected && !game.site && !payments.length && !waiting.length
      if (r.hidden !== hide) r.hidden = hide
      if (hide) { last = ''; return }
      const moving = game.world.locomotive, engines = game.world.engines
      const state = [v.width, v.height, v.x, v.y, v.zoom, v.scale, v.yaw, v.follow, game.world.overview, game.world.quayVisible, moving.x, moving.y,
        moving.yaw, engines.chestnut?.x, engines.chestnut?.y, engines.kestrel?.x, engines.kestrel?.y, JSON.stringify(ed.hover)].join(',')
      if (state === last) return
      last = state
      const train = v.project(moving.x, moving.y, 0.92)
      const overview = game.world.overview
      labels.forEach((el, i) => {
        const stop = table.stops[i]!
        const a = stationPoint(stop.id)
        // On the whole table the plates shrink to pins that sit on the roofs.
        const p = v.project(a.x / 1000, a.y / 1000, overview ? 2.4 : 3.22)
        const located = v.x === a.x / 1000 && v.y === a.y / 1000
        el.firstElementChild!.classList.toggle('located', located)
        const at = { x: p.x, y: p.y - (overview ? 13 : 21) }
        const compact = v.height <= 550 || v.width < 1000
        // Keep compact plates beside the tray. Moving a plate down
        // would steal taps meant for the station roof beneath its pin.
        if (compact && at.y < 137 && at.x > 224 && at.x < 250) at.x = 250
        const floor = compact ? at.x < 250 ? 137 : 83 : 94
        if (compact && at.x >= 250 && at.y > 66) at.y = Math.max(at.y, floor)
        const collides = Math.abs(train.x - at.x) < 88 && Math.abs(train.y - at.y) < 42
        const obscures = handles.some(h => dist2(marker(v, h.at), at) < 78 ** 2) ||
          pins.some(pin => dist2(marker(v, pin), at) < 76 ** 2)
        const room = at.y >= floor && at.y < v.height - (compact ? 70 : 102) &&
          at.x > 68 && at.x < v.width - 68
        // A selected station keeps its plate beside a waiting train and in a close view.
        const chosen = game.station === stationOf(stop.id)
        const shown = overview || chosen || (!collides && v.zoom < 2.4 && !v.follow)
        place(el, !game.site && room && !obscures && shown ? at : undefined)
      })
      ends.forEach((el, i) => place(el, marker(v, pins[i]!)))
      switches.forEach((el, i) => place(el, marker(v, junctions[i]!)))
      knobs.forEach((el, i) => place(el, marker(v, handles[i]!.at)))
      place(cursor, ed.cursor ? marker(v, ed.cursor) : undefined)
      const compact = v.height <= 550 || v.width < 1000
      const roomFor = (p: Point, margin: number) => p.x > margin && p.x < v.width - margin &&
        p.y > (compact ? 77 : 106) && p.y < v.height - (compact ? 77 : 114)
      plotsEl.forEach((el, i) => {
        const plot = freight.sites[plots[i]!]
        const p = v.project(plot.x / 1000, plot.y / 1000, .32)
        place(el, roomFor(p, 24) ? p : undefined)
      })
      if (millEl && mill) {
        const p = v.project(mill.x / 1000, mill.y / 1000, 3.35)
        p.y -= 16
        // The northern plot sits behind the hill. Keep its name on the roof
        // when there is room next to the ticket, even at the home angle.
        if (p.y > 0 && p.x > (compact ? 244 : 375)) p.y = Math.max(compact ? 79 : 107, p.y)
        const collides = Object.values(engines).some(eng => {
          if (!eng) return false
          const tp = v.project(eng.x, eng.y, .92)
          return Math.abs(tp.x - p.x) < 96 && Math.abs(tp.y - p.y) < 56
        })
        const blocks = handles.some(h => dist2(marker(v, h.at), p) < 86 ** 2) ||
          junctions.some(j => dist2(marker(v, j), p) < 74 ** 2)
        const chosen = game.millSelected
        place(millEl, roomFor(p, 80) && !blocks && !v.follow && (chosen || (!collides && v.zoom < 2.4)) && !ed.pending &&
          (chosen || !s.trains.some(t => t.at === 'mill' && t.activity !== 'moving')) ? p : undefined)
      }
      labelsEast.forEach(el => {
        const key = el.dataset.landmark!
        const sight = company.vistas[Number(key)]
        const p = key === 'quay' ? v.project(18.4, -2.8, 4.03) :
          key === '0' ? v.project(.35, -2.19, 2.43) : v.project(4.52, .13, .33)
        const width = key === '1' ? 65 : 52
        const show = !v.follow && roomFor(p, width) && (sight ? v.scale >= 23 : game.world.quayVisible) &&
          !handles.some(h => dist2(marker(v, h.at), p) < 60 ** 2)
        place(el, show ? p : undefined)
      })
      const notices: Point[] = []
      paymentEls.forEach((el, i) => {
        const payment = payments[i]!
        const p = payment.to === 'quay' ? v.project(17.82, -2.88, 3.6) :
          payment.to === 'pine' ? v.project(7.68, 6.98, 2.68) : v.project(mill!.x / 1000, mill!.y / 1000, 3.26)
        const show = roomFor(p, payment.hits?.length ? 88 : 48)
        if (show) notices.push(p)
        place(el, show ? p : undefined)
      })
      waitEls.forEach((el, i) => {
        const train = waiting[i]!, p = engines[train.id]
        if (!p) return place(el)
        // Hang the signal over the buffer, leaving the wagon and loading
        // crane unobscured. At overview scale it tags the direction marker.
        const at = overview ? v.project(p.x, p.y, p.z) :
          v.project(p.x + .84 * Math.cos(p.yaw), p.y + .84 * Math.sin(p.yaw), p.z + 2.17)
        if (overview) { at.x += 18; at.y += 16 }
        else at.y -= Math.max(0, 22 - v.scale * .8)
        const near = (q: Point) => notices.some(other => Math.abs(other.x - q.x) < 82 && Math.abs(other.y - q.y) < 34)
        if (near(at)) at.y -= 35
        if (!roomFor(at, 46) || near(at)) return place(el)
        notices.push(at)
        place(el, at)
      })
      markerEls.forEach((el, i) => {
        const train = s.trains[i]!, p = engines[train.id]
        place(el, game.world.overview && p ? v.project(p.x, p.y, p.z) : undefined)
        if (game.world.overview && p) {
          const arrow = el.firstElementChild as HTMLElement
          const theta = p.yaw - v.yaw
          arrow.style.transform = 'rotate(' + Math.atan2(Math.cos(theta), Math.sin(theta) * 0.56) + 'rad)'
        }
      })
      const previewD = preview?.samples.map(command).join('') ?? ''
      drawPath(previewPath, previewD)
      drawPath(previewOutline, previewD)
      let hintD = ''
      if (!ed.edit && ed.start !== undefined && ed.hover !== undefined) {
        hintD = [location(ed.plan, ed.start)!, location(ed.plan, ed.hover)!].map(command).join('')
      } else if (!ed.edit && gap) hintD = [anchor(ed.plan, 'west'), anchor(ed.plan, 'east')].map(command).join('')
      drawPath(line, hintD)
      drawPath(lineShadow, hintD)
      drawPath(route, v.follow ? '' : branches.map(samples => samples.map(command).join('')).join(''))
      if (trace.length) {
        const d = tracing ? tracing.samples.filter((_, i, all) => i % 2 === 0 || i === all.length - 1).map(command).join('') : ''
        trace.forEach(path => drawPath(path, d))
      }
    }
    game.drawOverlay = draw
    draw()
    return () => { game.drawOverlay = () => {} }
  })
  return <div class="map-layer" ref={root}>
    <svg class={'survey' + (ed.preview && (!ed.preview.ok || ed.edit?.kind === 'remove') ? ' warning' : '')} aria-hidden="true">
      <path key={flourish?.kind === 'switch' ? flourish.id : 0}
        class={'route' + (flourish?.kind === 'switch' ? ' thrown' : '')}/>
      {tracing && <g class="trace" key={flourish.id}>
        <path class="trace-line"/><path class="trace-glow" pathLength={1}/><path class="trace-spark" pathLength={1}/>
      </g>}
      <path class="hint-shadow"/><path class="hint-line"/>
      <path class="preview-shadow"/><path class="preview-path"/>
    </svg>
    {table.stops.map((stop, i) => {
      const id = stationOf(stop.id)
      return <button key={stop.id} title={'Visit ' + stop.name} class="station-target" onClick={() => game.visit(id)}>
        <span class={'station-name' + (game.world.overview ? ' pin' : '') + (game.station === id ? ' selected' : '') +
          (flourish?.kind === 'complete' ? ' hail' : '')}
        style={{ '--hail': tracing ? (i ? tracing.via / tracing.length * 2.1 : 0).toFixed(2) + 's' : '0s' }}>
          <Icon name="station" size={15}/>{stop.name}
        </span>
      </button>
    })}
    {plots.map((site, i) => <button key={site} class="plot-pin" title={freight.sites[site].name}
      aria-label={'Preview ' + freight.sites[site].name} aria-pressed={game.site === site} onClick={() => game.siteMill(site)}>
      <span>{'ABC'[i]}</span></button>)}
    {mill && !game.site && <button class="mill-label" aria-label="Visit sawmill" title={mill.name + ' · ' + stopDetails(s, 'mill')}
      onClick={() => game.showMill()}><span class={game.millSelected ? 'selected' : ''}><Icon name="mill" size={15}/>Sawmill</span></button>}
    {s.trains.map(t => <button key={t.id} class={'train-marker ' + t.id}
      aria-label={'Follow ' + engineName(s.state, t.id) + ' on the map'} onClick={() => game.follow(t.id)}>
      <span><Icon name="pointer"/></span>
    </button>)}
    {waiting.map(t => <span key={'wait-' + t.id} class={'wait-sign ' + t.activity + (game.world.overview ? ' tiny' : '')}
      aria-hidden="true" title={trainStatus(t, s.state, true)}>
      <Icon name={serviceIcon(t)} size={15}/>
      {game.world.overview ? (delay(t, s.state)?.count || '') :
        t.activity === 'supply' ? 'Stock' : t.activity === 'queued' ? 'Crew' : nextBlock(t) === 'bridge' ? 'Bridge' : 'Tunnel'}
      {!game.world.overview && s.phase === 'paused' && ' · ' + seconds(s.state.elapsed - t.since)}
    </span>)}
    {s.planning && !game.site && !ed.pending && s.company.era === 1 &&
      <span class="landmark quay" data-landmark="quay"><Icon name="quay" size={15}/>Copper Quay</span>}
    {s.planning && !game.site && ed.edit && s.company.badges.includes('scenic') &&
      company.vistas.map((place, i) => <span class="landmark" key={i} data-landmark={i}>{place.name}</span>)}
    {payments.map(payment => {
      const growth = payment.hits?.some(h => h.factor > 1) && trace.find(t => t.delivery === payment)?.valuation
      const exceptional = (payment.hits?.length ?? 0) > 1 || payment.factor >= 18
      return <span class={'payment' + (exceptional ? ' exceptional' : '')} key={payment.id} aria-hidden="true"><span>
        <Icon name={payment.lot.stage} size={16}/>{cashDelta(payment.amount)}
        {growth && <b><Icon name="valuation" size={16}/>{signed(growth)}</b>}
      </span></span>
    })}
    <div aria-hidden="true" class="map-cursor"/>
    {junctions.map(n => <span key={n.id} aria-hidden="true" class="switch"><Icon name="junction" size={24}/></span>)}
    {pins.map(n => <span key={n.id} aria-hidden="true" class={'end-pin' + (ed.start === n.id ? ' selected' : '')}>
      <span><Icon name={ed.start === n.id ? 'check' : 'plus'} size={19}/></span></span>)}
    {handles.map(h => <span key={h.id} aria-hidden="true" class={'knob' + (ed.handle === h.id ? ' selected' : '')}>
      <Icon name={h.id === 'bend' ? 'adjust' : 'plus'} size={19}/></span>)}
  </div>
}
