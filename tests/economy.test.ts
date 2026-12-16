import { describe, it, expect } from 'vitest'
import { cost, storeLot, take, totals, settle, stationPoint, type Lot, type Ledger, type Delivery } from '../src/sim/ledger.ts'
import { baseline, improved, replay } from '../src/sim/replay.ts'
import { gap } from '../src/sim/network.ts'
import { TimberSession as Session, Endurance } from './timber.ts'
import { freight } from '../src/content/freight.ts'

const logs = (n: number): Lot => ({ first: 1, count: n, origin: stationPoint('alder'), stage: 'logs', paid: [] })
const book = (): Ledger => ({ day: 1, entries: [], settled: {} })

describe('D18, D20, D22, D45 • freight ledger', () => {
  it('reproduces the worked example, using only the numeric factor in the accounting fixture', () => {
    const ledger = book()
    const example: Delivery = {
      id: 'example', engine: 'chestnut', lot: logs(1), to: 'mill', kind: 'freight', tick: 2,
      base: 500, distance: 150, demand: 100, completion: 0, amount: 750, factor: 2 * 3 * 4 * 2,
    }
    cost(ledger, 1, 100, 'chestnut')
    cost(ledger, 1, 100, 'chestnut')
    ledger.entries.push(example)
    expect(totals(ledger.entries)).toMatchObject({ net: 650, valuation: '31200' })
    cost(ledger, 20, 40, 'kestrel')
    cost(ledger, 880, 19)
    cost(ledger, 880, 19)
    expect(totals(ledger.entries)).toMatchObject({ net: 591, valuation: '31141', upkeep: 19 })
  })
  it('keeps lineage after splitting, merging, processing and replaying partial settlements', () => {
    const ledger = book(), batch = [logs(6)]
    const first = take(batch, 2)
    expect(settle(ledger, 1, 'chestnut', first, 'pine', 'meadow')).toBeUndefined()
    const paid = settle(ledger, 2, 'chestnut', first, 'mill', 'meadow')!
    expect(paid.lot.count).toBe(2)
    expect(settle(ledger, 3, 'kestrel', first, 'mill', 'hollow')).toBeUndefined()
    expect(settle(ledger, 4, 'chestnut', logs(1), 'mill', 'hollow')).toBeUndefined()
    const from = { x: 8000, y: -7350 }
    const planks: Lot[] = [{ ...first, processedAt: from, stage: 'lumber' }]
    const split = take(planks)
    const merged: Lot[] = [structuredClone(split)]
    storeLot(merged, planks[0]!)
    expect(merged).toEqual([{ ...first, processedAt: from, stage: 'lumber' }])
    expect(settle(ledger, 4, 'kestrel', { ...split, paid: ['wrong receipt'] }, 'pine', 'orchard')).toBeUndefined()
    expect(settle(ledger, 4, 'kestrel', { ...split, first: 3 }, 'pine', 'orchard')).toBeUndefined()
    const final = settle(ledger, 5, 'kestrel', split, 'pine', 'orchard')!
    expect(final.lot.paid).toEqual([paid.id, final.id])
    expect(final.lot.processedAt).toEqual(from)
    expect(final.completion).toBeGreaterThan(0)
    expect(settle(ledger, 6, 'chestnut', merged[0]!, 'pine', 'meadow')).toBeUndefined()
    expect(ledger.entries).toHaveLength(2)
    expect(totals(ledger.entries).units).toEqual({ logs: 2, lumber: 1, millwork: 0, passengers: 0 })
  })
  it('proves the measured bottleneck and upgrade on identical land, track, weather and rates', () => {
    const a = replay(1830, baseline), b = replay(1830, improved)
    expect(a).toMatchObject({ ticks: 880, net: 382, units: { logs: 4, lumber: 2 }, valuation: '1261' })
    expect(b).toMatchObject({ ticks: a.ticks, net: 631, units: { logs: 4, lumber: 4 }, valuation: '2302' })
    expect(a.observation).toContain('left 6 logs waiting')
    expect(b.observation).toMatch(/Two open wagons carried 4 bundles.*received 4 bundles of lumber/)
    expect(b.cash - a.cash + freight.wagonPrice).toBe(249)
    expect(replay(1830, improved)).toEqual(b)
    expect(replay(1830, [...baseline, { kind: 'order', engine: 'chestnut', stops: ['pine', 'mill', 'alder'] }]).net)
      .toBeLessThan(a.net)
  })
  it('earns back Kestrel on the opposite approach to Hollow Hill despite tunnel waits', () => {
    function threeDays(paired: boolean) {
      const game = new Session(1830)
      expect(game.commit(gap)).toBeUndefined()
      expect(game.commit({ kind: 'mill', site: 'hollow' })).toBeUndefined()
      if (paired) expect(game.commit({ kind: 'engine', buy: true })).toBeUndefined()
      let net = 0, bundles = 0
      for (let day = 1; day <= 3; day++) {
        expect(game.dispatch()).toBe(true)
        while (!game.completed) game.advance(250)
        net += game.paper!.net
        bundles += game.paper!.units.lumber
        if (paired) expect(game.paper!.observation).toContain('Hollow Hill tunnel')
        if (day < 3) game.accept()
      }
      return { net, bundles, cash: game.state.cash }
    }
    const solo = threeDays(false), paired = threeDays(true)
    expect(solo).toMatchObject({ net: 463, bundles: 4 })
    expect(paired).toMatchObject({ net: 1405, bundles: 12 })
    expect(paired.cash - solo.cash).toBe(paired.net - solo.net - freight.enginePrice)
    expect(paired.cash).toBeGreaterThan(solo.cash)
  })
  it('measures the shorter mill run separately from the lumber carried overnight', () => {
    const game = new Session()
    for (const cmd of baseline) game.commit(cmd)
    for (const day of [1, 2]) {
      if (day === 2) expect(game.commit({ kind: 'mill', site: 'orchard' })).toBeUndefined()
      expect(game.dispatch()).toBe(true)
      while (!game.completed) game.advance(250)
      game.accept()
    }
    expect(game.paper!.units).toEqual({ logs: 2, lumber: 4, millwork: 0, passengers: 0 })
    expect(game.paper!.observation).toMatch(/shortened .* by 3.4 m.*brought 2 logs to Orchard Bank/)
  })
  it('charges empty mileage, settles each stage once, and balances all entries at sunset', () => {
    const game = new Endurance()
    for (const cmd of improved) game.commit(cmd)
    const ids = new Set<string>()
    for (let i = 0; i < 8; ++i) {
      expect(game.dispatch()).toBe(true)
      while (!game.completed) game.advance(250)
      const paper = game.paper!
      expect(paper.entries.filter(e => e.kind === 'upkeep')).toHaveLength(1)
      expect(paper.openingCash + paper.revenue - paper.running - paper.upkeep).toBe(paper.closingCash)
      expect(BigInt(paper.openingValue) + BigInt(paper.valuation)).toBe(BigInt(paper.closingValue))
      for (const entry of paper.entries) {
        if (ids.has(entry.id)) throw new Error('Duplicate event ' + entry.id)
        ids.add(entry.id)
      }
      game.accept()
    }
    expect(game.state.felled).toBeGreaterThan(8)
    expect(game.state.delivered).toBeGreaterThan(8)
    expect(game.state.demand).toBeGreaterThan(10)
  })
})
