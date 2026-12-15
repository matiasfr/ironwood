import manifest from '../../assets/baked/engine.json'
import url from '../../assets/baked/engine.png'
import { localPoint, readStack, type Placement } from './stack.ts'

// Source +X is forward. The slicer centres the bounds [-1.06, 1.22].
// Align the midpoint of the 0.42 / -0.34 wheel supports to the sampled path.
export const engine = {
  url, version: manifest.version, ...manifest.vehicle,
  frames: manifest.poses.map(i => readStack(manifest.models[String(i) as keyof typeof manifest.models], manifest.size)),
}

export function attachment(p: Placement, xyz: number[], offset = 0, out?: { x: number; y: number; z: number }) {
  return localPoint(p, xyz[0]! + offset, xyz[1]!, xyz[2]!, out)
}
