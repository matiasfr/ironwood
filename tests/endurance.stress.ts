// Run separately with node tests/endurance.stress.ts. Preserve the working
// timetable across sunset, including a backup and restore after six days.
import assert from 'node:assert/strict'
import { byEngine, freight, rulesHash, rulesVersion } from '../src/content/freight.ts'
import { buildId } from '../src/content/table.ts'
import { emptyProfile } from '../src/persistence/profile.ts'
import { capture, exportJSON, importJSON } from '../src/persistence/schema.ts'
import { Session } from '../src/session/session.ts'
import { quantity } from '../src/sim/ledger.ts'
import { tickMs } from '../src/sim/motion.ts'
import { pavilionLinks } from '../src/sim/network.ts'
import type { Command } from '../src/sim/planning.ts'
import { Clearance } from './clearance.ts'
import { goldenMorning } from './golden.ts'

const layouts = [['meadow', 'hollow'], ['orchard', 'hollow'], ['hollow', 'meadow'], ['hollow', 'orchard']] as const
const clearance = new Clearance()
const waits: number[] = []
const results = []
let companies = 0, days = 0, ticks = 0, reloads = 0, longestStationary = 0
let stationTrips = 0, trainDaysBetweenStations = 0, shortestDistanceMm = Infinity

for (const excursion of [false, true]) for (const quay of [false, true]) {
  const line = { excursion, quay, companies: 0, passengers: 0, crates: 0, stationTrips: 0 }
  results.push(line)
  for (const rebuilt of [false, true]) for (const [mill, joinery] of layouts)
    for (const earlyKestrel of [false, true]) for (const coaches of [1, 2]) {
      const id = 'endurance-' + (++companies)
      const context = JSON.stringify({ id, rebuilt, mill, joinery, earlyKestrel, coaches, excursion, quay })
      let game = Session.recover({ ...goldenMorning('planning', 7, rebuilt).snapshot(), difficulty: 'sandbox' })
      const act = (cmd: Command) => assert.equal(game.commit(cmd), undefined, context)
      for (const link of pavilionLinks) act(link)
      const choice = game.routes.findIndex(r => r.edges.includes('excursion') === excursion && r.edges.includes('wharf') === quay)
      assert.ok(choice >= 0)
      assert.equal(game.choose(choice), undefined)
      if (mill !== 'meadow') act({ kind: 'mill', site: mill })
      if (earlyKestrel) act({ kind: 'engine', buy: true })
      act({ kind: 'industry', industry: 'joinery', site: joinery })
      act({ kind: 'sovereign', buy: true })
      if (coaches === 2) act({ kind: 'coach', buy: true })
      if (!earlyKestrel) act({ kind: 'engine', buy: true })
      line.companies++
      const motion = byEngine(() => ({ distance: 0, stationary: 0, wait: 0, between: false }))
      for (const train of game.trains) motion[train.id].distance = train.travelled
      for (let day = 7; day <= 18; day++) {
        while (game.phase === 'draft') assert.ok(game.draft())
        assert.ok(game.dispatch(), game.issue)
        const run = game.run!
        assert.equal(run.state.day, day)
        clearance.check(run)
        while (!run.done) {
          game.advance(tickMs)
          ticks++
          clearance.check(run)
          const { trains, elapsed, golden } = run.state
          for (const t of trains) {
            if (t.id === 'sovereign') assert.equal(golden!.arrived + quantity(t.cargo), golden!.nextTicket - 1)
            const m = motion[t.id]
            if (t.activity === 'traffic') m.wait = Math.max(m.wait, elapsed - t.since)
            m.stationary = t.travelled === m.distance ? m.stationary + 1 : 0
            m.distance = t.travelled
            longestStationary = Math.max(longestStationary, m.stationary)
            assert.ok(m.stationary < freight.dayTicks, context)
          }
        }
        // A long leg can straddle two sunsets. Require real movement on
        // each day and arrival at a main station within any pair of days.
        for (const train of game.trains) {
          const stats = run.stats[train.id], m = motion[train.id]
          assert.ok(stats.distance > 0 && (stats.trips || !m.between), context)
          m.between = !stats.trips
          if (m.between) trainDaysBetweenStations++
          shortestDistanceMm = Math.min(shortestDistanceMm, stats.distance)
          line.stationTrips += stats.trips
          stationTrips += stats.trips
        }
        line.passengers += game.paper!.units.passengers
        line.crates += game.paper!.units.millwork
        assert.ok(game.accept())
        if (day === 12) {
          const copy = importJSON(exportJSON(capture(game, id, emptyProfile()))).session
          assert.equal(copy.resultHash, game.resultHash)
          assert.deepEqual(copy.state, game.state)
          game = copy
          reloads++
        }
        days++
      }
      for (const m of Object.values(motion)) waits.push(m.wait)
    }
  assert.ok(line.passengers > 0 && line.crates > 0 && line.companies === 32)
}
assert.equal(days, 1536)
assert.equal(ticks, days * freight.dayTicks)
assert.equal(reloads, companies)
waits.sort((a, b) => a - b)
console.log(JSON.stringify({ buildId, rulesVersion, rulesHash, seed: 1830, mode: 'sandbox', daysPerCompany: 12,
  companies, days, ticks, reloads, stationTrips, trainDaysBetweenStations, shortestDistanceMm,
  longestStationary, worstWaitByEngineTicks: { median: waits[Math.ceil(.5 * waits.length) - 1],
    p95: waits[Math.ceil(.95 * waits.length) - 1], max: waits.at(-1) },
  ...clearance.millimetres, results }, null, 2))
