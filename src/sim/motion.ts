import { buildId, contentHash, table } from '../content/table.ts'
import { type Path, sample } from './geometry.ts'
import { type Circuit, type Plan, circuits } from './network.ts'
import { fingerprint, stream } from './seed.ts'

export const hz = 20
export const tickMs = 1000 / hz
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
  const acceleration = 75 // mm/s per tick
  const braking = run.speed ** 2 >= 2 * acceleration * hz * remaining
  run.speed = braking ? Math.max(120, run.speed - acceleration) : Math.min(table.engine.speed, run.speed + acceleration)
  const total = run.speed + run.remainder
  const step = Math.floor(total / hz)
  run.remainder = total % hz
  run.distance += Math.min(remaining, step)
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

export function wheels(distance: number, radius = 240, poses = 12) {
  return Math.floor(distance * poses / (2 * Math.PI * radius)) % poses
}

// Centre-to-centre lengths include the drawbars. Keep the inside corners
// of the 1.02 m wide wagon bodies clear on the tightest admitted curve.
export const centres = [0, 2350, 4550] as const
export function pose(path: Path, distance: number, index: number) {
  const centre = distance - (centres[index] ?? centres[2] + (index - 2) * 2200)
  const half = index ? 530 : 380
  const front = sample(path, centre + half), rear = sample(path, centre - half)
  const dx = front.x - rear.x, dy = front.y - rear.y
  return {
    x: (front.x + rear.x) / 2, y: (front.y + rear.y) / 2, z: (front.z + rear.z) / 2,
    yaw: Math.atan2(dy, dx), grade: Math.atan2(front.z - rear.z, Math.hypot(dx, dy)),
  }
}
