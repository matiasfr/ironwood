import { describe, expect, it } from 'vitest'
import { quantity } from '../src/sim/ledger.ts'
import { changePlan } from '../src/sim/planning.ts'
import { gap, quayLinks } from '../src/sim/network.ts'
import { Session } from '../src/session/session.ts'
import { lumberBuyer, startDay, tick } from '../src/sim/day.ts'
import { baseline, opposing } from '../src/sim/replay.ts'
import { sample } from '../src/sim/geometry.ts'
import { closeDay } from '../tools/campaign.ts'
import { bodies, separation } from './clearance.ts'
import { atBrookBridge } from './occupied.ts'

const branch = { ...gap, from: { edge: 's1', index: 32 }, to: 'bend', bend: 1800 }

describe('Building under a consist', () => {
  it('quotes Monarch by name when reshaping the East curve under the guard van', () => {
    const s = atBrookBridge()
    expect(s.commit({ kind: 'rebuild', buy: true })).toBeUndefined()
    const before = s.revision, edit = { kind: 'reshape', id: 'upper', bend: 100 } as const
    expect(s.quote(edit)).toMatchObject({ ok: true, affected: ['Monarch returns to Pine Ridge with cargo intact'] })
    expect(s.commit(edit)).toBeUndefined()
    expect(s.trains[1]).toEqual(before.state.trains[1])
    expect(s.trains[0]!.cargo).toEqual(before.state.trains[0]!.cargo)
    expect(s.issue).toBeUndefined()
    s.undo()
    expect(s.revision).toBe(before)
  })

  it('builds both links under the Brook bridge traffic, then returns both trains to independent berths', () => {
    const s = atBrookBridge(), original = s.revision
    const [first, second] = s.trains
    expect(first).toMatchObject({ at: 'pine', activity: 'unloading', wagons: 2 })
    expect(second).toMatchObject({ at: 'pine', next: 'mill', block: 'bridge', activity: 'moving' })
    expect(second!.cargo[0]!.stage).toBe('logs')
    expect(quantity(second!.cargo)).toBe(2)
    const at = sample(s.service!.roads.kestrel, second!.distance)
    expect(at).toMatchObject({ x: 12.37, y: 1.323 })
    const { cash, settled, valuation } = s.state
    for (const link of quayLinks) {
      expect(s.quote(link)).toMatchObject({ ok: true, affected: [] })
      expect(s.commit(link)).toBeUndefined()
      expect(s.trains).toEqual(original.state.trains)
    }
    const before = s.revision
    expect(s.quoteRoute(1)).toMatchObject({ ok: true, affected: [
      'Chestnut returns to Pine Ridge with cargo intact', 'Kestrel returns to Pine Ridge with cargo intact',
    ] })
    expect(s.revision).toBe(before)
    expect(s.choose(1)).toBeUndefined()
    const after = s.revision
    expect(s.state).toMatchObject({ cash: cash - 413, settled, valuation })
    const roads = s.service!.roads
    for (const [i, t] of s.trains.entries()) {
      const old = original.state.trains[i]!
      expect(t).toMatchObject({ cargo: old.cargo, travelled: old.travelled, distance: roads[t.id].stops.pine,
        next: old.next, speed: 0, remainder: 0 })
      expect(t.block).toBeUndefined()
    }
    expect(s.trains[0]).toMatchObject({ activity: 'unloading', since: first!.since })
    for (const a of bodies(roads.chestnut, s.trains[0]!)) for (const b of bodies(roads.kestrel, s.trains[1]!)) {
      expect(separation(a, b)).toBeGreaterThan(0)
    }
    s.undo()
    expect(s.revision).toBe(before)
    s.redo()
    expect(s.revision).toBe(after)
    s.reset()
    expect(s.revision).toBe(original)
    s.undo()
    expect(s.revision).toBe(after)
    const day = closeDay(s, 4)
    expect(s.paper!.engines.every(e => e.trips > 0)).toBe(true)
    expect(s.paper!.deliveries.some(d => d.engine === 'kestrel' && d.lot.first === second!.cargo[0]!.first)).toBe(true)
    expect(s.rewind()).toBe(true)
    expect(s.revision).toBe(after)
    expect(Session.recover(JSON.parse(JSON.stringify(s.snapshot()))).resultHash).toBe(s.resultHash)
    expect(closeDay(s, 1)).toEqual(day)
    s.accept()
    s.draft()
    s.draft()
    const promised = s.revision
    expect(lumberBuyer(s.trains[0]!)).toBe('quay')
    expect(s.choose(0)).toMatch(/lumber promised to Copper Quay/)
    expect(s.commit({ kind: 'remove', id: 's3' })).toMatch(/lumber promised to Copper Quay/)
    expect(s.revision).toBe(promised)
  })

  it('keeps the exact train, wagon poses, reservations and ongoing mill service when a split preserves the running arm', () => {
    const s = new Session()
    s.selectEvent('fair')
    opposing.forEach(c => expect(s.commit(c)).toBeUndefined())
    closeDay(s, 4)
    s.accept()
    s.draft()
    const before = s.revision, road = s.service!.roads.chestnut
    const train = s.trains[0]!
    expect(train).toMatchObject({ block: 'bridge', at: 'mill', activity: 'supply' })
    const positions = bodies(road, train)
    expect(s.quote(branch)).toMatchObject({ ok: true, affected: [] })
    expect(s.commit(branch)).toBeUndefined()
    expect(s.routes).toHaveLength(2)
    expect(s.trains).toEqual(before.state.trains)
    expect(s.path.samples).toEqual(road.samples)
    expect(bodies(s.service!.roads.chestnut, s.trains[0]!)).toEqual(positions)
    expect(s.quoteRoute(1)).toMatchObject({ ok: true, affected: ['Chestnut returns to Sawmill with cargo intact'] })
    s.undo()
    expect(s.revision).toBe(before)
  })

  it('quotes an immediately active new turnout across an occupied stretch, even when the new ID was empty', () => {
    const s = new Session()
    s.selectEvent('fair')
    baseline.forEach(c => expect(s.commit(c)).toBeUndefined())
    const run = startDay(s.state, s.service!)
    while (!run.done && run.state.trains[0]!.distance < 8000) tick(run)
    const rev = { ...s.revision, state: run.state }
    const old = structuredClone(run.state.trains[0]!)
    expect(old).toMatchObject({ block: 'bridge', at: 'alder', next: 'mill' })
    const trial = changePlan(rev, branch)
    if (!trial.ok) throw new Error(trial.reason)
    expect(trial.affected).toEqual(['Chestnut returns to Alderbrook with cargo intact'])
    expect(trial.revision.state.trains[0]).toMatchObject({ distance: 0, activity: 'ready', cargo: old.cargo,
      travelled: old.travelled, speed: 0, remainder: 0 })
    expect(trial.revision.state.trains[0]!.block).toBeUndefined()
    expect(rev.state.trains[0]).toEqual(old)
  })

  it('returns an empty train from a closed wharf to the upstream private road, preserving its next call', () => {
    const s = atBrookBridge()
    for (const link of quayLinks) expect(s.commit(link)).toBeUndefined()
    expect(s.choose(1)).toBeUndefined()
    expect(s.commit({ kind: 'order', engine: 'kestrel', stops: ['alder', 'mill'] })).toBeUndefined()
    closeDay(s, 4)
    s.accept()
    s.draft()
    s.draft()
    const run = startDay(s.state, s.service!), t = run.state.trains[0]!
    while (!run.done && !(t.at === 'quay' && t.activity === 'moving' && !t.cargo.length)) tick(run)
    expect(run.done).toBe(false)
    const trial = changePlan({ ...s.revision, state: run.state }, { kind: 'route', choice: 0 })
    if (!trial.ok) throw new Error(trial.reason)
    expect(trial.affected).toContain('Chestnut returns to Alderbrook with cargo intact')
    expect(trial.revision.state.trains[0]).toMatchObject({ distance: 0, at: 'alder', next: t.next, cargo: [],
      travelled: t.travelled, activity: 'ready' })
    expect(trial.revision.state).toMatchObject({ cash: run.state.cash, settled: run.state.settled, valuation: run.state.valuation })
  })
})
