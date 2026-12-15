import { type Scene, type Vector3 } from 'three'
import { LayerBatch, localPoint, pixels, type Cell, type Placement } from './stack.ts'

// Small metalwork, plank edges and other solid details use one palette page.
export class Blocks {
  readonly page = pixels(256, 1)
  readonly batch: LayerBatch
  private colors = new Map<number, Cell>()
  constructor(scene: Scene, daylight: Vector3, capacity: number, dynamic = false) {
    this.batch = new LayerBatch(this.page.texture, capacity, daylight, dynamic)
    scene.add(this.batch.mesh)
  }

  private swatch(color: number) {
    let cell = this.colors.get(color)
    if (cell) return cell
    const n = this.colors.size
    if (n >= 256) throw new Error('Palette exhausted')
    this.page.rgba.set([color >> 16, color >> 8, color, 255], n * 4)
    this.page.texture.needsUpdate = true
    cell = [n, 0, 1, 1]
    this.colors.set(color, cell)
    return cell
  }

  block(x: number, y: number, base: number, w: number, h: number, depth: number, color: number, yaw = 0) {
    const count = Math.max(1, Math.ceil(depth * 20))
    const pitch = depth / count
    const ink = this.swatch(color)
    for (let k = 1; k <= count; k++) {
      this.batch.layer({ x, y, z: base + k * pitch, yaw }, w, h, pitch, ink)
    }
  }

  local(p: Placement, u: number, v: number, z: number, w: number, h: number, depth: number, color: number) {
    const count = Math.max(1, Math.ceil(depth * 20))
    const pitch = depth / count, ink = this.swatch(color)
    for (let k = 1; k <= count; ++k) {
      const at = localPoint(p, u, v, z + k * pitch)
      this.batch.layer({ ...at, yaw: p.yaw, grade: p.grade }, w, h, pitch, ink)
    }
  }

  dispose() {
    this.batch.dispose()
    this.page.texture.dispose()
  }
}
