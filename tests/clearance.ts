import assert from 'node:assert/strict'
import { freight } from '../src/content/freight.ts'
import { type Run, type Train } from '../src/sim/day.ts'
import { type Road } from '../src/sim/traffic.ts'
import { pose } from '../src/sim/motion.ts'
import dimensions from '../art/rolling-stock.json' with { type: 'json' }

// Physical body envelopes, independent of the block checks in the scheduler.
export function bodies(road: Road, t: Train, rebuilt = false) {
  // A rebuild keeps Chestnut's operating ID but changes both its length
  // and its width. Use the physical model, including the trailing van.
  const engine = t.id === 'chestnut' && rebuilt ? dimensions.monarch : dimensions[t.id]
  return Array.from({ length: 1 + t.wagons + Number(freight.engines[t.id].guard) }, (_, i) => {
    const part = !i ? engine : i > t.wagons ? dimensions.van : t.id === 'sovereign' ? dimensions.coach : dimensions.open
    return { ...pose(road, t.distance, i), id: t.id, body: t.id === 'sovereign' ? i ? .90 : 1.10 : i ? .86 : 1.01, width: part.bounds[1]![1]!,
      front: part.front[0]!, rear: -part.rear[0]! }
  })
}
type Body = ReturnType<typeof bodies>[number]
export function separation(a: Body, b: Body) {
  if (Math.abs(a.x - b.x) > 3 || Math.abs(a.y - b.y) > 3) return 1
  // Couplers connect adjacent vehicles. Between independent trains use
  // the complete asymmetric envelope, including the 1.40 m express nose.
  const coupled = a.id === b.id
  let margin = -Infinity
  for (const h of [a.yaw, b.yaw, a.yaw + Math.PI / 2, b.yaw + Math.PI / 2]) {
    const delta = (a.x - b.x) * Math.cos(h) + (a.y - b.y) * Math.sin(h)
    const extent = (v: Body, sign: number) => {
      const axis = sign * Math.cos(h - v.yaw)
      return Math.abs(axis) * (coupled ? v.body : axis > 0 ? v.front : v.rear) + Math.abs(Math.sin(h - v.yaw)) * v.width
    }
    margin = Math.max(margin, delta - extent(a, -1) - extent(b, 1), -delta - extent(a, 1) - extent(b, -1))
  }
  return margin
}

// Share the independent envelope and reservation checks between the
// edited campaign and the longer, uninterrupted Sandbox timetable.
export class Clearance {
  private royalBuffer = Infinity
  private buffers = Infinity
  private bodywork = Infinity

  check({ state, service }: Run) {
    const held = new Set<string>()
    for (const t of state.trains) if (t.block) {
      for (const key of service.roads[t.id].blocks[t.block].resources) {
        assert.ok(!held.has(key), 'Two engines own ' + key)
        held.add(key)
      }
    }
    const stock = state.trains.flatMap(t => bodies(service.roads[t.id], t, state.company.rebuilt))
    for (let i = 0; i < stock.length; i++) for (let j = 0; j < i; j++) {
      const d = separation(stock[i]!, stock[j]!)
      assert.ok(d > 0, 'Overlap between vehicles ' + i + ' and ' + j)
      if (stock[i]!.id === stock[j]!.id) this.bodywork = Math.min(this.bodywork, d)
      else {
        this.buffers = Math.min(this.buffers, d)
        if (stock[i]!.id === 'sovereign' || stock[j]!.id === 'sovereign') this.royalBuffer = Math.min(this.royalBuffer, d)
      }
    }
  }

  get millimetres() {
    return {
      minExpressClearanceMm: Math.floor(this.royalBuffer * 1000),
      minBodyClearanceMm: Math.floor(this.bodywork * 1000),
      minOpposingClearanceMm: Math.floor(this.buffers * 1000),
    }
  }
}
