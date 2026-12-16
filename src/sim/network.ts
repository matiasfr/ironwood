import { eastEdge, harbor, obstruction, pavilion, table } from '../content/table.ts'
import { type Anchor, type Path, type Point, compound, cross, deflect, dist2, dot, fit, mmLength, nearSamples, pathFrom, point, quantize, sub, tooTight, unit } from './geometry.ts'

export type Edge = Path & { id: string; a: string; b: string; name: string; fixed: boolean; bend: number; base?: Path }
export type Plan = { anchors: Anchor[]; edges: Edge[]; serial: number; revision: number; expanded?: boolean; terrace?: boolean }
export type Target = string | Point | { edge: string; index: number }
export type Build = { kind: 'build'; from: Target; to: Target; bend: number; controls?: readonly Point[] }
export type Edit = Build | { kind: 'reshape'; id: string; bend: number } | { kind: 'remove'; id: string }
export type Proposal = { ok: true; plan: Plan; edge: Edge } | { ok: false; reason: string; edge?: Edge }
export type Circuit = Path & { via: number; edges: string[] }

export const gap: Build = { kind: 'build', from: 'west', to: 'east', bend: 0 }
export const minLength = 1350

export function anchor(plan: Plan, id: string) {
  return plan.anchors.find(a => a.id === id)!
}
export function section(plan: Plan, id: string) {
  return plan.edges.find(e => e.id === id)!
}
export function incident(plan: Plan, id: string) {
  return plan.edges.filter(e => e.a === id || e.b === id)
}

export function startingPlan(): Plan {
  const plan: Plan = {
    anchors: table.anchors.map(([id, x, y, dx, dy]) => ({ id, x, y, dx, dy })),
    edges: [], serial: 1, revision: 0,
  }
  for (const [id, a, b, name, fixed] of table.sections) {
    plan.edges.push({ id, a, b, name, fixed, bend: 0, ...fit(anchor(plan, a), anchor(plan, b), 0) })
  }
  return plan
}

// Only the berth arrives on the leaf. Both links use ordinary planning,
// survey, pricing, history and validation, in either drawing direction.
export const quayLinks = [
  { kind: 'build', from: 'bend', to: 'landing', bend: 0 },
  { kind: 'build', from: 'quay', to: 'rise', bend: 0 },
] as const satisfies readonly Build[]

export function unfold(plan: Plan): Plan {
  if (plan.expanded) return plan
  const { x, y, halfBerth } = harbor
  const landing = { id: 'landing', x: x - halfBerth, y, dx: 1, dy: 0 }
  const quay = { ...landing, id: 'quay', x: x + halfBerth }
  const wharf: Edge = { id: 'wharf', name: 'Copper Quay berth', fixed: true, a: landing.id, b: quay.id,
    bend: 0, ...fit(landing, quay, 0) }
  return { ...plan, anchors: [...plan.anchors, landing, quay], edges: [...plan.edges, wharf],
    expanded: true, revision: plan.revision + 1 }
}

export const pavilionLinks = [
  { kind: 'build', from: 'hill', to: 'terrace', bend: 0 },
  { kind: 'build', from: 'pavilion', to: 'wood', bend: 0 },
] as const satisfies readonly Build[]

export function unfoldTerrace(plan: Plan): Plan {
  if (plan.terrace) return plan
  const { x, y, halfBerth } = pavilion
  const east = { id: 'terrace', x: x + halfBerth, y, dx: -1, dy: 0 }
  const west = { ...east, id: 'pavilion', x: x - halfBerth }
  const berth: Edge = { id: 'excursion', name: 'Grand Pavilion berth', fixed: true, a: east.id, b: west.id,
    bend: 0, ...fit(east, west, 0) }
  return { ...plan, anchors: [...plan.anchors, east, west], edges: [...plan.edges, berth],
    terrace: true, revision: plan.revision + 1 }
}

// A broad horseshoe around the boating lake and a reverse curve into
// the footbridge. These are ordinary, reversible and editable rails.
function terraceCurve(a: Anchor, b: Anchor) {
  const reversed = a.id === 'wood'
  const start = reversed ? b : a, end = reversed ? a : b
  if (start.id !== 'pavilion' || end.id !== 'wood') return
  const nodes = [start, { id: '', x: -28100, y: 900, dx: 0, dy: -1 },
    { id: '', x: -23900, y: -3300, dx: 1, dy: 0 }, { id: '', x: -21900, y: -3300, dx: 1, dy: 0 },
    { id: '', x: -18725, y: -125, dx: 0, dy: 1 }, { id: '', x: -15550, y: 3050, dx: 1, dy: 0 },
    { id: '', x: -15100, y: 3050, dx: 1, dy: 0 }, end]
  const points = nodes.slice(1).flatMap((p, i) => fit(nodes[i]!, p, 0).samples)
  return pathFrom(reversed ? points.reverse() : points)
}

// The two east-facing ends need a return curve, not the usual through
// tangent. Survey a pair of quarter turns and an adjustable crossing.
// The resulting edge remains a normal splittable, removable running line.
function harborCurve(a: Anchor, b: Anchor) {
  const reverse = a.id === 'rise'
  const start = reverse ? b : a, end = reverse ? a : b
  if (start.id !== 'quay' || end.id !== 'rise') return
  const { radius } = harbor
  const corner = { ...start, x: start.x + radius, dx: 0, dy: 1 }
  const nodes = [start, { ...corner, y: start.y + radius }, { ...corner, y: end.y - radius },
    { ...start, y: end.y }, end]
  const points = nodes.slice(1).flatMap((p, i) => fit(nodes[i]!, p, 0).samples)
  return pathFrom(reverse ? points.reverse() : points)
}

export function location(plan: Plan, target: Target): Point | undefined {
  if (typeof target === 'string') return anchor(plan, target)
  if ('edge' in target) return section(plan, target.edge)?.samples[target.index]
  return point(quantize(target.x), quantize(target.y))
}

// Resolve cuts on a private copy. The original plan is never partially split,
// including when validation of the second endpoint fails.
function attach(plan: Plan, target: Target): Anchor | undefined {
  if (typeof target === 'string') return anchor(plan, target)
  const p = location(plan, target)
  if (!p || !Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y) ||
      Math.abs(p.x) > (plan.expanded ? eastEdge : 20000) || Math.abs(p.y) > 16000) return
  const id = 'n' + plan.serial++
  let direction = point(0, 0)
  if ('edge' in target) {
    const e = section(plan, target.edge)
    const i = target.index
    if (!e || e.fixed || i < 2 || i > e.samples.length - 3 ||
        mmLength(p, e.samples[0]!) < minLength || mmLength(p, e.samples.at(-1)!) < minLength) return
    direction = unit(sub(e.samples[i + 2]!, e.samples[i - 2]!))
    const first = pathFrom(e.samples.slice(0, i + 1)), last = pathFrom(e.samples.slice(i))
    const serial = plan.serial++
    plan.edges.splice(plan.edges.indexOf(e), 1,
      { ...e, b: id, ...first, bend: 0, base: first },
      { ...e, a: id, id: 's' + serial, name: 'Track ' + serial, ...last, bend: 0, base: last })
  }
  const node = { id, x: p.x, y: p.y, dx: direction.x, dy: direction.y }
  plan.anchors.push(node)
  return node
}

export const switchThroat = (id: string, both: boolean) => !both && (id === 'bend' || id === 'rise' || id === 'hill' || id === 'wood') ? 3700 : 2700

function conflicts(candidate: Edge, other: Edge): string | undefined {
  const aa = candidate.a === other.a, ab = candidate.a === other.b
  const ba = candidate.b === other.a, bb = candidate.b === other.b
  const both = (aa && bb) || (ab && ba)
  // Converging rails share the switch throat at a common anchor. Parallel
  // branches must clear the other running boards at their widest point.
  // The broad switches at the two eastern tangents fan out more
  // gradually. Each arm is reserved as part of the same single block.
  const start = switchThroat(candidate.a, both), end = switchThroat(candidate.b, both)
  let widest = 0
  const c = candidate.samples
  for (const p of c) {
    let nearest = Infinity
    for (const q of nearSamples(other, p)) {
      const d = dist2(p, q)
      nearest = Math.min(nearest, d)
      if (d >= 1120 ** 2) continue
      if ((aa || ab) && p.d < start && (aa ? q.d : other.length - q.d) < start) continue
      if ((ba || bb) && candidate.length - p.d < end && (ba ? q.d : other.length - q.d) < end) continue
      if (both && d > 800 ** 2) continue
      return 'Too close to ' + other.name + '. Move the bend or snap to a rail.'
    }
    widest = Math.max(widest, nearest)
  }
  if (both && widest < 1250 ** 2) return 'Move the bend farther out to separate the two tracks.'
}

function invalid(plan: Plan, edge: Edge, a: Anchor, b: Anchor): string | undefined {
  if (a.id === b.id || mmLength(a, b) < minLength) return 'Choose two points farther apart.'
  if (edge.length > (plan.expanded ? 36000 : 28000)) return 'Try building this line in shorter sections.'
  const delta = sub(b, a)
  for (const endpoint of [a, b]) {
    const dir = point(endpoint.dx, endpoint.dy)
    // A compound curve can turn through 180 degrees between the points.
    // It joins the surveyed tangents directly instead of using the chord.
    if (!edge.base && dot(dir, delta) ** 2 < 0.11 * dot(dir, dir) * dot(delta, delta)) {
      return 'The turn is too sharp. Extend along the track first.'
    }
    if (incident(plan, endpoint.id).length >= 3) return 'This junction is full. Start farther along the track.'
  }
  const s = edge.samples
  const n = Math.max(1, Math.round(525 * (s.length - 1) / edge.length))
  for (let i = 0; i < s.length; i++) {
    const p = s[i]!
    const reason = obstruction(p.x, p.y, plan.expanded, plan.terrace)
    if (reason) return reason
    if (i >= n && i + n < s.length && tooTight(s[i - n]!, p, s[i + n]!)) {
      return 'This bend is too tight for the engine. Straighten the curve.'
    }
    if (edge.base) for (let j = 0; j < i && p.d - s[j]!.d > 1600; j++) {
      if (dist2(p, s[j]!) < 1120 ** 2) return 'Leave room between the bends of this line.'
    }
  }
  for (const other of plan.edges) {
    const reason = conflicts(edge, other)
    if (reason) return reason
  }
}

function copyPlan(current: Plan) {
  return { ...current, revision: current.revision + 1, edges: [...current.edges], anchors: [...current.anchors] }
}

// Routing needs the very same tangents, switch throats and two halves
// of any cut as the eventual command, without changing the live graph.
export function routingEnds(current: Plan, from: Target, to: Target) {
  if (typeof from === 'object' && 'edge' in from && typeof to === 'object' && 'edge' in to && from.edge === to.edge) return
  const plan = copyPlan(current)
  const a = attach(plan, from), b = attach(plan, to)
  if (!a || !b || mmLength(a, b) < minLength || incident(plan, a.id).length >= 3 || incident(plan, b.id).length >= 3) return
  return { plan, a, b }
}

export function propose(current: Plan, edit: Edit): Proposal {
  const plan = copyPlan(current)
  let old: Edge | undefined
  if (edit.kind !== 'build') {
    old = section(plan, edit.id)
    if (!old || old.fixed) return { ok: false, reason: 'This section belongs to a fixed landmark or the depot.' }
    plan.edges.splice(plan.edges.indexOf(old), 1)
    if (edit.kind === 'remove') {
      plan.anchors = plan.anchors.filter(a => !a.id.startsWith('n') || incident(plan, a.id).length)
      return { ok: true, plan, edge: old }
    }
  }
  if (!Number.isFinite(edit.bend) || Math.abs(edit.bend) > 8000) {
    return { ok: false, reason: 'Bring the curve closer to the line.' }
  }
  const bend = quantize(edit.bend)
  if (edit.kind === 'build' && typeof edit.from === 'object' && 'edge' in edit.from &&
      typeof edit.to === 'object' && 'edge' in edit.to && edit.from.edge === edit.to.edge) {
    return { ok: false, reason: 'Use one of the ends of this section for the second point.' }
  }
  let a = attach(plan, edit.kind === 'build' ? edit.from : old!.a)
  let b = attach(plan, edit.kind === 'build' ? edit.to : old!.b)
  if (!a || !b) return { ok: false, reason: 'Choose an open end, clear ground or an editable rail.' }
  const controls = edit.kind === 'build' ? edit.controls : undefined
  const routed = controls === undefined ? undefined : compound(a, b, controls)
  if (controls !== undefined && !routed) return { ok: false, reason: 'Choose a smooth, continuous line.' }
  const dir = unit(sub(b, a))
  for (const node of [a, b]) {
    const tangent = controls ? sub(node === a ? controls[0]! : controls.at(-1)!, node) : dir
    const axis = point(node.dx, node.dy)
    if (controls && (dot(tangent, tangent) < 100 ** 2 || Math.abs(cross(axis, tangent)) * 100 > Math.abs(dot(axis, tangent)))) {
      return { ok: false, reason: 'Meet the rail along its tangent.' }
    }
    if (!node.dx && !node.dy) {
      const d = controls ? unit(tangent) : dir
      plan.anchors[plan.anchors.indexOf(node)] = { ...node, dx: d.x, dy: d.y }
    }
  }
  a = anchor(plan, a.id)
  b = anchor(plan, b.id)
  const serial = plan.serial
  const base = old?.base ?? routed ?? harborCurve(a, b) ?? terraceCurve(a, b)
  const name = a.id === 'pavilion' || b.id === 'pavilion' ? 'Regatta loop' :
    a.id === 'terrace' || b.id === 'terrace' ? 'Pavilion approach' : base && !old && (a.id === 'quay' || b.id === 'quay') ? 'East viaduct' :
    (a.id === 'landing' || b.id === 'landing') ? 'Quay approach' : 'Track ' + serial
  const edge: Edge = {
    id: old?.id ?? 's' + plan.serial++, name: old?.name ?? name,
    a: a.id, b: b.id, fixed: false, bend, base,
    ...(base ? deflect(base, bend) : fit(a, b, bend)),
  }
  const reason = invalid(plan, edge, a, b)
  if (reason) return { ok: false, reason, edge }
  plan.edges.push(edge)
  return { ok: true, plan, edge }
}

// Traverse only through-facing switches. Start on the fixed departure platform
// and return via the depot. Simple paths keep a siding from becoming a U-turn.
export function circuits(plan: Plan): Circuit[] {
  const routes: Circuit[] = []
  const seen = new Set<string>(['alder'])
  const path: Edge[] = []
  const outgoing = new Map(plan.anchors.map(a =>
    [a.id, incident(plan, a.id).sort((a, b) => a.id < b.id ? -1 : 1)]))
  function walk(id: string, direction: Point) {
    for (const e of outgoing.get(id) ?? []) {
      const reverse = id === e.b
      const dest = reverse ? e.a : e.b
      if (seen.has(dest) && dest !== 'alder') continue
      const samples = e.samples
      const index = reverse ? samples.length - 1 : 0
      const end = reverse ? 0 : samples.length - 1
      const step = reverse ? -1 : 1
      if (dot(direction, sub(samples[index + step]!, samples[index]!)) <= 0) continue
      path.push(e)
      if (dest === 'alder') {
        if (seen.has('pine') && e.id === 'depot') {
          let last = 'alder'
          const points = path.flatMap(edge => {
            const forward = edge.a === last
            last = forward ? edge.b : edge.a
            return forward ? edge.samples : edge.samples.toReversed()
          })
          const full = pathFrom(points)
          const pine = anchor(plan, 'pine')
          const via = full.samples.find(p => p.x === pine.x && p.y === pine.y)!.d
          routes.push({ ...full, edges: path.map(t => t.id), via })
        }
      } else {
        seen.add(dest)
        walk(dest, sub(samples[end]!, samples[end - step]!))
        seen.delete(dest)
      }
      path.pop()
    }
  }
  walk('alder', point(1, 0))
  return routes.sort((a, b) => a.length - b.length)
}

// Change the crossing without throwing away an independent passing-loop
// choice. Circuits are shortest-first, which breaks equal matches stably.
export function matchingRoute(routes: readonly Circuit[], choice: number, quay: boolean, crossing: 'wharf' | 'excursion' = 'wharf') {
  const selected = routes[choice]
  if (selected?.edges.includes(crossing) === quay) return choice
  let best = -1, shared = -1
  for (let i = 0; i < routes.length; i++) {
    const edges = routes[i]!.edges
    if (edges.includes(crossing) !== quay) continue
    let count = 0
    if (selected) for (const id of edges) if (selected.edges.includes(id)) count++
    if (count > shared) {
      shared = count
      best = i
    }
  }
  return best
}

// The same fixed depot track supports all three vehicles before the gap is closed.
export function dock(plan: Plan): Path {
  return pathFrom(['approach', 'depot', 'departure'].flatMap(id => section(plan, id).samples))
}
