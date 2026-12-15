// Rule coordinates, lengths and elevations are integer millimetres. World poses use metres.
export type Point = Readonly<{ x: number; y: number }>
export type Sample = Point & { z: number; d: number }
export type Anchor = Point & { id: string; dx: number; dy: number }
export type Path = { samples: Sample[]; length: number }

export const point = (x: number, y: number) => ({ x, y })
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
export const sub = (a: Point, b: Point) => point(a.x - b.x, a.y - b.y)
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
export const quantize = (n: number, step = 100) => Math.round(n / step) * step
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
export function fit(a: Anchor, b: Anchor, bend: number): Path {
  const delta = sub(b, a)
  const length = mmLength(a, b)
  const normal = unit(point(-delta.y, delta.x), bend)
  const arm = (node: Anchor) => {
    const axis = point(node.dx, node.dy)
    const sign = dot(axis, delta) < 0 ? -1 : 1
    return unit(axis.x || axis.y ? axis : delta, Math.round(length * sign * 0.36))
  }
  const u = arm(a), v = arm(b)
  const steps = Math.max(32, Math.ceil(length / 3200) * 32)
  const points = []
  for (let i = 0; i <= steps; ++i) {
    const t = i / steps, s = 1 - t, w = weight(t)
    const component = (key: 'x' | 'y') => Math.round(
      a[key] * s ** 3 + 3 * (a[key] + u[key]) * s * s * t +
      3 * (b[key] - v[key]) * s * t * t + b[key] * t ** 3 + normal[key] * w)
    points.push(point(component('x'), component('y')))
  }
  return pathFrom(points)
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
