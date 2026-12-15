import { describe, it, expect } from 'vitest'
import { circuits, gap, propose, startingPlan, type Circuit } from '../src/sim/network.ts'
import { pose } from '../src/sim/motion.ts'

// Project adjacent body envelopes onto both vehicles' longitudinal and
// transverse axes. Hitches are the only pieces intended to meet.
function clearance(path: Circuit) {
  let min = Infinity, longest = 0
  for (let d = 0; d < path.length; d += 20) {
    let front = pose(path, d, 0)
    for (let i = 1; i <= 2; ++i) {
      const rear = pose(path, d, i)
      let margin = -Infinity
      for (const h of [front.yaw, rear.yaw, front.yaw + Math.PI / 2, rear.yaw + Math.PI / 2]) {
        const projected = (front.x - rear.x) * Math.cos(h) + (front.y - rear.y) * Math.sin(h)
        const extent = (angle: number, length: number) =>
          Math.abs(Math.cos(h - angle)) * length + Math.abs(Math.sin(h - angle)) * .51
        margin = Math.max(margin, Math.abs(projected) - extent(front.yaw, i === 1 ? 1.01 : .86) - extent(rear.yaw, .86))
      }
      min = Math.min(min, margin)
      const back = i === 1 ? 1.1 : .94
      const link = Math.hypot(front.x - Math.cos(front.yaw) * back - rear.x - Math.cos(rear.yaw) * .94,
        front.y - Math.sin(front.yaw) * back - rear.y - Math.sin(rear.yaw) * .94)
      longest = Math.max(longest, link)
      front = rear
    }
  }
  return { min, longest }
}

describe('Articulated train body clearance', () => {
  it('preserves clearance on each direction of bend and both junction routes', () => {
    for (const bend of [-1400, -1000, -400, 0, 400, 1000, 1400]) {
      const first = propose(startingPlan(), { ...gap, bend })
      if (!first.ok) throw new Error(first.reason)
      const second = propose(first.plan, { ...gap, bend: bend < 0 ? 1400 : -1400 })
      if (!second.ok) throw new Error(second.reason)
      const routes = circuits(second.plan)
      expect(routes).toHaveLength(2)
      for (const path of routes) {
        const { min, longest } = clearance(path)
        expect(min).toBeGreaterThan(.04)
        expect(longest).toBeLessThan(.6)
      }
    }
  })
})
