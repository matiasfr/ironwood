import { describe, expect, it } from 'vitest'
import { startingPlan, gap, propose, circuits } from '../src/sim/network.ts'
import { pose, wheels } from '../src/sim/motion.ts'
import { depart, tick, hashRun, type Run } from './visual/trip.ts'

describe('D01 / D07 / D46 • Chestnut, seed 1830', () => {
  it('requires a real connection between the two open ends', () => {
    expect(circuits(startingPlan())).toHaveLength(0)
    expect(() => depart(startingPlan(), 1830)).toThrow(/circuit/)
  })

  it('traverses both stops on the curved railway at every playback speed', () => {
    const built = propose(startingPlan(), { ...gap, bend: 1000 })
    if (!built.ok) throw new Error(built.reason)
    const drive = (speed: number) => {
      const run = depart(built.plan, 1830)
      const hashes: string[] = []
      while (!run.done && run.ticks < 1000) {
        for (let i = 0; i < speed && !run.done; i++) {
          tick(run)
          if (run.ticks % 20 === 0) hashes.push(hashRun(run))
        }
      }
      expect(run.stops).toEqual(['alder', 'pine', 'alder'])
      expect(run.distance).toBe(run.route.length)
      expect(run.ticks).toBeGreaterThanOrEqual(600)
      expect(run.ticks).toBeLessThanOrEqual(900)
      expect(run.done).toBe(true)
      return hashes
    }
    expect(drive(2)).toEqual(drive(1))
    expect(drive(4)).toEqual(drive(1))
  })

  it('keeps each pair of supports on its own part of the path and holds the wheels at rest', () => {
    const built = propose(startingPlan(), gap)
    if (!built.ok) throw new Error(built.reason)
    const run: Run = depart(built.plan, 1830)
    const initial = pose(run.route, 0, 0)
    let wait = 0
    while (!run.done && run.ticks < 1000) {
      const before = run.distance
      tick(run)
      if (before === run.distance) {
        expect(wheels(run.distance)).toBe(wheels(before))
        wait++
      }
      const engine = pose(run.route, run.distance, 0)
      const wagon = pose(run.route, run.distance, 1)
      const spacing = Math.hypot(engine.x - wagon.x, engine.y - wagon.y)
      expect(spacing).toBeGreaterThan(1.9)
      expect(spacing).toBeLessThan(2.4)
    }
    expect(wait).toBeGreaterThan(15)
    expect(pose(run.route, run.distance, 0)).toEqual(initial)
  })
})
