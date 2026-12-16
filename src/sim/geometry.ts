// Rule coordinates, lengths and elevations are integer millimetres. World poses use metres.
export type Point = Readonly<{ x: number; y: number }>
export type Sample = Point & { z: number; d: number }
export type Anchor = Point & { id: string; dx: number; dy: number }
export type Path = { samples: Sample[]; length: number }

export const point = (x: number, y: number) => ({ x, y })
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
export const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x
export const sub = (a: Point, b: Point) => point(a.x - b.x, a.y - b.y)
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
export function quantize(n: number, step = 100) {
  const value = Math.round(n / step) * step
  return value === 0 ? 0 : value // Negative zero is lost in a JSON journal.
}
export function mmLength(a: Point, b: Point) {
  return Math.round(Math.sqrt(dist2(a, b)))
}
export const unit = (a: Point, scale = 1000) => {
  const d = mmLength(a, point(0, 0)) || 1
  return point(Math.round(a.x * scale / d), Math.round(a.y * scale / d))
}

export function pathFrom(points: readonly (Point & { z?: number })[]): Path {
  const samples: Sample[] = []
  let length = 0
  for (const p of points) {
    const last = samples.at(-1)
    const z = p.z ?? 0
    if (last) {
      // Round each chord once. Integer sums fit easily inside Number's exact range.
      const step = Math.round(Math.sqrt(dist2(last, p) + (z - last.z) ** 2))
      if (!step) continue
      length += step
    }
    samples.push({ x: p.x, y: p.y, z, d: length })
  }
  return { samples, length }
}

// Immutable sampled paths are shared across all the previews of a plan.
// Every point within the largest clearance gauge is in this cell or a
// neighbour. Index neighbours at insertion so an empty query allocates nothing.
const nearby = new WeakMap<Sample[], Map<number, Sample[]>>()
const empty: readonly Sample[] = []
export const cell = (p: Point) => Math.floor(p.x / 1250) + Math.floor(p.y / 1250) * 128
export function nearSamples(path: Path, p: Point): readonly Sample[] {
  let index = nearby.get(path.samples)
  if (!index) {
    index = new Map()
    for (const q of path.samples) {
      const k = cell(q)
      for (let y = -128; y <= 128; y += 128) for (let x = -1; x <= 1; x++) {
        const key = k + x + y
        const list = index.get(key)
        if (list) list.push(q)
        else index.set(key, [q])
      }
    }
    nearby.set(path.samples, index)
  }
  return index.get(cell(p)) ?? empty
}

function weight(t: number) {
  const k = 2 * Math.min(t, 1 - t)
  return k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2
}

// After splitting a curve, keep its sampled shape as the new reference.
// Re-fitting the truncated curve from just its ends would move old rails.
export function deflect(base: Path, bend: number): Path {
  if (!bend) return base
  const delta = sub(base.samples.at(-1)!, base.samples[0]!)
  const normal = unit(point(-delta.y, delta.x), bend)
  return pathFrom(base.samples.map((p, i) => {
    const w = weight(i / (base.samples.length - 1))
    return { x: Math.round(p.x + normal.x * w), y: Math.round(p.y + normal.y * w), z: p.z }
  }))
}

// A cubic tangent fit plus four parabolic arcs. The midpoint moves
// along the chord normal without changing either turnout's tangent.
export function fitFrame(a: Anchor, b: Anchor, base?: Path) {
  const delta = sub(b, a)
  const normal = (bend: number) => unit(point(-delta.y, delta.x), bend)
  if (base) {
    const steps = base.samples.length - 1
    return { steps, normal, at: (i: number) => ({ ...base.samples[i]!, w: weight(i / steps) }) }
  }
  const length = mmLength(a, b)
  const arm = (node: Anchor) => {
    const axis = point(node.dx, node.dy)
    const sign = dot(axis, delta) < 0 ? -1 : 1
    // A new free end receives a unit chord tangent when attached.
    return unit(axis.x || axis.y ? axis : unit(delta), Math.round(length * sign * 0.36))
  }
  const u = arm(a), v = arm(b)
  const steps = Math.max(32, Math.ceil(length / 3200) * 32)
  const at = (i: number) => {
    const t = i / steps, s = 1 - t, w = weight(t)
    const component = (key: 'x' | 'y') =>
      a[key] * s ** 3 + 3 * (a[key] + u[key]) * s * s * t +
      3 * (b[key] - v[key]) * s * t * t + b[key] * t ** 3
    return { x: component('x'), y: component('y'), w }
  }
  return { steps, at, normal }
}

export function fit(a: Anchor, b: Anchor, bend: number): Path {
  const frame = fitFrame(a, b), n = frame.normal(bend)
  const points = []
  for (let i = 0; i <= frame.steps; ++i) {
    const p = frame.at(i)
    points.push(point(Math.round(p.x + n.x * p.w), Math.round(p.y + n.y * p.w)))
  }
  return pathFrom(points)
}

// Integer Bernstein coefficients, rounded only at the sampled point.
// At the validated table size even the longest segment fits in 53 bits.
export function cubicPoint(a: Point, u: Point, v: Point, b: Point, i: number, steps: number) {
  const j = steps - i
  const w0 = j * j * j, w1 = 3 * j * j * i, w2 = 3 * j * i * i, w3 = i * i * i
  const den = steps * steps * steps
  return point(Math.round((w0 * a.x + w1 * u.x + w2 * v.x + w3 * b.x) / den),
    Math.round((w0 * a.y + w1 * u.y + w2 * v.y + w3 * b.y) / den))
}

// Prove the radius bound over a whole cubic, including between samples.
// Its derivative is 3D, where D is quadratic with controls a, b, c.
// Project their convex hull onto the midpoint direction to bound |D|
// below. D × D' is also quadratic, with the three controls k0, k1, k2.
// The radius is 3|D|³ / |D × D'|. Subdivide uncertain intervals only.
function clearsRadius(a: Point, b: Point, c: Point, radius: number): boolean {
  const ab = point((a.x + b.x) / 2, (a.y + b.y) / 2)
  const bc = point((b.x + c.x) / 2, (b.y + c.y) / 2)
  const mid = point((ab.x + bc.x) / 2, (ab.y + bc.y) / 2)
  const speed2 = dot(mid, mid)
  if (!speed2) return false
  const k0 = 2 * cross(a, b), k1 = cross(a, c), k2 = 2 * cross(b, c)
  const projection = Math.min(dot(a, mid), dot(b, mid), dot(c, mid))
  const floor = projection * projection / speed2
  const bound = radius * Math.max(Math.abs(k0), Math.abs(k1), Math.abs(k2))
  if (projection > 0 && 9 * floor * floor * floor >= bound * bound) return true
  const bend = radius * (k0 + 2 * k1 + k2) / 4
  if (9 * speed2 * speed2 * speed2 < bend * bend || radius >= 1830 * 4096) return false
  // Reparameterising D on a half interval halves its derivative.
  return clearsRadius(a, ab, mid, radius * 2) && clearsRadius(mid, bc, c, radius * 2)
}

export function smoothCubic(a: Point, u: Point, v: Point, b: Point) {
  return clearsRadius(sub(u, a), sub(v, u), sub(b, v), 1830)
}

// Controls are [out, in, join, out, in, ...]. Both endpoints come from
// the plan. A join has to be tangent in the direction of travel.
export function compound(a: Point, b: Point, controls: readonly Point[]): Path | undefined {
  if (!Array.isArray(controls) || controls.length % 3 !== 2 || controls.length > 95) return
  for (const p of controls) {
    if (!p || !Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y) ||
        Math.abs(p.x) > 40000 || Math.abs(p.y) > 20000) return
  }
  let start = a, total = 0
  const points = [a]
  for (let i = 0; i < controls.length; i += 3) {
    const u = controls[i]!, v = controls[i + 1]!, end = controls[i + 2] ?? b
    if (i) {
      const left = sub(start, controls[i - 2]!), right = sub(u, start)
      if (dot(left, right) <= 0 || Math.abs(cross(left, right)) * 100 > dot(left, right)) return
    }
    const span = mmLength(start, u) + mmLength(u, v) + mmLength(v, end)
    total += span
    if (total > 60000 || mmLength(start, end) < 400 || !smoothCubic(start, u, v, end)) return
    const steps = Math.ceil(span / 100)
    for (let k = 1; k <= steps; k++) points.push(cubicPoint(start, u, v, end, k, steps))
    start = end
  }
  return pathFrom(points)
}

// Circumradius over the wheelbase, using integer chords and twice the area.
export function tooTight(a: Point, b: Point, c: Point, radius = 1830) {
  const u = sub(b, a), v = sub(c, b)
  return dot(u, v) <= 0 || mmLength(a, b) * mmLength(b, c) * mmLength(a, c) < 2 * radius * Math.abs(cross(u, v))
}

// Only the presentation layer interpolates between the fixed, integer samples.
export function sample(path: Path, distance: number, out = { x: 0, y: 0, z: 0 }) {
  const d = ((distance % path.length) + path.length) % path.length
  let lo = 0, hi = path.samples.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (path.samples[mid]!.d > d) hi = mid
    else lo = mid
  }
  const a = path.samples[lo]!, b = path.samples[hi]!
  const t = (d - a.d) / (b.d - a.d)
  out.x = (a.x + (b.x - a.x) * t) / 1000
  out.y = (a.y + (b.y - a.y) * t) / 1000
  out.z = (a.z + (b.z - a.z) * t) / 1000
  return out
}
