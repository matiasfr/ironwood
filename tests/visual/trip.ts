// Isolated rendering workload from the original two-platform circuit.
import { advanceMotion } from '../../src/sim/motion.ts'
import { buildId, contentHash, table } from '../../src/content/table.ts'
import { type Circuit, type Plan, circuits } from '../../src/sim/network.ts'
import { fingerprint, stream } from '../../src/sim/seed.ts'

export type Run = {
  route: Circuit; seed: number; rng: number; distance: number; remainder: number;
  speed: number; ticks: number; dwell: number; stops: string[]; done: boolean; geometry: string
}

export function depart(plan: Plan, seed: number, selected = 0): Run {
  const route = circuits(plan)[selected]
  if (!route) throw new Error('Connect both stops in a continuous circuit first.')
  return {
    route, seed, geometry: fingerprint(route.samples), rng: stream(seed, 'simulation'), distance: 0, remainder: 0,
    speed: 0, ticks: 0, dwell: 0, stops: ['alder'], done: false,
  }
}

export function tick(run: Run) {
  if (run.done) return
  run.ticks++
  if (run.dwell) { run.dwell--; return }
  const outbound = run.stops.length === 1
  const remaining = (outbound ? run.route.via : run.route.length) - run.distance
  const step = advanceMotion(run, remaining, table.engine.speed, 75)
  run.distance += step
  if (remaining <= step) {
    run.speed = run.remainder = 0
    run.stops.push(outbound ? 'pine' : 'alder')
    run.done = !outbound
    if (outbound) run.dwell = 30
  }
}

export function hashRun(run: Run) {
  const { route, ...state } = run
  return fingerprint([buildId, contentHash, route.edges, route.length, route.via, state])
}
