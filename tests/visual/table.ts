import { type FrameState, World } from '../../src/render/world.ts'
import { type Cell } from '../../src/render/stack.ts'
import { engine } from '../../src/render/engine.ts'
import { Session } from '../../src/session/session.ts'
import { baseline, opposing, hashRun } from '../../src/sim/replay.ts'
import { tickMs } from '../../src/sim/motion.ts'
import { type EngineId } from '../../src/content/freight.ts'
import { gap } from '../../src/sim/network.ts'
import { buildGrade, Crossing } from './crossing.ts'
import originalUrl from '../../prototypes/train-stack-test/train_anim_slices.png'

// The prototype uses 41 horizontal cells per frame and 12 frame rows.
// The packed and unmodified pages are loaded in separate fresh contexts.
const original = {
  url: originalUrl,
  frames: engine.frames.map((frame, i) => ({
    ...frame,
    layers: frame.layers.map((_, j): Cell => [j * 64, i * 28, 64, 28]),
  })),
}

export type Shot = 'orbit' | 'follow' | 'fixed' | 'grade' | 'overview' | 'snap' | 'no effects' | 'no scenery'

export async function tableScene(canvas: HTMLCanvasElement, unmodified = false) {
  const world = await World.create(canvas, unmodified ? original : engine)
  const resize = () => world.resize(innerWidth, innerHeight, 76, 96)
  resize()
  const session = new Session()
  session.selectEvent('fair')
  session.commit({ ...gap, bend: 1000 })
  const main = session.plan
  const path = session.routes[0]!
  const grade = buildGrade(main)
  const view = world.view
  let crossing: Crossing | undefined
  let last = ''
  let frame = 0
  const marker = document.createElement('button')
  marker.className = 'marker'
  marker.setAttribute('aria-label', 'Follow Chestnut')
  marker.hidden = true
  document.body.append(marker)

  function draw(shot: Shot, yaw: number, distance: number, zoom: number, ms = 16.67) {
    if (shot === 'grade' && !crossing) crossing = new Crossing(world, grade.graded)
    if (crossing) crossing.group.visible = shot === 'grade'
    const state: FrameState = {
      plan: shot === 'grade' ? grade.flat : main,
      path: shot === 'grade' ? grade.path : path,
      phase: 'running', distance, travelled: distance, run: { speed: 2380 },
    }
    view.yaw = yaw
    view.zoom = zoom
    // A fixed shot keeps the preceding camera position with follow switched off.
    if (shot !== 'fixed') view.x = view.y = 0
    view.follow = shot === 'follow' || shot === 'grade' || shot === 'snap'
    world.effects = shot !== 'no effects'
    world.scenery = shot !== 'no scenery'
    world.render(state, ms, false)
    const p = world.locomotive
    marker.hidden = !world.overview
    if (world.overview) {
      const at = view.project(p.x, p.y, p.z)
      const angle = p.yaw - view.yaw
      marker.style.transform = 'translate(' + at.x + 'px,' + at.y + 'px) rotate(' +
        Math.atan2(Math.cos(angle), Math.sin(angle) * .56) + 'rad)'
    }
    return {
      ...world.metrics, marker: world.overview, distance, yaw, zoom,
      bytes: world.metrics.bytes + (crossing?.bytes ?? 0),
      layers: world.metrics.layers + (crossing?.group.visible ? crossing.count : 0),
    }
  }

  // Return the same metrics for a selected frame or the corresponding
  // point in the timed path. Edits use the real session history.
  function render(shot: Shot, t: number, yaw?: number, distance?: number, zoom?: number) {
    if (shot !== last) { frame = 0; last = shot }
    const orbit = .36 + 2 * Math.PI * (1 - Math.abs(2 * t - 1))
    const snapping = Math.floor(t * 8) * Math.PI / 4
    const focus = Math.min(118, innerWidth / 8.65, (innerHeight - 172) / 5) / (view.scale / view.zoom)
    const angle = shot === 'snap' ? snapping : shot === 'follow' ? .36 + t * 2 * Math.PI : shot === 'grade' ? -.45 + t * .86 : orbit
    const d = shot === 'snap' ? 15100 : shot === 'grade' ? 2600 + t * 11000 : t * path.length
    const k = shot === 'overview' ? .985 - .42 * Math.sin(Math.PI * t)
      : shot === 'grade' || shot === 'snap' || shot === 'follow' ? focus : 1
    frame++
    return draw(shot, yaw ?? angle, distance ?? d, zoom ?? k, frame === 1 ? 0 : 1000 / 60)
  }

  // Unlike the isolated geometry fixture this drives the actual freight
  // session and renderer, with both engines and every intervening tick.
  function startService(paired = true) {
    const day = new Session(1830)
    day.selectEvent('fair')
    for (const cmd of paired ? opposing : baseline) {
      const issue = day.commit(cmd)
      if (issue) throw new Error(issue)
    }
    if (!day.dispatch()) throw new Error(day.issue)
    return day
  }

  function working(day: Session, yaw: number, ms: number, selected: EngineId, reduced = false) {
    if (crossing) crossing.group.visible = false
    world.effects = ms > 0
    world.scenery = true
    world.selected = selected
    view.follow = true
    view.yaw = yaw
    view.zoom = 3.15
    world.render(day, ms, reduced)
    return { ...world.metrics, marker: world.overview, distance: day.distance, yaw, zoom: view.zoom }
  }

  let freightDay: Session | undefined
  function freight(tick: number, yaw: number, selected: EngineId = 'chestnut', reduced = false, paired = true) {
    if (!freightDay || tick < freightDay.ticks || (freightDay.trains.length === 2) !== paired) {
      freightDay = startService(paired)
    }
    if (tick < 0 || tick > 880 || !Number.isInteger(tick)) throw new Error('Bad tick')
    while (freightDay.ticks < tick) freightDay.advance(Math.min(5, tick - freightDay.ticks) * tickMs)
    const metrics = working(freightDay, yaw, 0, selected, reduced)
    return { hash: hashRun(freightDay.run!), metrics, engine: world.locomotive }
  }

  function edit(bend: number) {
    const start = performance.now()
    const issue = session.commit({ kind: 'reshape', id: 's1', bend })
    if (issue) throw new Error(issue)
    if (crossing) crossing.group.visible = false
    view.home()
    world.render(session, 0, true)
    const dirty = world.metrics.dirty
    session.undo()
    world.render(session, 0, true)
    return { dirty, undoDirty: world.metrics.dirty, ms: performance.now() - start }
  }

  // The table as planning draws it once a run has ended, completed or abandoned.
  function rest(completed: boolean, ms: number) {
    if (crossing) crossing.group.visible = false
    world.render({ plan: main, path: session.path, phase: 'planning', distance: session.distance,
      travelled: 0, completed }, ms, false)
    return world.daylight.toArray()
  }

  function dispose() {
    crossing?.dispose()
    marker.remove()
    world.dispose()
  }
  return { world, render, freight, startService, working, edit, rest, resize, dispose }
}

export type TableScene = Awaited<ReturnType<typeof tableScene>>
