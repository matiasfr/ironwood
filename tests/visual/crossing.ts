import { Group } from 'three'
import type { World } from '../../src/render/world.ts'
import { Blocks } from '../../src/render/blocks.ts'
import { LayerBatch, pixels } from '../../src/render/stack.ts'
import { rasterize, resolution, span } from '../../src/render/track.ts'
import { type Edge, type Plan, circuits, section } from '../../src/sim/network.ts'
import { pathFrom } from '../../src/sim/geometry.ts'

const side = span * resolution
const pitch = 1 / resolution
type Stratum = { x: number; y: number; layer: number; rgba: Uint8Array; lo: number; hi: number; bottom: number; top: number }

// The playable map has flat track. Here the same committed cell rasterizer
// writes sparse strata through a rise on x = 0 and an elevated crossing.
export function buildGrade(plan: Plan) {
  const e = section(plan, 's1')
  const raised: Edge = { ...e, ...pathFrom(e.samples.map((p, i, arr) => ({
    ...p, z: Math.round(420 * Math.sin(i * Math.PI / (arr.length - 1)) ** 2),
  }))) }
  const deck: Edge = {
    id: 'trestle', name: 'Upper line', fixed: false, a: 'near', b: 'far', bend: 0,
    ...pathFrom(Array.from({ length: 108 }, (_, i) => ({ x: 0, y: -8950 + i * 100, z: 2750 }))),
  }
  const flat = { ...plan, edges: plan.edges.filter(p => p !== e) }
  const path = circuits({ ...flat, edges: [...flat.edges, raised] })[0]!
  return { flat, path, graded: [raised, deck] }
}

function layers(edges: Edge[]) {
  const result: Stratum[] = []
  for (const x of [-6, 0]) for (const y of [-12, -6, 0]) {
    const layers = new Map<number, Stratum>()
    rasterize({ x, y, members: edges }, (i, j, layer, color, rank = 1) => {
      let s = layers.get(layer)
      if (!s) {
        s = { x, y, layer, rgba: new Uint8Array(side * side * 4), lo: side, hi: 0, bottom: 0, top: side }
        layers.set(layer, s)
      }
      const index = 4 * (j * side + i)
      if (s.rgba[index + 3]! >= rank) return
      s.rgba[index] = color >> 16
      s.rgba[index + 1] = color >> 8
      s.rgba[index + 2] = color
      s.rgba[index + 3] = rank
      s.lo = Math.min(s.lo, i)
      s.hi = Math.max(s.hi, i + 1)
      s.top = Math.min(s.top, j)
      s.bottom = Math.max(s.bottom, j + 1)
    })
    result.push(...layers.values())
  }
  return result
}

export class Crossing {
  readonly group = new Group()
  readonly batch: LayerBatch
  readonly page = pixels(1024, 512)
  readonly supports: Blocks
  readonly bytes: number

  constructor(world: World, edges: Edge[]) {
    const strata = layers(edges).sort((a, b) => (b.bottom - b.top) - (a.bottom - a.top))
    this.batch = new LayerBatch(this.page.texture, strata.length, world.daylight)
    let u = 1, v = 1, row = 0
    for (const s of strata) {
      const w = s.hi - s.lo, h = s.bottom - s.top
      if (u + w + 1 > 1024) { v += row + 2; u = 1; row = 0 }
      if (v + h > 512) throw new Error('Crossing overflow')
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const source = ((s.top + j) * side + s.lo + i) * 4
        if (!s.rgba[source + 3]) continue
        const dest = ((v + j) * 1024 + u + i) * 4
        this.page.rgba.set(s.rgba.subarray(source, source + 3), dest)
        this.page.rgba[dest + 3] = 255
      }
      this.batch.layer({
        x: s.x + (s.lo + w / 2) * pitch, y: s.y + span - (s.top + h / 2) * pitch,
        z: (s.layer + 1) * pitch, yaw: 0,
      }, w * pitch, h * pitch, pitch, [u, v, w, h])
      u += w + 2
      row = Math.max(row, h)
    }
    this.batch.upload()
    this.supports = new Blocks(world.scene, world.daylight, 2600)
    // A short sloped timber bed below the sleepers. Leave the crossing open.
    const e = edges[0]!
    for (let i = 1; i < e.samples.length; i++) {
      const a = e.samples[i - 1]!, b = e.samples[i]!
      const z = (a.z + b.z) / 2000
      if (z > .005) this.supports.block((a.x + b.x) / 2000, (a.y + b.y) / 2000, 0,
        .11, 1.22, z, 0x785939, Math.atan2(b.y - a.y, b.x - a.x))
    }
    for (let i = 0; i < 61; i++) this.supports.block(0, -8.9 + i * .176, 2.67, 1.61, .17, .14, i % 2 ? 0xb07142 : 0x965431)
    for (const sign of [-1, 1]) {
      this.supports.block(.69 * sign, -3.61, 2.43, .14, 10.7, .25, 0x703e2b)
      for (const y of [-8.3, -6.03, -2.81, 1.05]) {
        this.supports.block(.65 * sign, y, 0, .24, .26, 2.54, 0x714634)
        this.supports.block(.65 * sign, y, 0, .41, .48, .32, 0x786455)
      }
    }
    this.supports.batch.upload()
    this.group.add(this.batch.mesh, this.supports.batch.mesh)
    world.scene.add(this.group)
    this.bytes = this.page.rgba.byteLength + this.supports.page.rgba.byteLength
  }

  get count() { return this.batch.count + this.supports.batch.count }
  dispose() {
    this.page.texture.dispose()
    this.supports.dispose()
    this.batch.dispose()
    this.group.removeFromParent()
  }
}
