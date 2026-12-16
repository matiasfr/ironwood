import { Box3, type Frustum, type Scene, Vector3 } from 'three'
import { type Edge, type Plan } from '../sim/network.ts'
import { waterCrossing } from '../content/table.ts'
import { clamp } from '../sim/geometry.ts'
import { LayerBatch, pixels, type Cell } from './stack.ts'

export const resolution = 26
export const span = 6
const side = span * resolution, rows = 4
const height = rows * side
const pitch = 1 / resolution
export const railHeight = pitch * 5
const top = 5
const stones = [0xaa906d, 0x997e62, 0xc0a57f, 0xb49875, 0x877460, 0xa58d74]
const timber = [0x86502f, 0x985f3b, 0xa1643e, 0x885233]

function bounds(edge: Edge) {
  const box = new Box3()
  for (const p of edge.samples) box.expandByPoint(new Vector3(p.x / 1000, p.y / 1000, p.z / 1000))
  return box.expandByScalar(1.15)
}

type Chunk = { x: number; y: number; box: Box3; members: Edge[]; layers: Cell[]; visible?: boolean }

// A chunk owns a half-open 6 m square. Rasterize the *same* track samples
// in world coordinates on both sides, including neighbours beyond the edge.
export class Track {
  private page: ReturnType<typeof pixels>
  private width: number
  private batch: LayerBatch
  private chunks: Chunk[] = []
  private boxes = new WeakMap<Edge, Box3>()
  private ranks = new Uint8Array(side * side * top)
  private changed = true
  dirty = 0

  constructor(scene: Scene, daylight: Vector3, westernLeaf = false) {
    // The two textures meet exactly at x = -16. Adding just the three
    // western columns preserves the Industrial rails and their GPU page.
    const columns = westernLeaf ? 3 : 8
    const right = westernLeaf ? -16 : 32
    this.width = columns * side
    this.page = pixels(this.width, height * top)
    this.batch = new LayerBatch(this.page.texture, rows * columns * top, daylight, false)
    scene.add(this.batch.mesh)
    for (let j = 0; j < rows; ++j) for (let i = 0; i < columns; ++i) {
      const x = (i - columns) * span + right, y = (j - rows / 2) * span
      this.chunks.push({
        x, y, box: new Box3(new Vector3(x, y, -0.1), new Vector3(x + span, y + span, 0.4)),
        members: [], layers: Array.from({ length: top }, (_, k) => [i * side, j * side + k * height, side, side]),
      })
    }
  }

  rebuild(plan: Plan) {
    this.dirty = 0
    for (const e of plan.edges) if (!this.boxes.has(e)) this.boxes.set(e, bounds(e))
    for (const chunk of this.chunks) {
      const members = plan.edges.filter(e => chunk.box.intersectsBox(this.boxes.get(e)!))
      if (members.length === chunk.members.length && members.every((e, i) => e === chunk.members[i])) continue
      chunk.members = members
      this.paint(chunk)
      this.dirty++
    }
    if (this.dirty) {
      this.page.texture.needsUpdate = true
      this.changed = true
    }
  }

  private paint(chunk: Chunk) {
    const data = this.page.rgba, width = this.width, stride = width * height
    this.ranks.fill(0)
    for (const cell of chunk.layers) for (let row = 0; row < side; ++row) {
      const start = ((cell[1] + row) * width + cell[0]) * 4
      data.fill(0, start, start + side * 4)
    }
    const offset = chunk.layers[0]![1] * width + chunk.layers[0]![0]
    const set = (i: number, j: number, layer: number, color: number, rank = 1) => {
      if (layer >= top || layer < 0) throw new Error('Track height exceeds the flat table page')
      const key = layer * side * side + j * side + i
      if (this.ranks[key]! >= rank) return
      this.ranks[key] = rank
      const base = 4 * (offset + j * width + i + layer * stride)
      data[base] = color >> 16
      data[base + 1] = color >> 8
      data[base + 2] = color
      data[base + 3] = 255
    }
    rasterize(chunk, set)
  }

  cull(frustum: Frustum) {
    for (const chunk of this.chunks) {
      const visible = !!chunk.members.length && frustum.intersectsBox(chunk.box)
      if (visible !== chunk.visible) this.changed = true
      chunk.visible = visible
    }
    if (!this.changed) return
    this.changed = false
    this.batch.count = 0
    this.chunks.forEach(chunk => {
      if (!chunk.visible) return
      chunk.layers.forEach((cell, z) => {
        this.batch.layer({ x: chunk.x + span / 2, y: chunk.y + span / 2, z: (z + 1) * pitch, yaw: 0 },
          span, span, pitch, cell)
      })
    })
    this.batch.upload()
  }

  get layers() { return this.batch.count }
  get mesh() { return this.batch.mesh }
  get bytes() { return this.page.rgba.byteLength }
  dispose() {
    this.batch.dispose()
    this.page.texture.dispose()
  }
}

// Shared with the grade and crossing fixture, which packs sparse elevations.
// Each grid cell has one owner. Heights are absolute strata from the datum.
export function rasterize(chunk: Pick<Chunk, 'x' | 'y' | 'members'>,
  set: (x: number, y: number, layer: number, color: number, rank?: number) => void) {
  for (const edge of chunk.members) {
    const samples = edge.samples
    const datum = Math.round(samples[0]!.z * resolution / 1000)
    // Ballast caps from neighbouring chords overlap. Give every cell one
    // height before painting so uphill gravel never buries downhill ties.
    const grade = samples.some(p => p.z !== samples[0]!.z)
    const nearest = grade ? new Float64Array(side * side).fill(Infinity) : undefined
    const heights = grade ? new Int16Array(side * side) : undefined
    for (let pass = grade ? 0 : 1; pass < 2; ++pass) for (let k = 1; k < samples.length; ++k) {
      const a = samples[k - 1]!, b = samples[k]!
      const ax = (a.x / 1000 - chunk.x) * resolution
      const ay = (chunk.y + span - a.y / 1000) * resolution
      const dx = (b.x - a.x) * resolution / 1000
      const dy = (a.y - b.y) * resolution / 1000
      const len2 = dx * dx + dy * dy
      const deck = a.x > waterCrossing - 2000 && Math.abs(a.y - 190) < 3300
      const radius = deck ? 30 : 20
      const x0 = Math.max(0, Math.floor(ax + Math.min(0, dx) - radius))
      const x1 = Math.min(side, Math.ceil(ax + Math.max(0, dx) + radius))
      const y0 = Math.max(0, Math.floor(ay + Math.min(0, dy) - radius))
      const y1 = Math.min(side, Math.ceil(ay + Math.max(0, dy) + radius))
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const rx = i + 0.5 - ax, ry = j + 0.5 - ay
        const t = (rx * dx + ry * dy) / len2
        const f = clamp(t, 0, 1)
        const r = Math.sqrt((rx - f * dx) ** 2 + (ry - f * dy) ** 2)
        if (r > radius - .5) continue
        const id = j * side + i
        if (pass === 0) {
          if (r < nearest![id]!) {
            nearest![id] = r
            heights![id] = Math.round((a.z + f * (b.z - a.z)) * resolution / 1000)
          }
          continue
        }
        const base = heights ? heights[id]! : datum
        const u = chunk.x * resolution + i, v = (chunk.y + span) * resolution - j
        const random = Math.imul(u ^ Math.imul(v, 40503), 12346453) >>> 8
        // A split, reversed or reshaped harbor crossing carries its deck with it.
        const bridge = u / resolution >= waterCrossing / 1000 - .75 && Math.abs(v / resolution - .19) < 1.94
        if (!bridge && r > 19.5) continue
        if (bridge) {
          const board = Math.floor((a.d + (b.d - a.d) * f) / 200)
          set(i, j, base, 0x324c49)
          set(i, j, base + 1, board % 2 ? 0x8e5831 : 0xaa6f36)
        } else if (r < 18 + random % 3 && edge.id !== 'trestle') {
          set(i, j, base, 0x77634e)
          if (r < 16 + random % 3) set(i, j, base + 1, stones[random % stones.length]!)
        }
        // Use the perpendicular offset, not the end-cap radius, for steel.
        if (t < -0.45 || t > 1.45) continue
        const along = a.d + (b.d - a.d) * t
        if (along < -25 || along > edge.length + 25) continue
        const lateral = Math.abs(rx * dy - ry * dx) / Math.sqrt(len2)
        const period = edge.length / Math.max(1, Math.round(edge.length / 390))
        const tie = (along + period) % period / period
        if (tie < 0.5 && lateral < 14.7) {
          set(i, j, base + 2, tie < 0.095 || lateral > 13.6 ? 0x533827 :
            timber[Math.floor(along / period + 4) % timber.length]!)
          if (Math.abs(lateral - 8.84) < 2.3 && tie > 0.12) set(i, j, base + 2, 0x44322a, 2)
        }
        const rail = lateral - 8.84
        if (Math.abs(rail) < 1.43) {
          set(i, j, base + 3, 0x393438)
          if (Math.abs(rail) < 1.2) set(i, j, base + 4, rail > 0.42 ? 0x655956 : 0xddd2b7)
        }
      }
    }
  }
}
