import { buildId, contentHash } from '../content/table.ts'
import { gap, type Edit, propose, startingPlan } from './network.ts'
import { depart, tick, hashRun } from './motion.ts'

export function replay(seed = 1830, edits: Edit[] = [{ ...gap, bend: 1000 }], choice = 0) {
  let plan = startingPlan()
  for (const edit of edits) {
    const result = propose(plan, edit)
    if (!result.ok) throw new Error(result.reason)
    plan = result.plan
  }
  const run = depart(plan, seed, choice)
  const hashes = [hashRun(run)]
  while (!run.done) {
    tick(run)
    if (run.ticks % 20 === 0 || run.done) hashes.push(hashRun(run))
  }
  return {
    buildId, contentHash, rules: 1, seed, initial: 'willowmere', edits, choice,
    ticks: run.ticks, lengthMm: run.distance, stops: run.stops, hashes,
  }
}
