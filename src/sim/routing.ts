// Construction assistance only. The journal records the winning bend or
// cubic controls, never a search request, pointer event or timing decision.
import { obstruction } from '../content/table.ts'
import { freight, trackPrice, industryIds } from '../content/freight.ts'
import {
  type Anchor, type Point, cell, cubicPoint, dist2, dot, fitFrame, mmLength, nearSamples,
  point, quantize, smoothCubic, sub, tooTight, unit,
} from './geometry.ts'
import { type Build, type Edge, type Plan, type Target, incident, routingEnds, switchThroat } from './network.ts'
import { previewTrack, type Revision } from './planning.ts'
import { onPlot } from './traffic.ts'

type Clear = (p: Point) => boolean
export type Drawing = { edit: Build; preview: ReturnType<typeof previewTrack> }

export function targetKey(target: Target) {
  if (typeof target === 'string') return target
  return 'edge' in target ? target.edge + '@' + target.index : quantize(target.x) + ',' + quantize(target.y)
}

function canonical(target: Target): Target {
  if (typeof target === 'string') return target
  return 'edge' in target ? { edge: target.edge, index: target.index } : point(quantize(target.x), quantize(target.y))
}

// The search may discard obviously obstructed samples cheaply. It may
// never approve a line: every finalist still goes through previewTrack.
const railCells = new WeakMap<Plan, Map<number, Edge[]>>()
function railIndex(plan: Plan) {
  let cells = railCells.get(plan)
  if (cells) return cells
  cells = new Map()
  for (const edge of plan.edges) {
    let last = Infinity
    for (const p of edge.samples) {
      const key = cell(p)
      if (key === last) continue
      last = key
      for (let y = -128; y <= 128; y += 128) for (let x = -1; x <= 1; x++) {
        const k = key + x + y, list = cells.get(k)
        if (!list) cells.set(k, [edge])
        else if (list.at(-1) !== edge) list.push(edge)
      }
    }
  }
  railCells.set(plan, cells)
  return cells
}

function clearance(rev: Revision, plan: Plan, a: Anchor, b: Anchor): Clear {
  const cells = railIndex(plan.edges.length === rev.plan.edges.length ? rev.plan : plan)
  const plots = industryIds.filter(id => rev.state[id])
  // A loose end cannot select a different service. Exclude its occupied
  // station roads here instead of resurveying the same conflict per bend.
  const loose = !incident(plan, a.id).length || !incident(plan, b.id).length
  const sides = loose && !rev.issue ? rev.service?.sidings.filter(e => e.id !== 'harborroad') : undefined
  return p => {
    if (obstruction(p.x, p.y, plan.expanded, plan.terrace) || plots.some(id => onPlot(p, rev.state[id]!, id))) return false
    if (sides) for (const side of sides) {
      if (((a.id === side.a || a.id === side.b) && dist2(p, a) < 1600 ** 2) ||
          ((b.id === side.a || b.id === side.b) && dist2(p, b) < 1600 ** 2)) continue
      if (nearSamples(side, p).some(q => dist2(q, p) < 1200 ** 2)) return false
    }
    const edges = cells.get(cell(p))
    if (edges) for (const edge of edges) {
      const aa = edge.a === a.id, ab = edge.b === a.id, ba = edge.a === b.id, bb = edge.b === b.id
      const both = (aa || ab) && (ba || bb)
      const start = switchThroat(a.id, both), end = switchThroat(b.id, both)
      for (const q of nearSamples(edge, p)) {
        const d = dist2(p, q)
        if (d >= 1120 ** 2 || (both && d > 800 ** 2)) continue
        if ((aa || ab) && (aa ? q.d : edge.length - q.d) < start && dist2(p, a) < (start + 50) ** 2) continue
        if ((ba || bb) && (ba ? q.d : edge.length - q.d) < end && dist2(p, b) < (end + 50) ** 2) continue
        return false
      }
    }
    return true
  }
}

type Accept = (edit: Build) => Drawing | undefined

// Cheap rejection in the same quantized frame as fit(). Visit the middle
// first, then the shoulders. Never reject using a coarse approximation to
// curvature: the final wheelbase test needs the actual rounded path length.
function single(edit: Build, a: Anchor, b: Anchor, clear: Clear, accept: Accept, base?: Edge['base']) {
  const delta = sub(b, a)
  if (!base) for (const node of [a, b]) {
    const axis = point(node.dx, node.dy)
    if (dot(axis, delta) ** 2 < .11 * dot(axis, axis) * dot(delta, delta)) return
  }
  const frame = fitFrame(a, b, base)
  const probes = []
  for (let count = 2; count <= frame.steps; count *= 2) {
    for (let i = 1; i < count; i += 2) probes.push(frame.at(Math.round(i * frame.steps / count)))
  }
  for (let size = 100; size <= 8000; size += 100) {
    let best: Drawing | undefined
    for (const bend of [size, -size]) {
      const n = frame.normal(bend)
      let blocked = false
      for (const p of probes) if (!clear(point(Math.round(p.x + n.x * p.w), Math.round(p.y + n.y * p.w)))) {
        blocked = true
        break
      }
      if (blocked) continue
      const candidate = accept({ ...edit, bend })
      if (candidate && (!best || candidate.preview.edge!.length < best.preview.edge!.length)) best = candidate
    }
    if (best) return best
  }
}

// A small flood from the destination guides the search around long barriers.
// This map is advisory only. An actual move always tests the real geometry.
const width = 128, height = 38, step = 500
const grid = (p: Point) => Math.round(p.x / step) + 64 + (Math.round(p.y / step) + 19) * width
const fields = new WeakMap<Revision, Uint8Array>()
function guidance(rev: Revision, a: Point, b: Point) {
  let blocked = fields.get(rev)
  if (!blocked) {
    blocked = new Uint8Array(width * height)
    const cells = railIndex(rev.plan)
    for (let i = 0; i < blocked.length; i++) {
      const p = point(((i % width) - 64) * step, (Math.floor(i / width) - 19) * step)
      if (obstruction(p.x, p.y, rev.plan.expanded, rev.plan.terrace) || industryIds.some(id => rev.state[id] && onPlot(p, rev.state[id]!, id))) blocked[i] = 1
      else if (cells.get(cell(p))?.some(e => nearSamples(e, p).some(q => dist2(p, q) < 1120 ** 2))) blocked[i] = 2
    }
    fields.set(rev, blocked)
  }
  const distance = new Uint16Array(blocked.length), queue = new Uint16Array(blocked.length)
  queue[0] = grid(b)
  distance[queue[0]!] = 1
  let head = 0, tail = 1
  const dirs = [1, -1, width, -width]
  while (head < tail) {
    const i = queue[head++]!
    for (const dir of dirs) {
      const j = i + dir
      if (distance[j] || blocked[j] === 1) continue
      if (blocked[j] === 2) {
        const p = point(((j % width) - 64) * step, (Math.floor(j / width) - 19) * step)
        if (dist2(p, a) > 3700 ** 2 && dist2(p, b) > 3700 ** 2) continue
      }
      distance[j] = distance[i]! + step
      queue[tail++] = j
    }
  }
  return (p: Point) => {
    const direct = mmLength(p, b), cost = distance[grid(p)] || 0
    return direct + Math.max(0, cost - Math.abs(p.x - b.x) - Math.abs(p.y - b.y))
  }
}

// Fifteen-degree headings. Integers replace platform-dependent trig in
// both the steering lattice and its scoring. A tight step has radius
// 2350 mm, a broad one 4700 mm. Finish on the exact surveyed tangent.
const sine = [0, 258819, 500000, 707107, 866025, 965926, 1000000]
function sin(i: number) {
  const angle = (i + 24) % 24, quarter = angle % 12
  return (angle >= 12 ? -1 : 1) * sine[Math.min(quarter, 12 - quarter)]!
}
function offset(p: Point, d: Point, forward: number, left = 0) {
  return point(p.x + Math.round((d.x * forward - d.y * left) / 10000),
    p.y + Math.round((d.y * forward + d.x * left) / 10000))
}

function heading(plan: Plan, p: Anchor) {
  const edges = incident(plan, p.id)
  if (!edges.length) return
  const d = unit(point(p.dx, p.dy), 10000)
  if (edges.length > 1) return { dir: d, either: true }
  const edge = edges[0]!, samples = edge.samples
  const into = sub(edge.a === p.id ? samples[1]! : samples.at(-2)!, p)
  return { dir: dot(into, d) > 0 ? point(-d.x, -d.y) : d, either: false }
}

type Node = Point & {
  h: number; turn: number; cost: number; score: number
  prev?: Node; out?: Point; into?: Point
}

function controls(node: Node, u: Point, v: Point, reverse: boolean) {
  const result = [v, u]
  while (node.prev) {
    result.push(point(node.x, node.y), node.into!, node.out!)
    node = node.prev
  }
  return reverse ? result : result.reverse()
}

function finish(node: Node, b: Point, dir: Point, arrival: Point, arm: number, clear: Clear) {
  const count = Math.max(4, Math.ceil(mmLength(node, b) / 350))
  const u = offset(node, dir, arm), v = offset(b, arrival, -arm)
  let prior: Point | undefined, prev: Point = node
  for (let i = 1; i <= count; i++) {
    const q = cubicPoint(node, u, v, b, i, count)
    if (!clear(q) || (prior && tooTight(prior, prev, q, 1760))) return
    prior = prev
    prev = q
  }
  if (smoothCubic(node, u, v, b)) return { u, v }
  // A turn can tighten just inside a join, beyond the last full wheelbase.
  // Try one slightly longer handle on each end before growing another
  // lattice step. The final quote tests every sample of the adjusted fit.
  const longer = arm + Math.min(100, Math.ceil(arm / 32))
  const inbound = offset(b, arrival, -longer)
  if (smoothCubic(node, u, inbound, b)) return { u, v: inbound }
  const outbound = offset(node, dir, longer)
  if (smoothCubic(node, outbound, v, b)) return { u: outbound, v }
}

function multi(rev: Revision, edit: Build, plan: Plan, start: Anchor, end: Anchor, clear: Clear, accept: Accept) {
  // Depart from the constrained end, especially at a dead-end berth.
  const left = heading(plan, start), right = heading(plan, end)
  const reverse = !!right && (!left || (left.either && !right.either))
  const a = reverse ? end : start, b = reverse ? start : end
  const first = reverse ? right : left, last = reverse ? left : right
  const initial = first?.dir ?? point(10000, 0)
  const directions = Array.from({ length: 24 }, (_, i) => {
    const x = sin(i + 6), y = sin(i)
    return point(Math.round((initial.x * x - initial.y * y) / 1000000),
      Math.round((initial.y * x + initial.x * y) / 1000000))
  })
  const guide = guidance(rev, a, b)
  const limit = Math.min(plan.expanded ? 36000 : 28000, Math.floor((rev.state.cash * 1000 + 499) / freight.trackPerM))
  const open: Node[] = [], seen = new Map<number, number>()
  const push = (node: Node) => {
    // Binary insertion keeps stable priority for equal integer scores.
    let lo = 0, hi = open.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (open[mid]!.score <= node.score) hi = mid
      else lo = mid + 1
    }
    open.splice(lo, 0, node)
  }
  const bearings = first ? first.either ? [0, 12] : [0] :
    directions.map((_, h) => h).sort((i, j) => dot(sub(b, a), sub(directions[j]!, directions[i]!)))
  for (const h of bearings) {
    push({ x: a.x, y: a.y, h, turn: 0, cost: 0, score: 0 })
  }
  const moves = [0, 1, -1, 2, -2]
  let finalists = 0
  // Joining two rails removes the free exit heading. Budget extra
  // search only on those snaps, where a near miss cannot be straightened.
  const visits = last ? 512 : 320
  for (let visited = 0; open.length && visited < visits; visited++) {
    const node = open.pop()!, dir = directions[node.h]!
    const key = grid(node) * 24 + node.h
    if ((seen.get(key) ?? Infinity) <= node.cost) continue
    // Test the exact samples of a steering step before growing its
    // descendants. Otherwise one missed river corner poisons a whole
    // subtree of apparently clear finishes.
    if (node.prev) {
      let clearStep = true
      for (let i = 1; i < 13; i++) {
        if (!clear(cubicPoint(node.prev, node.out!, node.into!, node, i, 13))) { clearStep = false; break }
      }
      if (!clearStep) continue
    }
    seen.set(key, node.cost)
    const delta = sub(b, node), length = mmLength(node, b)
    if (length + node.cost > limit + 3000) continue
    const arrival = last ? last.either && dot(last.dir, delta) > 0 ? last.dir :
      point(-last.dir.x, -last.dir.y) : unit(delta, 10000)
    // A cubic finish avoids snapping a lattice point or direction onto
    // the destination. Cheap intermediate samples reject most bad shots.
    const forward = dot(dir, delta)
    if (length >= 500 && forward > 0 && dot(arrival, delta) > 0) {
      let end = finish(node, b, dir, arrival, Math.round(length * 36 / 100), clear)
      if (!end && !last) {
        // With a free endpoint, reflect the initial tangent in the chord
        // to finish on a circular arc instead of straightening too soon.
        const cosine = Math.round(forward / length)
        const exit = sub(offset(point(0, 0), arrival, 2 * cosine), dir)
        const arm = Math.round(length * 20000 / (3 * (10000 + cosine)))
        end = finish(node, b, dir, exit, arm, clear)
      }
      if (end) {
        const result = accept({ ...edit, controls: controls(node, end.u, end.v, reverse) })
        if (result) return result
        if (++finalists >= 14) break
      }
    }
    for (const turn of moves) {
      const h = (node.h + turn + 24) % 24
      const size = Math.abs(turn)
      const p = offset(node, dir, size === 2 ? 1175 : size ? 1216 : 1230, Math.sign(turn) * (size === 2 ? 315 : 160))
      const cost = node.cost + 1230 + size * 40 + (node.turn !== turn ? 75 : 0)
      if ((seen.get(grid(p) * 24 + h) ?? Infinity) <= cost || !clear(p)) continue
      const out = offset(node, dir, size === 2 ? 413 : 410)
      const into = offset(p, directions[h]!, size === 2 ? -413 : -410)
      if (!clear(cubicPoint(node, out, into, p, 2, 4)) || !clear(cubicPoint(node, out, into, p, 1, 4)) ||
          !clear(cubicPoint(node, out, into, p, 3, 4))) continue
      const score = cost + Math.round(guide(p) * 8 / 5)
      push({ ...p, cost, score, h, turn, prev: node, out, into })
    }
  }
}

export function drawTrack(rev: Revision, from: Target, to: Target, auto = true): Drawing {
  const edit: Build = { kind: 'build', from: canonical(from), to: canonical(to), bend: 0 }
  function preview(cmd: Build): Drawing {
    const q = previewTrack(rev, cmd)
    // A new rail must not invalidate an otherwise dispatchable service.
    if (auto && q.ok && q.issue && rev.service && !rev.issue) {
      return { edit: cmd, preview: { ok: false, reason: q.issue, edge: q.edge } }
    }
    return { edit: cmd, preview: q }
  }
  const direct = preview(edit)
  if (!auto || direct.preview.ok) return direct
  const ends = routingEnds(rev.plan, edit.from, edit.to)
  if (!ends) return direct
  const { plan, a, b } = ends
  const clear = clearance(rev, plan, a, b)
  if (!clear(a) || !clear(b) || trackPrice(mmLength(a, b)) > rev.state.cash) return direct
  const accept = (cmd: Build) => {
    const result = preview(cmd)
    return result.preview.ok ? result : undefined
  }
  const found = single(edit, a, b, clear, accept, direct.preview.edge?.base) ??
    multi(rev, edit, plan, a, b, clear, accept)
  if (found) return found
  // At the bridge throat the return would have to approach through
  // the river. The straight chord's first obstacle is misleading here.
  const landing = from === 'quay' ? to : to === 'quay' ? from : undefined
  if (landing === 'head' || (typeof landing === 'object' && 'edge' in landing && landing.edge === 'upper')) {
    return { edit, preview: { ...direct.preview, reason: 'Try East curve farther toward Pine Ridge.' } }
  }
  return direct
}
