import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { anchor, circuits, gap, incident, propose, section, startingPlan, type Edit, type Plan } from '../src/sim/network.ts'
import { dist2, dot, sub } from '../src/sim/geometry.ts'
import { fingerprint } from '../src/sim/seed.ts'
import { hashRun, depart } from '../src/sim/motion.ts'

function apply(plan: Plan, edit: Edit) {
  const result = propose(plan, edit)
  if (!result.ok) throw new Error(result.reason)
  return result.plan
}

describe('D03 / D11 / D46 • assisted construction', () => {
  const initial = startingPlan()
  const complete = apply(initial, gap)

  it('snaps in either direction and preserves the station tangent', () => {
    const reverse = apply(initial, { ...gap, from: gap.to, to: gap.from })
    expect(circuits(complete)[0]!.samples).toEqual(circuits(reverse)[0]!.samples)
    expect(circuits(initial)).toEqual([])
  })

  it('blocks invalid connections, tight bends, water and the table edge', () => {
    for (const edit of [
      { ...gap, from: 'lost' }, { ...gap, to: 'west' }, { ...gap, bend: NaN }, { ...gap, bend: 3000 },
      { ...gap, to: { x: Infinity, y: 0 } }, { ...gap, to: { x: 14800, y: -5400 } },
      { ...gap, to: { x: 4000, y: 500 } }, { ...gap, from: 'wood', to: 'grove' },
      { ...gap, from: { edge: 'ridge', index: 1 }, to: { x: 14430, y: 2310 } },
    ]) {
      expect(propose(initial, edit)).toMatchObject({ ok: false, reason: expect.any(String) })
    }
    expect(propose(complete, gap).ok).toBe(false)
    expect(propose(complete, { kind: 'remove', id: 'depot' }).ok).toBe(false)
  })

  it('allows rebuilding every editable starter section', () => {
    for (const e of complete.edges.filter(e => !e.fixed)) {
      const open = apply(complete, { kind: 'remove', id: e.id })
      expect(circuits(open)).toHaveLength(0)
      const restored = apply(open, { kind: 'build', from: e.a, to: e.b, bend: 100 })
      expect(circuits(restored)).toHaveLength(1)
    }
  })

  it('can split a rail and run over either through route', () => {
    const from = { edge: 's1', index: 32 }
    const before = fingerprint(complete)
    expect(propose(complete, { ...gap, from, to: 'missing' }).ok).toBe(false)
    expect(fingerprint(complete)).toBe(before)
    const branch = apply(complete, { ...gap, from, to: 'bend', bend: -1800 })
    expect(circuits(branch)).toHaveLength(2)
    expect(branch.anchors.filter(a => incident(branch, a.id).length === 3)).toHaveLength(2)
    expect(circuits(branch)[0]!.samples).toEqual(circuits(complete)[0]!.samples)
    expect(complete.edges.at(-1)!.b).toBe('east')
    expect(depart(branch, 1830, 1).route.edges).toContain(branch.edges.at(-1)!.id)
  })

  it('distinguishes mirrored layouts of the same length in replay hashes', () => {
    const mirror = (bend: number) => depart(apply(initial, { ...gap, bend }), 1830)
    expect(mirror(-600).route.length).toBe(mirror(600).route.length)
    expect(hashRun(mirror(-600))).not.toBe(hashRun(mirror(600)))
  })

  it('retains both halves of a split curve when previewing their default shape', () => {
    const curved = apply(initial, { ...gap, bend: 700 })
    const plan = apply(curved, { ...gap, from: { edge: 's1', index: 32 }, to: 'bend', bend: 1400 })
    expect(circuits(plan)).toHaveLength(2)
    const halves = plan.edges.filter(e => e.base)
    expect(halves).toHaveLength(2)
    for (const edge of halves) {
      const adjusted = apply(plan, { kind: 'reshape', id: edge.id, bend: 0 })
      expect(fingerprint(section(adjusted, edge.id).samples)).toBe(fingerprint(edge.samples))
    }
  })

  it('rounds before preview and keeps both ends and every support chord continuous', () => {
    fc.assert(fc.property(fc.integer({ min: -5000, max: 5000 }), fc.boolean(), (bend, backwards) => {
      const edit = { ...gap, bend, ...(backwards && { from: gap.to, to: gap.from }) }
      const result = propose(initial, edit)
      if (!result.ok) {
        expect(result.reason).toBeTruthy()
        return
      }
      const e = section(result.plan, result.edge.id)
      expect(e.bend % 100 === 0).toBe(true)
      const path = circuits(result.plan)[0]!
      expect(dist2(path.samples[0]!, path.samples.at(-1)!)).toBe(0)
      expect(dist2(e.samples[0]!, anchor(result.plan, e.a))).toBe(0)
      expect(dist2(e.samples.at(-1)!, anchor(result.plan, e.b))).toBe(0)
      const samples = path.samples
      for (let i = 1; i < samples.length - 1; i++) {
        const a = samples[i - 1]!, b = samples[i]!, c = samples[i + 1]!
        if (b.d <= a.d || dot(sub(b, a), sub(c, b)) <= 0) throw new Error('Discontinuous curve')
      }
    }), { seed: 1830, numRuns: 100 })
  })
})
