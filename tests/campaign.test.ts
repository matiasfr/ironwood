import { describe, expect, it } from 'vitest'
import { availableBadge, badgeIds, company, eras, type Badge, type EventId, type Pin } from '../src/content/company.ts'
import { freight } from '../src/content/freight.ts'
import { Session } from '../src/session/session.ts'
import { checkCopies, eligible, scenic, validateStrip } from '../src/sim/badges.ts'
import { eraValue, performanceFor, processTicks, stretch, transferTicks } from '../src/sim/company.ts'
import { gap, quayLinks } from '../src/sim/network.ts'
import { hashRun, baseline, opposing } from '../src/sim/replay.ts'
import { fingerprint } from '../src/sim/seed.ts'
import { campaign, closeDay, compareRoutes } from '../tools/campaign.ts'
import { bodies, separation } from './clearance.ts'

function open(event: EventId = 'fair', pair = false) {
  const s = new Session(1830)
  expect(s.selectEvent(event)).toBe(true)
  for (const cmd of pair ? opposing : baseline) expect(s.commit(cmd)).toBeUndefined()
  return s
}
function next(s: Session, pick?: Badge) {
  closeDay(s, 4)
  expect(s.accept()).toBe(true)
  if (s.phase === 'draft') expect(s.draft(pick)).toBe(true)
  if (s.phase === 'draft') expect(s.draft()).toBe(true)
}
function scenicDay(wagon = true) {
  const s = open()
  next(s, 'scenic')
  expect(s.commit({ kind: 'reshape', id: 's1', bend: company.scenicBend })).toBeUndefined()
  if (wagon) expect(s.commit({ kind: 'wagon', buy: true })).toBeUndefined()
  return s
}
function industrial(fourth: Badge = 'distance') {
  const s = scenicDay()
  next(s, 'master')
  next(s)
  expect(s.readNews()).toBe(true)
  expect(s.selectEvent('steamship')).toBe(true)
  expect(s.draft('full')).toBe(true)
  expect(s.draft(fourth)).toBe(true)
  return s
}
function connect(s: Session, bend = 0) {
  expect(s.commit(quayLinks[0])).toBeUndefined()
  expect(s.commit({ ...quayLinks[1], bend })).toBeUndefined()
}
const bronze = (...ids: Badge[]): Pin[] => ids.map(id => ({ id, rank: 1 }))
function restore(s: Session) {
  return Session.recover(JSON.parse(JSON.stringify(s.snapshot())))
}

describe('Milestone C · working companies', () => {
  it('publishes three fixed hurdles and forces an opening investment choice on every ordinary plot', () => {
    const s = new Session()
    expect(eras.map(e => [e.name, e.year, e.target])).toEqual([['Pioneer', 1830, 7400], ['Industrial', 1870, 75000], ['Golden Age', 1910, 1250000]])
    expect(s.phase).toBe('event')
    expect(s.commit(gap)).toBeTruthy()
    expect(s.dispatch()).toBe(false)
    expect(s.selectEvent('roof')).toBe(false)
    expect(s.selectEvent('canal')).toBe(true)
    expect(s.selectEvent('fair')).toBe(false)
    for (const cmd of baseline) s.commit(cmd)
    expect(s.state.cash).toBe(473)
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(s.commit({ kind: 'wagon', buy: true })).toMatch(/cash/)
    s.undo()
    expect(s.commit({ kind: 'wagon', buy: true })).toBeUndefined()
    expect(s.commit({ kind: 'engine', buy: true })).toMatch(/cash/)
    expect(s.commit({ kind: 'rebuild', buy: true })).toMatch(/1870/)
  })

  it('matches three nine-day companies at 1×, uneven 4× and rewind, including offers, costs and queues', () => {
    const runs = compareRoutes(1830)
    expect(runs.map(r => r.result)).toEqual(['victory', 'victory', 'victory'])
    expect(runs.map(r => r.days.filter(d => d.eraDay === 3).map(d => d.growth))).toEqual([
      ['9086', '280939', '8400201'], ['42118', '1313952', '39457510'], ['42118', '1313952', '994850267'],
    ])
    for (const run of runs) {
      expect(run.days).toHaveLength(9)
      expect(run.days.map(d => d.grant)).toEqual([55, 55, 55, 55, 55, 55, 55, 55, 0])
      expect(new Set(run.days.map(d => d.hash)).size).toBe(9)
      expect(run.days.map(d => d.slots)).toEqual([3, 3, 3, 4, 4, 4, 5, 5, 5])
    }
    expect(runs[0]!.days[5]!.event).toEqual({ id: 'roof', count: 4, reward: 0 })
    expect(runs[1]!.days[5]!.event).toEqual({ id: 'steamship', count: 8, reward: 520 })
    expect(runs[2]!.days[8]!.event).toEqual({ id: 'regatta', count: 8, reward: 850 })
    const replay = campaign(1830, true, 4, true)
    const s = Session.recover(replay.snapshot)
    expect(s.resultHash).toBe(replay.finalHash)
    expect(s.watch).toBe(false)
    expect(s.restart()).toBe(true)
    expect(s.snapshot()).toEqual(new Session().snapshot())
    expect(s.state).toEqual(new Session().state)
    expect(s.lastHash).toBe('')
    expect(s.paper).toBeUndefined()
    expect(s.restart()).toBe(false)
  })

  it('changes the better alignment after a profitable day, without turning prestige into cash', () => {
    function second(bend: number, badge?: Badge) {
      const s = open()
      next(s, badge)
      if (bend) expect(s.commit({ kind: 'reshape', id: 's1', bend })).toBeUndefined()
      s.commit({ kind: 'wagon', buy: true })
      closeDay(s, 1)
      return s.paper!
    }
    const fast = second(0), long = second(1400)
    const plain = second(0, 'scenic'), inland = second(1400, 'scenic')
    expect([fast, long, plain, inland].map(p => p.valuation)).toEqual(['3225', '3222', '3225', '6438'])
    expect(inland.net).toBe(long.net)
    expect(plain.net).toBe(fast.net)
    expect(plain.badgeReport[0]!.reason).toMatch(/inland/)
    expect(inland.badgeReport[0]).toMatchObject({ id: 'scenic', factor: 9, count: 4 })
    expect(inland.event).toBeUndefined()
    const winner = scenicDay(false)
    next(winner)
    next(winner)
    expect(winner.phase).toBe('newspaper')
    expect(winner.records.at(-1)!.event?.reward).toBe(0)
  })

  it('turns the same profitable train and two pins from a rescue into an early win for $7', () => {
    const direct = open(), inland = scenicDay()
    next(direct, 'scenic')
    expect(direct.commit({ kind: 'wagon', buy: true })).toBeUndefined()
    expect(direct.state.cash - inland.state.cash).toBe(7)
    for (const s of [direct, inland]) {
      next(s, 'master')
      expect(s.company.badges).toEqual(bronze('scenic', 'master'))
      next(s)
      expect(s.records.map(d => d.net)).toEqual([382, 876, 618])
      expect(s.records.at(-1)!.event?.reward).toBe(210)
    }
    expect(direct.records.map(d => d.growth)).toEqual(['1261', '4486', '6746'])
    expect(inland.records.map(d => d.growth)).toEqual(['1261', '7699', '42118'])
    expect(direct.phase).toBe('rescue')
    expect(inland.phase).toBe('newspaper')
  })

  it('calls the refitted locomotive by its new name when a wagon cannot be sold', () => {
    const s = industrial()
    expect(s.commit({ kind: 'rebuild', buy: true })).toBeUndefined()
    expect(s.commit({ kind: 'wagon', buy: false })).toBeUndefined()
    expect(s.commit({ kind: 'wagon', buy: false })).toBe('Keep one open wagon on Monarch.')
  })

  it('counts actual sights per shipment, and clears the log leg when it is milled', () => {
    const s = scenicDay()
    closeDay(s, 4)
    const onRoad = s.paper!.deliveries.filter(d => d.lot.sights === 3)
    expect(onRoad.length).toBeGreaterThan(0)
    expect(onRoad.every(d => d.to === 'mill')).toBe(true)
    expect(s.paper!.deliveries.filter(d => d.to === 'pine').every(d => !d.hits && !d.lot.sights)).toBe(true)
    expect([...s.state.logs, ...s.state.lumber].every(l => !l.sights)).toBe(true)
    expect(s.accept()).toBe(true)
    s.draft('master')
    closeDay(s, 4)
    const fresh = s.paper!.deliveries.filter(d => d.to === 'pine')
    expect(fresh.length).toBeGreaterThan(0)
    expect(fresh.every(d => !d.hits && !d.lot.sights)).toBe(true)
  })

  it('gives the fair reward real purchasing power across the era boundary', () => {
    const s = industrial()
    expect(s.state.cash).toBe(2542)
    const combined = freight.enginePrice + company.rebuild.price
    expect(s.state.cash - s.records[2]!.event!.reward).toBeLessThan(combined)
    expect(s.commit({ kind: 'rebuild', buy: true })).toBeUndefined()
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(s.state.cash).toBe(2)
    expect(s.commit({ kind: 'reroll' })).toMatch(/cash/)
    s.undo()
    expect(s.commit({ kind: 'rebuild', buy: false })).toBeUndefined()
    expect(s.state.cash).toBe(2542)
  })

  it('rejects malformed equipment and unknown journal decisions without moving the clock', () => {
    const s = open()
    for (const cmd of [{ kind: 'reorder' }, { kind: 'wagon', buy: 1 }, { kind: 'engine' },
      { kind: 'hire', item: 'blades' }, { kind: 'order', engine: 'chestnut', stops: 'mill' }]) {
      const snapshot = s.snapshot()
      snapshot.edits.push(cmd as never)
      expect(() => Session.recover(snapshot)).toThrow(/Invalid departure decision/)
    }
    expect(s.state.day).toBe(1)
    expect(s.state.cash).toBe(473)
  })

  it('restores the planned speed after changing speed during dispatch and recovering an odd tick', () => {
    const s = open()
    s.setSpeed(2)
    expect(s.dispatch()).toBe(true)
    s.advance(75)
    s.setSpeed(4)
    s.advance(100)
    expect(s.ticks).toBe(11)
    const resumed = restore(s)
    expect(resumed.speed).toBe(4)
    expect(hashRun(resumed.run!)).toBe(hashRun(s.run!))
    resumed.resume()
    while (!resumed.completed) resumed.advance(200)
    expect(resumed.rewind()).toBe(true)
    expect(resumed.speed).toBe(2)
    expect(restore(resumed).speed).toBe(2)
    expect(() => Session.recover({ ...resumed.snapshot(), speed: 8 as never })).toThrow(/Invalid departure/)
  })

  it('restores a departure after a reroll, hire, draft, service edits and a previous receipt', () => {
    const s = scenicDay()
    const old = structuredClone(s.company.offers)
    expect(s.commit({ kind: 'reroll' })).toBeUndefined()
    expect(s.company.offers).not.toEqual(old)
    const item = s.company.offers[0]!
    s.commit({ kind: 'hire', item, buy: true })
    expect(s.commit({ kind: 'reroll' })).toMatch(/Return/)
    s.undo()
    s.redo()
    const previous = s.paper, start = fingerprint([s.state, s.plan, s.records])
    const day = closeDay(s, 4)
    const draft = restore(s)
    expect(draft.phase).toBe('receipt')
    expect(draft.accept()).toBe(true)
    expect(s.rewind()).toBe(true)
    expect(s.paper).toBe(previous)
    expect(fingerprint([s.state, s.plan, s.records])).toBe(start)
    expect(s.watch).toBe(false)
    expect(s.rewind()).toBe(false)
    expect(restore(s).state).toEqual(s.state)
    s.undo()
    expect(s.company.hire).toBeUndefined()
    s.redo()
    expect(closeDay(s, 1)).toEqual(day)
    expect(s.rewind()).toBe(false)
    expect(s.accept()).toBe(true)
    expect(s.accept()).toBe(false)
    expect(s.state).toEqual(draft.state)
    expect(s.records).toEqual(draft.records)
    expect(s.company.hire).toBeUndefined()
    expect(s.company.draft).toHaveLength(3)
    expect(s.draft('history')).toBe(false)
    expect(s.draft()).toBe(true)
    expect(s.draft()).toBe(false)
  })

  it('keeps physical inventory, reservations, odometers and orders intact when the leaf opens', () => {
    const s = scenicDay()
    next(s, 'master')
    expect(s.company.day).toBe(3)
    expect(BigInt(s.state.valuation)).toBeGreaterThan(BigInt(s.era.target))
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    closeDay(s, 4)
    const before = structuredClone(s.state)
    const rails = [...s.plan.edges]
    const roads = s.service
    expect(s.rewind()).toBe(true)
    expect(s.records).toHaveLength(2)
    closeDay(s, 1)
    expect(s.state).toEqual(before)
    expect(s.accept()).toBe(true)
    expect(s.phase).toBe('newspaper')
    expect(s.watch).toBe(true)
    expect(s.service).toBe(roads)
    for (const edge of rails) expect(s.plan.edges).toContain(edge)
    expect(s.routes.some(route => route.edges.includes('wharf'))).toBe(false)
    expect(s.plan.edges.slice(rails.length).map(e => e.id)).toEqual(['wharf'])
    expect(s.state.quayOrders).toBe(8)
    expect(s.state.cash).toBe(before.cash + (s.records[2]!.event?.reward ?? 0) + freight.dailyGrant)
    expect(eraValue(s.state)).toBe(0n)
    for (const key of ['forest', 'logs', 'lumber', 'settled', 'town', 'elapsed', 'processing', 'growth'] as const) {
      expect(s.state[key]).toEqual(before[key])
    }
    expect(s.trains).toEqual(before.trains.map(t => ({ ...t, veteran: true,
      history: { ...t.history, traits: [...t.history.traits, 'veteran'], earnedOn: { ...t.history.earnedOn, veteran: 3 } },
    })))
    expect(s.commit(gap)).toBeTruthy()
    expect(s.dispatch()).toBe(false)
    expect(restore(s).resultHash).toBe(s.resultHash)
    expect(s.readNews()).toBe(true)
    expect(s.readNews()).toBe(false)
    expect(s.selectEvent('fair')).toBe(false)
    expect(s.selectEvent('roof')).toBe(true)
    expect(s.phase).toBe('draft')
  })

  it('names and protects the next buyer while Monarch waits for a fourth board at the mill', () => {
    const s = industrial('express')
    connect(s, -200)
    expect(s.commit({ kind: 'rebuild', buy: true })).toBeUndefined()
    expect(s.choose(1)).toBeUndefined()
    next(s)
    next(s)
    const held = s.revision
    expect(s.trains[0]).toMatchObject({ at: 'mill', next: 'mill', activity: 'supply' })
    expect(s.paper!.aboard).toMatchObject([{ name: 'Monarch', stage: 'lumber', count: 3, next: 'quay' }])
    const lots = new Set(s.trains[0]!.cargo.map(c => c.first))
    expect(s.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill', 'pine'] })).toMatch(/Copper Quay/)
    expect(s.commit({ kind: 'order', engine: 'chestnut', stops: ['mill', 'pine', 'quay'] })).toMatch(/Copper Quay/)
    expect(s.choose(0)).toMatch(/Copper Quay/)
    expect(s.revision).toBe(held)
    expect(s.commit({ kind: 'order', engine: 'chestnut', stops: ['mill', 'quay', 'pine', 'alder'] })).toBeUndefined()
    closeDay(s, 4)
    const carried = s.paper!.deliveries.filter(d => lots.has(d.lot.first))
    expect(carried.map(d => d.to)).toEqual(['quay', 'quay', 'quay'])
    expect(carried.every(d => d.lot.paid.length === 2)).toBe(true)
  })

  it('protects an opposing pair through the east viaduct, and carries new orders to real deliveries', () => {
    const s = industrial()
    connect(s)
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(s.choose(1)).toBeUndefined()
    expect(s.issue).toBeUndefined()
    expect(s.trains[0]!.order).toEqual(['alder', 'mill', 'quay', 'pine'])
    expect(s.trains[1]!.order).toEqual(['alder', 'mill', 'quay'])
    expect(s.commit({ kind: 'order', engine: 'kestrel', stops: ['mill', 'quay'] })).toBeUndefined()
    s.undo()
    const exporters = new Set<string>()
    const destinations = new Set<string>()
    for (let day = 0; day < 3; day++) {
      expect(s.dispatch()).toBe(true)
      while (!s.completed) {
        s.advance(50)
        const [a, b] = s.trains
        if (a!.block) expect(a!.block).not.toBe(b!.block)
        const all = s.trains.flatMap(t => bodies(s.service!.roads[t.id], t))
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
          if (separation(all[i]!, all[j]!) <= 0) throw new Error('Consist overlap at ' + s.ticks)
        }
      }
      for (const d of s.paper!.deliveries) {
        expect(destinations.has(d.id)).toBe(false)
        destinations.add(d.id)
        if (d.to === 'quay') {
          exporters.add(d.engine)
          expect(d.lot.paid).toHaveLength(2)
          expect(d.demand).toBe(freight.goods.lumber.demand + company.quay.premium)
        }
      }
      expect(s.paper!.engines.every(e => e.trips > 0)).toBe(true)
      expect(s.accept()).toBe(true)
      if (day !== 2) while (s.phase === 'draft') expect(s.draft()).toBe(true)
    }
    expect(exporters).toEqual(new Set(['chestnut', 'kestrel']))
    expect(s.records.some(r => r.event?.id === 'steamship' && r.event.count > 0)).toBe(true)
  })
})

describe('The enamel strip and catalogue', () => {
  it('bounds left-to-right copies, rejects cycles, and visibly rewards an adjacent multiplier', () => {
    expect(() => checkCopies([1, 0])).toThrow(/yclic/)
    expect(() => checkCopies([0])).toThrow(/yclic/)
    expect(() => checkCopies([null, 0, 1])).toThrow(/one repeat/)
    expect(() => validateStrip(bronze('master', 'master'), 0)).toThrow()
    expect(() => validateStrip(bronze('full', 'master', 'boiler', 'contract'), 0)).toThrow()
    const a = industrial(), b = industrial()
    expect(b.commit({ kind: 'swap', from: 1, to: 2 })).toBeUndefined()
    expect(eligible(a.state, a.service, 1)).toBe(true)
    expect(b.commit({ kind: 'swap', from: 1, to: 9 })).toBeTruthy()
    closeDay(a, 4)
    closeDay(b, 4)
    expect(a.paper!.net).toBe(b.paper!.net)
    expect(a.paper!.badgeReport[1]!.repeats).toEqual(['scenic'])
    expect(b.paper!.badgeReport[2]!.repeats).toEqual(['full'])
    expect(BigInt(a.paper!.valuation)).toBeGreaterThan(BigInt(b.paper!.valuation))
    for (const d of a.paper!.deliveries) {
      const slots = d.hits?.map(h => h.slot) ?? []
      expect(slots).toEqual([...new Set(slots)].sort())
      expect(slots.length).toBeLessThanOrEqual(4)
    }
    a.accept()
    const previous = [...a.company.badges], offered = a.company.draft.find(id => !previous.some(p => p.id === id))!
    expect(a.draft(offered)).toBe(false)
    expect(a.draft(offered, 4)).toBe(false)
    expect(a.draft(offered, 1)).toBe(true)
    expect(a.company.badges).toEqual([previous[0], ...bronze(offered), previous[2], previous[3]])
    expect(a.draft(offered, 0)).toBe(false)
    expect(a.draft()).toBe(true)
  })

  it('exercises each Pioneer and Industrial effect on actual movement and profitable consignments', () => {
    const reference = open()
    closeDay(reference, 1)
    const seen = new Set<Badge>()
    for (const id of badgeIds.filter(id => availableBadge(id, 1))) {
      // Isolate a particular draft outcome; physics and all costs still run.
      const s = id === 'history' ? industrial() : id === 'scenic' ? scenicDay() : open('fair', id === 'junction')
      s.company.badges = id === 'master' ? bronze('full', id) : bronze(id)
      if (id === 'scenic') expect(scenic(s.service!.roads.chestnut)).toBe(true)
      closeDay(s, 4)
      const report = s.paper!.badgeReport.at(-1)!
      expect(report.count, id).toBeGreaterThan(0)
      if (report.cash) {
        expect(s.paper!.valuation).toBe(reference.paper!.valuation)
        expect(s.paper!.net).toBe(reference.paper!.net + report.cash)
      } else if (report.uses) {
        expect(s.trains[0]!.distance).not.toBe(reference.trains[0]!.distance)
      } else expect(report.factor).toBeGreaterThan(1)
      seen.add(report.id)
    }
    expect(seen.size).toBe(12)
  })

  it('requires a common receiving yard for Grand Junction and its neighbour', () => {
    const s = open('fair', true)
    s.company.badges = bronze('junction', 'master')
    expect(s.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill'] })).toBeUndefined()
    expect(s.commit({ kind: 'order', engine: 'kestrel', stops: ['mill', 'pine'] })).toBeUndefined()
    expect(s.issue).toBeUndefined()
    const lamps = () => s.company.badges.map((_, i) => eligible(s.state, s.service, i))
    expect(lamps()).toEqual([false, false])
    s.undo()
    expect(lamps()).toEqual([true, true])
    s.redo()
    closeDay(s, 1)
    expect(s.paper!.badgeReport.every(b => b.count === 0 && b.reason)).toBe(true)
  })

  it('rotates without altering the draft stream, charges and refunds hires, and supplies both stretch choices', () => {
    const s = open(), c = s.company
    expect(s.commit({ kind: 'hire', item: 'patent', buy: true })).toBeTruthy()
    const old = s.state.cash, before = c.shopRng
    expect(s.commit({ kind: 'reroll' })).toBeUndefined()
    expect(s.state.cash).toBe(old - company.reroll)
    expect(s.company.draftRng).toBe(c.draftRng)
    expect(s.company.shopRng).not.toBe(before)
    s.undo()
    expect(s.company.shopRng).toBe(before)
    const hire = { kind: 'hire', item: 'blades', buy: true } as const
    expect(s.commit(hire)).toBeUndefined()
    expect(processTicks(s.state)).toBe(16)
    expect(s.commit({ ...hire, buy: false })).toBeUndefined()
    expect(s.state.cash).toBe(old)
    expect(processTicks(s.state)).toBe(32)
    for (const [score, level] of [[11099, 0], [11100, 1], [18499, 1], [18500, 2]] as const) {
      s.state.valuation = String(score)
      expect(stretch(s.state)).toBe(level)
    }
    const t = industrial()
    expect(t.company.offers).toHaveLength(4)
    expect(t.company.offers).toContain('patent')
    expect(t.commit({ kind: 'hire', item: 'patent', buy: true })).toBeUndefined()
    expect(performanceFor(t.state, t.trains[0]!).speed).toBeGreaterThan(4400)
    expect(transferTicks(t.state)).toBe(16)
  })
})

describe('One rescue, before any ordinary reward', () => {
  function crisis(wagon: boolean) {
    const s = open('canal')
    next(s)
    if (wagon) s.commit({ kind: 'wagon', buy: true })
    next(s, 'boiler')
    next(s)
    expect(s.phase).toBe('rescue')
    return s
  }

  it('honours the fair exactly once on a failed era, even when the watch replays the rescue', () => {
    const s = open()
    next(s)
    expect(s.commit({ kind: 'wagon', buy: true })).toBeUndefined()
    next(s)
    closeDay(s, 4)
    const closing = s.paper!.closingCash
    expect(s.paper!.event).toEqual({ id: 'fair', count: 4, reward: 210 })
    expect(s.accept()).toBe(true)
    expect(s.phase).toBe('rescue')
    expect(s.state.cash).toBe(closing + 210)
    expect(s.restructure('mortgage')).toBe(true)
    const saved = s.state.cash
    const result = closeDay(s, 4)
    expect(s.paper!.event).toBeUndefined()
    expect(s.rewind()).toBe(true)
    expect(s.state.cash).toBe(saved)
    expect(closeDay(s, 1)).toEqual(result)
    expect(s.accept()).toBe(true)
    expect(s.phase).toBe('newspaper')
    expect(s.records.map(day => day.event?.reward)).toEqual([undefined, undefined, 210, undefined])
    expect(s.state.cash).toBe(saved + s.records.at(-1)!.net + freight.dailyGrant)
    expect(s.watch).toBe(true)
  })

  it('offers a creditor auction only when an empty engine can leave a valid service behind', () => {
    const loaded = open('fair', true)
    for (let i = 0; i < 3; i++) next(loaded)
    expect(loaded.phase).toBe('rescue')
    expect(loaded.trains[1]!.cargo.length).toBeGreaterThan(0)
    expect(loaded.restructure('auction')).toBe(false)
    const empty = new Session(1830)
    expect(empty.selectEvent('fair')).toBe(true)
    expect(empty.commit(gap)).toBeUndefined()
    expect(empty.commit({ kind: 'mill', site: 'hollow' })).toBeUndefined()
    next(empty)
    expect(empty.commit({ kind: 'engine', buy: true })).toBeUndefined()
    next(empty)
    next(empty)
    const saved = empty.state.cash
    expect(empty.trains[1]!.cargo).toEqual([])
    expect(empty.restructure('auction')).toBe(true)
    expect(empty.trains.map(t => t.id)).toEqual(['chestnut'])
    expect(empty.state.cash).toBe(saved)
    expect(empty.canUndo).toBe(false)
    expect(empty.issue).toBeUndefined()
    expect(restore(empty).state).toEqual(empty.state)
    closeDay(empty, 4)
    expect(empty.paper!.engines).toHaveLength(1)
  })

  it('can save Industrial on dispatch seven and open Golden Age without another rescue', () => {
    const result = campaign(52, false, 4, true)
    expect(result.result).toBe('defeat')
    expect(result.days).toHaveLength(10)
    expect(result.days[7]!.era).toBe(2)
    const sixth = result.days[5]!, extra = result.days[6]!
    expect(sixth).toMatchObject({ growth: '65941', grant: 0, event: { id: 'roof', reward: 0 } })
    // Seed 52 crossed 500 m on day six. Iron Distance saves $10 on the
    // rescue and the ten discounts add 198 valuation across the multipliers.
    expect(extra).toMatchObject({ growth: '114676', net: 1112, grant: 55, rescue: true })
    expect(extra.event).toBeUndefined()
    expect(extra.cash).toBe(sixth.cash - company.rescueCost + extra.net)
    expect(campaign(52, false, 1).finalHash).toBe(result.finalHash)
  })

  it('sacrifices one badge, recovers an era, then loses without another rescue', () => {
    const s = crisis(true)
    const cash = s.state.cash
    expect(s.records[2]!.grant).toBe(0)
    expect(s.restructure('auction')).toBe(false)
    expect(s.restructure('boiler')).toBe(true)
    expect(s.restructure('mortgage')).toBe(false)
    expect(s.state.cash).toBe(cash)
    expect(s.company.badges).toEqual([])
    expect(s.company.surrendered).toBe('boiler')
    expect(s.canUndo).toBe(false)
    expect(s.issue).toBeUndefined()
    const day = closeDay(s, 4)
    expect(s.paper!.event).toBeUndefined()
    expect(s.rewind()).toBe(true)
    expect(s.rescueAvailable).toBe(false)
    expect(closeDay(s, 1)).toEqual(day)
    expect(s.accept()).toBe(true)
    expect(s.phase).toBe('newspaper')
    expect(s.records[3]!.grant).toBe(55)
    expect(s.state.cash).toBe(cash + s.records[3]!.net + 55)
    s.readNews()
    s.selectEvent('roof')
    while (s.phase === 'draft') expect(s.draft()).toBe(true)
    for (let i = 0; i < 3; ++i) {
      expect(s.company.badges.map(p => p.id)).not.toContain('boiler')
      closeDay(s, 4)
      expect(s.accept()).toBe(true)
      while (s.company.picks) {
        expect(s.company.draft).not.toContain('boiler')
        s.draft()
      }
    }
    expect(s.phase).toBe('defeat')
    expect(s.sacrifices).toHaveLength(0)
    expect(s.records).toHaveLength(7)
    expect(restore(s).resultHash).toBe(s.resultHash)
  })

  it('ends on a second miss, leaves a serviceable line under mortgage and restarts with no carryover', () => {
    const s = crisis(false)
    const cash = s.state.cash
    expect(s.restructure('mortgage')).toBe(true)
    expect(s.state.cash).toBe(cash - company.rescueCost)
    expect(s.state.trains).toHaveLength(1)
    expect(s.company.draft).toEqual([])
    next(s)
    expect(s.phase).toBe('defeat')
    expect(s.records).toHaveLength(4)
    expect(s.dispatch()).toBe(false)
    expect(s.rewind()).toBe(false)
    expect(s.restart()).toBe(true)
    expect(s.resultHash).toBe(new Session().resultHash)
  })

  it('recovers a changed company in mid-dispatch, including its paid offers and pause', () => {
    const s = industrial()
    s.commit({ kind: 'reroll' })
    connect(s)
    expect(s.choose(1)).toBeUndefined()
    expect(s.dispatch()).toBe(true)
    for (let i = 0; i < 49; ++i) s.advance(250)
    s.pause()
    const resumed = restore(s)
    expect(resumed.phase).toBe('paused')
    expect(hashRun(resumed.run!)).toBe(hashRun(s.run!))
    expect(resumed.records).toEqual(s.records)
    expect(resumed.company).toEqual(s.company)
  })
})
