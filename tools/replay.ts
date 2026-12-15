import { parseArgs } from 'node:util'
import { replay } from '../src/sim/replay.ts'

const { values } = parseArgs({ options: { seed: { type: 'string', default: '1830' } } })
const seed = Number(values.seed)
if (!Number.isSafeInteger(seed)) throw new Error('Use an integer seed')
console.log(JSON.stringify(replay(seed), null, 2))
