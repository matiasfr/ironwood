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
import { type Target, gap, quayLinks } from '../src/sim/network.ts'
import { drawTrack } from '../src/sim/routing.ts'
import { next } from '../src/sim/seed.ts'
import { bodies, separation } from './clearance.ts'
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
let buffers = Infinity, bodywork = Infinity
const longest = { traffic: 0, supply: 0, queued: 0 }
const start = performance.now()
let quayDeliveries = 0, quayDays = 0, kestrelExports = 0, branchBuilds = 0
function checkClearance({ state, service }: Run) {
  const [a, b] = state.trains
  if (a?.block && b?.block) {
    const held = service.roads[a.id].blocks[a.block].resources
    const other = service.roads[b.id].blocks[b.block].resources
    assert.ok(!held.some(r => other.includes(r)), 'Two engines own the same track or mill')
  }
  const stock = state.trains.flatMap(t => bodies(service.roads[t.id], t))
  for (let i = 0; i < stock.length; i++) for (let j = 0; j < i; j++) {
    const d = separation(stock[i]!, stock[j]!)
    assert.ok(d > 0, 'Overlap between vehicles ' + i + ' and ' + j)
    if (stock[i]!.id === stock[j]!.id) bodywork = Math.min(bodywork, d)
    else buffers = Math.min(buffers, d)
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
      const [a, b] = s.trains
      checkClearance(run)
      const onboard = s.trains.reduce((n, t) => n + quantity(t.cargo), 0)
      assert.equal(quantity(s.forest) + quantity(s.logs) + quantity(s.lumber) + onboard + s.delivered, s.nextLog - 1)
      assert.ok(receivingSpace(s) >= 0 && quantity(s.lumber) <= yardLimit && s.demand >= 0)
      for (const t of s.trains) {
        assert.equal(orderError(t.order, t), undefined)
        assert.ok(t.order.includes(t.next))
        assert.ok(quantity(t.cargo) <= capacity(t))
        assert.ok(t.cargo.every(lot => lot.stage === t.cargo[0]!.stage))
        // Every denied request must have a real blocker. With two
        // trains, a holder waiting in turn would be a deadlock.
        if (t.activity === 'traffic') {
          const holder = t === a ? b : a
          assert.ok(!t.block && holder?.block && holder.activity !== 'traffic', 'No active block holder')
          const wanted = service.roads[t.id].blocks[nextBlock(t)].resources
          const held = service.roads[holder.id].blocks[holder.block].resources
          assert.ok(wanted.some(r => held.includes(r)), 'Traffic wait without a shared resource')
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
      if (entry.kind === 'freight') {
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
assert.ok(longest.traffic < freight.dayTicks)
assert.ok(longest.supply < freight.supplyTimeout)
console.log(JSON.stringify({ seed, days, timberDays, industrialDays: days - timberDays, branchBuilds, assistedReturns, displacements, quayDays, ticks, edits, deliveries, quayDeliveries, kestrelExports, longestWaitAgeTicks: longest,
  minBodyClearanceMm: Math.floor(bodywork * 1000), minOpposingClearanceMm: Math.floor(buffers * 1000),
  seconds: Number(((performance.now() - start) / 1000).toFixed(2)) }, null, 2))
