import { company } from '../content/company.ts'
import { obstruction, table } from '../content/table.ts'
import { type Anchor, type Path, type Point, deflect, dist2, dot, fit, mmLength, pathFrom, point, quantize, sub, unit } from './geometry.ts'

export type Edge = Path & { id: string; a: string; b: string; name: string; fixed: boolean; bend: number; base?: Path }
export type Plan = { anchors: Anchor[]; edges: Edge[]; serial: number; revision: number; expanded?: boolean }
export type Target = string | Point | { edge: string; index: number }
export type Build = { kind: 'build'; from: Target; to: Target; bend: number }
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

// A brass-hinged leaf with a through freight berth. Preserve the exact
// Pioneer curves and their identities, including user-built turnouts.
export function unfold(plan: Plan): Plan {
  if (plan.expanded) return plan
  const quay = { id: 'quay', x: company.quay.x, y: company.quay.y, dx: 1, dy: 0 }
  const curve = (...points: Anchor[]) => pathFrom(points.slice(1).flatMap((p, i) => fit(points[i]!, p, 0).samples))
  const wharf: Edge = { id: 'wharf', name: 'Copper Quay berth', fixed: true, a: 'bend', b: 'quay',
    bend: 0, ...curve(anchor(plan, 'bend'), quay) }
  const viaduct: Edge = { id: 'viaduct', name: 'East viaduct', fixed: true, a: 'quay', b: 'rise',
    bend: 0, ...curve(quay, { id: '', x: 21500, y: -2250, dx: 0, dy: 1 },
      { id: '', x: 21500, y: 2100, dx: 0, dy: 1 }, { ...quay, y: 5100 }, anchor(plan, 'rise')) }
  return { ...plan, anchors: [...plan.anchors, quay], edges: [...plan.edges, wharf, viaduct],
    expanded: true, revision: plan.revision + 1 }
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
      Math.abs(p.x) > (plan.expanded ? 24000 : 20000) || Math.abs(p.y) > 16000) return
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

function conflicts(candidate: Edge, other: Edge): string | undefined {
  const aa = candidate.a === other.a, ab = candidate.a === other.b
  const ba = candidate.b === other.a, bb = candidate.b === other.b
  const both = (aa && bb) || (ab && ba)
  // Converging rails share the switch throat at a common anchor. Parallel
  // branches must clear the other running boards at their widest point.
  let widest = 0
  const c = candidate.samples
  for (const p of c) {
    let nearest = Infinity
    for (const q of other.samples) {
      if (!both && Math.abs(p.x - q.x) > 1180) continue
      const d = dist2(p, q)
      nearest = Math.min(nearest, d)
      if (d >= 1120 ** 2) continue
      if ((aa || ab) && p.d < 2700 && (aa ? q.d : other.length - q.d) < 2700) continue
      if ((ba || bb) && candidate.length - p.d < 2700 && (ba ? q.d : other.length - q.d) < 2700) continue
      if (both && d > 800 ** 2) continue
      return 'Too close to ' + other.name + '. Move the bend or snap to a rail.'
    }
    widest = Math.max(widest, nearest)
  }
  if (both && widest < 1250 ** 2) return 'Move the bend farther out to separate the two tracks.'
}

function invalid(plan: Plan, edge: Edge, a: Anchor, b: Anchor): string | undefined {
  if (a.id === b.id || mmLength(a, b) < minLength) return 'Choose two points farther apart.'
  if (edge.length > 28000) return 'Try building this line in shorter sections.'
  const delta = sub(b, a)
  for (const endpoint of [a, b]) {
    const dir = point(endpoint.dx, endpoint.dy)
    if (dot(dir, delta) ** 2 < 0.11 * dot(dir, dir) * dot(delta, delta)) {
      return 'The turn is too sharp. Extend along the track first.'
    }
    if (incident(plan, endpoint.id).length >= 3) return 'This junction is full. Start farther along the track.'
  }
  const s = edge.samples
  for (let i = 0; i < s.length; i++) {
    const p = s[i]!
    const reason = obstruction(p.x, p.y, plan.expanded)
    if (reason) return reason
    // Circumradius over a wagon's wheelbase. Quantize the three chord
    // lengths before comparing twice the triangle area against abc / 2R.
    const n = Math.max(1, Math.round(525 * (s.length - 1) / edge.length))
    if (i >= n && i + n < s.length) {
      const u = sub(p, s[i - n]!), v = sub(s[i + n]!, p)
      const cross = Math.abs(u.x * v.y - u.y * v.x)
      const chords = mmLength(p, s[i - n]!) * mmLength(p, s[i + n]!) * mmLength(s[i - n]!, s[i + n]!)
      if (dot(u, v) <= 0 || chords < 2 * 1830 * cross) {
        return 'This bend is too tight for the engine. Straighten the curve.'
      }
    }
  }
  for (const other of plan.edges) {
    const reason = conflicts(edge, other)
    if (reason) return reason
  }
}

export function propose(current: Plan, edit: Edit): Proposal {
  const plan = { ...current, revision: current.revision + 1, edges: [...current.edges], anchors: [...current.anchors] }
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
  const dir = unit(sub(b, a))
  for (const node of [a, b]) {
    if (!node.dx && !node.dy) plan.anchors[plan.anchors.indexOf(node)] = { ...node, dx: dir.x, dy: dir.y }
  }
  a = anchor(plan, a.id)
  b = anchor(plan, b.id)
  const serial = plan.serial
  const edge: Edge = {
    id: old?.id ?? 's' + plan.serial++, name: old?.name ?? 'Track ' + serial,
    a: a.id, b: b.id, fixed: false, bend, base: old?.base,
    ...(old?.base ? deflect(old.base, bend) : fit(a, b, bend)),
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

// The same fixed depot track supports all three vehicles before the gap is closed.
export function dock(plan: Plan): Path {
  return pathFrom(['approach', 'depot', 'departure'].flatMap(id => section(plan, id).samples))
}
