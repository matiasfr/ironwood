import { type Path, sample } from './geometry.ts'

export const hz = 20
export const tickMs = 1000 / hz

// Acceleration is in millimetres/second per tick. Only whole millimetres
// advance the wheels, with the fractional distance retained between ticks.
export function advanceMotion(train: { speed: number; remainder: number }, remaining: number, limit: number, acceleration: number) {
  const braking = train.speed ** 2 >= 2 * acceleration * hz * remaining
  train.speed = braking ? Math.max(120, train.speed - acceleration) : Math.min(limit, train.speed + acceleration)
  const total = train.speed + train.remainder
  const step = Math.floor(total / hz)
  train.remainder = total % hz
  if (step >= remaining) train.speed = train.remainder = 0
  return Math.min(remaining, step)
}

export function wheels(distance: number, radius = 240, poses = 12) {
  return Math.floor(distance * poses / (2 * Math.PI * radius)) % poses
}

// Centre-to-centre lengths include the drawbars. Keep the inside corners
// of the 1.02 m wide wagon bodies clear on the tightest admitted curve.
export const centres = [0, 2350, 4550] as const
export const centreOffset = (index: number) => centres[index] ?? centres[2] + (index - 2) * 2200
export function pose(path: Path, distance: number, index: number) {
  const centre = distance - centreOffset(index)
  const half = index ? 530 : 380
  const front = sample(path, centre + half), rear = sample(path, centre - half)
  const dx = front.x - rear.x, dy = front.y - rear.y
  return {
    x: (front.x + rear.x) / 2, y: (front.y + rear.y) / 2, z: (front.z + rear.z) / 2,
    yaw: Math.atan2(dy, dx), grade: Math.atan2(front.z - rear.z, Math.hypot(dx, dy)),
  }
}
