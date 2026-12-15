// Longer deterministic trial, separate from the inner development loop.
// Exercise planning edits with moving trains and unfinished transfers at sunset.
import assert from 'node:assert/strict'
import { type Stop, millSites, freight } from '../src/content/freight.ts'
import { Session } from '../src/session/session.ts'
import { capacity, orderError, receivingSpace, yardLimit } from '../src/sim/day.ts'
import { tickMs } from '../src/sim/motion.ts'
import { quantity } from '../src/sim/ledger.ts'
import { type Command } from '../src/sim/planning.ts'
import { gap } from '../src/sim/network.ts'
import { next } from '../src/sim/seed.ts'
import { bodies, separation } from './clearance.ts'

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
for (let trial = 0; trial < 20; ++trial) {
  const game = new Session(seed)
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
    try {
      assert.ok(game.dispatch(), game.issue)
      const run = game.run!
      while (!run.done) {
        game.advance(tickMs)
        ticks++
        const { state: s, service } = run
        const [a, b] = s.trains
        if (a?.block) assert.notEqual(a.block, b?.block)
        const stock = s.trains.flatMap(t => bodies(service.roads[t.id], t))
        for (let i = 0; i < stock.length; i++) for (let j = 0; j < i; j++) {
          const d = separation(stock[i]!, stock[j]!)
          assert.ok(d > 0, 'Overlap between vehicles ' + i + ' and ' + j)
          if (stock[i]!.id === stock[j]!.id) bodywork = Math.min(bodywork, d)
          else buffers = Math.min(buffers, d)
        }
        const onboard = s.trains.reduce((n, t) => n + quantity(t.cargo), 0)
        assert.equal(quantity(s.forest) + quantity(s.logs) + quantity(s.lumber) + onboard + s.delivered, s.nextLog - 1)
        assert.ok(receivingSpace(s) >= 0 && quantity(s.lumber) <= yardLimit && s.demand >= 0)
        for (const t of s.trains) {
          assert.equal(orderError(t.order, t), undefined)
          assert.ok(t.order.includes(t.next))
          assert.ok(quantity(t.cargo) <= capacity(t))
          assert.ok(t.cargo.every(lot => lot.stage === t.cargo[0]!.stage))
          if (t.activity === 'moving') assert.ok(t.block)
          else if (t.activity === 'traffic' || t.activity === 'supply' || t.activity === 'queued') {
            longest[t.activity] = Math.max(longest[t.activity], s.elapsed - t.since)
          }
        }
      }
      for (const entry of run.ledger.entries) {
        assert.ok(!ids.has(entry.id), 'Duplicate entry ' + entry.id)
        ids.add(entry.id)
        if (entry.kind === 'freight') deliveries++
      }
      for (const t of run.state.trains) assert.ok(run.stats[t.id].trips > 0, 'Stalled ' + t.id)
      assert.ok(game.accept())
      days++
    } catch (err) {
      console.error(JSON.stringify({ trial, day, tick: game.ticks, trains: game.trains, departure: game.snapshot() }))
      throw err
    }
  }
}
assert.ok(longest.traffic < freight.dayTicks)
assert.ok(longest.supply < freight.supplyTimeout)
console.log(JSON.stringify({ seed, days, ticks, edits, deliveries, longestWaitAgeTicks: longest,
  minBodyClearanceMm: Math.floor(bodywork * 1000), minOpposingClearanceMm: Math.floor(buffers * 1000),
  seconds: Number(((performance.now() - start) / 1000).toFixed(2)) }, null, 2))
