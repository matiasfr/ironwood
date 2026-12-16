import { type Point, dist2, mmLength, point, quantize, sub, unit, dot, clamp } from '../sim/geometry.ts'
import {
  anchor, type Edge, type Edit, type Target, gap,
  incident, location, section, minLength, propose, pavilionLinks, quayLinks, type Plan,
} from '../sim/network.ts'
import { quayApproach, type Revision } from '../sim/planning.ts'
import { type Drawing, drawTrack, targetKey } from '../sim/routing.ts'
import { type Session } from '../session/session.ts'
import { type View } from '../render/camera.ts'
import { railHeight } from '../render/track.ts'

export type Mode = 'view' | 'build' | 'adjust' | 'remove'
export type Handle = 'from' | 'to' | 'bend'
export const modeNames: Record<Mode, string> = { view: 'Pan', build: 'Lay track', adjust: 'Adjust', remove: 'Remove' }

export function marker(view: View, p: Point & { z?: number }, out?: { x: number; y: number }) {
  return view.project(p.x / 1000, p.y / 1000, railHeight + (p.z ?? 0) / 1000, out)
}

// Show one buildable pair at a time. An existing turnout is a valid end
// of a new line as well. Manual branches and other loose ends stay usable.
type Branch = 'quay' | 'pavilion'
function suggestedLink(plan: Plan, branch?: Branch) {
  if (!plan.expanded) return
  const links = !plan.terrace || branch === 'quay' ? quayLinks :
    branch === 'pavilion' ? pavilionLinks : [...pavilionLinks, ...quayLinks]
  return links.find(link => {
    const first = link.from === 'bend' || link.from === 'hill'
    return incident(plan, first ? link.to : link.from).length === 1 &&
      incident(plan, first ? link.from : link.to).length < 3
  })
}

type Pin = Point & { id: string; target?: Target }
type Guide = { from: Target; to: string; path: Point[] }
function ends(plan: Plan, link?: Guide): Pin[] {
  const loose = plan.anchors.filter(n => incident(plan, n.id).length < 2)
  if (!link) return loose
  const start = typeof link.from === 'string' ? anchor(plan, link.from) :
    { ...location(plan, link.from)!, id: 'shore-cut', target: link.from }
  return [start, anchor(plan, link.to), ...loose.filter(n =>
    !['landing', 'quay', 'terrace', 'pavilion'].includes(n.id) && n.id !== link.from && n.id !== link.to)]
}

export function nearestEdges(view: View, plan: Plan, screen: Point, radius = 16) {
  const hits: { edge: Edge; index: number; distance: number }[] = []
  for (const edge of plan.edges) {
    let distance = radius ** 2, index = -1
    for (let i = 0; i < edge.samples.length; i++) {
      const p = edge.samples[i]!
      const d = dist2(screen, marker(view, p))
      if (d < distance) { distance = d; index = i }
    }
    if (index !== -1) hits.push({ edge, index, distance })
  }
  return hits.sort((a, b) => a.distance - b.distance)
}

export function pick(view: View, plan: Plan, screen: Point, radius: number, guide?: Guide): Target {
  // Unfinished ends have larger magnets than existing junctions. All hit
  // distances are measured in CSS pixels, independent of the render target.
  const link = guide ?? suggestedLink(plan)
  let closest: Target | undefined
  let best = Infinity
  if (link && typeof link.from === 'object') {
    const d = dist2(screen, marker(view, location(plan, link.from)!))
    if (d <= radius ** 2) { best = d; closest = link.from }
  }
  for (const n of plan.anchors) {
    const d = dist2(screen, marker(view, n))
    // A 32 px finger radius keeps a 44 px joint target. Mouse and
    // keyboard can still distinguish the cab from its fixed platform.
    if (d < best && d <= (n.id === link?.from || n.id === link?.to || incident(plan, n.id).length < 2 ? radius : radius * .7) ** 2) {
      closest = n.id
      best = d
    }
  }
  if (closest) return closest
  const hit = nearestEdges(view, plan, screen, radius * 0.55)[0]
  if (hit && !hit.edge.fixed) {
    const p = hit.edge.samples[hit.index]!
    if (mmLength(p, hit.edge.samples[0]!) < minLength) return hit.edge.a
    if (mmLength(p, hit.edge.samples.at(-1)!) < minLength) return hit.edge.b
    return { edge: hit.edge.id, index: hit.index }
  }
  const p = view.ground(screen.x, screen.y, railHeight)
  return point(quantize(p.x * 1000), quantize(p.y * 1000))
}

export class Editor {
  session: Session
  mode: Mode = 'build'
  start?: Target
  // A real free end offered for the next section. It owns no gesture,
  // quote or money until the player explicitly chooses it.
  extension?: string
  edit?: Edit
  route?: { choice: number; notice: string }
  preview?: ReturnType<Session['quote']>
  handle: Handle = 'bend'
  cursor?: Point
  hover?: Target
  hoverDrawing?: Drawing
  auto = true
  ambiguous: Edge[] = []
  note = ''
  update: () => void

  constructor(session: Session, update: () => void) {
    this.session = session
    this.update = update
  }

  get plan() { return this.session.plan }
  get curve() { return this.preview?.edge }
  private branch?: Branch
  guideTo(branch: Branch) {
    this.guidedRevision = undefined
    this.branch = branch
    this.select('build')
  }

  private guidedRevision?: Revision
  private guide?: Guide
  get connection() {
    if (this.guidedRevision !== this.session.revision) {
      this.guidedRevision = this.session.revision
      const pair = suggestedLink(this.plan, this.branch)
      const link = pair?.from === 'bend' ? quayApproach(this.guidedRevision) : pair
      const edge = link && propose(this.plan, link).edge
      this.guide = link && edge ? { from: link.from, to: link.to,
        path: edge.samples.filter((_, i, all) => i % 5 === 0 || i === all.length - 1) } : undefined
    }
    return this.guide
  }

  get open() {
    const pins = ends(this.plan, this.connection)
    // A guide can borrow a through rail as its second pin. In Pan,
    // keep the actual loose end, without suggesting an active turnout.
    return this.mode === 'view' && this.connection ? pins.filter(p => incident(this.plan, p.id).length === 1) : pins
  }
  get pins() {
    const pins = this.open, start = this.start
    // A picked point on bare ground or mid-rail has no permanent pin.
    // Give it the same visible check and tap-to-release as an open end.
    if (start !== undefined && !pins.some(n => (n.target ?? n.id) === start)) {
      const p = location(this.plan, start)
      if (p) pins.push({ ...p, id: 'draft-start', target: start })
    }
    return pins
  }
  isOpen(target: Target) { return this.open.some(n => (n.target ?? n.id) === target) }
  pick(view: View, screen: Point, radius: number) {
    return pick(view, this.plan, screen, radius, this.connection)
  }
  get reviewing() { return !!this.edit || !!this.route || !!this.ambiguous.length }
  get pending() { return this.start !== undefined || this.reviewing }

  // The revision also covers money, mill site, traffic and route choice.
  // Its identity changes even across undo followed by a different edit.
  private drawnRevision?: Revision
  private drawings = new Map<string, Drawing>()
  private drawing(from: Target, to: Target) {
    const revision = this.session.revision
    if (revision !== this.drawnRevision) {
      this.drawnRevision = revision
      this.drawings.clear()
    }
    const key = targetKey(from) + '>' + targetKey(to) + (this.auto ? '+' : '-')
    let result = this.drawings.get(key)
    if (!result) {
      result = drawTrack(revision, from, to, this.auto)
      if (this.drawings.size === 24) this.drawings.delete(this.drawings.keys().next().value!)
      this.drawings.set(key, result)
    }
    return result
  }

  aim(target: Target) {
    if (this.hover === undefined || targetKey(target) !== targetKey(this.hover)) this.hover = target
    this.hoverDrawing = this.start !== undefined && !this.edit ? this.drawing(this.start, target) : undefined
  }

  draw(from: Target, to: Target) {
    const { edit, preview } = this.drawing(from, to)
    if (edit !== this.edit) this.prepare(edit, preview)
  }

  toggleRouting() {
    if (!this.session.planning || this.mode !== 'build' || this.route) return
    this.auto = !this.auto
    if (this.edit?.kind === 'build') this.draw(this.edit.from, this.edit.to)
    else {
      if (this.hover !== undefined) this.aim(this.hover)
      this.update()
    }
  }

  clear() {
    this.note = ''
    this.extension = undefined
    this.edit = this.preview = this.start = this.hover = undefined
    this.route = this.hoverDrawing = undefined
    this.handle = 'bend'
    this.ambiguous = []
    this.cursor = undefined
  }

  select(mode: Mode) {
    if (!this.session.planning) return
    this.clear()
    this.mode = mode
    this.update()
  }

  cancel() {
    this.select(this.pending ? this.mode : 'view')
  }

  // Leaving construction should restore the existing circuit's controls.
  // On the first morning keep the gap ready for another attempt.
  leave() {
    if ((this.pending || this.extension) && this.session.routes.length) this.mode = 'view'
    this.clear()
  }

  prepare(edit: Edit, preview = this.session.quote(edit)) {
    if (!this.session.planning) return
    this.extension = undefined
    this.note = ''
    this.ambiguous = []
    this.cursor = undefined
    this.hover = this.hoverDrawing = undefined
    this.start = edit.kind === 'build' ? edit.from : undefined
    this.edit = edit
    this.preview = preview
    this.update()
  }

  begin(target: Target) {
    if (!this.session.planning) return
    this.mode = 'build'
    if (this.start === undefined) {
      const { cursor, extension } = this
      this.clear()
      this.cursor = cursor
      // Keep the snap order stable until N reaches the other open end.
      if (target === extension) this.extension = extension
      this.start = target
      this.update()
    } else {
      const a = location(this.plan, this.start), b = location(this.plan, target)
      if (a && b && dist2(a, b) < 100 ** 2) { this.clear(); this.update(); return }
      this.draw(this.start, target)
    }
  }

  inspect(edge: Edge) {
    if (edge.fixed) {
      this.note = edge.name + ' is fixed. Choose another section.'
      this.ambiguous = []
      this.update()
      return
    }
    this.prepare(this.mode === 'remove' ? { kind: 'remove', id: edge.id } :
      { kind: 'reshape', id: edge.id, bend: edge.bend })
  }

  junction() {
    if (!this.session.planning) return
    this.clear()
    this.mode = 'build'
    const candidates = this.plan.edges.filter(e => !e.fixed).sort((a, b) => b.length - a.length)
    const main = candidates.find(e => (e.a === 'west' && e.b === 'east') || (e.b === 'west' && e.a === 'east'))
    if (!main && !this.session.routes.length) {
      this.note = 'Close the gap first, then add a passing loop.'
    } else {
      for (const edge of main ? [main, ...candidates.filter(e => e !== main)] : candidates) {
        for (const bend of [1400, -1400, 1300, -1300]) {
          const edit = { ...gap, from: edge.a, to: edge.b, bend }
          if (!this.session.quote(edit).ok) continue
          this.start = edit.from
          this.prepare(edit)
          return
        }
      }
      this.note = 'Start on an existing rail to draw a new branch.'
    }
    this.update()
  }

  handles() {
    const edit = this.edit, edge = this.curve
    if (!edit || edit.kind === 'remove') return []
    const result: { id: Handle; at: Point }[] = []
    if (edge?.length) result.push({ id: 'bend', at: edge.samples[Math.floor(edge.samples.length / 2)]! })
    if (edit.kind === 'build') {
      result.push({ id: 'from', at: location(this.plan, edit.from)! }, { id: 'to', at: location(this.plan, edit.to)! })
    }
    return result
  }

  nextHandle(dir: number) {
    const handles = this.handles()
    if (!handles.length) return
    const i = handles.findIndex(h => h.id === this.handle)
    this.handle = handles[(i + dir + handles.length) % handles.length]!.id
    this.note = ''
    this.update()
  }

  private moveEnd(target: Target) {
    if (this.edit?.kind !== 'build' || this.handle === 'bend') return
    const edit = { ...this.edit, [this.handle]: target }
    if (this.auto) this.draw(edit.from, edit.to)
    else if (targetKey(target) !== targetKey(this.edit[this.handle])) this.prepare(edit)
  }

  moveHandle(target: Target, world: Point) {
    const edit = this.edit
    if (!edit || edit.kind === 'remove') return
    if (edit.kind === 'build' && this.handle !== 'bend') {
      this.moveEnd(target)
      return
    }
    const e = this.curve
    if (!e || !e.length) return
    const a = e.samples[0]!, b = e.samples.at(-1)!
    const mid = e.samples[Math.floor(e.samples.length / 2)]!
    const n = unit(point(a.y - b.y, b.x - a.x))
    const bend = clamp(quantize(edit.bend + dot(n, sub(world, mid)) / 1000), -8000, 8000)
    if (edit.bend !== bend) this.prepare({ ...edit, bend })
  }

  nudge(dir: number, fine = false) {
    const edit = this.edit
    if (!edit || edit.kind === 'remove') return
    if (edit.kind === 'build' && this.handle !== 'bend') {
      const targets = this.plan.anchors
      const pos = targets.findIndex(n => n.id === edit[this.handle as 'from' | 'to'])
      this.moveEnd(targets[(pos + dir + targets.length) % targets.length]!.id)
    } else {
      this.prepare({ ...edit, bend: clamp(edit.bend + dir * (fine ? 100 : 200), -8000, 8000) })
    }
  }

  confirm() {
    if (this.session.planning && this.route) {
      const { choice } = this.route
      this.clear()
      this.mode = 'view'
      this.note = this.session.choose(choice) ?? ''
      this.update()
      return
    }
    if (!this.edit || !this.session.planning || !this.preview?.ok) return
    const edit = this.edit, edge = this.preview.edge
    this.clear()
    this.mode = 'view'
    const error = this.session.commit(edit)
    if (error) this.note = error
    else if (edit.kind === 'build') {
      // Start-to-ground and ground-to-start gestures should offer the
      // same continuation. A completed connection has no new loose end.
      if (typeof edit.to === 'object' && 'x' in edit.to) this.extension = edge.b
      else if (typeof edit.from === 'object' && 'x' in edit.from) this.extension = edge.a
      else {
        // Finish the same destination first, even if the other leaf
        // also has unconnected pins or the first arm was drawn backwards.
        const ends = [edit.from, edit.to]
        const branch = ends.includes('quay') || ends.includes('landing') ? 'quay' :
          ends.includes('pavilion') || ends.includes('terrace') ? 'pavilion' : undefined
        if (branch) {
          this.branch = branch
          this.guidedRevision = undefined
          const next = this.connection
          if (next) {
            this.mode = 'build'
            this.extension = next.from === 'quay' || next.from === 'pavilion' ? next.from : next.to
          } else {
            this.branch = this.guidedRevision = undefined
          }
        }
      }
    }
    this.update()
  }

  history(action: 'undo' | 'redo' | 'reset') {
    if (!this.session.planning) return
    this.clear()
    this.session[action]()
    this.mode = this.open.length ? 'build' : 'view'
    this.update()
  }

  snapNext(dir: number) {
    if (!this.session.planning || this.edit || this.route) return
    // Snap uses the suggested pair even if the player started in Pan.
    const open = ends(this.plan, this.connection)
    if (this.extension) open.sort((a, b) => Number(b.id === this.extension) - Number(a.id === this.extension))
    const all: Pin[] = [...open, ...this.plan.anchors.filter(n => !open.includes(n))]
    const i = all.findIndex(n => this.cursor && dist2(n, this.cursor) < 100 ** 2)
    const node = all[(i < 0 ? (dir > 0 ? 0 : all.length - 1) : (i + dir + all.length) % all.length)]!
    this.cursor = node
    this.aim(node.target ?? node.id)
    this.note = 'Snapped to ' + this.describe(node.id) + '.'
    this.update()
  }

  describe(id: string) {
    if (this.plan.expanded) {
      if (id === 'terrace') return 'Grand Pavilion east pin'
      if (id === 'pavilion') return 'Grand Pavilion west pin'
      if (id === 'hill') return 'Hollow Hill turnout'
      if (id === 'wood') return 'Footbridge turnout'
      if (id === 'shore-cut') return 'Lakeside turnout'
      if (id === 'bend') return 'Meadow turnout'
      if (id === 'landing') return 'Copper Quay west pin'
      if (id === 'quay') return 'Copper Quay east pin'
      if (id === 'rise') return 'Pine Ridge turnout'
    }
    if (id === 'west') return 'left track end'
    if (id === 'east') return 'right track end'
    return incident(this.plan, id).map(s => s.name).join(' and ') || id
  }

  get selectedEdge() {
    return this.edit && this.edit.kind !== 'build' ? section(this.plan, this.edit.id) : undefined
  }
}
