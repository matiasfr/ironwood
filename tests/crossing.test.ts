import { it, expect } from 'vitest'
import { View } from '../src/render/camera.ts'
import { marker, nearestEdges } from '../src/input/editor.ts'
import { buildGrade } from './visual/crossing.ts'
import { pose } from '../src/sim/motion.ts'
import { railHeight, rasterize, resolution, span } from '../src/render/track.ts'
import { startingPlan, gap, propose } from '../src/sim/network.ts'

const proposed = propose(startingPlan(), { ...gap, bend: 1000 })
if (!proposed.ok) throw new Error(proposed.reason)
const grade = buildGrade(proposed.plan)
const [ramp, deck] = grade.graded

it('does not lose either rail when crossing the chunk boundary on an incline', () => {
  const rows: Set<number>[] = []
  const steel: Map<number, number>[] = []
  for (const x of [-6, 0]) {
    const elevations = new Set<number>()
    const runningSurface = new Map<number, number>()
    const column = new Map<number, Set<number>>()
    rasterize({ x, y: -6, members: [ramp!] }, (i, j, layer, color) => {
      if (i === (x ? span * resolution - 1 : 0)) {
        if (color === 0x77634e) elevations.add(j)
        if (color === 0x655956 || color === 0xddd2b7) runningSurface.set(j, layer)
      }
      const id = i + j * span * resolution
      if (!column.has(id)) column.set(id, new Set())
      column.get(id)!.add(layer)
    })
    for (const strata of column.values()) {
      if (Math.max(...strata) - Math.min(...strata) > 4) throw new Error('Conflicting roadbed heights')
    }
    expect(elevations.size).toBeGreaterThan(29)
    rows.push(elevations)
    steel.push(runningSurface)
  }
  // A pixel's variation in the ballast is deliberate. Neither side may open a gap.
  expect([...rows[0]!].filter(y => rows[1]!.has(y)).length).toBeGreaterThan(28)
  const aligned = [...steel[0]!].filter(([y, z]) => steel[1]!.get(y) === z)
  expect(aligned.length).toBeGreaterThanOrEqual(4)
  expect(Math.max(...aligned.map(([y]) => y)) - Math.min(...aligned.map(([y]) => y))).toBeGreaterThan(16)
  const via = grade.path.samples.filter(p => Math.abs(p.x) < 1000 && p.z > 0)
  expect(via.length).toBeGreaterThan(10)
  let maxSlope = 0
  for (const p of via) {
    const loco = pose(grade.path, p.d, 0), tail = pose(grade.path, p.d, 2)
    maxSlope = Math.max(maxSlope, Math.abs(loco.grade))
    expect(tail.z).toBe(0)
    expect(loco.z).toBeGreaterThan(0)
    expect(loco.z + railHeight + 1.575).toBeLessThan(2.43)
  }
  expect(maxSlope).toBeGreaterThan(.08)
})

it('picks both levels at their projected overlap and separates them after rotation', () => {
  const v = new View()
  v.resize(1366, 768, 76, 96)
  v.yaw = 0
  v.focus(0, -4)
  const crossing = { ...grade.flat, edges: grade.graded }
  const p = ramp!.samples.find(s => Math.abs(s.x) < 45)!
  const hits = () => nearestEdges(v, crossing, marker(v, p), 6).map(hit => hit.edge.name)
  expect(hits()).toContain(deck!.name)
  expect(hits()).toContain(ramp!.name)
  v.yaw = Math.PI / 2
  v.update()
  expect(hits()).toEqual([ramp!.name])
})
