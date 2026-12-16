import { compareRecovery, compareRoutes, sweepRoutes } from './campaign.ts'
import { parseArgs } from 'node:util'
import { baseline, improved, opposing, replay } from '../src/sim/replay.ts'

const { values } = parseArgs({ options: {
  seed: { type: 'string', default: '1830' },
  plan: { type: 'string', default: 'campaign' },
  compare: { type: 'boolean', default: false },
} })
const seed = Number(values.seed)
if (!Number.isSafeInteger(seed)) throw new Error('Use an integer seed')
const plans = new Map(Object.entries({ baseline, improved, opposing }))
const chosen = plans.get(values.plan)
if (!chosen && !['campaign', 'recovery', 'sweep'].includes(values.plan)) {
  throw new Error('Choose --plan campaign, recovery, sweep, baseline, improved or opposing')
}
const output = values.plan === 'campaign' ? compareRoutes(seed) :
  values.plan === 'sweep' ? sweepRoutes(seed) :
  values.plan === 'recovery' ? compareRecovery(seed) : values.compare ? [...plans].map(([plan, edits]) => {
  const day = replay(seed, edits)
  return { plan, seed, companyId: day.companyId, difficulty: day.difficulty, buildId: day.buildId, contentHash: day.contentHash, ticks: day.ticks, payments: day.units,
    net: day.net, closingCash: day.cash, valuation: day.valuation, finalHash: day.hashes.at(-1), observation: day.observation }
}) : replay(seed, chosen)
console.log(JSON.stringify(output, null, 2))
