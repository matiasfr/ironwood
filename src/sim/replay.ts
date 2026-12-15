import { buildId } from '../content/table.ts'
import { freight, rulesHash } from '../content/freight.ts'
import { gap } from './network.ts'
import { fingerprint } from './seed.ts'
import { type Command, beginPlan, changePlan, routeIssue } from './planning.ts'
import { startDay, tick, type Run } from './day.ts'
import { receipt } from './receipt.ts'
import { hz } from './motion.ts'

export function hashRun(run: Run) {
  const { state, ledger, service, ...day } = run
  return fingerprint([buildId, rulesHash, state.trains.map(t => service.roads[t.id].key), state, ledger.entries, ledger.operations, day])
}

export const baseline: Command[] = [gap, { kind: 'mill', site: 'meadow' }]
export const improved: Command[] = [...baseline, { kind: 'wagon', buy: true }]
export const opposing: Command[] = [...baseline, { kind: 'engine', buy: true }]
export function replay(seed = 1830, edits: Command[] = baseline, choice?: number) {
  let rev = beginPlan(seed)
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
    buildId, contentHash: rulesHash, rules: freight.version, seed, initial: 'willowmere', commands,
    ticks: run.ticks, lengthMm: rev.routes[rev.choice]!.length, calls: run.calls,
    trains: run.state.trains, cash: paper.closingCash, valuation: paper.closingValue,
    units: paper.units, net: paper.net, observation: paper.observation, hashes,
  }
}
