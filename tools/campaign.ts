import { strict as assert } from 'node:assert'
import { Session, type Speed } from '../src/session/session.ts'
import { company, eraAt, rankOf, slotCount, type Badge } from '../src/content/company.ts'
import { rulesHash } from '../src/content/freight.ts'
import { buildId } from '../src/content/table.ts'
import { fingerprint } from '../src/sim/seed.ts'
import { pavilionLinks, quayLinks } from '../src/sim/network.ts'
import { quayApproach } from '../src/sim/planning.ts'
import { baseline } from '../src/sim/replay.ts'

export function closeDay(s: Session, speed: Speed) {
  assert.ok(s.dispatch(), s.issue)
  s.setSpeed(speed)
  const steps = [23, 8, 94, 12, 17, 175, 6, 241]
  for (let i = 0; !s.completed; ++i) {
    assert.ok(i < 2000, 'Dispatch exceeded the tick budget')
    s.advance(steps[i % steps.length]!)
  }
  return { hash: s.lastHash, ledger: fingerprint(s.run!.ledger), offers: fingerprint(s.company) }
}

// Use ordinary decisions throughout. On other seeds these priorities can
// produce quite different drafts and results, including a failed company.
export function campaign(seed: number, strategy: boolean | 'golden', speed: Speed = 4, rewind = false) {
  const scenic = !!strategy, golden = strategy === 'golden'
  const s = new Session(seed)
  const priority: Badge[] = scenic
    ? ['scenic', 'master', 'full', 'express', 'history', 'distance', 'hoist', 'boiler', 'contract']
    : ['full', 'master', 'history', 'distance', 'express', 'hoist', 'boiler', 'contract']
  assert.ok(s.selectEvent('fair'))
  for (const cmd of baseline) assert.equal(s.commit(cmd), undefined)
  const days = []
  let branch = 0, terrace = 0
  const ids = new Set<string>()
  while (s.phase !== 'victory' && s.phase !== 'defeat') {
    assert.ok(days.length < 11)
    if (s.phase === 'rescue') assert.ok(s.restructure('mortgage'))
    if (s.phase === 'newspaper') {
      assert.ok(s.readNews())
      assert.ok(s.selectEvent(s.company.era === 2 ? golden ? 'regatta' : 'exhibition' : scenic ? 'steamship' : 'roof'))
    }
    const c = s.company
    if (golden && s.company.era === 2 && !priority.includes('excursion')) priority.splice(2, 0, 'excursion', 'joiner', 'timetable', 'comfort')
    const drafts = []
    while (s.phase === 'draft') {
      // First fill the strip with complementary badges. Then improve
      // the best available effect or pivot out of a weaker choice.
      const options = priority.filter(id => c.draft.includes(id))
      const room = c.badges.length < slotCount(c.era)
      const newPin = options.find(id => !rankOf(c.badges, id))
      const upgrade = options.find(id => rankOf(c.badges, id))
      const last = priority.toReversed().find(id => rankOf(c.badges, id))
      const replace = !room && !upgrade && newPin && last && priority.indexOf(newPin) < priority.indexOf(last)
        ? c.badges.findIndex(p => p.id === last) : undefined
      const pick = room ? newPin ?? upgrade : upgrade ?? (replace !== undefined ? newPin : undefined)
      const offers = [...c.draft]
      assert.ok(s.draft(pick, replace))
      drafts.push({ offers, pick: pick ?? 'skip', replace, rank: pick && rankOf(c.badges, pick) })
    }
    if (!c.era && c.day === 2) {
      if (scenic) assert.equal(s.commit({ kind: 'reshape', id: 's1', bend: company.scenicBend }), undefined)
      assert.equal(s.commit({ kind: 'wagon', buy: true }), undefined)
    }
    if (c.era && scenic && !branch) {
      for (const link of [quayApproach(s.revision), { ...quayLinks[1], bend: -200 }]) {
        const quote = s.quote(link)
        if (!quote.ok) break
        assert.equal(s.commit(link), undefined)
        branch += quote.price
      }
    }
    if (c.era && !c.rebuilt && s.state.cash >= company.rebuild.price) {
      assert.equal(s.commit({ kind: 'rebuild', buy: true }), undefined)
    }
    if (c.era && scenic && !s.routes[s.choice]!.edges.includes('wharf')) {
      // Connecting the branch can leave the previous service selected.
      const route = s.routes.findIndex(r => r.edges.includes('wharf'))
      if (route >= 0) {
        const error = s.choose(route)
        if (seed === 1830) assert.equal(error, undefined)
      }
    }
    if (c.era === 2 && golden && !terrace) {
      for (const link of pavilionLinks) {
        const quote = s.quote(link)
        if (!quote.ok || s.commit(link)) break
        terrace += quote.price
      }
      const route = s.routes.findIndex(r => r.edges.includes('excursion') && r.edges.includes('wharf'))
      if (route >= 0) assert.equal(s.choose(route), undefined)
      for (const cmd of [{ kind: 'industry', industry: 'joinery', site: 'hollow' },
        { kind: 'sovereign', buy: true }, { kind: 'coach', buy: true }, { kind: 'engine', buy: true }] as const) {
        const error = s.commit(cmd)
        if (seed === 1830) assert.equal(error, undefined)
      }
    }
    const watch = s.watch, before = fingerprint([s.state, s.records])
    const day = closeDay(s, speed)
    if (rewind && watch && (!c.era || c.day === 3)) {
      assert.ok(s.rewind())
      assert.equal(fingerprint([s.state, s.records]), before)
      assert.deepEqual(closeDay(s, speed), day)
      assert.equal(s.rewind(), false)
    }
    for (const entry of s.run!.ledger.entries) {
      assert.ok(!ids.has(entry.id), 'Duplicate entry ' + entry.id)
      ids.add(entry.id)
    }
    const length = s.path.length, quay = s.service!.roads.chestnut.stops.quay >= 0
    const { units, fares } = s.paper!
    const pavilion = s.paper!.deliveries.reduce((sum, d) => sum + (d.to === 'pavilion' ? d.lot.count : 0), 0)
    const exports = s.paper!.deliveries.filter(d => d.to === 'quay').length
    assert.ok(s.accept())
    assert.equal(s.accept(), false)
    days.push({ ...day, ...s.records.at(-1)!, length, quay, exports, units, fares, pavilion, slots: slotCount(c.era), drafts, nextOffers: fingerprint(s.company) })
  }
  return { buildId, contentHash: rulesHash, ...s.charter, seed, route: golden ? 'golden' : scenic ? 'scenic' : 'direct',
    days, branch, terrace, result: s.phase, finalHash: s.resultHash, snapshot: s.snapshot() }
}

export function compareRoutes(seed: number) {
  return ([false, true, 'golden'] as const).map(scenic => {
    const normal = campaign(seed, scenic, 1)
    const fast = campaign(seed, scenic, 4)
    const repeated = campaign(seed, scenic, 4, true)
    for (const other of [fast, repeated]) {
      assert.deepEqual(other.days, normal.days)
      assert.equal(other.finalHash, normal.finalHash)
    }
    if (seed === 1830) {
      assert.equal(normal.result, 'victory')
      assert.equal(normal.days.at(-1)!.badges.length, 5)
      assert.ok(normal.days.some(day => day.badges.some(p => p.rank > 1)))
      assert.equal(normal.days.some(day => day.exports > 0), !!scenic)
      assert.equal(Session.recover(repeated.snapshot).resultHash, normal.finalHash)
    }
    const { snapshot: _journal, ...report } = normal
    return report
  })
}

// Balance probe for all three strategies. Count actual sales
// separately from choosing a route, and keep the misses reproducible.
export function sweepRoutes(first: number) {
  const count = 100
  assert.ok(Number.isSafeInteger(first + count - 1), 'Sweep exceeds the safe seed range')
  return ([false, true, 'golden'] as const).map(scenic => {
    let pioneer = 0, industrial = 0, golden = 0, excursions = 0, millwork = 0, nineDays = 0, saved = 0, built = 0, exported = 0
    const defeats = [], missedQuay = []
    const growth: bigint[] = []
    const metAtSunset = [0, 0, 0]
    for (let i = 0; i < count; ++i) {
      const seed = first + i
      const { days, branch, result } = campaign(seed, scenic)
      if (days.some(d => !d.rescue && d.era === 0 && d.eraDay === 3 && BigInt(d.growth) >= eraAt(0).target)) ++pioneer
      if (days.some(d => !d.rescue && d.era === 1 && d.eraDay === 3 && BigInt(d.growth) >= eraAt(1).target)) ++industrial
      if (days.some(d => !d.rescue && d.era === 2 && d.eraDay === 3 && BigInt(d.growth) >= eraAt(2).target)) ++golden
      const finalEra = days.filter(d => d.era === 2 && !d.rescue)
      for (const [index, d] of finalEra.entries()) {
        if (BigInt(d.growth) >= eraAt(2).target) metAtSunset[index]!++
      }
      if (finalEra.length) growth.push(BigInt(finalEra.at(-1)!.growth))
      if (days.some(d => d.pavilion)) ++excursions
      if (days.some(d => d.units.millwork)) ++millwork
      if (result === 'defeat') defeats.push(seed)
      else if (days.some(d => d.rescue)) ++saved
      else ++nineDays
      if (branch) ++built
      if (days.some(d => d.exports)) ++exported
      else if (scenic && days.some(d => d.era)) missedQuay.push(seed)
    }
    // Keep the full three-day distribution separate from rescue results.
    // Reference cuts use the same decisions, grants and equipment.
    growth.sort((a, b) => a < b ? -1 : a > b ? 1 : 0)
    const percentile = (p: number) => growth[Math.ceil(growth.length * p) - 1]?.toString()
    const thresholds = [1000000, eraAt(2).target, 1562500, 2500000].map(target =>
      ({ target, met: growth.filter(g => g >= target).length }))
    assert.equal(golden, metAtSunset[2])
    return { first, count, route: scenic === 'golden' ? 'golden' : scenic ? 'scenic' : 'direct', pioneer, industrial,
      golden, excursions, millwork, nineDays, saved, victories: nineDays + saved, built, exported, missedQuay, defeats,
      goldenAge: { entrants: growth.length, metAtSunset, p25: percentile(.25), median: percentile(.5), p75: percentile(.75), thresholds } }
  })
}

// Exercise both kinds of failure via the same decisions available at the
// table. Keep the watch for the rescue itself and any later Industrial day.
export function compareRecovery(seed = 1830) {
  function play(wagon: boolean, speed: Speed, rewind: boolean) {
    const s = new Session(seed)
    assert.ok(s.selectEvent('canal'))
    for (const cmd of baseline) assert.equal(s.commit(cmd), undefined)
    const days = []
    let sacrifice = ''
    while (s.phase !== 'defeat' && s.phase !== 'victory') {
      assert.ok(days.length < 11)
      if (s.phase === 'rescue') {
        sacrifice = wagon && rankOf(s.company.badges, 'boiler') ? 'boiler' : 'mortgage'
        assert.ok(s.restructure(sacrifice))
        assert.equal(s.restructure(sacrifice), false)
      }
      if (s.phase === 'newspaper') {
        assert.ok(s.readNews())
        assert.ok(s.selectEvent('roof'))
      }
      while (s.phase === 'draft') {
        const boiler = s.state.day === 3 && s.company.draft.includes('boiler')
        assert.ok(s.draft(boiler ? 'boiler' : undefined))
      }
      if (wagon && s.state.day === 2) assert.equal(s.commit({ kind: 'wagon', buy: true }), undefined)
      const before = s.resultHash, replay = rewind && s.watch && (s.company.rescue || s.company.era === 1)
      const result = closeDay(s, speed)
      if (replay) {
        assert.ok(s.rewind())
        assert.equal(s.resultHash, before)
        assert.deepEqual(closeDay(s, speed), result)
        assert.equal(s.rewind(), false)
      }
      assert.ok(s.accept())
      days.push({ ...s.records.at(-1)!, ...result })
    }
    const finalHash = s.resultHash, outcome = s.phase
    const recovered = Session.recover(JSON.parse(JSON.stringify(s.snapshot())))
    assert.equal(recovered.resultHash, finalHash)
    assert.ok(recovered.restart())
    const fresh = new Session(seed)
    assert.deepEqual(recovered.snapshot(), fresh.snapshot())
    assert.equal(recovered.resultHash, fresh.resultHash)
    return { ...s.charter, seed, wagon, sacrifice, days, outcome, finalHash, restartHash: recovered.resultHash }
  }
  return [false, true].map(wagon => {
    const normal = play(wagon, 1, false)
    assert.deepEqual(play(wagon, 4, false), normal)
    assert.deepEqual(play(wagon, 4, true), normal)
    if (seed === 1830) {
      assert.equal(normal.outcome, 'defeat')
      assert.equal(normal.days.length, wagon ? 7 : 4)
      assert.equal(normal.days.filter(d => d.rescue).length, 1)
    }
    return normal
  })
}
