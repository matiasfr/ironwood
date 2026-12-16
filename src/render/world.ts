import { Frustum, LinearFilter, Matrix4, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type Texture } from 'three'
import { type EngineId, type IndustryId, type Site, engineIds, freight } from '../content/freight.ts'
import { type Session } from '../session/session.ts'
import { pose, wheels } from '../sim/motion.ts'
import { type Plan } from '../sim/network.ts'
import { View } from './camera.ts'
import { attachment, engine } from './engine.ts'
import { LayerBatch, loadPage, readStack, type Placement, type Stack } from './stack.ts'
import { railHeight, Track } from './track.ts'
import { Blocks } from './blocks.ts'
import stockUrl from '../../assets/baked/railway.png'
import stock from '../../assets/baked/railway.json'
import terrainUrl from '../../assets/baked/terrain.png'
import woodUrl from '../../assets/baked/walnut.png'
import roomUrl from '../../assets/workshop.png'
import { FoldingLeaf, Plinth } from './plinth.ts'
import decorUrl from '../../assets/baked/decor.png'
import { Scenery } from './scenery.ts'
import { type Burst, daylight, Effects } from './effects.ts'
import { eastViaduct, glows, landmarks, stations, terrace, wharf } from './landmarks.ts'
import { TunnelWindow } from './tunnel.ts'
import { StationLife, type StationLifeManifest } from './stationLife.ts'
import { type StationId, type VisitId, stationIds, stationInfo } from '../content/table.ts'
import { type Journey } from '../session/journey.ts'
import { clamp } from '../sim/geometry.ts'
import { FreightYard, stockModel, type Consist } from './yard.ts'
import freightUrl from '../../assets/baked/freight.png'
import goldenUrl from '../../assets/baked/golden.png'
import golden from '../../assets/baked/golden.json'

import lifeUrl from '../../assets/baked/station-life.png'
import lifeManifest from '../../assets/baked/station-life.json'

const lifeBake: { url: string; manifest: StationLifeManifest } = { url: lifeUrl, manifest: lifeManifest }

const open = readStack(stock.models.open, stock.size), van = readStack(stock.models.van, stock.size)
const station = readStack(stock.models.station, stock.size)

type Sheet = { url: string; frames: Stack[] }
export type FrameState = Pick<Session, 'plan' | 'path' | 'distance' | 'travelled' | 'phase'> & Journey &
  Partial<Pick<Session, 'mileage' | 'position' | 'alpha'>>
const ease = (t: number) => t * t * (3 - 2 * t)
// The evening light and the last of the steam settle for this long after a homecoming.
const afterglowMs = 2500

// An interrupted GPU process can lose the context before the controls
// have installed their normal pause/restore handlers. A null texture
// limit from that context says nothing about the device's capabilities.
export class StartupContextLost extends Error {
  constructor() { super('Graphics were interrupted while opening the table. Try again.') }
}

export class World {
  readonly scene = new Scene()
  readonly view = new View()
  readonly renderer: WebGLRenderer
  readonly daylight = new Vector3(1, 1, 1)
  private visible = new Frustum()
  private matrix = new Matrix4()
  private consists: Consist[] = []
  private axle = { x: 0, y: 0, z: 0 }
  private screen = { x: 0, y: 0 }
  private focus = new Vector3()
  private track: Track
  private terraceTrack?: Track
  private engineBatch: LayerBatch
  private wagons: LayerBatch
  private stations: LayerBatch
  private yard: FreightYard
  private detail: Blocks
  private table: Blocks
  private plinth: Plinth
  private expanded = false
  private terrace = false
  get pavilionVisible() { return this.terrace }
  get quayVisible() { return this.expanded }
  private folding?: FoldingLeaf
  private greenery: Scenery
  private tunnel = new TunnelWindow()
  private millWindow = new TunnelWindow()
  private fx = new Effects(this.scene, this.tunnel)
  private life: StationLife
  private lastRun = false
  private bursts: Burst[] = []
  private roofs = stationIds.map(id => new Vector3(stationInfo[id].building.x / 1000, stationInfo[id].building.y / 1000, 0))
  private afterglow = 0
  private evening = 0
  private lamplight = 0
  // A look under each station roof, and golden lamp light at any time of day.
  readonly peek: Record<StationId, boolean> = { alderbrook: false, pineridge: false }
  dusk = false
  private pages: Texture[]
  private frames: Stack[]
  private plan?: Plan
  private sidings?: Plan['edges']
  private fixedLayers = 0
  private site?: Site
  private shop?: Site
  private paired = false
  private driving = new Map<EngineId, boolean>()
  selected: EngineId = 'chestnut'
  previewIndustry: IndustryId = 'mill'
  previewSite?: Site
  engines: Partial<Record<EngineId, Placement>> = {}
  scenery = true
  effects = true
  overview = false
  locomotive: Placement = { x: 0, y: 0, z: 0, yaw: 0 }
  metrics = { draws: 0, layers: 0, dirty: 0, bytes: 0, vehicles: 0 }
  get locomotivePage() { return this.pages[0]! }
  get wagonPage() { return this.pages[1]! }
  get terrainPage() { return this.pages[2]! }

  static async create(canvas: HTMLCanvasElement, sheet: Sheet = engine) {
    const context = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
    if (!context) throw new Error('Ironwood needs WebGL 2. Enable hardware acceleration or try a supported browser.')
    const limit = context.getParameter(context.MAX_TEXTURE_SIZE) as number
    if (context.isContextLost()) throw new StartupContextLost()
    if (limit < 4096) throw new Error('This graphics device needs support for 4096-pixel textures.')
    const urls = [sheet.url, stockUrl, terrainUrl, woodUrl, decorUrl, roomUrl, lifeBake.url, freightUrl, goldenUrl]
    const pages = await Promise.all(urls.map(url => loadPage(url, limit)))
    if (context.isContextLost()) {
      pages.forEach(page => page.dispose())
      throw new StartupContextLost()
    }
    return new World(new WebGLRenderer({ canvas, context, alpha: false, antialias: false }), pages, sheet.frames)
  }

  private constructor(renderer: WebGLRenderer, pages: Texture[], frames: Stack[]) {
    this.renderer = renderer
    this.pages = pages
    this.frames = frames
    // Keep the blurred room on the GPU. Compositing a full-page CSS image
    // behind a transparent GL canvas forces costly repaints in WebKit.
    const room = this.scene.background = pages[5]!
    room.colorSpace = SRGBColorSpace
    room.minFilter = room.magFilter = LinearFilter
    room.flipY = true
    room.needsUpdate = true
    this.track = new Track(this.scene, this.daylight)
    this.engineBatch = new LayerBatch(pages[0]!, 41, this.daylight, true)
    this.wagons = new LayerBatch(pages[1]!, 136, this.daylight, true)
    this.stations = new LayerBatch(pages[1]!, 144, this.daylight)
    this.stations.reveal(this.focus, true, this.roofs)
    this.scene.add(this.engineBatch.mesh, this.wagons.mesh, this.stations.mesh)
    this.stations.stack(station, stations.alder)
    this.stations.stack(readStack(stock.models.ridge, stock.size), stations.pine, .93)
    this.stations.upload()
    this.yard = new FreightYard(this.scene, this.daylight, this.millWindow, pages[7]!, pages[8]!)
    this.detail = new Blocks(this.scene, this.daylight, 3072, true)
    this.table = new Blocks(this.scene, this.daylight, 6400)
    this.plinth = new Plinth(this.scene, this.daylight, pages[2]!, pages[3]!, this.table)
    this.greenery = new Scenery(this.scene, this.daylight, pages[4]!, this.tunnel, this.focus)
    landmarks(this.table)
    this.table.batch.upload()
    this.life = new StationLife(this.scene, this.daylight, this.focus, pages[6], lifeBake?.manifest)
    this.metrics.bytes = pages.reduce((sum, p) => {
      const image = p.image as HTMLImageElement
      return sum + image.width * image.height * 4
    }, this.track.bytes + this.table.page.rgba.byteLength + this.detail.page.rgba.byteLength + this.life.bytes)
  }

  // Replace the block miniatures with a baked station-life page loaded later.
  attachStationLife(page: Texture, manifest: StationLifeManifest) {
    this.life.attach(page, manifest)
    this.pages.push(page)
  }

  // Cosmetic moments asked for by a tap. They never reach the rules.
  get pavilionRinging() { return this.life.pavilionFlare > 0 }
  get quayRinging() { return this.life.quayFlare > 0 }
  ring(id: VisitId) { this.life.ring(id) }
  toot() { this.bursts.push('toot') }

  // A rewind or restart cuts back to an earlier railway. Never leave
  // smoke, a signal or sunset light at the abandoned train positions.
  resetEffects() {
    this.fx.reset()
    this.life.reset()
    this.bursts.length = 0
    this.driving.clear()
    this.lastRun = false
    this.afterglow = this.evening = 0
    this.lamplight = this.dusk ? 1 : 0
    this.roofs.forEach((roof, i) => { roof.z = this.peek[stationIds[i]!] ? 1 : 0 })
  }

  resize(width: number, height: number, top: number, bottom: number) {
    this.view.resize(width, height, top, bottom)
    const room = this.pages[5]!
    const ratio = width / Math.max(1, height) / 1.6
    room.repeat.set(Math.min(1, ratio), Math.min(1, 1 / ratio))
    room.offset.set((1 - room.repeat.x) * .5, (1 - room.repeat.y) * .6)
    const divisor = width >= 1680 ? 2 : 1
    this.renderer.setSize(Math.round(width / divisor), Math.round(height / divisor), false)
  }

  // The clock and all trains stay at the accepted checkpoint while the
  // company takes its newspaper, event and draft. Only the view unfolds.
  private unfold(session: FrameState, ms: number, reduced: boolean) {
    const expanded = !!session.plan.expanded, west = !!session.plan.terrace
    if (expanded === this.expanded && west === this.terrace) {
      if (this.folding) { this.folding.dispose(); this.folding = undefined }
      return
    }
    // A restored Golden Age save may jump over the Industrial reveal.
    // Only hinge a newly acquired leaf on its first planning morning.
    const folding = expanded && (!west || this.expanded) && session.state?.company.day === 1
    if (folding && ['newspaper', 'event', 'draft'].includes(session.phase)) return
    if (folding && !reduced && session.phase === 'planning') {
      this.folding ??= new FoldingLeaf(this.scene, this.daylight, this.pages[2]!, this.pages[3]!, west)
      if (!this.folding.advance(ms)) return
    }
    this.folding?.dispose()
    this.folding = undefined
    this.expanded = expanded
    if (west !== this.terrace) {
      this.terrace = west
      this.metrics.bytes -= this.terraceTrack?.bytes ?? 0
      this.terraceTrack?.dispose()
      this.terraceTrack = west ? new Track(this.scene, this.daylight, true) : undefined
      this.metrics.bytes += this.terraceTrack?.bytes ?? 0
    }
    this.plinth.dispose()
    this.table.batch.count = 0
    this.plinth = new Plinth(this.scene, this.daylight, this.pages[2]!, this.pages[3]!, this.table, expanded, west)
    landmarks(this.table)
    if (expanded) wharf(this.table)
    if (west) terrace(this.table)
    this.fixedLayers = this.table.batch.count
    this.table.batch.upload()
    this.plan = undefined
  }

  render(session: FrameState, ms: number, reduced: boolean) {
    this.unfold(session, ms, reduced)
    this.metrics.dirty = 0
    const site = this.previewSite && this.previewIndustry === 'mill' ? this.previewSite : session.state?.mill
    const shop = this.previewSite && this.previewIndustry === 'joinery' ? this.previewSite : session.state?.joinery
    const paired = !!session.state?.trains.some(t => t.id === 'kestrel')
    const sidings = paired ? session.service?.sidings : undefined
    if (this.plan !== session.plan || site !== this.site || shop !== this.shop || paired !== this.paired || this.sidings !== sidings) {
      this.sidings = sidings
      if (this.expanded && this.plan !== session.plan) {
        this.table.batch.count = this.fixedLayers
        eastViaduct(this.table, session.plan)
        this.table.batch.upload()
      }
      this.plan = session.plan
      this.site = site
      this.shop = shop
      this.paired = paired
      const base = !!session.plan.expanded !== this.expanded || !!session.plan.terrace !== this.terrace
        ? { ...session.plan, expanded: this.expanded, terrace: this.terrace,
          edges: session.plan.edges.filter(e => (this.expanded || e.id !== 'wharf') && (this.terrace || e.id !== 'excursion')) }
        : session.plan
      const plan = paired && session.service
        ? { ...base, edges: [...base.edges, ...session.service.sidings] } : base
      this.track.rebuild(plan)
      this.terraceTrack?.rebuild(plan)
      this.greenery.rebuild(plan, site, shop)
      this.metrics.dirty = this.track.dirty + (this.terraceTrack?.dirty ?? 0)
    }
    const view = this.view
    // Camera-independent positions for all trains. The reference atlas
    // fixture supplies a single continuous path without a freight scenario.
    // Retain vehicle poses across frames, even on the longer
    // harbor circuit. Only changes to the roster require new objects.
    const trains = this.consists
    trains.length = session.state?.trains.length ?? 1
    for (let i = 0; i < trains.length; i++) {
      const train = session.state?.trains[i]
      const id = train?.id ?? 'chestnut'
      const path = session.service?.roads[id] ?? session.path
      const d = train && session.position ? session.position(train) : session.distance
      const consist = trains[i] ??= { id, cars: [], mileage: 0 }
      consist.id = id
      consist.train = train
      consist.mileage = train && session.mileage ? session.mileage(train) : session.travelled
      const cars = consist.cars
      cars.length = (train?.wagons ?? 1) + 1 + Number(freight.engines[id].guard)
      for (let j = 0; j < cars.length; j++) {
        const car = cars[j] = pose(path, d, j, cars[j], this.axle)
        car.z += railHeight
      }
      this.engines[id] = cars[0]!
    }
    for (const id of engineIds) if (this.engines[id] && !trains.some(t => t.id === id)) {
      delete this.engines[id]
      this.driving.delete(id)
    }
    const followed = trains.find(t => t.id === this.selected) ?? trains[0]!
    this.selected = followed.id
    const vehicles = followed.cars
    const p = vehicles[0]!, tail = vehicles.at(-1)!
    this.locomotive = p
    if (view.follow) {
      // Long consists need more room behind the cab.
      const lead = vehicles.length > 3 ? .55 : .65
      // Fold the high rack into the frame as the train rounds Hollow Hill.
      // Use distance along the track so the framing also freezes at sunset.
      let lift = 1.19
      const road = session.service?.roads[followed.id]
      if (road && (road.site === 'hollow' || road.joinery === 'hollow') && followed.train) {
        const distance = session.position?.(followed.train) ?? followed.train.distance
        const near = ease(clamp(1 - Math.abs(distance - (road.site === 'hollow' ? road.stops.mill : road.stops.joinery)) / 6800, 0, 1))
        lift += 1.7 * near * Math.max(0, Math.cos(view.yaw))
      }
      view.x = p.x * lead + tail.x * (1 - lead) - Math.sin(view.yaw) * lift
      view.y = p.y * lead + tail.y * (1 - lead) + Math.cos(view.yaw) * lift
    }
    view.update()
    this.visible.setFromProjectionMatrix(this.matrix.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse))
    this.track.cull(this.visible)
    this.terraceTrack?.cull(this.visible)
    this.overview = view.zoom < (this.terrace ? .5 : this.expanded ? (this.overview ? .68 : .62) : (this.overview ? .78 : .68))
    this.engineBatch.count = this.wagons.count = this.detail.batch.count = 0
    const progress = session.run ? ('ticks' in session.run ? session.run.ticks / freight.dayTicks
      : session.distance / session.path.length) : .18
    const sunset = clamp((progress - .65) / .35, 0, 1)
    if (session.run) {
      this.evening = sunset
      this.afterglow = 0
    } else if (this.lastRun) {
      this.afterglow = session.state || session.completed ? 1 : 0
      this.driving.clear()
    }
    this.lastRun = !!session.run
    this.afterglow = Math.max(0, this.afterglow - ms / afterglowMs)
    const linger = session.run ? 0 : this.evening * ease(this.afterglow)
    if (!session.run && !this.afterglow) this.evening = 0
    const lamps = this.dusk ? 1 : 0
    this.lamplight = reduced ? lamps : clamp(this.lamplight + Math.sign(lamps - this.lamplight) * ms / 900, 0, 1)
    const warmth = Math.max(linger, ease(this.lamplight) * .82)
    daylight(this.daylight, progress, warmth)
    this.roofs.forEach((roof, i) => {
      const open = this.peek[stationIds[i]!] ? 1 : 0
      roof.z = reduced ? open : clamp(roof.z + Math.sign(open - roof.z) * ms / 420, 0, 1)
    })
    const moments = this.life.update(session, ms / 1000, reduced)
    const inHill = (v: Placement) => Math.abs(v.y - 5.1) < .95 && Math.abs(v.x + 4.55) < 3.4
    this.tunnel.update(p, vehicles[1]!, tail, view.camera.matrixWorldInverse, view.follow)
    if (view.follow) {
      this.millWindow.update(p, vehicles[1]!, tail, view.camera.matrixWorldInverse, true)
    } else if ((site || shop) && !this.overview) {
      const near = trains.find(({ cars }) => [site, shop].some(plot => {
        if (!plot) return false
        const m = freight.sites[plot]
        return cars.some(c => Math.hypot(c.x - m.x / 1000, c.y - m.y / 1000) < 3.6)
      }))
      if (near) {
        const cars = near.cars
        this.millWindow.update(cars[0]!, cars[Math.min(1, cars.length - 1)]!, cars.at(-1)!, view.camera.matrixWorldInverse, true)
      } else this.millWindow.update(p, vehicles[1]!, tail, view.camera.matrixWorldInverse, false)
    } else {
      this.millWindow.update(p, vehicles[1]!, tail, view.camera.matrixWorldInverse, false)
    }
    if (view.follow) this.focus.set(p.x, p.y, p.z + .75).applyMatrix4(view.camera.matrixWorldInverse)
    else this.focus.set(0, 0, 0)
    this.fx.enabled = this.effects
    const decorLayers = this.greenery.cull(this.visible, this.fx, this.scenery)
    glows(this.fx, Math.max(session.run ? sunset : linger, ease(this.lamplight)), this.life.flare)
    this.fx.shadow(-5.33, -2.8, 0, 7.4, 4.86, 0, .63)
    this.fx.shadow(4.82, 7.6, 0, 7.4, 4.86, 0, .63)
    const seconds = session.phase === 'paused' ? 0 : ms / 1000
    this.yard.draw(session.state, trains, this.detail, this.fx, site, shop, this.previewSite,
      session.run && session.phase !== 'receipt' ? session.alpha ?? 0 : 0, reduced, Math.max(linger, sunset, this.lamplight),
      this.overview, this.expanded, this.life.quayFlare, this.terrace, this.life.pavilionFlare)
    if (!this.overview) for (const { id, train, cars, mileage } of trains) {
      const vehicle = stockModel(id, session.state?.company.rebuilt) ?? engine
      const frame = wheels(mileage, vehicle.wheelRadius * 1000, vehicle.frames.length)
      const head = cars[0]!
      if (vehicle === engine) this.engineBatch.stack(this.frames[frame]!, head)
      if (id !== 'sovereign') for (let i = 1; i < cars.length; i++) {
        this.wagons.stack(i <= (train?.wagons ?? 1) ? open : van, cars[i]!)
      }
      this.runningGear(cars, frame, vehicle.rear, vehicle.wheelRadius, id === 'sovereign')
      this.fx.rolling(cars)
      const hidden = inHill(head)
      if (!hidden) {
        if (id === this.selected) for (const kind of this.bursts) this.fx.burst(kind, head, reduced, vehicle.chimney)
        if (!train) for (const kind of moments) this.fx.burst(kind, head, reduced)
        if (train && session.phase === 'running') {
          const was = this.driving.get(id), moving = train.activity === 'moving'
          if (was !== moving) this.fx.burst(moving ? 'departure' : 'blowoff', head, reduced, vehicle.chimney)
        }
      }
      if (train) this.driving.set(id, train.activity === 'moving')
      const speed = train?.speed ?? (session.run && 'speed' in session.run ? session.run.speed : 0)
      this.fx.steam(head, seconds, session.phase === 'running' ? speed : 0, reduced, hidden, vehicle, ease(this.afterglow))
    }
    this.fx.drift(view.camera, seconds, reduced)
    this.bursts.length = 0
    this.fx.finish()
    this.engineBatch.upload()
    this.wagons.upload()
    this.detail.batch.upload()
    this.renderer.render(this.scene, view.camera)
    this.metrics.vehicles = 0
    if (!this.overview) for (const train of trains) for (const v of train.cars) {
      const projected = view.project(v.x, v.y, v.z, this.screen)
      if (projected.x >= 0 && projected.y >= 0 && projected.x < view.width && projected.y < view.height) this.metrics.vehicles++
    }
    this.metrics.draws = this.renderer.info.render.calls
    this.metrics.layers = this.engineBatch.count + this.wagons.count + this.stations.count + this.life.layers +
      this.yard.layers + this.track.layers + (this.terraceTrack?.layers ?? 0) + this.detail.batch.count + this.table.batch.count +
      decorLayers + 5 * (1 + Number(this.expanded) + Number(this.terrace) + Number(!!this.folding))
  }

  // These placements are copied into the instance buffer immediately.
  private rearPin = { x: 0, y: 0, z: 0 }
  private frontPin = { x: 0, y: 0, z: 0 }
  private coupling: Placement = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }

  private runningGear(vehicles: Placement[], frame: number, drawbar: number[], radius: number, coaches: boolean) {
    const p = vehicles[0]!
    const phase = frame * Math.PI / 6
    const x = Math.cos(phase) * 0.115, z = radius - Math.sin(phase) * 0.115
    // The Sovereign's baked slider-cranks already include both rods.
    if (!coaches) for (let sign = -1; sign <= 1; sign += 2) {
      this.detail.local(p, x, sign * 0.414, z - 0.029, 0.81, 0.055, 0.058, 0xd69a50)
      for (let centre = -0.38; centre <= 0.38; centre += 0.76) {
        this.detail.local(p, x + centre, sign * 0.438, z - 0.045, 0.085, 0.04, 0.09, 0xffda86)
      }
    }
    for (let n = 1; n < vehicles.length; n++) {
      const a = vehicles[n - 1]!, b = vehicles[n]!
      const rear = attachment(a, n === 1 ? drawbar : coaches ? golden.coach.rear : stock.vehicles.open.rear, 0, this.rearPin)
      const front = attachment(b, coaches ? golden.coach.front : n === 1 ? stock.vehicles.open.front : stock.vehicles.van.front, 0, this.frontPin)
      const dx = rear.x - front.x, dy = rear.y - front.y, dz = rear.z - front.z
      const bar = this.coupling
      bar.x = (rear.x + front.x) / 2
      bar.y = (rear.y + front.y) / 2
      bar.z = (rear.z + front.z) / 2
      bar.yaw = Math.atan2(dy, dx)
      bar.grade = Math.atan2(dz, Math.hypot(dx, dy))
      this.detail.local(bar, 0, 0, -.04, Math.hypot(dx, dy, dz) + 0.15, 0.105, 0.08, 0x302526)
    }
  }

  dispose() {
    this.folding?.dispose()
    this.plinth.dispose()
    this.fx.dispose()
    this.life.dispose()
    this.greenery.dispose()
    this.yard.dispose()
    this.terraceTrack?.dispose()
    for (const layer of [this.engineBatch, this.wagons, this.stations, this.track, this.detail, this.table]) layer.dispose()
    for (const page of this.pages) page.dispose()
    this.renderer.dispose()
  }
}
