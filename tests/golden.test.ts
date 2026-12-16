import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { badgeIds, events, goldenBadges, slotCount, type Rank } from '../src/content/company.ts'
import { availableWorks, freight, industries, resale, rulesVersion } from '../src/content/freight.ts'
import { activePlaces } from '../src/content/places.ts'
import { emptyProfile, recordProfile } from '../src/persistence/profile.ts'
import { capture, exportJSON, importJSON, restore, seal } from '../src/persistence/schema.ts'
import { Session } from '../src/session/session.ts'
import { applyBadges, eligible, validateStrip } from '../src/sim/badges.ts'
import { boardingTicks, craftTicks, draw, eraValue, eventResult, performanceFor } from '../src/sim/company.ts'
import { capacity } from '../src/sim/day.ts'
import { millPoint, quantity, settle, stationPoint, type Ledger, type Lot, type Delivery } from '../src/sim/ledger.ts'
import { pavilionLinks } from '../src/sim/network.ts'
import { fare, stationLocation } from '../src/sim/passengers.ts'
import { express, worksPrice } from '../src/sim/planning.ts'
import { fingerprint } from '../src/sim/seed.ts'
import { closeDay } from '../tools/campaign.ts'
import { goldenMorning } from './golden.ts'

const place = { kind: 'industry', industry: 'joinery', site: 'hollow' } as const
const runId = 'regatta-1910'
const emptyBook = (): Ledger => ({ day: 9, entries: [], settled: {} })
const roundTrip = (game: Session) => importJSON(exportJSON(capture(game, runId, emptyProfile()))).session

describe('D2 • A third working railway', () => {
  it('resets the growth baseline, watch, draft, catalogue and two contracts on the 1910 morning', () => {
    const s = goldenMorning('news')
    expect(s.records).toHaveLength(6)
    expect(s.state.day).toBe(7)
    expect(s.era).toMatchObject({ name: 'Golden Age', year: 1910, days: 3, slots: 5, target: 1250000 })
    expect(s.plan.expanded && s.plan.terrace).toBe(true)
    expect(s.company.base).toBe(s.paper!.closingValue)
    expect(eraValue(s.state)).toBe(0n)
    expect(s.watch).toBe(true)
    expect(s.era.events).toEqual(['regatta', 'exhibition'])
    expect(s.readNews()).toBe(true)
    expect(s.selectEvent('roof')).toBe(false)
    expect(s.selectEvent('exhibition')).toBe(true)
    expect(s.company.picks).toBe(2)
    expect(s.draft('joiner') && s.draft('joiner')).toBe(true)
    expect(s.company.badges[4]).toEqual({ id: 'joiner', rank: 2 })
    expect(roundTrip(s).snapshot()).toEqual(s.snapshot())
    expect([0, 1, 2].map(availableWorks)).toEqual([['mill'], ['mill'], ['mill', 'joinery']])
    expect([0, 1, 2].map(slotCount)).toEqual([3, 4, 5])
    expect(badgeIds).toHaveLength(16)
    const opening = new Session()
    opening.selectEvent('fair')
    expect(opening.commit(place)).toMatch(/not available/)
    expect(opening.commit({ kind: 'sovereign', buy: true })).toMatch(/1910/)
    expect(() => validateStrip([{ id: 'joiner', rank: 1 }], 1)).toThrow()
  })

  it('requires a clear plot, checks subsequent rail edits and keeps both works independently reversible', () => {
    const game = goldenMorning('planning'), cash = game.state.cash
    expect(game.commit({ ...place, site: 'meadow' })).toMatch(/occupies/)
    expect(game.commit({ ...place, site: 'orchard' })).toMatch(/overlap/)
    const over = { ...pavilionLinks[0], bend: -800 }
    expect(game.commit(over)).toBeUndefined()
    expect(game.commit(place)).toMatch(/Rails cross Hollow Hill/)
    game.undo()
    expect(game.commit(place)).toBeUndefined()
    expect(game.commit(over)).toMatch(/Rails cross Hollow Hill/)
    expect(game.commit({ kind: 'mill', site: 'hollow' })).toMatch(/occupies/)
    expect(game.state.cash).toBe(cash - industries.joinery.price)
    expect(game.trains[0]!.order).toEqual(['alder', 'mill', 'joinery', 'quay', 'pine'])
    expect(activePlaces({ ...game.state, era: 2 }).map(p => p.id).sort()).toEqual(['alder', 'joinery', 'mill', 'pavilion', 'pine', 'quay'])
    expect(game.commit({ kind: 'sellWorks', industry: 'joinery' })).toBeUndefined()
    expect(game.state.cash).toBe(cash)
    expect(game.trains[0]!.order).not.toContain('joinery')
    game.undo()
    expect(game.state.joinery).toBe('hollow')
    const restored = roundTrip(game)
    restored.redo()
    expect(restored.state.joinery).toBeUndefined()
    expect(restored.commit({ kind: 'mill', site: 'hollow' })).toBeUndefined()
    expect(restored.commit({ ...place, site: 'orchard' })).toBeUndefined()
    expect(restored.commit({ ...place, site: 'meadow' })).toBeUndefined()
    expect(restored.state.cash).toBe(cash - industries.joinery.price)
    restored.undo()
    expect(restored.state.joinery).toBe('orchard')
    expect(worksPrice(goldenMorning('dispatch', 8).revision, 'joinery')).toBe(resale(industries.joinery.price))
    const day9 = goldenMorning('dispatch', 9)
    expect(day9.state.golden!.crafted).toBe(4)
    const sale = { kind: 'sellWorks', industry: 'joinery' } as const
    // Finished crates may leave on a train after the works are sold.
    expect(day9.commit(sale)).toBeUndefined()
    day9.undo()
    day9.state.golden!.millwork.push(day9.trains[0]!.cargo.pop()!)
    expect(day9.commit(sale)).toMatch(/racks/)
  })

  it('pays for three distinct productive legs and rejects recycled sales, missed steps and duplicate ordinals', () => {
    for (const buyer of ['pine', 'quay'] as const) {
      const book = emptyBook(), lot: Lot = { first: 1, count: 2, stage: 'logs', origin: stationPoint('alder'), paid: [] }
      const deliver = (to: Parameters<typeof settle>[4], unit = lot) => settle(book, 10, 'chestnut', unit, to, 'meadow', 'hollow')
      expect(deliver('joinery')).toBeUndefined()
      expect(deliver('mill')!.amount).toBeGreaterThan(0)
      lot.processedAt = millPoint('meadow')
      lot.stage = 'lumber'
      const intake = deliver('joinery')!
      expect(intake.amount).toBeGreaterThan(0)
      expect(intake.completion).toBe(0)
      lot.stage = 'millwork'
      lot.processedAt = millPoint('hollow')
      const pending = structuredClone(lot)
      expect(deliver(buyer, { ...pending, first: 2 })).toBeUndefined()
      const sale = deliver(buyer)!
      expect(sale.completion).toBe(110)
      expect(sale.lot.paid).toEqual(['logs-1/2', 'lumber-1/2@joinery', 'millwork-1/2'])
      expect(deliver(buyer, pending)).toBeUndefined()
      expect(book.entries).toHaveLength(3)
      book.settled['lumber-1'] = 'lumber-1/2'
      delete book.settled['millwork-1']
      expect(deliver('pine', { ...pending, count: 1, paid: ['logs-1/2', 'lumber-1/2'] })).toBeUndefined()
    }
  })

  it('boards only booked destinations, keeps through tickets and pays destination fares on arrival', () => {
    const game = goldenMorning('planning'), cash = game.state.cash
    expect(game.commit({ kind: 'coach', buy: true })).toMatch(/first/)
    expect(game.commit({ kind: 'sovereign', buy: true })).toBeUndefined()
    const order = { kind: 'order', engine: 'sovereign' } as const
    expect(game.commit({ ...order, stops: ['alder', 'mill'] })).toMatch(/passenger/)
    expect(game.commit({ ...order, stops: ['alder', 'pavilion'] })).toMatch(/route/)
    expect(capacity(express(game.state)!)).toBe(freight.seats)
    expect(game.commit({ kind: 'coach', buy: true })).toBeUndefined()
    expect(game.commit({ kind: 'coach', buy: true })).toMatch(/Two coaches/)
    for (const kind of ['coach', 'sovereign'] as const) expect(game.commit({ kind, buy: false })).toBeUndefined()
    expect(game.state.cash).toBe(cash)
    const s = goldenMorning()
    expect(s.dispatch()).toBe(true)
    for (let i = 0; i < freight.dayTicks && !express(s.state)!.cargo.length; i++) s.advance(50)
    const coach = express(s.state)!
    expect(coach.cargo.map(c => [c.from, c.destination, c.count])).toEqual([['alder', 'pine', 6], ['alder', 'pavilion', 6]])
    expect(s.run!.stats.sovereign.passengers).toBe(0)
    for (let i = 0; i < freight.dayTicks && !s.completed; i++) s.advance(50)
    const fares = s.paper!.deliveries.filter(e => e.kind === 'fare')
    expect(fares.map(f => [f.lot.from, f.to, f.lot.count])).toEqual([['alder', 'pine', 6], ['alder', 'pavilion', 6], ['pine', 'pavilion', 3]])
    expect(s.paper!.fares).toBe(fares.reduce((sum, f) => sum + f.amount, 0))
    expect(s.paper!.units.passengers).toBe(15)
    expect(s.paper!.observation).toBe('The Sovereign carried 15 passengers, including 9 to Grand Pavilion.')
    const aboard = s.paper!.aboard.filter(a => a.id === 'sovereign')
    expect(new Set(aboard.map(a => a.next)).size).toBe(aboard.length)
    expect(aboard.reduce((sum, a) => sum + a.count, 0)).toBe(quantity(coach.cargo))
    expect(s.paper!.event).toBeUndefined()
    expect(s.state.golden!.nextTicket - 1).toBe(15 + quantity(coach.cargo))
    expect(s.accept()).toBe(true)
    expect(s.draft() && s.draft()).toBe(true)
    expect(s.commit({ kind: 'coach', buy: false })).toMatch(/Passengers/)
    expect(s.commit({ ...order, stops: ['pine', 'pavilion'] })).toMatch(/ticketed/)
    const day9 = goldenMorning('dispatch', 9)
    expect(day9.choose(1)).toMatch(/tickets/)
    expect(fare('alder', 'pavilion').amount).toBeGreaterThan(fare('alder', 'pine').amount)
  })
})

describe('Golden Age badges, contracts and collection', () => {
  it('recognises a shared delivery between any two engines and keeps express traffic out of Board Merchant', () => {
    const game = goldenMorning()
    const s = structuredClone(game.state)
    s.company.badges = [{ id: 'junction', rank: 1 }, { id: 'master', rank: 1 }, { id: 'export', rank: 2 }]
    const lamps = () => s.company.badges.map((_, i) => eligible(s, game.service, i))
    for (const t of s.trains) {
      t.order = t.id === 'sovereign' ? ['pine', 'pavilion'] : ['alder', 'mill']
      t.cargo = []
    }
    // Two trains can deliver logs to the mill while the express only carries people.
    expect(lamps()).toEqual([true, true, false])
    const other = s.trains.find(t => t.id === 'kestrel')!
    other.order = ['mill', 'joinery', 'quay']
    expect(lamps()).toEqual([false, false, false])
    other.order = ['mill', 'quay']
    expect(lamps()).toEqual([false, false, true])
    other.order = ['mill', 'pine']
    expect(lamps()).toEqual([true, true, true])
    // Calling at Alderbrook for passengers and collecting logs there is not a joint delivery.
    other.order = ['mill', 'quay']
    express(s)!.order = ['alder', 'pavilion']
    expect(lamps()).toEqual([false, false, true])
    s.company.badges[0] = { id: 'junction', rank: 3 }
    expect(lamps()).toEqual([true, true, true])
  })

  it('uses the actual passenger endpoints for Long Haul instead of measuring from the sawmill', () => {
    const game = goldenMorning()
    const s = structuredClone(game.state)
    s.company.badges = [{ id: 'distance', rank: 1 }]
    s.mill = 'orchard'
    for (const t of s.trains) {
      t.order = t.id === 'sovereign' ? ['alder', 'pine'] : ['alder', 'mill']
      t.cargo = []
    }
    // Neither town lies 13 m from Orchard Bank, but the two platforms are 14.5 m apart.
    expect(eligible(s, game.service, 0)).toBe(true)
    s.trains = s.trains.filter(t => t.id !== 'sovereign')
    expect(eligible(s, game.service, 0)).toBe(false)
  })

  it('keeps Master Joiner lit until the already dispatched crates are sold', () => {
    const game = goldenMorning('dispatch', 9)
    expect(game.commit({ kind: 'sellWorks', industry: 'joinery' })).toBeUndefined()
    const slot = game.company.badges.findIndex(p => p.id === 'joiner')
    expect(eligible(game.state, game.service, slot)).toBe(true)
    closeDay(game, 4)
    expect(game.paper!.deliveries.some(d => d.hits?.some(h => h.badge === 'joiner'))).toBe(true)
    expect(eligible(game.state, game.service, slot)).toBe(false)
  })

  it('still offers the final unowned Golden Age badge when two rank-ups fill the other cards', () => {
    const game = goldenMorning()
    const s = structuredClone(game.state)
    s.company.badges = [{ id: 'full', rank: 1 }, { id: 'contract', rank: 1 },
      { id: 'excursion', rank: 1 }, { id: 'joiner', rank: 1 }, { id: 'comfort', rank: 1 }]
    for (let i = 0; i < 64; ++i) {
      draw(s)
      expect(s.company.draft[2]).toBe('timetable')
      expect(new Set(s.company.draft).size).toBe(3)
      expect(s.company.draft.slice(0, 2).every(id => s.company.badges.some(p => p.id === id))).toBe(true)
    }
  })

  it.each([1, 2, 3] as Rank[])('applies each new rank %i to actual eligibility, ticket counts and service times', rank => {
    const s = goldenMorning(), motor = express(s.state)!, book = emptyBook()
    s.company.badges = goldenBadges.map(id => ({ id, rank }))
    validateStrip(s.company.badges, 2)
    const leg: Delivery = { kind: 'fare', id: 'fare-1/3', tick: 12, engine: 'sovereign', to: 'pavilion',
      lot: { first: 1, count: 3, stage: 'passengers', paid: ['fare-1/3'], sights: 3, from: 'alder', destination: 'pavilion', origin: stationPoint('alder') },
      ...fare('alder', 'pavilion') }
    const excursion = structuredClone(leg)
    applyBadges(s.state, motor, book, excursion, stationLocation('pavilion'))
    expect(excursion.hits?.map(h => [h.badge, h.factor, h.cash])).toEqual([
      ['excursion', [3, 5, 7][rank - 1], rank === 3 ? 84 : 0], ['comfort', 1, [24, 42, 96][rank - 1]]])
    const cargo: Delivery = { ...leg, kind: 'freight', engine: 'chestnut', to: 'quay', lot: {
      first: 1, count: 2, stage: 'millwork', origin: stationPoint('alder'), paid: ['logs-1/2', 'lumber-1/2@joinery', 'millwork-1/2'] } }
    applyBadges(s.state, s.trains[0]!, book, cargo, stationPoint('pine'))
    expect(cargo.hits?.map(h => [h.badge, h.factor, h.cash])).toEqual([['joiner', [4, 6, 9][rank - 1], rank === 3 ? 180 : 0]])
    expect(performanceFor(s.state, motor).speed).toBe([6555, 7125, 7980][rank - 1])
    expect(boardingTicks(s.state)).toBe([17, 15, 12][rank - 1])
    expect(craftTicks(s.state)).toBe([21, 19, 16][rank - 1])
    s.company.badges = (['scenic', 'master', 'excursion', 'comfort', 'full'] as const).map(id => ({ id, rank: 3 }))
    applyBadges(s.state, motor, book, leg, stationLocation('pavilion'))
    expect(leg.hits?.map(h => h.slot)).toEqual([0, 1, 1, 2, 3, 4])
    expect(leg.hits?.filter(h => h.repeat).every(h => !h.cash)).toBe(true)
  })

  it('closes the Day 9 contract exactly once and carries accepted service into the Cabinet, Album and Ledger', () => {
    const game = goldenMorning('dispatch', 9), opening = structuredClone(game.state)
    const result = closeDay(game, 4), paper = game.paper!
    expect(paper.event).toEqual({ id: 'regatta', count: 8, reward: events.regatta.reward })
    expect(eventResult({ ...game.company, event: 'exhibition' }, paper)).toEqual({ id: 'exhibition', count: 4, reward: events.exhibition.reward })
    expect(paper.freight.millwork).toBeGreaterThan(1000)
    expect(paper.units.millwork).toBe(4)
    expect(paper.observation).toContain('Buyers received 4 crates of Fine Millwork.')
    expect(paper.deliveries.filter(d => d.lot.stage === 'millwork').every(d => d.to === 'quay' && d.lot.paid.length === 3)).toBe(true)
    expect(paper.deliveries.some(d => d.conductor)).toBe(true)
    expect(roundTrip(game).paper).toEqual(paper)
    expect(game.rewind()).toBe(true)
    expect(game.state).toEqual(opening)
    expect(closeDay(game, 1)).toEqual(result)
    expect(game.accept()).toBe(true)
    expect(game.accept()).toBe(false)
    expect(game.phase).toBe('victory')
    expect(game.state.cash).toBe(paper.closingCash + events.regatta.reward)
    const profile = recordProfile(emptyProfile(), runId, game)
    expect(profile.cabinet.find(c => c.id === 'sovereign')?.history).toMatchObject({ eraCommissioned: 2, daysWorked: 3, passengers: 54, earnedOn: { conductor: 8 } })
    expect(profile.album).toContainEqual({ id: 'joiner', rank: 3 })
    expect(profile.campaigns).toMatchObject([{ days: 9, outcome: 'victory' }])
    const restored = importJSON(exportJSON(capture(game, runId, profile)))
    expect(restored.profile).toEqual(profile)
    expect(restored.session.resultHash).toBe(game.resultHash)
  })
})

describe('Rules 5 recovery', () => {
  it.each(['boarding', 'craft', 'lift'] as const)('resumes a live %s without duplicating stock, cash or tickets', step => {
    const game = goldenMorning('dispatch', step === 'boarding' ? 7 : 8)
    expect(game.dispatch()).toBe(true)
    for (let i = 0; i < freight.dayTicks && !game.completed; i++) {
      game.advance(50)
      if (step === 'boarding' ? express(game.state)!.activity === 'boarding' : step === 'craft' ? game.state.golden!.crafting > 3 :
        game.trains.some(t => t.at === 'joinery' && t.activity === 'loading')) break
    }
    expect(game.completed).toBe(false)
    const copy = roundTrip(game)
    expect(copy.state).toEqual(game.state)
    expect(copy.ticks).toBe(game.ticks)
    expect(copy.phase).toBe('paused')
    copy.resume()
    copy.setSpeed(4)
    for (let i = 0; i < freight.dayTicks && !game.completed; i++) game.advance(50)
    for (let i = 0; i < freight.dayTicks && !copy.completed; i++) copy.advance(139)
    expect(copy.completed).toBe(true)
    expect(copy.lastHash).toBe(game.lastHash)
    expect(copy.paper).toEqual(game.paper)
    const altered = capture(copy, runId, emptyProfile())
    altered.campaign.state.golden!.arrived++
    expect(() => restore(seal(altered))).toThrow(/decisions/)
  })

  it.each(['export', 'history', 'junction', 'master'] as const)('validates the original D1 explanation for a missed %s before translating the receipt', id => {
    // Captured from f00ad69. Crown Heritage, Hobbyist, a log-only
    // service on days 2 and 3. No D2 strings enter the old checksum.
    const file = readFileSync(new URL('./fixtures/d1-missed-' + id + '.json', import.meta.url), 'utf8')
    const { session } = importJSON(file)
    expect(session.phase).toBe('receipt')
    const old = JSON.parse(file)
    const miss = old.recovery.pending.badgeReport.find((b: { id: string }) => b.id === id)
    const current = session.paper!.badgeReport.find(b => b.id === id)!
    expect(current.count).toBe(0)
    expect(current.reason).toBeTruthy()
    if (id === 'master') {
      expect(current.reason).toBe('No Prestige effect fired immediately to the left.')
      expect(current.reason).toBe(miss.reason)
    } else expect(current.reason).not.toBe(miss.reason)
    expect(roundTrip(session).paper).toEqual(session.paper)
    // A resealed but invented sentence is still not a valid D1 receipt.
    miss.reason = id === 'master' ? 'Neither adjacent Prestige multiplier fired.' : current.reason
    const { checksum: _sum, ...body } = old
    expect(() => restore({ ...body, checksum: fingerprint(body) })).toThrow(/protected/)
  })

  it('validates real D1 journals before migrating a live dispatch, a pending receipt and a former victory', () => {
    expect(rulesVersion).toBe(5)
    for (const state of ['running', 'receipt', 'victory']) {
      const file = readFileSync(new URL('./fixtures/d1-' + state + '.json', import.meta.url), 'utf8')
      const { session } = importJSON(file)
      expect(session.phase).toBe(state === 'victory' ? 'newspaper' : state === 'running' ? 'paused' : state)
      if (state === 'running') expect(session.ticks).toBe(378)
      if (state === 'victory') expect(session.state.day).toBe(7)
      expect(roundTrip(session).resultHash).toBe(session.resultHash)
      const { checksum: _sum, ...body } = JSON.parse(file)
      body.campaign.state.cash++
      expect(() => restore({ ...body, checksum: fingerprint(body) })).toThrow(/protected/)
    }
  })
})
