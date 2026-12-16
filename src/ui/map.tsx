import { useLayoutEffect, useRef } from 'preact/hooks'
import { type Controls } from '../input/controls.ts'
import { marker } from '../input/editor.ts'
import { type Point, dist2 } from '../sim/geometry.ts'
import { anchor, incident, location, section } from '../sim/network.ts'
import { company } from '../content/company.ts'
import { engineName, freight, stopNames } from '../content/freight.ts'
import { totals, type Delivery, type Settlement } from '../sim/ledger.ts'
import { trainStatus } from '../session/journey.ts'
import { delay, nextBlock } from '../sim/day.ts'
import { seconds } from '../sim/receipt.ts'
import { cashDelta, serviceIcon, signed, stopDetails } from './working.tsx'
import { paymentAnchors, type ActivePlace, type PlaceSpec, unknownPlace } from '../content/places.ts'
import { Icon, type SymbolName } from './icons.tsx'

const screenPoint = () => ({ x: 0, y: 0 })
const positions = new WeakMap<HTMLElement, ReturnType<typeof screenPoint>>()
const place = (el: HTMLElement, p?: Point) => {
  const hidden = p === undefined
  if (el.hidden !== hidden) el.hidden = hidden
  if (!p) return
  const x = Math.round(p.x), y = Math.round(p.y)
  const last = positions.get(el)
  if (last && last.x === x && last.y === y) return
  if (last) { last.x = x; last.y = y }
  else positions.set(el, { x, y })
  el.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)'
}

// Pins, trains and notices have priority over optional labels. Measure once
// per UI layout, then reuse the boxes while orbiting or following a train.
function measureOverlay(layer: HTMLElement, view: Controls['view']) {
  const items = layer.querySelectorAll<HTMLElement>(':scope > :not(svg)')
  layer.hidden = false
  for (const el of items) if (el.hidden) el.hidden = false
  const boxes = new Map(Array.from(items, el => [el, el.getBoundingClientRect()] as const))
  const occupied = Array.from(layer.parentElement!.querySelectorAll(':scope > :is(.plaque, .objective, .badge-tray), .badge-tray .fired'),
    el => el.getBoundingClientRect()).filter(r => r.width && r.height)
  const fixed = occupied.length
  function mark(el: HTMLElement, p?: Point, optional = false) {
    if (!p) return place(el)
    const box = boxes.get(el)!
    box.x = Math.round(p.x) - box.width / 2
    box.y = Math.round(p.y) - box.height / 2
    if (optional && (box.left < 3 || box.right > view.width - 3 || box.top < 3 || box.bottom > view.height - 4 ||
        occupied.some(r => box.left < r.right + 2 && box.right > r.left - 2 &&
          box.top < r.bottom + 2 && box.bottom > r.top - 2))) return place(el)
    occupied.push(box)
    place(el, p)
  }
  return {
    reset() { occupied.length = fixed },
    mark,
    label(el: HTMLElement, p?: Point) { mark(el, p, true) },
    // A five-slot strip can cover the cash notice on a close phone view.
    // Prefer the nearest unobstructed position beside the receiving yard.
    notice(el: HTMLElement, p: Point) {
      const box = boxes.get(el)!
      const candidates = [p]
      const dx = box.width / 2 + 6, dy = box.height / 2 + 6
      for (const r of occupied) {
        if (p.x + dx < r.left || p.x - dx > r.right || p.y + dy < r.top || p.y - dy > r.bottom) continue
        candidates.push({ x: r.right + dx, y: p.y }, { x: r.left - dx, y: p.y },
          { x: p.x, y: r.top - dy }, { x: p.x, y: r.bottom + dy })
      }
      candidates.sort((a, b) => dist2(a, p) - dist2(b, p))
      for (const q of candidates) {
        if (dist2(q, p) > 155 ** 2) break
        mark(el, q, true)
        if (!el.hidden) return q
      }
    },
  }
}

function drawPath(path: SVGPathElement, d: string) {
  if (path.getAttribute('d') !== d) path.setAttribute('d', d)
}

const placeIcons = { station: 'station', industry: 'mill', wharf: 'quay', pavilion: 'pavilion' } satisfies Record<PlaceSpec['kind'], SymbolName>

function PlaceNameplate({ game, destination, hailDelay }: {
  game: Controls; destination: ActivePlace; hailDelay: number
}) {
  const { id, kind } = destination
  const name = stopNames[id], visit = 'Visit ' + name
  const title = kind === 'industry' ? destination.info.name + ' · ' + stopDetails(game.session, id) : visit
  const classes = 'place-nameplate' + (game.selectedPlace === id ? ' selected' : '') +
    (kind === 'station' && game.world.overview ? ' pin' : '') +
    (kind === 'station' && game.flourish?.kind === 'complete' ? ' hail' : '')
  return <button type="button" class={classes} data-place={id} data-kind={kind} title={title}
    aria-label={visit} onClick={() => game.openPlace(id, 'nameplate')} style={{ '--hail': hailDelay.toFixed(2) + 's' }}>
    <span><Icon name={kind === 'industry' ? destination.id : placeIcons[kind]} size={15}/>{name}</span>
  </button>
}

function ScenicCaption({ name }: { name: string }) {
  return <span class="scenic-caption">{name}</span>
}

export function MapLayer({ game }: { game: Controls }) {
  const root = useRef<HTMLDivElement>(null)
  const ed = game.editor, v = game.view, s = game.session
  const destinations = game.places
  const preview = ed.curve
  const plots = game.site ? game.plots : []
  // Settlements identify their own yards. Show the latest at each one.
  const payments: Delivery[] = []
  if (s.run && !s.completed) {
    const entries = s.run.ledger.entries
    for (let i = entries.length - 1; i >= 0; i--) {
      const payment = entries[i]!
      if (s.ticks - payment.tick > Math.max(23, s.speed * 14)) break
      if ((payment.kind === 'freight' || payment.kind === 'fare') && !payments.some(p => p.to === payment.to)) payments.push(payment)
    }
  }
  // Quote the after-cost valuation from the same trace as the receipt.
  // A factor alongside gross cash would imply it multiplies the whole fare.
  const trace: Settlement[] = []
  if (s.run && payments.some(d => d.hits?.some(h => h.factor > 1))) totals(s.run.ledger.entries, trace)
  const waiting = s.run && !s.completed ? s.trains.filter(t =>
    t.activity === 'supply' || t.activity === 'traffic' || t.activity === 'queued') : []
  const picking = s.planning && !game.site && !ed.edit && !ed.route
  const pins = picking && ed.mode !== 'adjust' && ed.mode !== 'remove' ? ed.pins : []
  const junctions = picking && !v.follow ? ed.plan.anchors.filter(a => a.id !== ed.start && incident(ed.plan, a.id).length > 2) : []
  const handles = ed.handles()
  const gap = pins.some(p => p.id === 'west') && pins.some(p => p.id === 'east')
  const guide = pins.length && !gap ? ed.connection : undefined
  const selected = s.routes[ed.route?.choice ?? s.choice]
  // The sections only this route uses, each in the direction of travel.
  const branches: Point[][] = []
  if (s.planning && (!ed.pending || ed.route) && selected) {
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
    const labels = r.querySelectorAll<HTMLButtonElement>('button.place-nameplate')
    const plotsEl = r.querySelectorAll<HTMLElement>('.plot-pin')
    const captions = r.querySelectorAll<HTMLElement>('.scenic-caption')
    const layout = measureOverlay(r, v)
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
    // Project a long user-drawn viaduct into one SVG path without a
    // temporary object and array entry for every surveyed sample.
    const projected = screenPoint()
    const pathData = (points: readonly Point[], stride = 1) => {
      let d = ''
      for (let i = 0; i < points.length; i++) {
        if (i % stride && i !== points.length - 1) continue
        const m = marker(v, points[i]!, projected)
        d += (i ? 'L' : 'M') + m.x.toFixed(1) + ' ' + m.y.toFixed(1)
      }
      return d
    }
    const pinPositions = pins.map(screenPoint), handlePositions = handles.map(screenPoint)
    const notices: Point[] = []
    const trainPoint = screenPoint(), screen = screenPoint(), enginePoint = screenPoint()
    // Compare camera and train values directly, including a new hover
    // target. Changing frames no longer serialize the overlay state.
    const last: unknown[] = []
    let seen = 0, changed = true
    const track = (value: unknown) => {
      if (last[seen] !== value) { last[seen] = value; changed = true }
      ++seen
    }
    const draw = () => {
      // In follow view the train is already centred. Keep the overlay
      // dormant unless editing or showing the distant direction marker.
      const hide = v.follow && !game.world.overview && !pins.length && !ed.pending && !ed.cursor && !game.selectedPlace && !game.site && !payments.length && !waiting.length
      if (r.hidden !== hide) r.hidden = hide
      if (hide) { changed = true; return }
      const moving = game.world.locomotive, engines = game.world.engines
      const overview = game.world.overview
      seen = 0
      track(v.width); track(v.height); track(v.x); track(v.y); track(v.zoom); track(v.scale); track(v.yaw); track(v.follow)
      track(overview); track(game.world.quayVisible); track(game.world.pavilionVisible); track(moving.x); track(moving.y); track(moving.yaw)
      for (const t of s.trains) { track(engines[t.id]?.x); track(engines[t.id]?.y) }
      track(ed.hover)
      track(ed.hoverDrawing)
      if (!changed) return
      changed = false
      for (let i = 0; i < pins.length; ++i) marker(v, pins[i]!, pinPositions[i]!)
      for (let i = 0; i < handles.length; ++i) marker(v, handles[i]!.at, handlePositions[i]!)
      const train = v.project(moving.x, moving.y, 0.92, trainPoint)
      const showPins = !guide || (guide.from === 'pavilion' || guide.to === 'terrace' ? game.world.pavilionVisible : game.world.quayVisible)
      layout.reset()
      ends.forEach((el, i) => layout.mark(el, showPins ? pinPositions[i] : undefined))
      switches.forEach((el, i) => layout.mark(el, game.wideTerrace ? undefined : marker(v, junctions[i]!, screen)))
      knobs.forEach((el, i) => layout.mark(el, handlePositions[i]))
      layout.mark(cursor, ed.cursor ? marker(v, ed.cursor, screen) : undefined)
      const compact = v.height <= 550 || v.width < 1000
      const roomFor = (p: Point, margin: number) => p.x > margin && p.x < v.width - margin &&
        p.y > (compact ? 77 : 106) && p.y < v.height - (compact ? 77 : 114)
      plotsEl.forEach((el, i) => {
        const plot = freight.sites[plots[i]!]
        const p = v.project(plot.x / 1000, plot.y / 1000, .32)
        layout.mark(el, roomFor(p, 24) ? p : undefined)
      })
      notices.length = 0
      paymentEls.forEach((el, i) => {
        const payment = payments[i]!
        const [x, y, z] = paymentAnchors[payment.to](s.state)
        const p = v.project(x, y, z)
        const show = roomFor(p, payment.hits?.length ? 88 : 48)
        if (!show) return layout.mark(el)
        const at = layout.notice(el, p)
        if (at) notices.push(at)
      })
      waitEls.forEach((el, i) => {
        const train = waiting[i]!, p = engines[train.id]
        if (!p) return layout.mark(el)
        // Hang the signal over the buffer, leaving the wagon and loading
        // crane unobscured. At overview scale it tags the direction marker.
        const at = overview ? v.project(p.x, p.y, p.z) :
          v.project(p.x + .84 * Math.cos(p.yaw), p.y + .84 * Math.sin(p.yaw), p.z + 2.17)
        if (overview) { at.x += 18; at.y += 16 }
        else at.y -= Math.max(0, 22 - v.scale * .8)
        const near = (q: Point) => notices.some(other => Math.abs(other.x - q.x) < 82 && Math.abs(other.y - q.y) < 34)
        if (near(at)) at.y -= 35
        if (!roomFor(at, 46) || near(at)) return layout.mark(el)
        notices.push(at)
        layout.mark(el, at)
      })
      markerEls.forEach((el, i) => {
        const train = s.trains[i]!, p = engines[train.id]
        if (game.world.overview && p) {
          // The overview button is above the canvas. Yield to a drawing
          // gesture and to open pins and junctions even while panning.
          const at = v.project(p.x, p.y, p.z)
          const editing = s.planning && (ed.pending || (ed.mode !== 'view' && s.service) ||
            pinPositions.some(q => dist2(q, at) < 48 ** 2) ||
            junctions.some(j => dist2(marker(v, j, projected), at) < 48 ** 2))
          layout.mark(el, editing ? undefined : at)
          const arrow = el.firstElementChild as HTMLElement
          const theta = p.yaw - v.yaw
          arrow.style.transform = 'rotate(' + Math.atan2(Math.cos(theta), Math.sin(theta) * 0.56) + 'rad)'
        } else layout.mark(el)
      })
      labels.forEach((el, i) => {
        const destination = destinations[i]!
        const chosen = game.selectedPlace === destination.id
        // After choosing the first pin, a second tap belongs to the
        // railway. A floating station sign must not steal that endpoint.
        if (game.site || v.follow || (ed.start !== undefined && !ed.edit)) return place(el)
        const p = screen
        switch (destination.kind) {
          case 'station': {
            const a = destination.info.building
            v.project(a.x / 1000, a.y / 1000, overview ? 2.4 : 3.22, screen)
            el.classList.toggle('located', v.x === a.x / 1000 && v.y === a.y / 1000)
            p.y -= overview ? 13 : 21
            // Keep the roof available for a direct tap beside the phone tray.
            if (compact && p.y < 137 && p.x > 224 && p.x < 250) p.x = 250
            const floor = compact ? p.x < 250 ? 137 : 85 : 94
            if (compact && p.x >= 250 && p.y > 66) p.y = Math.max(p.y, floor)
            const collides = Math.abs(train.x - p.x) < 88 && Math.abs(train.y - p.y) < 42
            if (p.y < floor || (!overview && !chosen && (collides || v.zoom >= 2.4))) return place(el)
            break
          }
          case 'industry': {
            const { building, roof } = destination.info
            v.project(building.x / 1000, building.y / 1000, roof / 1000, screen)
            p.y -= v.terrace && v.zoom < .8 ? 20 : 16
            // The northern plot sits behind the hill, beside the ticket.
            if (p.y > 0 && p.x > (compact ? 244 : 375)) p.y = Math.max(compact ? 79 : 107, p.y)
            const collides = s.trains.some(t => {
              const eng = engines[t.id]
              if (!eng) return false
              const tp = v.project(eng.x, eng.y, .92, enginePoint)
              return Math.abs(tp.x - p.x) < 96 && Math.abs(tp.y - p.y) < 56
            })
            if (ed.pending || !roomFor(p, 80) || !v.terrace && junctions.some(j => dist2(marker(v, j, projected), p) < 74 ** 2) ||
              (!chosen && (collides || v.zoom >= 2.4 || s.trains.some(t => t.at === destination.id && t.activity !== 'moving')))) return place(el)
            break
          }
          case 'pavilion':
          case 'wharf': {
            const visible = destination.id === 'quay' ? game.world.quayVisible : game.world.pavilionVisible
            if (chosen || ed.pending || !visible || payments.some(d => compact || d.to === destination.id)) return place(el)
            const { platform, roof } = destination.info
            v.project(platform.x / 1000, platform.y / 1000 + .3, roof / 1000 + .06, screen)
            p.y -= compact ? 7 : 14
            if (destination.id === 'pavilion' && game.wideTerrace) p.x -= 15
            if (compact && p.x < 296 && p.y > 64 && !game.wideTerrace) p.y = Math.max(p.y, 139)
            if (!roomFor(p, 75)) return place(el)
            break
          }
          default: unknownPlace(destination)
        }
        layout.label(el, p)
      })
      captions.forEach((el, i) => {
        const sight = company.vistas[i]!
        // Centre the lake caption on open water, away from the scoring radius at the jetty.
        const p = i ? v.project(4.52, .13, .33, screen) : v.project(sight.x / 1000, sight.y / 1000, 2.43, screen)
        const show = !v.follow && v.scale >= 23 && roomFor(p, 65) &&
          !handlePositions.some(h => dist2(h, p) < 60 ** 2)
        layout.label(el, show ? p : undefined)
      })
      const previewD = preview ? pathData(preview.samples) : ''
      drawPath(previewPath, previewD)
      drawPath(previewOutline, previewD)
      let hintD = ''
      const aim = ed.hoverDrawing?.preview
      line.classList.toggle('blocked', !!aim && !aim.ok)
      if (aim?.edge) hintD = pathData(aim.edge.samples)
      else if (ed.mode === 'build' && guide && showPins && (!ed.start || ed.start === guide.from || ed.start === guide.to) &&
          (!ed.hover || ed.hover === guide.from || ed.hover === guide.to)) {
        hintD = pathData(guide.path)
      } else if (!ed.edit && ed.start !== undefined && ed.hover !== undefined) {
        hintD = pathData([location(ed.plan, ed.start)!, location(ed.plan, ed.hover)!])
      } else if (!ed.edit && gap && (!ed.start || ed.start === 'west' || ed.start === 'east')) {
        hintD = pathData([anchor(ed.plan, 'west'), anchor(ed.plan, 'east')])
      }
      drawPath(line, hintD)
      drawPath(lineShadow, hintD)
      let road = ''
      if (!v.follow) for (const samples of branches) road += pathData(samples)
      drawPath(route, road)
      if (trace.length) {
        const d = tracing ? pathData(tracing.samples, 2) : ''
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
    {destinations.map(destination => <PlaceNameplate key={destination.id} game={game} destination={destination}
      hailDelay={tracing && destination.id === 'pine' ? tracing.via / tracing.length * 2.1 : 0}/>)}
    {plots.map((site, i) => <button key={site} class="plot-pin" title={freight.sites[site].name}
      aria-label={'Preview ' + freight.sites[site].name} aria-pressed={game.site === site} onClick={() => game.siteIndustry(game.industry, site)}>
      <span>{'ABC'[i]}</span></button>)}
    {s.trains.map(t => <button key={t.id} class={'train-marker ' + t.id}
      aria-label={'Follow ' + engineName(s.state, t.id) + ' on the map'} onClick={() => game.follow(t.id)}>
      <span><Icon name="pointer"/></span>
    </button>)}
    {waiting.map(t => <span key={'wait-' + t.id} class={'wait-sign ' + t.activity + (game.world.overview ? ' tiny' : '')}
      aria-hidden="true" title={trainStatus(t, s.state, true, s.service)}>
      <Icon name={serviceIcon(t)} size={15}/>
      {game.world.overview ? (delay(t, s.state)?.count || '') :
        t.activity === 'supply' ? 'Stock' : t.activity === 'queued' ? 'Crew' : nextBlock(t) === 'bridge' ? 'Bridge' : 'Tunnel'}
      {!game.world.overview && s.phase === 'paused' && ' · ' + seconds(s.state.elapsed - t.since)}
    </span>)}
    {s.planning && !game.site && ed.edit && s.company.badges.some(p => p.id === 'scenic') &&
      company.vistas.map(sight => <ScenicCaption key={sight.name} name={sight.name}/>)}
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
    {pins.map(n => <span key={n.id} data-pin={n.id} aria-hidden="true" class={'end-pin' + (ed.start === (n.target ?? n.id) ? ' selected' : n.id === ed.extension ? ' extend' : '')}>
      <span><Icon name={ed.start === (n.target ?? n.id) ? 'check' : 'plus'} size={19}/></span></span>)}
    {handles.map(h => <span key={h.id} aria-hidden="true" class={'knob' + (ed.handle === h.id ? ' selected' : '')}>
      <Icon name={h.id === 'bend' ? 'adjust' : 'plus'} size={19}/></span>)}
  </div>
}
