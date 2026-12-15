import { freight } from '../src/content/freight.ts'
import { type Train } from '../src/sim/day.ts'
import { type Road } from '../src/sim/traffic.ts'
import { pose } from '../src/sim/motion.ts'
import dimensions from '../art/rolling-stock.json' with { type: 'json' }

// Physical body envelopes, independent of the block checks in the scheduler.
export function bodies(road: Road, t: Train) {
  return Array.from({ length: 1 + t.wagons + Number(freight.engines[t.id].guard) }, (_, i) =>
    ({ ...pose(road, t.distance, i), id: t.id, body: i ? .86 : 1.01,
      buffer: i ? dimensions.open.front[0]! : dimensions[t.id].front[0]! }))
}
type Body = ReturnType<typeof bodies>[number]
export function separation(a: Body, b: Body) {
  if (Math.abs(a.x - b.x) > 3 || Math.abs(a.y - b.y) > 3) return 1
  // Couplers connect consecutive vehicles. Between independent trains
  // use the entire bounding box including end fittings, mirrored about
  // the axle centre even where the rear fitting is shorter than the nose.
  const half = a.id === b.id ? 'body' : 'buffer'
  let margin = -Infinity
  for (const h of [a.yaw, b.yaw, a.yaw + Math.PI / 2, b.yaw + Math.PI / 2]) {
    const delta = (a.x - b.x) * Math.cos(h) + (a.y - b.y) * Math.sin(h)
    const extent = (v: Body) => Math.abs(Math.cos(h - v.yaw)) * v[half] + Math.abs(Math.sin(h - v.yaw)) * .51
    margin = Math.max(margin, Math.abs(delta) - extent(a) - extent(b))
  }
  return margin
}
