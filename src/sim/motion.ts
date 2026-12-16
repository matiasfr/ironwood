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
// The 1.80 m clerestory roofs and the Sovereign's rear buffer need
// longer links than open wagons on sustained 1.83 m radius curves.
export const centreOffset = (index: number, coaches = false) => coaches && index
  ? 2550 + (index - 1) * 2400 : centres[index] ?? centres[2] + (index - 2) * 2200
// Renderers can keep the output and one axle scratch point per world.
// Independent callers still receive an owned pose by default.
export type Pose = { x: number; y: number; z: number; yaw: number; grade: number }
export function pose(path: Path & { id?: string }, distance: number, index: number,
  out: Pose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, rear = { x: 0, y: 0, z: 0 }) {
  const centre = distance - centreOffset(index, path.id === 'sovereign')
  const half = index ? 530 : 380
  sample(path, centre + half, out)
  sample(path, centre - half, rear)
  const dx = out.x - rear.x, dy = out.y - rear.y
  out.yaw = Math.atan2(dy, dx)
  out.grade = Math.atan2(out.z - rear.z, Math.hypot(dx, dy))
  out.x = (out.x + rear.x) / 2
  out.y = (out.y + rear.y) / 2
  out.z = (out.z + rear.z) / 2
  return out
}
