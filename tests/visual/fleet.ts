import { Box3, Frustum, Matrix4, Scene, Vector3, type Mesh } from 'three'
import { gap } from '../../src/sim/network.ts'
import { pose, wheels } from '../../src/sim/motion.ts'
import { depart, tick, type Run } from './trip.ts'
import { Session } from '../../src/session/session.ts'
import { Track, railHeight } from '../../src/render/track.ts'
import { LayerBatch, readStack } from '../../src/render/stack.ts'
import { engine } from '../../src/render/engine.ts'
import { daylight } from '../../src/render/effects.ts'
import type { World } from '../../src/render/world.ts'
import stock from '../../assets/baked/railway.json'
import terrain from '../../assets/baked/terrain.json'

const meadow = readStack(terrain.models.meadow, terrain.size)
const station = readStack(stock.models.station, stock.size)
const wagon = readStack(stock.models.open, stock.size)
const van = readStack(stock.models.van, stock.size)
type Train = { run: Run; marker: HTMLButtonElement; lap: number }
type Module = { x: number; y: number; mesh: Mesh; bounds: Box3; stops: number; trains: Train[] }

// Pure rendering load. 25 translated copies of a two-path layout, four
// five-wagon consists per copy and 40 stops. No reservations or economy.
export function fleet(world: World) {
  const scene = new Scene(), view = world.view, tint = world.daylight
  scene.background = world.scene.background
  const game = new Session()
  game.selectEvent('fair')
  game.commit(gap)
  game.commit({ ...gap, bend: -1400 })
  const templates = [depart(game.plan, 1830, 0), depart(game.plan, 1830, 1)]
  const track = new Track(scene, tint)
  track.rebuild(game.plan)
  // Give each translated copy all of the source chunks. The actual
  // camera frustum below decides which copies the renderer submits.
  track.cull(new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(-18, 18, 12, -12, -10, 10)))
  track.mesh.removeFromParent()
  const engines = new LayerBatch(world.locomotivePage, 100 * 41, tint, true)
  const stockBatch = new LayerBatch(world.wagonPage, 100 * (4 * 26 + 37), tint, true)
  const land = new LayerBatch(world.terrainPage, 25 * 5, tint)
  const stops = new LayerBatch(world.wagonPage, 40 * 63, tint)
  const batches = [engines, stockBatch, land, stops]
  for (const b of batches) scene.add(b.mesh)
  const modules: Module[] = []
  const visible = new Frustum(), projection = new Matrix4()
  let selected = 48, id = 0
  for (let row = -2; row <= 2; ++row) for (let column = -2; column <= 2; ++column) {
    const x = 31 * column, y = 18.5 * row, mesh = track.mesh.clone()
    mesh.position.set(x, y, 0)
    scene.add(mesh)
    const local: Module = {
      x, y, mesh, bounds: new Box3(new Vector3(x - 15.5, y - 9.25, -1), new Vector3(x + 15.5, y + 9.25, 4)),
      stops: column === 2 ? 0 : 2, trains: [],
    }
    modules.push(local)
    for (let i = 0; i < 4; i++, id++) {
      const run = { ...templates[i % 2]!, stops: ['alder'] }
      const marker = document.createElement('button')
      marker.hidden = true
      marker.className = 'marker'
      marker.dataset.id = String(id)
      marker.setAttribute('aria-label', 'Train ' + (id + 1))
      if (id % 11 === 0) marker.dataset.queue = '2'
      marker.onclick = () => { selected = Number(marker.dataset.id) }
      document.body.append(marker)
      local.trains.push({ run, marker, lap: 0 })
    }
  }

  function reset() {
    for (let m = 0; m < modules.length; ++m) {
      const trains = modules[m]!.trains
      for (const [i, train] of trains.entries()) {
        const d = Math.round(((m * .138 + i * .25) % 1) * train.run.route.length)
        const run = train.run
        run.ticks = run.remainder = run.dwell = train.lap = 0
        run.distance = d
        run.done = false
        run.speed = 2380
        run.stops = d < run.route.via ? ['alder'] : ['alder', 'pine']
      }
    }
  }

  function advance(total: number, ticks: number) {
    for (let n = 0; n < ticks; ++n) {
      for (const { trains } of modules) {
        for (let i = 0; i < 4; i += total === 50 ? 2 : 1) {
          const train = trains[i]!, run = train.run
          if (run.done) {
            train.lap += run.route.length
            run.done = false
            run.stops = ['alder']
            run.distance = 0
          }
          tick(run)
        }
      }
    }
  }

  function render(total: number, markers: boolean, fraction: number) {
    view.focus(0, 0)
    view.zoom = markers ? .193 : total === 50 ? .39 : .5
    view.yaw = .16 + Math.sin(2 * Math.PI * fraction) * .48
    view.update()
    visible.setFromProjectionMatrix(projection.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse))
    daylight(tint, fraction)
    let vehicles = 0, count = 0, chunks = 0, submitted = 0
    for (const batch of batches) batch.count = 0
    for (const tile of modules) {
      const { x, y, mesh, trains } = tile
      mesh.visible = visible.intersectsBox(tile.bounds)
      if (mesh.visible) {
        land.stack(meadow, { x, y, yaw: 0, z: 0 })
        if (tile.stops) {
          stops.stack(station, { x: x - 5.55, y: y - 3.08, z: .11, yaw: 0 })
          stops.stack(station, { x: x + 4.6, y: y + 7.26, z: .11, yaw: 0 }, .93)
        }
        chunks++
      }
      for (let i = 0; i < trains.length; ++i) {
        const train = trains[i]!, { run, marker } = train
        const active = mesh.visible && (total === 100 || i % 2 === 0)
        marker.hidden = !active || !markers
        if (!active) continue
        const d = run.distance
        for (let j = 0; j < (markers ? 1 : 6); ++j) {
          const p = pose(run.route, d, j)
          p.x += x
          p.y += y
          p.z += railHeight
          const at = view.project(p.x, p.y, p.z)
          const onScreen = at.x >= 0 && at.x <= view.width && at.y >= 0 && at.y <= view.height
          if (onScreen && j === 0) count++
          if (markers) {
            const dir = p.yaw - view.yaw
            marker.style.transform = 'translate(' + at.x + 'px,' + at.y + 'px) rotate(' +
              Math.atan2(Math.cos(dir), Math.sin(dir) * .56) + 'rad)'
            marker.setAttribute('aria-pressed', String(Number(marker.dataset.id) === selected))
          } else {
            if (onScreen) vehicles++
            if (at.x < -80 || at.y < -80 || at.x > view.width + 80 || at.y > view.height + 80) continue
            if (j) stockBatch.stack(j === 5 ? van : wagon, p)
            else engines.stack(engine.frames[wheels(d + train.lap)]!, p)
            submitted++
          }
        }
      }
    }
    for (const batch of batches) batch.upload()
    world.renderer.render(scene, view.camera)
    return {
      vehicles, trainCentres: count, submitted, marker: markers, selected,
      layers: batches.reduce((n, b) => n + b.count, chunks * track.layers),
      draws: world.renderer.info.render.calls, dirty: 0, bytes: world.metrics.bytes + track.bytes,
    }
  }

  function dispose() {
    for (const tile of modules) for (const t of tile.trains) t.marker.remove()
    for (const batch of batches) batch.dispose()
    track.dispose()
    scene.clear()
  }
  function hide() {
    for (const tile of modules) for (const t of tile.trains) t.marker.hidden = true
  }
  reset()
  return { render, advance, reset, dispose, hide }
}
