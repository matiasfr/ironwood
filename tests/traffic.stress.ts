// Longer deterministic trial, separate from the inner development loop.
// Exercise planning edits with moving trains and unfinished transfers at sunset.
import assert from 'node:assert/strict'
import { company as pack } from '../src/content/company.ts'
import { type Stop, millSites, freight } from '../src/content/freight.ts'
import { Session } from '../src/session/session.ts'
import { baseline } from '../src/sim/replay.ts'
import { closeDay } from '../tools/campaign.ts'
import { Endurance } from './timber.ts'
import { type Run, capacity, nextBlock, orderError, receivingSpace, yardLimit } from '../src/sim/day.ts'
import { tickMs } from '../src/sim/motion.ts'
import { quantity } from '../src/sim/ledger.ts'
import { type Command } from '../src/sim/planning.ts'
import { type Target, gap, pavilionLinks, quayLinks } from '../src/sim/network.ts'
import { drawTrack } from '../src/sim/routing.ts'
import { next } from '../src/sim/seed.ts'
import { bodies, separation } from './clearance.ts'
import { goldenMorning } from './golden.ts'
import { atBrookBridge } from './occupied.ts'

const orders: Stop[][] = [
  ['alder', 'mill', 'pine'], ['mill', 'pine', 'alder'], ['pine', 'alder', 'mill'],
  ['alder', 'pine', 'mill'], ['mill', 'alder', 'pine'], ['pine', 'mill', 'alder'],
  ['alder', 'mill'], ['mill', 'alder'], ['mill', 'pine'], ['pine', 'mill'],
]
const seed = 1830
let rng = seed
function pick<T>(options: readonly T[]) {
  rng = next(rng)
  return options[rng % options.length]!
}

let ticks = 0, days = 0, deliveries = 0, edits = 0
let fares = 0, excursions = 0, crates = 0, boards = 0, royalBuffer = Infinity
let buffers = Infinity, bodywork = Infinity
const longest = { traffic: 0, supply: 0, queued: 0 }
const start = performance.now()
let quayDeliveries = 0, quayDays = 0, kestrelExports = 0, branchBuilds = 0
function checkClearance({ state, service }: Run) {
  const held = new Set<string>()
  for (const t of state.trains) if (t.block) {
    for (const key of service.roads[t.id].blocks[t.block].resources) {
      assert.ok(!held.has(key), 'Two engines own ' + key)
      held.add(key)
    }
  }
  const stock = state.trains.flatMap(t => bodies(service.roads[t.id], t, state.company.rebuilt))
  for (let i = 0; i < stock.length; i++) for (let j = 0; j < i; j++) {
    const d = separation(stock[i]!, stock[j]!)
    assert.ok(d > 0, 'Overlap between vehicles ' + i + ' and ' + j)
    if (stock[i]!.id === stock[j]!.id) bodywork = Math.min(bodywork, d)
    else {
      buffers = Math.min(buffers, d)
      if (stock[i]!.id === 'sovereign' || stock[j]!.id === 'sovereign') royalBuffer = Math.min(royalBuffer, d)
    }
  }
}

function inspect(game: Session, ids: Set<string>, trial: number, day: number) {
  try {
    assert.ok(game.dispatch(), game.issue)
    const run = game.run!
    checkClearance(run) // Include every returned train before the first tick.
    while (!run.done) {
      game.advance(tickMs)
      ticks++
      const { state: s, service } = run
      assert.ok(s.quayOrders >= 0 && s.quayStock >= 0 && s.quayStock <= freight.stores.market)
      checkClearance(run)
      const onboard = s.trains.reduce((n, t) => n + (t.id === 'sovereign' ? 0 : quantity(t.cargo)), 0)
      const g = s.golden
      if (g) {
        const royal = s.trains.find(t => t.id === 'sovereign')!
        assert.equal(g.arrived + quantity(royal.cargo), g.nextTicket - 1)
        assert.ok(quantity(g.intake) <= yardLimit && quantity(g.millwork) <= yardLimit)
        for (const party of royal.cargo) assert.ok(party.destination && party.destination !== party.from && royal.order.includes(party.destination))
      }
      const works = g ? quantity(g.intake) + quantity(g.millwork) : 0
      assert.equal(quantity(s.forest) + quantity(s.logs) + quantity(s.lumber) + works + onboard + s.delivered, s.nextLog - 1)
      assert.ok(receivingSpace(s) >= 0 && quantity(s.lumber) <= yardLimit && s.demand >= 0)
      for (const t of s.trains) {
        assert.equal(orderError(t.order, t), undefined)
        assert.ok(t.order.includes(t.next))
        assert.ok(quantity(t.cargo) <= capacity(t))
        assert.ok(t.cargo.every(lot => lot.stage === t.cargo[0]!.stage))
        // A stopped train must be waiting for an actual movement, never
        // for another train that also needs a grant.
        if (t.activity === 'traffic') {
          const wanted = service.roads[t.id].blocks[nextBlock(t)].resources
          assert.ok(!t.block && s.trains.some(q => q.block && q.activity !== 'traffic' &&
            service.roads[q.id].blocks[q.block].resources.some(r => wanted.includes(r))), 'Traffic wait without a shared resource')
        }
        if (t.activity === 'moving') assert.ok(t.block)
        else if (t.activity === 'traffic' || t.activity === 'supply' || t.activity === 'queued') {
          longest[t.activity] = Math.max(longest[t.activity], s.elapsed - t.since)
        }
      }
    }
    for (const entry of run.ledger.entries) {
      assert.ok(!ids.has(entry.id), 'Duplicate entry ' + entry.id)
      ids.add(entry.id)
      if (entry.kind === 'fare') {
        fares += entry.lot.count
        if (entry.to === 'pavilion') excursions += entry.lot.count
      }
      if (entry.kind === 'freight') {
        if (entry.to === 'joinery') boards++
        if (entry.lot.stage === 'millwork') crates++
        deliveries++
        if (entry.to === 'quay') {
          quayDeliveries++
          if (entry.engine === 'kestrel') kestrelExports++
        }
      }
    }
    for (const t of run.state.trains) assert.ok(run.stats[t.id].trips > 0, 'Stalled ' + t.id)
    assert.ok(game.accept())
    days++
  } catch (err) {
    console.error(JSON.stringify({ trial, day, tick: game.ticks, trains: game.trains, departure: game.snapshot() }))
    throw err
  }
}

for (let trial = 0; trial < 20; ++trial) {
  const game = new Endurance(seed, 1000)
  const ids = new Set<string>()
  assert.equal(game.commit(gap), undefined)
  assert.equal(game.commit({ kind: 'mill', site: pick(millSites) }), undefined)
  assert.equal(game.commit({ kind: 'engine', buy: true }), undefined)
  for (let day = 1; day <= 12; ++day) {
    const candidates: Command[] = [
      { ...gap, bend: 1400 }, { kind: 'mill', site: pick(['meadow', 'hollow', 'orchard'] as const) },
      { kind: 'route', choice: pick([0, 1]) },
      { kind: 'order', engine: 'chestnut', stops: pick(orders) }, { kind: 'order', engine: 'kestrel', stops: pick(orders) },
      { kind: 'engine', buy: game.trains.length === 1 }, { kind: 'wagon', buy: game.trains[0]!.wagons === 1 },
      { kind: 'reshape', id: pick(['s1', 'shore', 'westbend', 'meadow', 's2']), bend: pick([-300, 0, 100, 200, 400]) },
    ]
    for (let i = 0; i < 6; ++i) {
      const plan = game.revision
      if (game.commit(pick(candidates))) { assert.equal(game.revision, plan); continue }
      if (game.issue) { game.undo(); continue }
      if (game.revision !== plan) edits++
    }
    inspect(game, ids, trial, day)
  }
}
// Enter the Industrial table by playing three ordinary dispatches, then
// vary the buyer, orders, site, traffic, track, hires and moving cutovers.
// Keep the B endurance stream intact for comparisons with previous runs.
const timberDays = days
const quayOrders: Stop[][] = [
  ['alder', 'mill', 'quay', 'pine'], ['quay', 'mill', 'alder'], ['alder', 'mill', 'quay'],
  ['mill', 'pine', 'quay', 'alder'], ['pine', 'quay', 'mill'], ['mill', 'quay'],
]
for (let trial = 0; trial < 24; trial++) {
  const game = new Session(seed), ids = new Set<string>()
  const scenic = trial % 2 === 0
  assert.ok(game.selectEvent('fair'))
  for (const command of baseline) assert.equal(game.commit(command), undefined)
  for (let day = 1; day <= 3; day++) {
    closeDay(game, 4)
    for (const entry of game.run!.ledger.entries) ids.add(entry.id)
    assert.ok(game.accept())
    if (day === 1) {
      assert.ok(game.draft(scenic ? 'scenic' : 'hoist'))
      if (scenic) assert.equal(game.commit({ kind: 'reshape', id: 's1', bend: 1400 }), undefined)
      assert.equal(game.commit({ kind: 'wagon', buy: true }), undefined)
    } else if (day === 2) assert.ok(game.draft(scenic ? 'master' : 'full'))
  }
  assert.ok(game.readNews() && game.selectEvent('steamship'))
  for (let day = 4; day <= 6; day++) {
    const company = game.company
    while (game.phase === 'draft') {
      const gear = company.draft.find(id => id === 'express' || id === 'boiler' || id === 'hoist')
      const replace = gear && company.badges.length === 4 && !company.badges.some(p => p.id === gear)
      assert.ok(game.draft(gear, replace ? 0 : undefined))
    }
    if (day === 4) {
      const reverse = trial % 4 === 0
      for (const link of quayLinks) {
        const bend = link.from === 'bend' ? (trial % 3 - 1) * 200 : (trial % 5 - 2) * 400
        const edit = reverse ? { ...link, bend: -bend, from: link.to, to: link.from } : { ...link, bend }
        assert.equal(game.commit(edit), undefined)
        assert.equal(game.issue, undefined)
      }
      branchBuilds++
      if (trial % 3 !== 1 && game.state.cash >= pack.rebuild.price) assert.equal(game.commit({ kind: 'rebuild', buy: true }), undefined)
      if (game.state.cash >= freight.enginePrice) assert.equal(game.commit({ kind: 'engine', buy: true }), undefined)
      assert.equal(game.choose(1), undefined)
      assert.equal(game.issue, undefined)
    }
    const changes: Command[] = [
      { kind: 'route', choice: pick([0, 1]) }, { kind: 'mill', site: pick(millSites) },
      { kind: 'order', engine: 'chestnut', stops: pick(quayOrders) },
      { kind: 'order', engine: 'kestrel', stops: pick(quayOrders) },
      { kind: 'engine', buy: true },
      { kind: 'reshape', id: 's3', bend: pick([0, -600, 400, 900]) },
      { kind: 'hire', item: pick(company.offers), buy: true },
      { kind: 'reshape', id: pick(['s1', 'shore', 'ridge', 'meadow']), bend: pick([1400, 0, -400, 300]) },
    ]
    for (let i = 0; i < 5; i++) {
      const revision = game.revision
      if (game.commit(pick(changes))) { assert.equal(game.revision, revision); continue }
      if (game.issue) { game.undo(); continue }
      if (game.revision !== revision) edits++
    }
    if (game.routes[game.choice]!.edges.includes('wharf')) quayDays++
    inspect(game, ids, trial, day)
  }
}
assert.ok(quayDays > 0 && quayDeliveries > kestrelExports && kestrelExports > 0 && branchBuilds === 24)
// Park Kestrel on the bridge points with logs aboard and Chestnut at Pine.
// First throw the standard loop, then split every feasible test position
// along East curve, alternating which end the player starts drawing from.
let assistedReturns = 0, displacements = 0
const returns: Target[] = ['rise', ...Array.from({ length: 31 }, (_, i) => ({ edge: 'upper', index: 20 + i }))]
for (const [i, target] of returns.entries()) {
  const game = atBrookBridge(), before = game.state
  assert.equal(game.commit(quayLinks[0]), undefined)
  const { edit, preview } = i % 2 ? drawTrack(game.revision, 'quay', target) : drawTrack(game.revision, target, 'quay')
  if (!preview.ok) assert.fail(preview.reason)
  if (target !== 'rise') { assert.ok(edit.controls); assistedReturns++ }
  displacements += preview.affected.length
  assert.equal(game.commit(edit), undefined)
  edits += 2
  const choice = game.routes.findIndex(r => r.edges.includes('wharf'))
  assert.ok(choice >= 0)
  if (game.choice !== choice) {
    const change = game.quoteRoute(choice)
    assert.ok(change.ok)
    displacements += change.affected.length
    assert.equal(game.choose(choice), undefined)
    edits++
  }
  assert.deepEqual(game.trains.map(t => t.cargo), before.trains.map(t => t.cargo))
  assert.deepEqual(game.state.settled, before.settled)
  assert.equal(game.state.valuation, before.valuation)
  assert.equal(game.issue, undefined)
  quayDays++
  inspect(game, new Set(), 44 + i, 4)
}
assert.equal(assistedReturns, 31)
assert.ok(displacements >= 33)
const industrialDays = days - timberDays
const goldenRoutes = new Set<string>(), fastRoutes = new Set<string>()
let fastDays = 0
// Start with real campaign money and either the original Chestnut or a
// rebuilt Monarch. Exercise both relief roads and both lengths of express,
// projected edits, relocated works, new orders and active sunset returns.
for (let trial = 0; trial < 64; trial++) {
  const fast = trial >= 48
  const game = goldenMorning('planning', 7, trial % 2 === 0), ids = new Set<string>()
  for (const link of pavilionLinks) {
    const bend = link.from === 'hill' ? (trial % 3 - 1) * 300 : 0
    const edit = trial % 4 < 2 ? { ...link, bend } : { ...link, bend: -bend, from: link.to, to: link.from }
    assert.equal(game.commit(edit), undefined)
  }
  assert.equal(game.routes.length, 4)
  const which = Math.floor(trial / 2) % 4
  const choice = game.routes.findIndex(r => r.edges.includes('excursion') === !!(which & 2) && r.edges.includes('wharf') === !!(which & 1))
  assert.equal(game.choose(choice), undefined)
  if (fast) assert.equal(game.commit({ kind: 'mill', site: 'hollow' }), undefined)
  const site = fast ? trial < 56 ? 'meadow' : 'orchard' : 'hollow'
  assert.equal(game.commit({ kind: 'industry', industry: 'joinery', site }), undefined)
  if (trial % 3 === 0) assert.equal(game.commit({ kind: 'engine', buy: true }), undefined)
  assert.equal(game.commit({ kind: 'sovereign', buy: true }), undefined)
  if (trial % 3 !== 0) assert.equal(game.commit({ kind: 'coach', buy: true }), undefined)
  if (game.trains.length < 3) assert.equal(game.commit({ kind: 'engine', buy: true }), undefined)
  for (let day = 7; day <= 9; day++) {
    while (game.phase === 'draft') assert.ok(game.draft(game.company.draft.find(id =>
      ['express', 'boiler', 'hoist', 'timetable'].includes(id) && game.company.badges.some(p => p.id === id))))
    // The final sixteen trials put the Joinery upstream of the mill.
    // Force all four Gold engineering effects together, independent of
    // the badge draft, to stress braking distances and short occupations.
    if (fast) {
      game.company.badges = (['express', 'boiler', 'hoist', 'timetable', 'full'] as const).map(id => ({ id, rank: 3 }))
      fastDays++
    }
    const stops = pick(['pine', 'quay'] as const)
    const changes: Command[] = [
      { kind: 'route', choice: pick([0, 1, 2, 3]) },
      { kind: 'order', engine: pick(['chestnut', 'kestrel'] as const), stops: ['alder', 'mill', 'joinery', stops] },
      { kind: 'order', engine: 'sovereign', stops: pick<Stop[]>([['alder', 'pine'], ['pine', 'pavilion'], ['alder', 'pine', 'pavilion']]) },
      { kind: 'reshape', id: pick(['s1', 's3', 's4', 's5', 'westbend', 'ridge']), bend: pick([-300, 0, 300, 500, 1400]) },
      { kind: 'industry', industry: fast ? 'joinery' : 'mill', site: pick(['meadow', 'orchard'] as const) },
      { kind: 'coach', buy: game.trains.find(t => t.id === 'sovereign')!.wagons === 1 },
    ]
    if (day > 7 || !fast && trial > 15) for (let i = 0; i < 6; i++) {
      const revision = game.revision
      if (game.commit(pick(changes))) { assert.equal(game.revision, revision); continue }
      if (game.issue) { game.undo(); continue }
      if (game.revision !== revision) edits++
    }
    const route = game.routes[game.choice]!
    const routes = fast ? fastRoutes : goldenRoutes
    routes.add([game.company.rebuilt, route.edges.includes('excursion'), route.edges.includes('wharf')].join())
    assert.equal(game.trains.length, 3)
    inspect(game, ids, 76 + trial, day)
  }
}
assert.equal(goldenRoutes.size, 8)
assert.equal(fastRoutes.size, 8)
assert.ok(fares > excursions && excursions > 0 && boards >= crates && crates > 0)
assert.ok(longest.traffic < freight.dayTicks)
assert.ok(longest.supply < freight.supplyTimeout)
console.log(JSON.stringify({ seed, days, timberDays, industrialDays, goldenDays: days - timberDays - industrialDays, fastDays, fares, excursions, boards, crates, branchBuilds, assistedReturns, displacements, quayDays, ticks, edits, deliveries, quayDeliveries, kestrelExports, longestWaitAgeTicks: longest,
  minExpressClearanceMm: Math.floor(royalBuffer * 1000), minBodyClearanceMm: Math.floor(bodywork * 1000), minOpposingClearanceMm: Math.floor(buffers * 1000),
  seconds: Number(((performance.now() - start) / 1000).toFixed(2)) }, null, 2))
