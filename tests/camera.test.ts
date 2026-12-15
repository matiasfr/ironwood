import { it, expect } from 'vitest'
import { View } from '../src/render/camera.ts'
import { startingPlan } from '../src/sim/network.ts'
import { marker, pick } from '../src/input/editor.ts'

it('uses the same projection for picking, zooming and rendering through a full orbit', () => {
  const view = new View(), plan = startingPlan()
  for (const [w, h] of [[640, 360], [1024, 768], [1920, 1080]] as const) {
    view.resize(w, h, 48, 60)
    for (let i = 0; i < 32; i++) {
      view.yaw = i * Math.PI / 16
      view.update()
      for (const n of plan.anchors) {
        const m = marker(view, n)
        expect(pick(view, plan, m, 22)).toBe(n.id)
      }
      const p = view.project(2.4, -1.3, 0)
      view.magnify(1.5, p.x, p.y)
      const after = view.project(2.4, -1.3, 0)
      expect(after.x).toBeCloseTo(p.x)
      expect(after.y).toBeCloseTo(p.y)
      view.home()
    }
  }
})
