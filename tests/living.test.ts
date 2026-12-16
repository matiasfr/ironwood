import { describe, expect, it } from 'vitest'
import { classic, companyIds, difficultyIds, firstVisit, type Charter } from '../src/content/companies.ts'
import { availableWorks, industries, openingCash } from '../src/content/freight.ts'
import { eraAt, eras, lastEra } from '../src/content/company.ts'
import { Session } from '../src/session/session.ts'
import { transferTicks } from '../src/sim/company.ts'
import { nextDay, upkeep } from '../src/sim/day.ts'
import { baseline, improved, replay } from '../src/sim/replay.ts'
import { campaign, closeDay, compareRecovery, compareRoutes } from '../tools/campaign.ts'

function open(charter: Charter = firstVisit) {
  const s = new Session(1830, charter)
  expect(s.selectEvent('fair')).toBe(true)
  for (const cmd of baseline) expect(s.commit(cmd)).toBeUndefined()
  return s
}
function skip(s: Session) {
  if (s.phase === 'newspaper') { s.readNews(); s.selectEvent(s.era.events[1]) }
  while (s.phase === 'draft') expect(s.draft()).toBe(true)
}
const restore = (s: Session) => Session.recover(JSON.parse(JSON.stringify(s.snapshot())))

describe('D37 and D48 · signed charters', () => {
  it('pins the three company outcomes and preserves the original C+ failure and restart comparisons', () => {
    expect(compareRoutes(1830).map(r => r.finalHash)).toEqual(['9fd8ee4d', '37a4f95b', '1f4718ad'])
    expect(compareRecovery().map(r => [r.finalHash, r.restartHash])).toEqual([
      ['0c5dbd64', 'e6236697'], ['181aa412', 'e6236697'],
    ])
  })

  it('separates every company and difficulty in the state, receipt, replay and recovered journal', () => {
    const hashes = new Set<string>()
    for (const companyId of companyIds) for (const difficulty of difficultyIds) {
      const charter = { companyId, difficulty }
      const s = open(charter)
      expect(s.state).toMatchObject({ ...charter, cash: openingCash(charter) - 327 })
      closeDay(s, 4)
      expect(s.paper).toMatchObject(charter)
      expect(restore(s).state).toEqual(s.state)
      const day = replay(1830, baseline, undefined, charter)
      expect(day).toMatchObject(charter)
      expect(day.hashes.at(-1)).toBe(s.lastHash)
      hashes.add(s.resultHash)
    }
    expect(hashes.size).toBe(12)
    expect(() => open({ ...classic, companyId: 'unknown' } as unknown as Charter)).toThrow()
  })

  it('books actual heavy loads, scenic stamps and upkeep separately from valuation', () => {
    const heavy = open({ companyId: 'blackstone', difficulty: 'entrepreneur' })
    expect([heavy.state.cash, upkeep(heavy.state)]).toEqual([633, 64])
    expect(heavy.commit(improved.at(-1)!)).toBeUndefined()
    closeDay(heavy, 4)
    const full = heavy.paper!.deliveries.filter(d => d.charter)
    expect(full.length).toBeGreaterThan(0)
    expect(full.every(d => d.charter === 7 && d.premium === 7)).toBe(true)
    const scenic = open({ ...classic, companyId: 'crown' })
    expect([scenic.state.cash, upkeep(scenic.state)]).toEqual([373, 22])
    scenic.commit({ kind: 'reshape', id: 's1', bend: 1400 })
    closeDay(scenic, 4)
    expect(scenic.paper!.deliveries.some(d => d.charter === 6)).toBe(true)
    expect(scenic.paper!.deliveries.every(d => !!d.charter === (d.lot.sights === 3))).toBe(true)
  })

  it('offers two separate watch decisions and two rescues without reissuing a grant or restoring a surrendered badge', () => {
    const s = open()
    expect([s.era.target, s.rewinds, s.rescues]).toEqual([5920, 2, 2])
    s.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill'] })
    for (let left = 1; left >= 0; left--) {
      closeDay(s, 4)
      expect(s.rewind()).toBe(true)
      expect(restore(s).rewinds).toBe(left)
    }
    for (let i = 0; i < 3; i++) {
      closeDay(s, 4)
      expect(s.rewind()).toBe(false)
      s.accept()
      if (s.phase === 'draft') s.draft(s.company.draft.find(id => !s.company.badges.some(b => b.id === id)))
    }
    const surrendered = s.company.badges.map(b => b.id)
    expect(surrendered).toHaveLength(2)
    for (const badge of surrendered) {
      expect(s.phase).toBe('rescue')
      expect(s.restructure(badge)).toBe(true)
      closeDay(s, 4)
      expect(s.paper!.event).toBeUndefined()
      s.accept()
      expect(s.records.at(-1)!.grant).toBe(0)
    }
    expect(s.phase).toBe('defeat')
    expect(s.rescues).toBe(0)
    expect(restore(s).company).toMatchObject({ earlierSurrenders: surrendered.slice(0, 1), surrendered: surrendered[1] })
    expect(s.restart()).toBe(true)
    expect(s.charter).toEqual(firstVisit)
    expect([s.rewinds, s.rescues]).toEqual([2, 2])
  })

  it('makes Tycoon leaner and keeps Sandbox running on an unprofitable line beyond the last era', () => {
    const hard = open({ ...classic, difficulty: 'tycoon' })
    expect([hard.era.target, hard.state.cash, hard.grant, hard.rescues]).toEqual([9250, 373, 30, 0])
    closeDay(hard, 4)
    expect(nextDay(hard.run!).cash).toBe(hard.state.cash + 30)
    const s = open({ ...classic, difficulty: 'sandbox' })
    expect(s.state.cash).toBe(999673)
    s.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill'] })
    for (let i = 0; i < 9; i++) {
      closeDay(s, 4)
      if (!i) { expect(s.rewind()).toBe(true); closeDay(s, 4) }
      expect(s.watch).toBe(true)
      expect(s.accept()).toBe(true)
      skip(s)
      expect(s.planning).toBe(true)
    }
    expect(s.company.era).toBe(eras.length - 1)
    expect(restore(s).state).toEqual(s.state)
  })

  it('shares survey, pricing and undo between Works and historical mill commands', () => {
    const s = open()
    s.undo()
    expect(availableWorks(0)).toEqual(['mill'])
    expect(industries.mill.sites).toContain('meadow')
    s.commit({ kind: 'industry', industry: 'mill', site: 'meadow' })
    expect(s.state).toEqual(open().state)
    s.commit({ kind: 'industry', industry: 'mill', site: 'hollow' })
    expect(restore(s).state.cash).toBe(s.state.cash)
    s.undo()
    expect(s.state.mill).toBe('meadow')
    expect(lastEra(eras.length - 1)).toBe(true)
    expect(() => eraAt(eras.length)).toThrow()
  })
})

describe('D36 · service books', () => {
  it('posts real settlements once, discards them with a rewind, and keeps the same engine through a rebuild', () => {
    const s = open(classic)
    closeDay(s, 4)
    const book = s.trains[0]!.history
    expect(book).toMatchObject({ distanceMeters: 80, deliveries: 6, daysWorked: 1, logsHauled: 4, lumberHauled: 2 })
    expect(book.bestDeliveryValuation).toBe(String(Math.max(...s.paper!.trace.map(t => Number(t.valuation)))))
    expect(s.rewind()).toBe(true)
    expect(s.trains[0]!.history).toMatchObject({ deliveries: 0, daysWorked: 0, traits: [] })
    closeDay(s, 4)
    expect(s.trains[0]!.history).toEqual(book)
    const { snapshot } = campaign(1830, true, 4, true)
    const full = Session.recover({ ...snapshot, phase: 'newspaper', edits: snapshot.edits.slice(0, snapshot.edits.findLastIndex(c => c.kind === 'newspaper')) })
    const engine = full.trains[0]!
    expect(full.company.rebuilt).toBe(true)
    expect(engine.history).toMatchObject({ daysWorked: 6, distanceMeters: 560, deliveries: 56, quayExports: 16,
      eraCommissioned: 0, traits: ['workhorse', 'veteran', 'wharf', 'distance'] })
    expect(full.paper!.engines[0]!.earned).toContain('distance')
  })

  it('applies earned benefits on subsequent work, never to the lift that earned them', () => {
    const { snapshot } = campaign(1830, true)
    const end = snapshot.edits.slice(0, snapshot.edits.findLastIndex(c => c.kind === 'newspaper'))
      .findLastIndex(cmd => cmd.kind === 'dispatch')
    const s = Session.recover({ ...snapshot, phase: 'planning', edits: snapshot.edits.slice(0, end) })
    const t = s.trains[0]!
    expect(t.history.traits).toContain('wharf')
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(s.trains[1]!.history).toMatchObject({ eraCommissioned: 1, traits: [], daysWorked: 0 })
    expect(s.commit({ kind: 'hire', item: s.company.offers[0]!, buy: true })).toBeUndefined()
    expect(transferTicks(s.state, s.trains[0]!)).toBe(transferTicks(s.state, s.trains[1]!) - 2)
    closeDay(s, 4)
    expect(s.paper!.deliveries.some(e => e.to === 'quay' && e.wharf === 10 && e.engine === 'chestnut')).toBe(true)
    expect(s.paper!.deliveries.filter(e => e.engine === 'kestrel').every(e => !e.wharf)).toBe(true)
    expect(restore(s).paper).toEqual(s.paper)
  })

  it('explains the Seed 52 rescue delta with a controlled mileage comparison', () => {
    const { snapshot } = campaign(52, false)
    const opening = { ...snapshot, phase: 'planning', edits: snapshot.edits.slice(0, snapshot.edits.findLastIndex(c => c.kind === 'newspaper') - 2) } as const
    const withRelief = Session.recover(opening), without = Session.recover(opening)
    expect(withRelief.trains[0]!.history.distanceMeters).toBe(512)
    without.trains[0]!.history.traits = without.trains[0]!.history.traits.filter(id => id !== 'distance')
    closeDay(withRelief, 4)
    closeDay(without, 4)
    expect([without.paper!.running, without.paper!.growth]).toEqual([210, '114478'])
    expect([withRelief.paper!.running, withRelief.paper!.growth]).toEqual([200, '114676'])
  })
})
