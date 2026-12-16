import { describe, expect, it } from 'vitest'
import { badgeIds, badges, company, rankOf, slotCount, type Badge, type Pin, type Rank } from '../src/content/company.ts'
import { freight } from '../src/content/freight.ts'
import { Editor, marker } from '../src/input/editor.ts'
import { View } from '../src/render/camera.ts'
import { trainStatus } from '../src/session/journey.ts'
import { Session } from '../src/session/session.ts'
import { applyBadges, checkCopies, eligible, maxTriggers, validateStrip } from '../src/sim/badges.ts'
import { draw, performanceFor, processTicks, transferTicks } from '../src/sim/company.ts'
import { startingRailway } from '../src/sim/day.ts'
import { destination, millPoint, settle, stationPoint, totals, type Ledger } from '../src/sim/ledger.ts'
import { gap, matchingRoute, quayLinks, section } from '../src/sim/network.ts'
import { baseline } from '../src/sim/replay.ts'
import { campaign, closeDay, compareRecovery } from '../tools/campaign.ts'

const pin = (id: Badge, rank: Rank = 1): Pin => ({ id, rank })
const restore = (s: Session) => Session.recover(JSON.parse(JSON.stringify(s.snapshot())))

function opening() {
  const s = new Session()
  s.selectEvent('fair')
  for (const edit of baseline) expect(s.commit(edit)).toBeUndefined()
  return s
}

function industrial() {
  const s = opening()
  for (const pick of ['scenic', 'master'] as const) {
    closeDay(s, 4)
    expect(s.accept() && s.draft(pick)).toBe(true)
    if (pick === 'scenic') {
      expect(s.commit({ kind: 'reshape', id: 's1', bend: company.scenicBend })).toBeUndefined()
      expect(s.commit({ kind: 'wagon', buy: true })).toBeUndefined()
    }
  }
  closeDay(s, 4)
  expect(s.accept() && s.readNews() && s.selectEvent('steamship')).toBe(true)
  return s
}

// Use real payments with lineage. Every leg receives its own independent
// shipment, so testing a two-sided repeat can also detect copied cash.
function payment(pins: Pin[], options: {
  lumber?: boolean; quay?: boolean; sights?: number; other?: boolean; full?: boolean; wagons?: number
} = {}) {
  const s = startingRailway(1830)
  s.company.badges = pins
  const t = s.trains[0]!
  t.full = options.full ?? false
  t.wagons = options.wagons ?? 1
  const book: Ledger = { day: 1, entries: [], settled: {} }
  const log = (first: number) => ({ first, count: 1, origin: stationPoint('alder'), stage: 'logs' as const, paid: [] })
  if (options.other) {
    s.trains.push({ ...t, id: 'kestrel', veteran: true })
    settle(book, 1, 'kestrel', log(1), 'mill', 'meadow')
  }
  const lot = log(2)
  const to = options.quay ? 'quay' : options.lumber ? 'pine' : 'mill'
  if (to !== 'mill') settle(book, 2, 'chestnut', lot, 'mill', 'meadow')
  const cargo = to === 'mill' ? lot : { ...lot, stage: 'lumber' as const, processedAt: millPoint('meadow') }
  const entry = settle(book, 3, t.id, { ...cargo, sights: options.sights }, to, 'meadow')!
  const before = totals(book.entries)
  applyBadges(s, t, book, entry, destination(to, 'meadow'))
  return { entry, hits: entry.hits ?? [], before, after: totals(book.entries) }
}

describe('Three enamel ranks', () => {
  it.each(badgeIds)('upgrades %s twice in place and stops at Gold', id => {
    const s = opening()
    const other = pin(id === 'contract' ? 'hoist' : 'contract', 2)
    s.company.badges = [other]
    const played: string[] = []
    s.onChange = cue => { if (cue) played.push(cue) }
    // Isolate the choice being tested. Pool composition is exercised separately.
    for (const rank of [1, 2, 3] as const) {
      s.phase = 'draft'
      s.company.picks = 1
      s.company.draft = [id]
      expect(s.draft(id, 0)).toBe(false)
      expect(s.draft(id)).toBe(true)
      expect(s.company.badges).toEqual([other, pin(id, rank)])
      expect(badges[id].ranks[rank - 1]!.rule).toBeTruthy()
      expect(s.phase).toBe('planning')
    }
    expect(played).toEqual(['badge', 'badge', 'badge'])
    expect(s.commit({ kind: 'swap', from: 0, to: 1 })).toBeUndefined()
    expect(s.company.badges).toEqual([pin(id, 3), other])
    s.undo()
    expect(s.company.badges).toEqual([other, pin(id, 3)])
    s.redo()
    expect(s.company.badges).toEqual([pin(id, 3), other])
    for (let n = 0; n < 12; n++) {
      draw(s.state)
      expect(s.company.draft).not.toContain(id)
    }
  })

  it('guarantees a new choice alongside upgrades, even with one remaining silver or four masterworks', () => {
    for (let seed = 1; seed <= 48; seed++) for (const era of [0, 1] as const) {
      const s = startingRailway(seed), c = s.company
      c.era = era
      const slots = slotCount(era)
      for (let count = 1; count <= slots; count++) for (let gold = 0; gold <= count; gold++) {
        c.badges = badgeIds.slice(0, count).map((id, i) => pin(id, i < gold ? 3 : 2))
        draw(s)
        const vertical = c.draft.filter(id => rankOf(c.badges, id))
        expect(new Set(c.draft).size).toBe(3)
        expect(vertical.every(id => rankOf(c.badges, id) === 2)).toBe(true)
        expect(vertical).toHaveLength(Math.min(count - gold, count === slots ? 2 : 1))
      }
    }
  })

  it('applies every cash milestone without inflating the earned valuation', () => {
    for (const [id, expected] of [
      ['contract', [9, 16, 45]], ['bounty', [22, 35, 45]], ['export', [35, 55, 115]],
    ] as const) {
      for (const rank of [1, 2, 3] as const) {
        const sale = payment([pin(id, rank)], { quay: id === 'export', full: true })
        expect(sale.after.net - sale.before.net).toBe(expected[rank - 1])
        expect(sale.after.valuation).toBe(sale.before.valuation)
      }
    }
    expect(payment([pin('bounty', 2)]).hits).toHaveLength(0)
    expect(payment([pin('bounty', 3)]).entry.premium).toBe(45)
    expect(payment([pin('export', 3)], { lumber: true }).entry.premium).toBe(70)
    expect(payment([pin('contract', 3)], { lumber: true }).entry.premium).toBe(20)
  })

  it('changes motion, fuel, milling and lift times including combinations with hired equipment', () => {
    const s = startingRailway(1), t = s.trains[0]!
    for (const rank of [1, 2, 3] as const) {
      s.company.badges = [pin('boiler', rank), pin('express', rank), pin('hoist', rank)]
      const p = performanceFor(s, t)
      expect([p.speed, p.acceleration, p.costPerM]).toEqual([[4080, 154, 1], [4420, 181, 1], [4760, 203, 1]][rank - 1])
      expect(transferTicks(s)).toBe([12, 10, 8][rank - 1])
      expect(processTicks(s)).toBe([32, 32, 24][rank - 1])
    }
    t.order.push('quay')
    t.wagons = 2
    expect(performanceFor(s, t)).toMatchObject({ speed: 5270, costPerM: 0 })
    s.company.hire = 'insurance'
    expect(performanceFor(s, t).costPerM).toBe(0)
    s.company.hire = 'blades'
    expect(processTicks(s)).toBe(8)
    s.company.hire = 'tackle'
    expect(transferTicks(s)).toBe(3)
  })

  it('requires physical conditions at Silver, then unlocks the qualifying railway at Gold', () => {
    for (const rank of [1, 2, 3] as const) {
      const conditions = { lumber: true, other: true, wagons: 2 }
      const convoy = payment([pin('junction', rank), pin('history', rank), pin('full', rank), pin('distance', rank)], conditions)
      expect(convoy.hits.map(h => h.factor)).toEqual(rank === 3 ? [5, 4, 4, 5] : [])
      const scenery = payment([pin('scenic', rank), pin('full', rank)], { full: true, sights: 3 })
      expect(scenery.hits.map(h => h.factor)).toEqual([[9, 2], [14, 3], [20, 4]][rank - 1])
      expect(scenery.entry.premium).toBe(rank === 3 ? 35 : 0)
      expect(payment([pin('scenic', rank)], { sights: 1 }).hits).toHaveLength(0)
    }
  })

  it('resolves both neighbours in order, never repeats cash, and rejects cycles and chains', () => {
    const master = pin('master', 3), scenic = pin('scenic', 3), full = pin('full', 2), distance = pin('distance')
    const opt = { full: true, sights: 3 }
    const sale = payment([scenic, master, full, distance], opt)
    expect(sale.hits).toHaveLength(5)
    const five = payment([scenic, master, full, distance, pin('contract')], opt)
    expect(five.hits).toHaveLength(maxTriggers)
    expect(five.hits.map(h => h.slot)).toEqual([0, 1, 1, 2, 3, 4])
    expect(sale.hits.map(h => h.slot)).toEqual([0, 1, 1, 2, 3])
    expect(sale.hits.map(h => h.factor)).toEqual([20, 21, 4, 3, 3])
    expect(sale.hits.filter(h => h.repeat).map(h => h.repeat)).toEqual(['scenic', 'full'])
    expect(sale.entry.premium).toBe(35)
    expect(sale.entry.factor).toBe(2 * 20 * 21 * 4 * 3 * 3)
    const left = payment([master, scenic, full, distance], opt)
    expect(BigInt(sale.after.valuation)).toBe(4n * BigInt(left.after.valuation))
    expect(sale.after.net).toBe(left.after.net)
    expect(payment([full, pin('master'), scenic], opt).hits.map(h => h.factor)).toEqual([3, 3, 20])
    expect(payment([full, pin('master', 2), scenic], opt).hits.map(h => h.factor)).toEqual([3, 4, 20])
    expect(payment([pin('contract'), master, full], opt).hits.map(h => h.factor)).toEqual([1, 4, 3])
    expect(() => checkCopies([null, [0, 2], 1])).toThrow(/Cyclic/)
    expect(() => checkCopies([null, [0, 2], 3, null])).toThrow(/one repeat/)
    expect(() => checkCopies([null, [0, 0]])).toThrow()
    expect(() => validateStrip([master, scenic, full, distance], 0)).toThrow()
    expect(() => validateStrip([master, scenic, full, distance], 1)).not.toThrow()
    expect(() => validateStrip([{ id: 'full', rank: 4 } as never], 1)).toThrow()
    const s = opening()
    s.company.badges = [master, full]
    expect(eligible(s.state, s.service, 0)).toBe(true)
    s.company.badges = [pin('master', 2), full]
    expect(eligible(s.state, s.service, 0)).toBe(false)
  })
})

describe('Morning decisions and the eastern leaf', () => {
  it('replays rescue, defeat and clean restart at both speeds with and without the watch', () => {
    const [mortgage, surrender] = compareRecovery(1830)
    expect(mortgage).toMatchObject({ outcome: 'defeat', sacrifice: 'mortgage' })
    expect(surrender).toMatchObject({ outcome: 'defeat', sacrifice: 'boiler' })
    expect(surrender!.days.map(d => d.skipCash)).toEqual([0, 120, 0, 0, 240, 240, 240])
    expect(mortgage!.restartHash).toBe(surrender!.restartHash)
    expect(mortgage!.finalHash).not.toBe(surrender!.finalHash)
  })

  it('books skip capital once, keeps it through reset and rewind, and clears it next morning', () => {
    const s = opening()
    closeDay(s, 4)
    s.accept()
    const openingCash = s.state.cash
    expect(s.draft()).toBe(true)
    expect(s.draft()).toBe(false)
    const credited = openingCash + company.skipCash
    expect(s.state.cash).toBe(credited)
    expect(s.commit({ kind: 'wagon', buy: true })).toBeUndefined()
    expect(s.state.cash).toBe(credited - freight.wagonPrice)
    s.reset()
    expect(s.state.cash).toBe(credited)
    const day = closeDay(s, 1)
    expect(s.run!.ledger.skipCash).toBe(company.skipCash)
    expect(s.paper).toMatchObject({ openingCash: credited, skipCash: company.skipCash })
    expect(s.paper!.closingCash).toBe(credited + s.paper!.net)
    expect(s.rewind()).toBe(true)
    expect(s.state.cash).toBe(credited)
    expect(s.records).toHaveLength(1)
    expect(s.draft()).toBe(false)
    const replay = restore(s)
    expect(replay.state).toEqual(s.state)
    expect(closeDay(replay, 4)).toEqual(day)
    expect(replay.accept()).toBe(true)
    expect(replay.accept()).toBe(false)
    expect(replay.records.map(r => r.skipCash)).toEqual([0, company.skipCash])
    expect(replay.company.skipCash).toBe(0)
    expect(replay.state.cash).toBe(replay.paper!.closingCash + freight.dailyGrant)
    expect(restore(replay).resultHash).toBe(replay.resultHash)
  })

  it('recovers between the two Industrial picks, moves a ranked badge to slot IV and replaces it at Bronze', () => {
    const s = industrial()
    expect(slotCount(0)).toBe(3)
    expect(slotCount(s.company.era)).toBe(4)
    expect(s.company.picks).toBe(2)
    expect(s.draft('full')).toBe(true)
    const resumed = restore(s)
    expect(resumed.company).toEqual(s.company)
    expect(resumed.draft('express')).toBe(true)
    expect(resumed.company.badges).toEqual([pin('scenic'), pin('master'), pin('full'), pin('express')])
    closeDay(resumed, 4)
    resumed.accept()
    expect(resumed.draft('master')).toBe(true)
    expect(resumed.draft('full')).toBe(true)
    const before = resumed.resultHash
    expect(resumed.commit({ kind: 'swap', from: 1, to: 3 })).toBeUndefined()
    expect(resumed.company.badges[3]).toEqual(pin('master', 2))
    const after = resumed.resultHash
    expect(after).not.toBe(before)
    resumed.undo()
    expect(resumed.resultHash).toBe(before)
    resumed.redo()
    expect(restore(resumed).resultHash).toBe(after)
    closeDay(resumed, 1)
    resumed.accept()
    const pivot = resumed.company.draft.find(id => !rankOf(resumed.company.badges, id))!
    expect(resumed.draft(pivot)).toBe(false)
    expect(resumed.draft(pivot, 3)).toBe(true)
    expect(resumed.company.badges[3]).toEqual(pin(pivot))
    expect(resumed.draft()).toBe(true)
    expect(restore(resumed).state).toEqual(resumed.state)
  })

  it('lets the player bend or lift every running section, protecting only the landmarks', () => {
    const s = opening(), before = s.resultHash
    const editable = ['meadow', 'shore', 'upper', 'ridge', 'westbend', 's1']
    expect(s.plan.edges.filter(e => !e.fixed).map(e => e.id)).toEqual(editable)
    for (const id of editable) {
      for (const bend of [-200, 200]) {
        expect(s.commit({ kind: 'reshape', id, bend }), id).toBeUndefined()
        expect(section(s.plan, id).bend).toBe(bend)
        expect(s.issue, id).toBeUndefined()
        s.undo()
      }
      expect(s.commit({ kind: 'remove', id }), id).toBeUndefined()
      expect(s.routes).toHaveLength(0)
      s.undo()
      expect(s.resultHash).toBe(before)
    }
    for (const e of s.plan.edges.filter(e => e.fixed)) {
      expect(s.quote({ kind: 'reshape', id: e.id, bend: 200 }).ok).toBe(false)
      expect(s.quote({ kind: 'remove', id: e.id }).ok).toBe(false)
    }
  })

  it('keeps the chosen scenic or direct track when switching the crossing either way', () => {
    const s = industrial()
    s.draft('full')
    s.draft('express')
    expect(s.commit(gap)).toBeUndefined()
    expect(s.routes).toHaveLength(2)
    expect(matchingRoute(s.routes, s.choice, true)).toBe(-1)
    for (const link of quayLinks) expect(s.commit(link)).toBeUndefined()
    expect(s.routes).toHaveLength(4)
    for (const id of ['s1', 's2']) {
      const old = s.routes.findIndex(r => r.edges.includes(id) && r.edges.includes('trestle'))
      expect(s.choose(old)).toBeUndefined()
      const port = matchingRoute(s.routes, s.choice, true)
      expect(s.choose(port)).toBeUndefined()
      expect(s.issue).toBeUndefined()
      expect(s.routes[port]!.edges).toEqual(expect.arrayContaining(['wharf', id]))
      expect(matchingRoute(s.routes, port, false)).toBe(old)
    }
  })

  it('keeps the Pioneer circuit open during construction, changes the route explicitly, and undoes both links', () => {
    const s = industrial()
    s.draft('full')
    s.draft('express')
    const before = s.resultHash, cash = s.state.cash, path = s.path
    expect(s.routes).toHaveLength(1)
    expect(s.plan.edges.filter(e => e.fixed).map(e => e.id)).toEqual([
      'departure', 'trestle', 'platform', 'tunnel', 'walk', 'approach', 'depot', 'wharf',
    ])
    expect(section(s.plan, 'wharf').length).toBe(4400)
    expect(s.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill', 'quay'] })).toMatch(/route/)
    const old = restore(s)
    closeDay(old, 4)
    expect(old.paper!.deliveries.some(d => d.to === 'quay')).toBe(false)
    expect(old.paper!.units.lumber).toBeGreaterThan(0)
    const other = restore(s)
    const opposite = restore(s)
    expect(other.commit({ ...quayLinks[0], bend: -200 })).toBeUndefined()
    expect(opposite.commit({ ...quayLinks[0], bend: 200 })).toBeUndefined()
    expect(other.state.cash).toBe(opposite.state.cash)
    expect(other.path.length).toBe(opposite.path.length)
    expect(other.resultHash).not.toBe(opposite.resultHash)
    expect(s.commit(quayLinks[0])).toBeUndefined()
    expect(s.path.length).toBe(path.length)
    expect(s.routes).toHaveLength(1)
    expect(s.issue).toBeUndefined()
    expect(s.commit(quayLinks[1])).toBeUndefined()
    expect(s.routes).toHaveLength(2)
    expect(s.state.cash).toBe(cash - 413)
    expect(s.choice).toBe(0)
    expect(s.choose(1)).toBeUndefined()
    expect(s.trains[0]!.order).toContain('quay')
    expect(s.issue).toBeUndefined()
    expect(s.path.length).toBeGreaterThan(path.length + 30000)
    const after = s.resultHash
    expect(restore(s).resultHash).toBe(after)
    s.undo()
    s.undo()
    expect(s.routes).toHaveLength(1)
    expect(s.issue).toBeUndefined()
    s.undo()
    expect(s.state.cash).toBe(cash)
    expect(s.resultHash).toBe(before)
    for (let i = 0; i < 3; i++) s.redo()
    expect(s.resultHash).toBe(after)
    for (const id of ['s2', 's3']) {
      expect(section(s.plan, id).fixed).toBe(false)
      expect(s.commit({ kind: 'reshape', id, bend: -200 })).toBeUndefined()
      expect(s.issue).toBeUndefined()
      expect(s.path.length).not.toBe(s.routes[0]!.length)
    }
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(s.trains[1]!.order).toContain('quay')
    expect(s.service!.roads.kestrel.stops.quay).toBeGreaterThan(0)
    expect(restore(s).resultHash).toBe(s.resultHash)
  })

  it('offers a real lakeside cut when a train occupies the usual turnout at sunrise', () => {
    // This company spent its rescue in Pioneer. Its first Industrial
    // morning starts in the middle of unloading at Brook Meadow.
    const result = campaign(21, true)
    expect(result.days.filter(d => d.era === 1).map(d => d.exports)).toEqual([4, 8, 4])
    const { snapshot } = result
    const index = snapshot.edits.findIndex(cmd => cmd.kind === 'build' && cmd.to === 'landing')
    const s = Session.recover({ ...snapshot, edits: snapshot.edits.slice(0, index), phase: 'planning', tick: 0 })
    expect(s.trains[0]).toMatchObject({ at: 'mill', activity: 'unloading' })
    const train = structuredClone(s.trains[0]), before = s.resultHash, route = s.path.samples
    for (const link of quayLinks) expect(s.commit(link)).toBeUndefined()
    expect(s.quoteRoute(1)).toMatchObject({ ok: true, affected: ['Chestnut returns to Sawmill with cargo intact'] })
    expect(s.choose(1)).toBeUndefined()
    expect(s.trains[0]).toMatchObject({ cargo: train!.cargo, activity: 'unloading', since: train!.since })
    expect(s.trains[0]!.block).toBeUndefined()
    s.undo()
    s.undo()
    s.undo()
    const ed = new Editor(s, () => {})
    const view = new View()
    view.resize(640, 360, 48, 60)
    view.expanded = true
    view.zoom = 1.2
    view.focus(17.8, 1)
    expect(ed.open.map(p => p.id)).toEqual(['shore-cut', 'landing'])
    expect(ed.connection!.from).toMatchObject({ edge: 'shore' })
    expect(s.resultHash).toBe(before)
    for (const pin of ed.open) {
      ed.snapNext(1)
      expect(ed.cursor).toMatchObject({ x: pin.x, y: pin.y })
      const target = ed.pick(view, marker(view, pin), 32)
      expect(ed.isOpen(target)).toBe(true)
      ed.begin(target)
    }
    expect(ed.preview).toMatchObject({ ok: true, price: 96, affected: [] })
    ed.confirm()
    expect(s.path.samples).toEqual(route)
    expect(s.trains[0]).toEqual(train)
    expect(ed.open.map(p => p.id)).toEqual(['quay', 'rise'])
    expect(s.commit(quayLinks[1])).toBeUndefined()
    expect(s.choose(1)).toBeUndefined()
    expect(s.trains[0]).toEqual({ ...train, order: ['alder', 'mill', 'quay', 'pine'] })
    expect(restore(s).resultHash).toBe(s.resultHash)
  })

  it.each([
    { edge: 's2', index: 36, to: 'landing', bend: -2000 },
    { edge: 's3', index: 104, to: 'quay', bend: 2200 },
  ])('can split $edge into a passing loop and dispatch opposing trains over either arm', ({ edge, index, to, bend }) => {
    const s = industrial()
    s.draft('full')
    s.draft('express')
    for (const link of quayLinks) expect(s.commit(link)).toBeUndefined()
    expect(s.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(s.choose(1)).toBeUndefined()
    const hash = s.resultHash, original = s.path.length
    expect(s.commit({ kind: 'build', from: { edge, index }, to, bend })).toBeUndefined()
    expect(s.routes).toHaveLength(3)
    expect(s.routes[1]!.length).toBe(original)
    expect(s.routes[2]!.length).toBeGreaterThan(original)
    s.undo()
    expect(s.resultHash).toBe(hash)
    s.redo()
    const restored = restore(s)
    expect(restored.resultHash).toBe(s.resultHash)
    for (const line of [1, 2]) {
      const run = restore(s)
      expect(run.choose(line)).toBeUndefined()
      expect(run.issue).toBeUndefined()
      expect(run.dispatch()).toBe(true)
      const waits = new Set<string>()
      for (let tick = 0; tick < freight.dayTicks && !run.completed; tick++) {
        run.advance(50)
        for (const t of run.trains) if (t.activity === 'traffic') waits.add(trainStatus(t, run.state, false, run.service))
      }
      expect(run.completed).toBe(true)
      expect(waits).toContain('Traffic · East viaduct')
      expect(waits).not.toContain('Traffic · Brook bridge')
      expect(run.paper!.engines.every(t => t.trips > 0)).toBe(true)
      expect(run.paper!.deliveries.some(d => d.to === 'quay')).toBe(true)
    }
  })

  it('scores a player-built Steamship route and changes the winning topology when Scenic is ranked', () => {
    const result = campaign(1830, true, 4, true)
    expect(result.branch).toBe(415)
    expect(result.days.slice(3, 6).map(d => d.exports)).toEqual([4, 4, 8])
    expect(result.days[5]!.event).toEqual({ id: 'steamship', count: 8, reward: 520 })
    expect(result.days[5]!.badges.map(p => p.rank)).toEqual([2, 3, 2, 1])
    for (const rank of [undefined, 2] as const) {
      const scores = [0, company.scenicBend].map(bend => {
        const s = opening()
        closeDay(s, 4)
        s.accept()
        s.draft()
        if (rank) s.company.badges = [pin('scenic', rank)]
        if (bend) {
          expect(s.commit({ ...gap, bend })).toBeUndefined()
          expect(s.routes).toHaveLength(2)
          expect(s.choose(1)).toBeUndefined()
        }
        expect(s.commit({ kind: 'wagon', buy: true })).toBeUndefined()
        closeDay(s, 4)
        return BigInt(s.paper!.valuation)
      })
      expect(scores[1]! > scores[0]!).toBe(!!rank)
    }
  })
})
