import { buildId } from '../content/table.ts'
import { rulesHash, rulesVersion } from '../content/freight.ts'
import { classic, isClassic, type Charter } from '../content/companies.ts'
import { gap } from './network.ts'
import { fingerprint } from './seed.ts'
import { type Command, beginPlan, changePlan, routeIssue } from './planning.ts'
import { startingRailway, startDay, tick, type Railway, type Run } from './day.ts'
import { receipt } from './receipt.ts'
import { hz } from './motion.ts'

// The published C+ fingerprint is a comparison of physical and economic
// outcomes. Keep that exact projection for the classic charter. D1 saves
// separately verify the complete state, including identity and histories.
const classicBuild = 'ironwood-c+/0.3.1'
const archived = (state: Railway) => isClassic(state) && !state.golden
export const outcomeContent = (state: Railway) => archived(state) ? 'a3841bf1' : rulesHash
export function outcomeState(state: Railway) {
  if (!archived(state)) return state
  const { companyId: _id, difficulty: _mode, ...railway } = state
  return { ...railway, trains: railway.trains.map(({ history: _book, ...t }) => t) }
}

export function hashRun(run: Run) {
  const { state, ledger, service, ...day } = run
  if (archived(state)) {
    const original = (id: 'chestnut' | 'kestrel') => {
      const { millwork: _crates, passengers: _fares, ...stats } = day.stats[id]
      return stats
    }
    const stats = { chestnut: original('chestnut'), kestrel: original('kestrel') }
    return fingerprint([classicBuild, outcomeContent(state), state.trains.map(t => service.roads[t.id].key),
      outcomeState(state), ledger.entries, ledger.operations, { ...day, stats }])
  }
  return fingerprint([buildId, outcomeContent(state),
    state.trains.map(t => service.roads[t.id].key), outcomeState(state), ledger.entries, ledger.operations, day])
}

export const baseline: Command[] = [gap, { kind: 'mill', site: 'meadow' }]
export const improved: Command[] = [...baseline, { kind: 'wagon', buy: true }]
export const opposing: Command[] = [...baseline, { kind: 'engine', buy: true }]
export function replay(seed = 1830, edits: Command[] = baseline, choice?: number, charter: Charter = classic) {
  let rev = beginPlan(seed, undefined, startingRailway(seed, charter))
  rev.state.company.event = 'fair'
  const commands: Command[] = choice === undefined ? edits : [...edits, { kind: 'route', choice }]
  for (const edit of commands) {
    const result = changePlan(rev, edit)
    if (!result.ok) throw new Error(result.reason)
    rev = result.revision
  }
  const issue = routeIssue(rev)
  if (issue) throw new Error(issue)
  const run = startDay(rev.state, rev.service!)
  const hashes = [hashRun(run)]
  while (!run.done) {
    tick(run)
    if (run.ticks % hz === 0 || run.done) hashes.push(hashRun(run))
  }
  const paper = receipt(run)
  return {
    buildId, contentHash: rulesHash, rules: rulesVersion, ...charter, seed, initial: 'willowmere', commands,
    ticks: run.ticks, lengthMm: rev.routes[rev.choice]!.length, calls: run.calls,
    trains: run.state.trains, cash: paper.closingCash, valuation: paper.closingValue,
    units: paper.units, net: paper.net, observation: paper.observation, hashes,
  }
}
