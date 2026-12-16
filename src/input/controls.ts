import { company } from '../content/company.ts'
import { anchor, incident, location, matchingRoute, type Target } from '../sim/network.ts'
import { clamp, dist2, point, type Point } from '../sim/geometry.ts'
import { type World } from '../render/world.ts'
import { RailwaySound } from '../render/sound.ts'
import { railHeight } from '../render/track.ts'
import type { Speed } from '../session/session.ts'
import { SaveManager } from '../persistence/manager.ts'
import { Editor, type Handle, marker, nearestEdges } from './editor.ts'
import { FrameProbe, inspectTable } from '../ui/diagnostics.ts'
import { availableWorks, industries, type IndustryId, type EngineId, type Site, type Stop } from '../content/freight.ts'
import { activePlaces, unknownPlace } from '../content/places.ts'
import { planningError } from '../sim/planning.ts'
import { eastEdge, halfHeight, halfWidth, type StationId, type VisitId } from '../content/table.ts'
import { type Framing, placeAt, watchFraming } from './stations.ts'

export const defaults = {
  left: 'KeyQ', right: 'KeyE', follow: 'KeyF', home: 'KeyH', in: 'Equal', out: 'Minus',
  dispatch: 'Space', normal: 'Digit1', double: 'Digit2', fast: 'Digit3',
  view: 'KeyV', build: 'KeyB', adjust: 'KeyA', remove: 'KeyR', junction: 'KeyJ',
  mill: 'KeyM', orders: 'KeyO', receipt: 'KeyP', catalogue: 'KeyC', badges: 'KeyU',
  snap: 'KeyN', handle: 'KeyG', routing: 'KeyD', network: 'KeyL', settings: 'Comma',
}
export type Binding = keyof typeof defaults
export type RoomPage = 'company' | 'album' | 'cabinet' | 'ledger' | 'backups'
export type Panel = 'works' | 'network' | 'settings' | 'help' | 'orders' | 'receipt' | 'catalogue' | 'badges'
export const actionNames: Record<Binding, string> = {
  left: 'Rotate left', right: 'Rotate right', follow: 'Follow train', home: 'Fit table',
  in: 'Zoom in', out: 'Zoom out', dispatch: 'Dispatch or pause', normal: 'Normal speed',
  double: 'Double speed', fast: 'Fast speed', view: 'Pan', build: 'Lay track', adjust: 'Adjust track',
  remove: 'Remove track', junction: 'Add junction', snap: 'Next snap point', handle: 'Next handle',
  catalogue: 'Equipment catalogue', badges: 'Company badges', routing: 'Toggle auto-route',
  network: 'Find on map', settings: 'Settings', mill: 'Site the sawmill', orders: 'Train orders', receipt: 'Day receipt',
}
export const keyName = (code: string) => code.replace(/^Key|^Digit/, '').replace('Equal', '+').replace('Minus', '−').replace('Comma', ',')

type Gesture = {
  kind: 'pan' | 'turn' | 'draw' | 'handle' | 'pick'
  down: Point; last: Point; target: Target; moved: boolean; radius: number
}

export class Controls {
  readonly saves: SaveManager
  get session() { return this.saves.session }
  room?: RoomPage
  sound = new RailwaySound()
  probe = new FrameProbe()
  panel?: Panel
  searchOnOpen = false
  cameraOpen = false
  world: World
  canvas: HTMLCanvasElement
  editor: Editor
  bindings = { ...defaults }
  rebinding?: Binding
  scale = 1
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  lost = false
  // Only the stop ID survives a render. Resolve its site against the current plan.
  selectedPlace?: Stop
  watch?: { id: VisitId; back: Framing }
  // A brief flourish on the map: the completed circuit, or a thrown switch.
  flourish?: { id: number; kind: 'complete' | 'switch' }
  // Offer another line on the ticket after a completed circuit.
  offer = false
  readonly updateUI: () => void
  private events = new AbortController()
  private gesture?: Gesture
  private fingers = new Map<number, Point>()
  private rotation = 0
  private held?: { code: string; dir: number; time: number }
  private previousTime = 0
  private frame = 0
  private observer: ResizeObserver
  private pinch = false
  private pageZoomed = false
  private connected = false
  private glide?: { from: Framing; to: Framing; t: number }
  private flourishTimer = 0
  private hailed = -Infinity
  private lastHail?: EngineId
  drawOverlay = () => {}
  get view() { return this.world.view }
  get site() { return this.world.previewSite }
  get industry() { return this.world.previewIndustry }
  get plots() { return industries[this.industry].sites }
  // On the full 1910 table a turnout disc would cover a works building.
  // Pan keeps the model tappable. Zoom or enter a track tool for the points.
  get wideTerrace() { return this.view.terrace && this.view.scale < 23 && this.editor.mode === 'view' }
  get places() {
    const { company, plan, state } = this.session
    return activePlaces({ ...state, era: company.era, expanded: plan.expanded, terrace: plan.terrace })
  }
  get siteError() {
    return this.site && planningError(this.session.revision, { kind: 'industry', industry: this.industry, site: this.site })
  }
  get selected() { return this.session.trains.find(t => t.id === this.world.selected) ?? this.session.trains[0]! }

  constructor(canvas: HTMLCanvasElement, world: World, update: () => void, saves = new SaveManager()) {
    this.saves = saves
    saves.refresh = update
    this.canvas = canvas
    this.world = world
    this.updateUI = update
    this.editor = new Editor(this.session, update)
    if (import.meta.env?.MODE === 'verification') {
      Object.assign(window, { __inspectTable: () => inspectTable(this) })
    }
    this.saves.onChange = cue => {
      if (cue) this.sound.cue(cue, this.session.company.rebuilt, this.session.trains.some(t => t.id === 'sovereign'))
      if (cue === 'finish' && this.session.paper?.engines.some(t => t.earned.length)) this.sound.accent('trait-earned')
      const connected = this.session.routes.length > 0
      if (connected && !this.connected && this.session.planning) this.celebrate('complete')
      else if (cue === 'switch' && this.session.planning && connected) this.celebrate('switch')
      this.connected = connected
      if (cue === 'finish') {
        this.panel = 'receipt'
        this.rebinding = undefined
        this.cameraOpen = false
      }
      if (cue === 'lever' || cue === 'track' || cue === 'reset' || cue === 'rewind' ||
        cue === 'newspaper' || cue === 'victory' || cue === 'restructure') this.offer = false
      update()
    }
    const options = { signal: this.events.signal }
    // A pinch can start on the brass controls or span the edge of the
    // canvas. Keep Safari from magnifying the page behind those gestures.
    const guard = { ...options, passive: false, capture: true }
    document.addEventListener('gesturestart', this.guardPinch, guard)
    document.addEventListener('gesturechange', this.guardPinch, guard)
    document.addEventListener('touchmove', e => {
      if (e.touches.length > 1) this.guardPinch(e)
    }, guard)
    window.visualViewport?.addEventListener('resize', this.checkPageZoom, options)
    window.addEventListener('pageshow', this.checkPageZoom, options)
    this.checkPageZoom()
    window.addEventListener('pointerdown', () => this.sound.unlock(), { ...options, capture: true })
    window.addEventListener('keydown', () => this.sound.unlock(), { ...options, capture: true })
    canvas.addEventListener('pointerdown', this.down, options)
    canvas.addEventListener('pointermove', this.move, options)
    canvas.addEventListener('pointerup', this.up, options)
    // A canvas tap is fully handled by pointerup. Safari can otherwise
    // synthesize a click on the plaque button that just opened under it.
    canvas.addEventListener('touchend', e => {
      if (!this.pageZoomed && e.cancelable) e.preventDefault()
    }, { ...options, passive: false })
    canvas.addEventListener('pointercancel', this.interrupt, options)
    canvas.addEventListener('contextmenu', e => { e.preventDefault(); this.site ? this.cancelSite() : this.editor.cancel() }, options)
    canvas.addEventListener('wheel', e => {
      if (this.pageZoomed) return
      e.preventDefault()
      this.glide = undefined
      this.view.magnify(Math.exp(-clamp(e.deltaY, -240, 240) * 0.00165), e.clientX, e.clientY)
      update()
    }, { ...options, passive: false })
    window.addEventListener('keydown', this.key, options)
    window.addEventListener('keyup', this.release, options)
    window.addEventListener('blur', this.interrupt, options)
    window.addEventListener('error', e => this.probe.noteError(e.message || 'Window error'), options)
    window.addEventListener('unhandledrejection', e => this.probe.noteError(String(e.reason ?? 'Unhandled rejection')), options)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.suspend()
      this.previousTime = 0
    }, options)
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault()
      this.lost = true
      this.suspend()
      update()
    }, options)
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.previousTime = 0
      update()
    }, options)
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(canvas)
    this.resize()
    if (this.session.decisionNumber) this.restoreTable()
    this.frame = requestAnimationFrame(this.loop)
  }

  private guardPinch = (e: Event) => {
    if (!e.cancelable || this.pageZoomed || (e.target instanceof Element && e.target.closest('dialog'))) return
    e.preventDefault()
  }

  // A restored tab or a magnified input can already have a scaled visual
  // viewport. Hand touch back to the browser until the player pinches out.
  private checkPageZoom = () => {
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.01
    if (this.pageZoomed === zoomed) return
    this.pageZoomed = zoomed
    document.documentElement.toggleAttribute('data-page-zoomed', zoomed)
    if (zoomed && this.fingers.size) this.interrupt()
  }

  resize = () => {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    const compact = h < 551 || w < 1000
    this.world.resize(w, h, compact ? 48 : 76, compact ? 60 : 96)
    this.frameEdit()
    this.updateUI()
  }

  // A loop suggested while following the train can be off screen. Keep
  // the current angle and only change framing when an edit needs room.
  frameEdit(targets = this.editor.handles().map(h => h.at)) {
    const v = this.view
    // A river detour can extend well beyond all three handles.
    if (this.editor.curve?.base) targets = this.editor.curve.samples
    const points = targets.map(p => marker(v, p))
    if (!points.length) return
    const compact = v.height <= 550 || v.width < 1000
    const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x))
    const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y))
    const padX = compact ? 38 : 104, padY = (compact ? 76 : 120) * Math.max(1, this.scale * .86)
    if (left >= padX && right <= v.width - padX && top >= padY && bottom <= v.height - padY) return
    v.pan((v.width - left - right) / 2, (v.height - top - bottom) / 2)
    const ratio = Math.min(1, (v.width - padX * 2) / Math.max(1, right - left),
      (v.height - padY * 2) / Math.max(1, bottom - top))
    if (ratio < 1) v.magnify(ratio)
  }

  history(action: 'undo' | 'redo' | 'reset') {
    if (!this.session.planning) return
    this.world.previewSite = undefined
    const previous = this.session.state
    this.editor.history(action)
    // Undo may move or remove the building under the player's camera.
    const id = this.selectedPlace
    if ((id === 'mill' || id === 'joinery') && previous[id] !== this.session.state[id]) this.dismiss()
    if (!this.session.routes.length) this.frameEdit(this.editor.open)
  }

  junction() {
    if (!this.session.planning) return
    this.world.previewSite = undefined
    this.editor.junction()
    this.frameEdit()
  }

  toggleRouting() {
    if (this.site || !this.session.planning || this.editor.mode !== 'build' || this.editor.route) return
    this.editor.toggleRouting()
    this.sound.cue('switch', this.session.company.rebuilt)
    this.canvas.focus({ preventScroll: true })
    this.frameEdit()
  }

  private loop = (time: number) => {
    this.frame = requestAnimationFrame(this.loop)
    if (this.lost || document.hidden) return
    const cpuStart = performance.now()
    const rawMs = this.previousTime ? time - this.previousTime : 0
    const ms = this.previousTime ? Math.min(250, rawMs) : 0
    this.previousTime = time
    this.session.advance(ms)
    if (this.held) {
      this.held.time += ms
      this.view.yaw += this.held.dir * ms * 0.00155
    }
    if (this.glide) this.ease(ms)
    const delta = this.reduced ? this.rotation : this.rotation * Math.min(1, ms * 0.014)
    this.view.yaw += delta
    this.rotation -= delta
    if (Math.abs(this.rotation) < 0.0001) { this.view.yaw += this.rotation; this.rotation = 0 }
    const before = this.world.overview, ringing = this.world.quayRinging, palace = this.world.pavilionRinging
    this.world.render(this.session, ms, this.reduced)
    this.sound.update(this.session, this.view.scale)
    if (before !== this.world.overview || ringing !== this.world.quayRinging || palace !== this.world.pavilionRinging) this.updateUI()
    this.drawOverlay()
    this.probe.record(rawMs, performance.now() - cpuStart)
  }

  private suspend() {
    this.interrupt()
    if (this.session.phase === 'paused') this.saves.flushCursor()
    else this.session.pause()
  }

  destroy() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.flourishTimer)
    this.events.abort()
    this.saves.refresh = this.saves.onChange = () => {}
    document.documentElement.removeAttribute('data-page-zoomed')
    this.observer.disconnect()
    this.sound.dispose()
    this.world.dispose()
  }

  mute() {
    this.sound.muted = !this.sound.muted
    this.sound.unlock()
    this.sound.mix()
    this.updateUI()
  }

  togglePanel(panel?: Panel, shortcut = false) {
    this.interrupt()
    this.rebinding = undefined
    this.panel = panel === this.panel ? undefined : panel
    // Looking at help or searching the map is reversible. Switching
    // planning tasks must not strand an edit behind a read-only panel.
    if (this.panel === 'orders' || this.panel === 'catalogue' || this.panel === 'badges') this.editor.leave()
    this.searchOnOpen = this.panel === 'network' && shortcut
    this.updateUI()
  }

  rotate(direction: number) {
    this.glide = undefined
    const step = Math.PI / 4
    const yaw = this.view.yaw + this.rotation
    if (!this.view.snap) this.rotation += direction * Math.PI / 6
    else {
      const index = direction > 0 ? Math.floor(yaw / step + 0.01) + 1 : Math.ceil(yaw / step - 0.01) - 1
      this.rotation = index * step - this.view.yaw
    }
  }

  home() {
    this.rotation = 0
    this.glide = this.watch = undefined
    this.view.home()
    this.updateUI()
  }

  zoom(factor: number) {
    this.glide = undefined
    this.view.magnify(factor)
    this.updateUI()
  }

  follow(id: EngineId = this.selected.id) {
    this.glide = this.watch = undefined
    this.view.follow = this.world.selected !== id || !this.view.follow
    this.world.selected = id
    const span = id === 'chestnut' && this.selected.wagons > 1 ? 10.9 : 8.65
    const scale = Math.min(99, this.view.width / span, (this.view.height - 108) / 6.5)
    if (this.view.follow) this.view.zoom = Math.max(this.view.zoom, scale / this.view.scale * this.view.zoom)
    this.updateUI()
  }

  selectTrain(id: EngineId) {
    this.world.selected = id
    this.updateUI()
  }

  works() {
    if (availableWorks(this.session.company.era).length > 1) this.togglePanel('works')
    else this.siteMill()
  }

  siteMill(site?: Site) { this.siteIndustry('mill', site) }

  siteIndustry(industry: IndustryId, site?: Site) {
    if (!this.session.planning || industries[industry].era > this.session.company.era) return
    this.panel = undefined
    this.world.previewIndustry = industry
    const first = !this.site
    this.selectedPlace = undefined
    this.cameraOpen = false
    this.offer = false
    if (first) {
      this.editor.select('view')
      this.home()
      if (this.session.plan.terrace) {
        this.view.zoom = .89
        this.view.yaw = .13
        this.view.focus(0, 0)
      }
    }
    this.world.previewSite = site ?? this.session.state[industry] ?? this.plots.find(key =>
      !planningError(this.session.revision, { kind: 'industry', industry, site: key })) ?? this.plots[0]
    this.canvas.focus({ preventScroll: true })
    this.updateUI()
  }

  stepSite(direction: number) {
    const index = this.plots.indexOf(this.site!)
    this.siteIndustry(this.industry, this.plots[(index + direction + this.plots.length) % this.plots.length])
  }

  cancelSite() {
    this.world.previewSite = undefined
    this.editor.select(this.session.routes.length ? 'view' : 'build')
    this.canvas.focus({ preventScroll: true })
  }

  confirmSite() {
    if (!this.site || this.siteError) return
    if (this.session.state[this.industry] !== this.site) {
      const error = this.session.commit({ kind: 'industry', industry: this.industry, site: this.site })
      if (error) { this.editor.note = error; this.updateUI(); return }
    }
    this.cancelSite()
    if (!this.session.issue) this.celebrate('complete')
  }

  nextDay() {
    if (!this.session.accept()) return
    this.panel = this.selectedPlace = this.world.previewSite = this.watch = this.glide = undefined
    this.cameraOpen = this.offer = false
    this.interrupt()
    this.updateUI()
  }

  rewind() {
    if (!this.session.rewind()) return
    this.world.resetEffects()
    this.panel = this.selectedPlace = this.world.previewSite = this.watch = this.glide = undefined
    this.cameraOpen = false
    this.beginPlanning()
  }

  beginPlanning() {
    const s = this.session
    if (!s.planning) return
    this.editor.select(s.routes.length ? 'view' : 'build')
    const firstView = !this.view.expanded && !!s.plan.expanded || !this.view.terrace && !!s.plan.terrace
    if (firstView) {
      this.view.expanded = true
      this.view.terrace = !!s.plan.terrace
      this.home()
    }
    this.offer = !!s.records.length && !s.company.rescue
    this.canvas.focus({ preventScroll: true })
    this.updateUI()
  }

  openRoom(page: RoomPage = 'album') {
    this.interrupt()
    this.session.pause()
    this.rebinding = undefined
    this.panel = undefined
    this.room = page
    this.sound.accent('hobby-open')
    this.updateUI()
  }

  closeRoom() {
    if (this.saves.replacing) return
    this.room = undefined
    this.updateUI()
    requestAnimationFrame(() => {
      if (!this.session.decision && !this.panel) this.canvas.focus({ preventScroll: true })
    })
  }

  restart() {
    if (this.session.restart()) this.restoreTable()
  }

  restoreTable() {
    this.room = undefined
    clearTimeout(this.flourishTimer)
    this.flourish = this.selectedPlace = this.watch = this.world.previewSite = this.lastHail = undefined
    this.panel = undefined
    this.cameraOpen = this.offer = false
    const s = this.session
    this.connected = !!s.routes.length
    this.world.selected = s.trains[0]!.id
    this.view.expanded = !!s.plan.expanded
    this.view.terrace = !!s.plan.terrace
    this.world.peek.alderbrook = this.world.peek.pineridge = this.world.dusk = false
    this.world.resetEffects()
    this.hailed = -Infinity
    this.editor = new Editor(s, this.updateUI)
    if (this.connected || !s.planning) this.editor.mode = 'view'
    this.offer = s.planning && !!s.records.length && !s.company.rescue
    if (s.completed) this.panel = 'receipt'
    this.sound.sync(s)
    this.home()
  }

  get alignment() {
    const route = this.session.routes[this.session.choice]
    return this.session.plan.edges.find(e => !e.fixed && route?.edges.includes(e.id) &&
      ((e.a === 'west' && e.b === 'east') || (e.b === 'west' && e.a === 'east')))
  }

  previewLine(inland: boolean) {
    const edge = this.alignment
    if (!this.session.planning || !edge || this.site || this.editor.pending) return
    this.togglePanel()
    this.home()
    this.selectedPlace = undefined
    this.offer = false
    this.editor.select('adjust')
    this.editor.prepare({ kind: 'reshape', id: edge.id, bend: inland ? (edge.a === 'west' ? 1 : -1) * company.scenicBend : 0 })
    this.frameEdit()
    this.canvas.focus({ preventScroll: true })
  }

  get pavilionRoute() {
    const s = this.session
    return matchingRoute(s.routes, s.choice, true, 'excursion')
  }
  get valleyRoute() {
    const s = this.session
    return matchingRoute(s.routes, s.choice, false, 'excursion')
  }
  get servingPavilion() { return !!this.session.routes[this.session.choice]?.edges.includes('excursion') }

  get quayRoute() {
    const s = this.session
    return matchingRoute(s.routes, s.choice, true)
  }

  get brookRoute() {
    const s = this.session
    return matchingRoute(s.routes, s.choice, false)
  }

  get servingQuay() { return !!this.session.routes[this.session.choice]?.edges.includes('wharf') }

  // Frame both arms, leaving the western turnout clear of the badge tray.
  // The next two taps (or one drag) are ordinary track edits with a quote.
  showConnection(destination: 'quay' | 'pavilion' = 'quay') {
    const v = this.view, west = destination === 'pavilion'
    if (west && !this.session.plan.terrace) return
    if (!this.session.planning || !this.session.plan.expanded || this.editor.pending) return
    this.panel = this.selectedPlace = this.glide = this.watch = undefined
    this.rotation = 0
    this.offer = this.cameraOpen = false
    this.editor.guideTo(destination)
    v.yaw = west ? .09 : -.08
    const pad = v.height < 551 || v.width < 1000 ? 102 : 154
    v.zoom = Math.min((v.width - 124) / 22, (v.height - pad * 2) / 7.3) / (v.scale / v.zoom)
    if (west) v.focus(-17.15, v.height < 551 ? 3.75 : 1.28)
    else v.focus(17.8, v.height < 551 ? 1.7 : .42)
    this.canvas.focus({ preventScroll: true })
    this.updateUI()
  }

  chooseRoute(choice: number) {
    const ed = this.editor
    if (ed.pending || !this.session.planning) return
    const trial = this.session.quoteRoute(choice)
    if (!trial.ok || trial.notice) {
      this.panel = this.selectedPlace = undefined
      ed.clear()
      if (trial.ok) ed.route = { choice, notice: trial.notice! }
      else ed.note = trial.reason
      this.canvas.focus({ preventScroll: true })
    } else {
      ed.note = this.session.choose(choice) ?? ''
      if (!ed.note) ed.mode = 'view'
    }
    this.updateUI()
  }

  // Finding a place never pulls the camera back from a closer look.
  focus(p: Point, zoom = 1.8, closer = false) {
    this.editor.leave()
    this.glide = this.watch = undefined
    this.view.zoom = closer ? Math.max(this.view.zoom, zoom) : zoom
    this.view.focus(p.x / 1000, p.y / 1000)
    this.togglePanel()
    this.canvas.focus()
  }

  dismiss() {
    this.selectedPlace = undefined
    this.canvas.focus({ preventScroll: true })
    this.updateUI()
  }

  openPlace(id: Stop, source: 'nameplate' | 'find' | 'model') {
    const place = this.places.find(p => p.id === id)
    if (!place) return
    // Find visits real destinations. Leave the uncommitted ghost behind
    // and restore the built mill before framing or inspecting it.
    if (this.site) {
      if (source !== 'find') return
      this.cancelSite()
    }
    // With three engines the working ticket names one service at a time.
    // Visiting a dedicated works or passenger stop should show its caller.
    if (!this.view.follow && !this.selected.order.includes(id)) {
      const caller = this.session.trains.find(t => t.order.includes(id))
      if (caller) this.world.selected = caller.id
    }
    this.selectedPlace = id
    this.cameraOpen = false
    if (source === 'model') {
      this.updateUI()
      return
    }
    switch (place.kind) {
      case 'industry': {
        const p = place.info.building
        this.focus({ x: p.x, y: p.y - Math.sign(p.y) * 1090 }, 2.15, true)
        break
      }
      case 'station':
      case 'wharf':
      case 'pavilion':
        this.focus(place.info.building, 1.8, true)
        break
      default: unknownPlace(place)
    }
    // The compact plaque occupies the right half of the table.
    const v = this.view
    if (v.height < 551 || v.width < 1000) v.pan(-Math.min(136, v.width * .2), id === 'joinery' ? 66 : 32)
  }

  private framing(): Framing {
    const v = this.view
    return { x: v.x, y: v.y, zoom: v.zoom, yaw: v.yaw + this.rotation, follow: v.follow }
  }

  private glideTo(to: Framing) {
    this.rotation = 0
    this.held = undefined
    this.glide = { from: { ...this.framing(), follow: false }, to, t: 0 }
    this.view.follow = false
    if (this.reduced) this.ease(Infinity)
  }

  private ease(ms: number) {
    const g = this.glide!, v = this.view
    g.t = Math.min(1, g.t + ms / 900)
    const k = g.t * g.t * (3 - 2 * g.t)
    const turn = Math.atan2(Math.sin(g.to.yaw - g.from.yaw), Math.cos(g.to.yaw - g.from.yaw))
    v.zoom = g.from.zoom * (g.to.zoom / g.from.zoom) ** k
    v.yaw = g.from.yaw + turn * k
    v.focus(g.from.x + (g.to.x - g.from.x) * k, g.from.y + (g.to.y - g.from.y) * k)
    if (g.t < 1) return
    v.follow = g.to.follow
    this.glide = undefined
    this.updateUI()
  }

  // Toggle between a composed view of the platform and wherever the player was.
  watchPlatform(id: VisitId) {
    if (this.watch?.id === id) {
      this.glideTo(this.watch.back)
      this.watch = undefined
    } else {
      if (id === 'pavilion' && this.session.trains.some(t => t.id === 'sovereign')) this.world.selected = 'sovereign'
      this.watch = { id, back: this.watch?.back ?? this.framing() }
      this.glideTo(watchFraming(id, this.view))
    }
    this.updateUI()
  }

  peek(id: StationId) {
    this.world.peek[id] = !this.world.peek[id]
    this.updateUI()
  }

  ring(id: VisitId) {
    this.sound.unlock()
    if (id === 'pavilion') this.sound.accent('passenger-bell')
    else this.sound.chime('bell')
    this.world.ring(id)
    this.updateUI()
  }

  dusk() {
    this.world.dusk = !this.world.dusk
    this.updateUI()
  }

  showGap() {
    const ends = this.editor.open
    if (!this.session.planning || ends.length < 2) return
    this.glide = this.watch = undefined
    this.editor.select('build')
    this.view.focus(ends.reduce((n, p) => n + p.x, 0) / ends.length / 1000, ends.reduce((n, p) => n + p.y, 0) / ends.length / 1000)
    this.frameEdit(ends)
    this.updateUI()
  }

  // After a completed circuit: suggest a passing loop, or with one already
  // built, hand over the bend of the longest editable section on the route.
  another() {
    this.offer = false
    const ed = this.editor, s = this.session
    if (!s.planning) return
    if (s.routes.length < 2) this.junction()
    if (!ed.edit) {
      const edge = s.plan.edges.filter(e => !e.fixed && s.routes[s.choice]?.edges.includes(e.id))
        .sort((a, b) => b.length - a.length)[0]
      if (edge) {
        ed.select('adjust')
        ed.inspect(edge)
        this.frameEdit()
      }
    }
    this.updateUI()
  }

  private celebrate(kind: 'complete' | 'switch') {
    clearTimeout(this.flourishTimer)
    this.flourish = { id: (this.flourish?.id ?? 0) + 1, kind }
    const id = this.flourish.id
    this.flourishTimer = window.setTimeout(() => {
      if (this.flourish?.id !== id) return
      this.flourish = undefined
      this.updateUI()
    }, kind === 'complete' ? 3000 : 1100)
  }

  // First tap whistles. Two taps on the same engine engage its follow view.
  private hail(id: EngineId) {
    const now = performance.now()
    const again = this.lastHail === id && now - this.hailed < 2600
    this.hailed = now
    this.lastHail = id
    if (again && (!this.view.follow || this.world.selected !== id)) {
      this.hailed = -Infinity
      this.follow(id)
      return
    }
    this.selectTrain(id)
    if (id === 'sovereign') this.sound.accent('whistle-era3')
    else if (id === 'chestnut' && this.session.company.rebuilt) this.sound.chime('whistle-era2', .9, 1.05)
    else this.sound.chime('whistle', .8, id === 'chestnut' ? 1.55 : 1.25)
    this.world.toot()
  }

  private tap(screen: Point) {
    if (this.site) return true
    if (!this.world.overview) {
      for (const train of this.session.trains) {
        const p = this.world.engines[train.id]
        if (p && dist2(screen, this.view.project(p.x, p.y, .85)) <= Math.max(24, this.view.scale) ** 2) {
          this.hail(train.id)
          return true
        }
      }
    }
    return this.tapPlace(screen)
  }

  private tapPlace(screen: Point) {
    const id = placeAt(this.view, screen, this.places)
    // The new stop is in Find while the leaf unfolds. Its physical model
    // only accepts taps once the warehouse has landed on the table.
    if (id && (id !== 'quay' || this.world.quayVisible) && (id !== 'pavilion' || this.world.pavilionVisible)) { this.openPlace(id, 'model'); return true }
    return false
  }

  dispatch() {
    if (this.lost) return
    const session = this.session
    if (session.phase === 'running') session.pause()
    else if (session.phase === 'paused') session.resume()
    else if (session.completed) this.nextDay()
    else if (this.site) { this.canvas.focus(); this.updateUI() }
    else if (this.editor.reviewing || session.issue) {
      this.editor.note = this.editor.reviewing ? 'Confirm or cancel this edit before dispatch.' : session.issue!
      this.updateUI()
    } else {
      this.editor.select('view')
      this.editor.cursor = undefined
      session.dispatch()
    }
  }

  private at(p: Point) {
    const pos = this.view.ground(p.x, p.y, railHeight)
    return point(Math.round(pos.x * 1000), Math.round(pos.y * 1000))
  }

  private handleAt(p: Point): Handle | undefined {
    const list = this.editor.handles().map(h => ({ id: h.id, d: dist2(p, marker(this.view, h.at)) }))
    const nearest = list.sort((a, b) => a.d - b.d)[0]
    return nearest && nearest.d < 24 ** 2 ? nearest.id : undefined
  }

  // At close zoom a tap on the cab can be several finger widths above
  // the rail. Keep exact track hits first, then try the wheels before
  // treating that tap as open ground or a whistle.
  private underCab(p: Point) {
    if (this.session.planning && this.session.service && this.editor.mode !== 'view') {
      for (const train of this.session.trains) {
        const cab = this.world.engines[train.id]
        if (cab && dist2(p, this.view.project(cab.x, cab.y, .85)) <= Math.max(24, this.view.scale) ** 2) {
          return this.view.project(cab.x, cab.y, railHeight)
        }
      }
    }
    return p
  }

  private pick(p: Point, radius: number) {
    const target = this.editor.pick(this.view, p, radius)
    if (typeof target === 'string' || 'edge' in target) return target
    const wheels = this.underCab(p)
    if (wheels === p) return target
    const rail = this.editor.pick(this.view, wheels, radius)
    return typeof rail === 'string' || 'edge' in rail ? rail : target
  }

  private outside(target: Target) {
    return typeof target === 'object' && 'x' in target &&
      (target.x < (this.editor.plan.terrace ? -eastEdge : -halfWidth) || target.x > (this.editor.plan.expanded ? eastEdge : halfWidth) || Math.abs(target.y) > halfHeight)
  }

  // A settled proposal owns its line and its three handles. Elsewhere,
  // defer dismissal until release so inspecting it by panning or pinching
  // never loses the bend. Consume the tap instead of laying another end.
  private leaveProposal(g: Gesture, touch: boolean) {
    const ed = this.editor, at = g.down
    const tolerance = touch ? 22 : 11
    if (ed.curve?.samples.some(p => dist2(at, marker(this.view, p)) <= tolerance ** 2)) return
    const next = ed.edit?.kind === 'build' && ed.isOpen(g.target) && location(ed.plan, g.target)
    ed.leave()
    this.selectedPlace = undefined
    if (next && dist2(at, marker(this.view, next)) <= 23 ** 2) ed.begin(g.target)
    else this.tapPlace(at)
  }

  private down = (e: PointerEvent) => {
    if (e.button === 2 || (this.pageZoomed && e.pointerType === 'touch')) return
    this.cameraOpen = false
    this.glide = undefined
    e.preventDefault()
    this.canvas.focus({ preventScroll: true })
    this.canvas.setPointerCapture(e.pointerId)
    const p = point(e.clientX, e.clientY)
    this.fingers.set(e.pointerId, p)
    const ed = this.editor
    ed.cursor = undefined
    if (this.fingers.size >= 2) {
      if (this.gesture?.kind === 'draw' && this.gesture.moved) ed.clear()
      this.pinch = true
      this.gesture = undefined
      this.updateUI()
      return
    }
    const radius = e.pointerType === 'touch' ? 32 : 23
    const target = this.pick(p, radius)
    const handle = this.handleAt(p)
    let kind: Gesture['kind'] = 'pick'
    if (e.button === 1) kind = 'pan'
    else if (e.shiftKey && e.pointerType === 'mouse') { kind = 'turn'; this.rotation = 0 }
    else if (handle) { kind = 'handle'; ed.handle = handle }
    else if (this.site || ed.reviewing || !this.session.planning) kind = 'pan'
    // The roof of a tall model can project beyond the far table edge.
    else if (this.outside(target) && !placeAt(this.view, p, this.places)) kind = 'pan'
    else if (ed.mode === 'build' || (ed.mode === 'view' && ed.isOpen(target))) kind = 'draw'
    else if (ed.mode === 'view') kind = 'pan'
    this.gesture = { kind, down: p, last: p, target, moved: false, radius }
    this.updateUI()
  }

  private move = (e: PointerEvent) => {
    const p = point(e.clientX, e.clientY)
    if (!this.fingers.has(e.pointerId)) {
      if (this.editor.start && !this.editor.edit) this.editor.aim(this.pick(p, 23))
      return
    }
    if (this.pinch) {
      const prev = this.fingers.get(e.pointerId)!
      this.fingers.set(e.pointerId, p)
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1]
      if (!other) return
      const before = Math.sqrt(dist2(prev, other)), after = Math.sqrt(dist2(p, other))
      if (Math.min(before, after) < 12) return
      this.view.pan((p.x - prev.x) / 2, (p.y - prev.y) / 2)
      this.view.magnify(after / before, (p.x + other.x) / 2, (p.y + other.y) / 2)
      const angle = (v: Point) => Math.atan2(v.y - other.y, v.x - other.x)
      this.view.yaw += angle(p) - angle(prev)
      this.view.update()
      return
    }
    this.fingers.set(e.pointerId, p)
    const g = this.gesture
    if (!g || (!g.moved && dist2(p, g.down) < 25)) return
    const ed = this.editor
    if (g.kind === 'pan') this.view.pan(p.x - g.last.x, p.y - g.last.y)
    if (g.kind === 'turn') this.view.yaw += (p.x - g.last.x) * 0.009
    if (g.kind === 'draw') {
      if (!g.moved && ed.start === undefined) ed.begin(g.target)
      const to = this.pick(p, g.radius)
      ed.draw(ed.start ?? g.target, to)
    }
    if (g.kind === 'handle') ed.moveHandle(this.pick(p, g.radius), this.at(p))
    g.moved = true
    g.last = p
  }

  private up = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId)
    if (this.pinch) {
      if (!this.fingers.size) { this.pinch = false; this.updateUI() }
      return
    }
    const g = this.gesture
    this.gesture = undefined
    if (!g) return
    if (g.kind === 'pick') {
      // A short drag off the rail still selects the section under the
      // original contact, even when a parked cab obscures the sleepers.
      let hits = nearestEdges(this.view, this.editor.plan, g.down, g.radius * 0.85)
      if (!hits.length) {
        const at = this.underCab(g.down)
        if (at !== g.down) hits = nearestEdges(this.view, this.editor.plan, at, g.radius * 0.85)
      }
      if (hits.length || (!g.moved && !this.tap(g.down))) {
        this.selectedPlace = undefined
        this.hit(hits)
      }
    } else if (g.moved) {
      if (g.kind === 'draw' && this.editor.edit?.kind === 'build') {
        const a = location(this.editor.plan, this.editor.edit.from)
        const b = location(this.editor.plan, this.editor.edit.to)
        if (a && b && dist2(a, b) < 100 ** 2) this.editor.clear()
      }
    } else if (g.kind === 'draw') {
      // Rails, open ends and a started line keep the tap. Only a first tap
      // on clear ground can land on a station or on Chestnut instead.
      const ed = this.editor
      const start = ed.start !== undefined && location(ed.plan, ed.start)
      const ground = typeof g.target === 'object' && !('edge' in g.target) && ed.start === undefined
      if (ground && ed.extension) this.leaveProposal(g, e.pointerType === 'touch')
      else if (start && dist2(g.down, marker(this.view, start)) <= 23 ** 2 && !ed.isOpen(g.target)) ed.clear()
      else if (!ground || !this.tap(g.down)) {
        if (ground) this.selectedPlace = undefined
        ed.begin(g.target)
      }
    } else if (g.kind === 'pan' && e.button === 0) {
      if (this.editor.reviewing) this.leaveProposal(g, e.pointerType === 'touch')
      else if (this.editor.start !== undefined && this.outside(g.target)) {
        this.editor.leave()
        this.selectedPlace = undefined
      } else if (!this.wideTerrace && this.session.planning && !this.site && typeof g.target === 'string' &&
          incident(this.editor.plan, g.target).length > 2) {
        this.selectedPlace = undefined
        this.editor.select('adjust')
        this.hit(nearestEdges(this.view, this.editor.plan, g.down, g.radius * 0.85))
      } else {
        this.editor.extension = undefined
        if (!this.tap(g.down)) this.selectedPlace = undefined
      }
    }
    if (g.kind === 'draw' || g.kind === 'pick' || g.kind === 'handle') this.frameEdit()
    this.updateUI()
  }

  private hit(hits: ReturnType<typeof nearestEdges>) {
    const ed = this.editor
    const eligible = hits.filter(h => !h.edge.fixed)
    if (eligible.length > 1 && eligible[1]!.distance - eligible[0]!.distance < 85) ed.ambiguous = eligible.map(h => h.edge)
    else if (hits.length) ed.inspect(eligible[0]?.edge ?? hits[0]!.edge)
    else ed.note = 'Choose a track section.'
    this.updateUI()
  }

  private interrupt = () => {
    if (this.gesture?.kind === 'draw' && this.gesture.moved) this.editor.clear()
    this.fingers.clear()
    this.pinch = false
    this.gesture = this.held = undefined
    this.updateUI()
  }

  private key = (e: KeyboardEvent) => {
    if (this.session.decision || this.room) return
    if (this.rebinding) {
      e.preventDefault()
      if (e.code !== 'Escape' && /^(Key[A-Z]|Digit[0-9]|Space|Minus|Equal|Comma|Period|Slash|BracketLeft|BracketRight)$/.test(e.code)) {
        const other = (Object.keys(this.bindings) as Binding[]).find(k => this.bindings[k] === e.code)
        if (other) this.bindings[other] = this.bindings[this.rebinding]
        this.bindings[this.rebinding] = e.code
      }
      this.rebinding = undefined
      this.updateUI()
      return
    }
    if (this.panel || e.altKey || this.lost) return
    const ed = this.editor
    const target = e.target
    if (target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
    if (target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return
    if (e.ctrlKey || e.metaKey) {
      if (e.code !== 'KeyZ' && e.code !== 'KeyY') return
      this.history(e.code === 'KeyY' || e.shiftKey ? 'redo' : 'undo')
    } else if (e.code === 'Escape') {
      ed.cursor = undefined
      // Close the station plaque first. The chosen tool stays as it was.
      if (this.site) this.cancelSite()
      else if (this.selectedPlace && !ed.pending) this.dismiss()
      else ed.cancel()
    } else if (e.code === 'Enter') {
      if (this.site) this.confirmSite()
      else if (ed.edit || ed.route) ed.confirm()
      else if (this.session.planning) {
        if (!ed.cursor) ed.snapNext(1)
        const screen = marker(this.view, ed.cursor!)
        if (ed.mode === 'remove' || ed.mode === 'adjust') this.hit(nearestEdges(this.view, ed.plan, screen, 17))
        else ed.begin(ed.pick(this.view, screen, 14))
      }
    } else if (e.code.startsWith('Arrow')) {
      const dx = +(e.code === 'ArrowRight') - +(e.code === 'ArrowLeft')
      const dy = +(e.code === 'ArrowDown') - +(e.code === 'ArrowUp')
      if (this.site) this.stepSite(dx + dy)
      else if (ed.edit) ed.nudge(dx - dy, e.shiftKey)
      else if ((ed.mode === 'build' || ed.cursor) && this.session.planning) {
        const at = ed.cursor ?? anchor(ed.plan, 'west')
        const delta = e.shiftKey ? 100 : 500
        const s = Math.sin(this.view.yaw), c = Math.cos(this.view.yaw)
        ed.cursor = point(clamp(at.x + Math.round((dx * c + dy * s) * delta), ed.plan.terrace ? -eastEdge : -halfWidth, ed.plan.expanded ? eastEdge : halfWidth),
          clamp(at.y + Math.round((dx * s - dy * c) * delta), -halfHeight, halfHeight))
        this.keepVisible(ed.cursor)
        ed.aim(ed.pick(this.view, marker(this.view, ed.cursor), 14))
      } else {
        this.glide = undefined
        this.view.pan(-dx * 35, -dy * 35)
      }
    } else {
      const key = (Object.keys(this.bindings) as Binding[]).find(k => this.bindings[k] === e.code)
      if (!key) return
      if (e.repeat && key !== 'in' && key !== 'out') { e.preventDefault(); return }
      // A board shortcut transfers control back from the last toolbar
      // button. Plain Enter and Space still activate a tab-focused button.
      if (this.session.planning && ['snap', 'handle', 'junction', 'view', 'build', 'adjust', 'remove'].includes(key)) {
        this.canvas.focus({ preventScroll: true })
      }
      if (this.site && ['adjust', 'remove', 'view', 'build', 'junction'].includes(key)) this.cancelSite()
      if (key === 'left' || key === 'right') {
        this.glide = undefined
        const dir = key === 'right' ? 1 : -1
        if (this.reduced) this.rotate(dir)
        else this.held = { code: e.code, dir, time: 0 }
      } else if (key === 'snap') {
        if (this.site) this.stepSite(e.shiftKey ? -1 : 1)
        else ed.snapNext(e.shiftKey ? -1 : 1)
        if (ed.cursor) this.keepVisible(ed.cursor)
      } else if (key === 'handle') ed.nextHandle(e.shiftKey ? -1 : 1)
      else if (key === 'routing') this.toggleRouting()
      else if (key === 'in' || key === 'out') this.zoom(key === 'in' ? 1.25 : 0.8)
      else if (key === 'home') this.home()
      else if (key === 'follow') this.follow()
      else if (key === 'settings' || key === 'network' || key === 'orders' || key === 'catalogue' || key === 'badges') this.togglePanel(key, true)
      else if (key === 'mill') this.works()
      else if (key === 'receipt') { if (this.session.paper) this.togglePanel('receipt') }
      else if (key === 'dispatch') this.dispatch()
      else if (key === 'junction') this.junction()
      else if (key === 'normal' || key === 'double' || key === 'fast') this.session.setSpeed(({ normal: 1, double: 2, fast: 4 })[key] as Speed)
      else ed.select(key)
    }
    if (ed.edit && (e.code.startsWith('Arrow') || e.code === 'Enter')) this.frameEdit()
    e.preventDefault()
    this.updateUI()
  }

  private release = (e: KeyboardEvent) => {
    if (this.held?.code !== e.code) return
    if (this.held.time < 170) this.rotate(this.held.dir)
    else if (this.view.snap) this.rotation = Math.round(this.view.yaw * 4 / Math.PI) * Math.PI / 4 - this.view.yaw
    this.held = undefined
  }

  keepVisible(point: Point) {
    const p = marker(this.view, point)
    if (p.x < 44 || p.y < 90 || p.x > this.view.width - 64 || p.y > this.view.height - 115) {
      this.view.focus(point.x / 1000, point.y / 1000)
    }
  }
}
