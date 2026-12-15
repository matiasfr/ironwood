import { useLayoutEffect, useRef } from 'preact/hooks'
import { type Controls } from '../input/controls.ts'
import { marker } from '../input/editor.ts'
import { type Point, dist2 } from '../sim/geometry.ts'
import { anchor, incident, location, section } from '../sim/network.ts'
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
  const pins = s.planning && !ed.edit && ed.mode !== 'adjust' && ed.mode !== 'remove' ? ed.open : []
  const junctions = s.planning && !ed.edit && !v.follow ? ed.plan.anchors.filter(a => incident(ed.plan, a.id).length > 2) : []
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
    const labels = r.querySelectorAll<HTMLElement>('.station-name')
    const ends = r.querySelectorAll<HTMLElement>('.end-pin')
    const switches = r.querySelectorAll<HTMLElement>('.switch')
    const knobs = r.querySelectorAll<HTMLElement>('.knob')
    const markerEl = r.querySelector<HTMLElement>('.train-marker')!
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
      const hide = v.follow && !game.world.overview && !pins.length && !ed.pending && !ed.cursor && !game.station
      if (r.hidden !== hide) r.hidden = hide
      if (hide) { last = ''; return }
      const moving = game.world.locomotive
      const state = [v.width, v.height, v.x, v.y, v.zoom, v.scale, v.yaw, v.follow, game.world.overview, moving.x, moving.y,
        moving.yaw, JSON.stringify(ed.hover)].join(',')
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
        el.classList.toggle('located', located)
        const at = { x: p.x, y: p.y - (overview ? 13 : 21) }
        const collides = Math.abs(train.x - at.x) < 88 && Math.abs(train.y - at.y) < 42
        const obscures = handles.some(h => dist2(marker(v, h.at), at) < 78 ** 2) ||
          pins.some(pin => dist2(marker(v, pin), at) < 76 ** 2)
        const compact = v.height <= 550 || v.width < 1000
        const room = at.y > (compact ? 66 : 94) && at.y < v.height - (compact ? 70 : 102) &&
          at.x > 68 && at.x < v.width - 68
        // A selected station keeps its plate beside a waiting train and in a close view.
        const chosen = game.station === stationOf(stop.id)
        const shown = overview || chosen || (!collides && v.zoom < 2.4 && !v.follow)
        place(el, room && !obscures && shown ? at : undefined)
      })
      ends.forEach((el, i) => place(el, marker(v, pins[i]!)))
      switches.forEach((el, i) => place(el, marker(v, junctions[i]!)))
      knobs.forEach((el, i) => place(el, marker(v, handles[i]!.at)))
      place(cursor, ed.cursor ? marker(v, ed.cursor) : undefined)
      const p = game.world.locomotive
      place(markerEl, game.world.overview ? v.project(p.x, p.y, p.z) : undefined)
      if (game.world.overview) {
        const arrow = markerEl.firstElementChild as HTMLElement
        const theta = p.yaw - v.yaw
        arrow.style.transform = 'rotate(' + Math.atan2(Math.cos(theta), Math.sin(theta) * 0.56) + 'rad)'
      }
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
      return <button key={stop.id} title={'Visit ' + stop.name}
        class={'station-name' + (game.world.overview ? ' pin' : '') + (game.station === id ? ' selected' : '') +
          (flourish?.kind === 'complete' ? ' hail' : '')}
        style={{ '--hail': tracing ? (i ? tracing.via / tracing.length * 2.1 : 0).toFixed(2) + 's' : '0s' }}
        onClick={() => game.visit(id)}>
        <Icon name="station" size={15}/>{stop.name}
      </button>
    })}
    <button class="train-marker" aria-label="Follow Chestnut on the map" onClick={() => game.follow()}>
      <span><Icon name="pointer"/></span>
    </button>
    <div aria-hidden="true" class="map-cursor"/>
    {junctions.map(n => <span key={n.id} aria-hidden="true" class="switch"><Icon name="junction" size={24}/></span>)}
    {pins.map(n => <span key={n.id} aria-hidden="true" class={'end-pin' + (ed.start === n.id ? ' selected' : '')}>
      <span><Icon name={ed.start === n.id ? 'check' : 'plus'} size={19}/></span></span>)}
    {handles.map(h => <span key={h.id} aria-hidden="true" class={'knob' + (ed.handle === h.id ? ' selected' : '')}>
      <Icon name={h.id === 'bend' ? 'adjust' : 'plus'} size={19}/></span>)}
  </div>
}
