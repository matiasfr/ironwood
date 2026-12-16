import { Box3, type Scene, type Vector3, type Texture, type Frustum } from 'three'
import { type Site, freight } from '../content/freight.ts'
import { type Plan } from '../sim/network.ts'
import { next, stream } from '../sim/seed.ts'
import decor from '../../assets/baked/decor.json'
import { LayerBatch, readStack, type Stack } from './stack.ts'
import { type Effects } from './effects.ts'
import type { TunnelWindow } from './tunnel.ts'

type Species = keyof typeof decor.models
type Item = { name: Species; x: number; y: number; z: number; scale: number; yaw: number; radius: number }
const models = new Map<Species, Stack>()
for (const name of Object.keys(decor.models) as Species[]) models.set(name, readStack(decor.models[name], decor.size))

function planting() {
  const items: Item[] = []
  let seed = stream(1830, 'planting')
  const random = () => (seed = next(seed)) / 4294967296
  function add(name: Species, x: number, y: number, scale = 1, yaw = 0, z = 0) {
    const m = models.get(name)!
    const radius = m.width * scale * m.pitch * .5
    items.push({ name, x, y, z, yaw, radius, scale })
  }
  add('tunnel', -4.55, 5.1)
  add('fir', -5.05, 5.35, .75, .5, 3.05)
  add('spruce', -4.14, 4.83, .6, .12, 3.04)
  add('rock', -3.6, 5.48, .51, .33, 2.98)
  add('bush', -5.37, 4.55, .63, .5, 3.1)
  add('fir', -5.92, 4.71, .45, .27, 2.84)
  add('cottage', -8.42, 1.83, .91, -.12)
  add('lodge', 9.48, 6.69, 1.13, -.28)
  add('cottage', 11.76, 6.33, .86, -.55)
  add('cottage', -12.89, 6.03, 1.02, -.24)
  const groves: [number, number, number, number, number][] = [
    [-13.45, 6.11, 2.15, 3.1, 10], [-9.2, 3.05, 1.95, 1.45, 6],
    [-4.5, 7.7, 3.64, 1.35, 11], [-1.7, 2.53, 1.78, .99, 4],
    [-13.84, -5.91, 1.4, 2.45, 7], [-9.8, -7.4, 2.31, 1.23, 5],
    [1.55, 7.86, 2.53, 1.3, 5], [13.4, 5.95, 1.65, 2.8, 9],
    [13.9, -5.4, 1.43, 3.13, 9], [10.48, -7.16, 2.46, 1.07, 5],
    [8.73, -1.77, 1.55, .83, 4],
  ]
  const forest: Species[] = ['fir','spruce','spruce','fir','amber','oak','rowan','spruce']
  const tree = (x: number, y: number, scale: number, name: Species) => {
    if (items.some(a => Math.hypot(x - a.x, y - a.y) < (.89 * a.radius + .5 * scale))) return false
    add(name, x, y, scale, random() * 6)
    return true
  }
  tree(-10.12, -2.67, .95, 'amber')
  tree(7.69, 7.29, 1.17, 'rowan')
  tree(-2.7, -.05, 1.05, 'amber')
  tree(1.28, 1.76, .9, 'oak')
  tree(10.77, -.96, .78, 'amber')
  tree(7.51, -7.75, .68, 'rowan')
  for (const [x, y, w, h, n] of groves) {
    let placed = 0
    for (let trial = 0; trial < 50 && placed < n; trial++) {
      const u = x + (random() * 2 - 1) * w, v = y + (random() * 2 - 1) * h
      const scale = (.49 + random() * .58) * (v < -5 ? .75 : 1)
      if (Math.abs(u) > 15.03 || Math.abs(v) > 8.87) continue
      if (tree(u, v, scale, forest[Math.floor(random() * forest.length)]!)) placed++
    }
  }
  for (const [x, y, length, angle] of [
    [-14, 2, 3, 1.6], [-7.46, 3.14, 4, -.19], [-6.84, -.21, 3, -.19],
    [-11.26, -7.85, 6, .1], [-4.6, -7.41, 2.4, -.34], [1, -8.27, 5.8, .12],
    [8, -3.41, 2.5, .1], [10.7, 1.68, 2, 1.29], [12.6, 7.31, 2.2, 0],
    [.14, 6.41, 1.62, 0], [1.93, 7.7, .7, 0], [8.26, 5.97, 2.3, .22],
    [-12.3, 8.6, 6.6, 0], [6.9, -2.04, 2, -.31],
  ] as const) {
    for (let i = 0; i < length; i += .42 + .24 * random()) {
      add(random() < .32 ? 'rock' : 'bush', x + Math.cos(angle) * i, y + Math.sin(angle) * i + random() * .38,
        .38 + random() * .62, i)
    }
  }
  for (let i = 0; i < 21; i++) {
    const a = i * 2.411
    if (Math.cos(a) > .87 || (Math.sin(a) < -.37 && Math.cos(a) < 0)) continue
    add(i % 3 ? 'rock' : 'bush', 4.8 + Math.cos(a) * 3.36, Math.sin(a) * 2.24, .28 + .49 * random(), a, -.06)
  }
  for (let i = 0; i < 220; i++) {
    const x = random() * 29.8 - 14.9, y = random() * 17.5 - 8.75
    if (((x - 4.8) / 3.8) ** 2 + (y / 2.4) ** 2 < 1 || (x > 7 && Math.abs(y) < 1.24) ||
      (Math.abs(x + 5.55) < 2.54 && Math.abs(y + 3.06) < 1.6) ||
      (Math.abs(x - 4.6) < 2.54 && Math.abs(y - 7.28) < 1.6)) continue
    add(random() < .34 ? 'poppy' : 'flowers', x, y, random() * .58 + .55, random() * 6)
  }
  // Hand-set the eastern gardens last so the original planting stream is untouched.
  add('lodge', 17.01, 3.04, .77, .15)
  add('cottage', 19.46, 3.07, .68, -.15)
  add('cottage', 24.97, 2.95, .78, .19)
  add('lodge', 29.89, -3.36, .86, -.36)
  for (const sign of [-1, 1]) for (let i = 0; i < 19; i++) {
    const x = 15.97 + i * .81, y = sign * (6.55 + random() * 1.96)
    tree(x, y, .48 + random() * .39, forest[Math.floor(random() * forest.length)]!)
    add(i % 2 ? 'poppy' : 'flowers', x, sign * (6.3 + random() * .34), .81, i)
    add(i % 3 ? 'bush' : 'rock', x, sign * (1.97 + random() * .47), .36 + .29 * random(), i)
    if (!(i % 3)) tree(30.27, sign * (2.24 + i * .31), .57 + random() * .22, i % 2 ? 'rowan' : 'spruce')
  }
  // The western promenade and the village below the railway.
  add('lodge', -29.63, 2.8, .86, .19)
  add('cottage', -25.74, -6.06, .75, -.16)
  add('lodge', -22.86, -6.78, 1, .18)
  add('cottage', -20.84, -5.87, .85, .13)
  add('cottage', -16.96, -.82, .82, -.35)
  for (let i = 0; i < 34; i++) {
    const x = -30.68 + random() * 14.44
    const y = (i & 1 ? 1 : -1) * (5.4 + random() * 3.25)
    if (y > 0 && x > -26.11 && x < -16.4) continue
    tree(x, y, .48 + random() * .41, forest[Math.floor(random() * forest.length)]!)
  }
  for (let i = 0; i < 12; i++) {
    tree(-30.45 + random() * .55, -3.65 + i * .78, .58 + random() * .32, i % 3 ? 'fir' : 'rowan')
    add(i % 3 ? 'bush' : 'rock', -23.9 + Math.cos(i * 2.4) * 2.61, 1 + Math.sin(i * 2.4) * 1.75,
      .32 + random() * .38, i * 2.4, -.045)
    add('poppy', -29.11 + i * 1.06, -4.41 + random() * .44, .82, i * .62)
  }
  for (const x of [-26.26, -24.09, -18.55, -16.34]) {
    for (const y of [6.46, 8.27]) tree(x, y, .56, 'rowan')
  }
  for (const x of [-19.81, -18.37, -16.86]) tree(x, 1.6, .79, 'amber')
  return items
}

function blocksTrain(p: Item, plan: Plan, mill?: Site, joinery?: Site) {
  if (p.z > 2 || p.name === 'tunnel') return false
  if (p.x > 15.5 && !plan.expanded || p.x < -15.5 && !plan.terrace) return true
  if (Math.abs(p.x + 21.3) < 2.87 && p.y > 5.67) return true
  const r = p.radius * .73
  if (p.x > 18.24 && p.x < 23.96 && p.y < -1.3 && p.y > -4.65) return true
  if (Math.hypot(p.x - .35, p.y + 2.19) < .76 + r) return true
  if (Math.abs(p.x + 9.49) < 1.17 + r && Math.abs(p.y + 2.59) < 1.36 + r) return true
  if (Math.abs(p.x - 8.96) < 1.91 + r && Math.abs(p.y - 7.15) < 1.28 + r) return true
  for (const site of [mill, joinery]) if (site) {
    const { x, y } = freight.sites[site]
    const clearance = site === 'hollow' ? 2.55 : 1.11
    if (Math.abs(p.x - x / 1000) < 3.08 + r && Math.abs(p.y - y / 1000) < clearance + r) return true
  }
  const margin = p.radius * .78 + (plan.terrace ? .99 : .72)
  return plan.edges.some(e => e.samples.some(t => {
    const x = p.x - t.x / 1000, y = p.y - t.y / 1000
    return x * x + y * y < margin ** 2
  }))
}

type Patch = { box: Box3; items: Item[]; active: Item[]; visible: boolean }
type Column = { batch: LayerBatch; patches: Patch[]; tunnel: boolean; dirty: boolean }

function patch(items: Item[]): Patch {
  const box = new Box3()
  for (const p of items) {
    const r = p.radius + .2
    box.min.x = Math.min(box.min.x, p.x - r)
    box.min.y = Math.min(box.min.y, p.y - r)
    box.max.x = Math.max(box.max.x, p.x + r)
    box.max.y = Math.max(box.max.y, p.y + r)
  }
  box.min.z = -.2
  box.max.z = 6
  return { box, items, active: [], visible: false }
}

export class Scenery {
  private columns: Column[] = []

  // One instanced draw per 8 m column, retaining the original 6 m culling
  // patches. Only a visibility or planting change repacks a column. The
  // tunnel and its roof trees need a separate cutaway shader.
  constructor(scene: Scene, tint: Vector3, page: Texture, tunnel: TunnelWindow, focus: Vector3) {
    const columns = new Map<number | 'tunnel', Map<number, Item[]>>()
    for (const p of planting()) {
      const x = p.z > 2 || p.name === 'tunnel' ? 'tunnel' : Math.floor(p.x / 8)
      const y = x === 'tunnel' ? 0 : Math.floor(p.y / 6)
      const rows = columns.get(x) ?? new Map<number, Item[]>()
      if (!rows.has(y)) rows.set(y, [])
      rows.get(y)!.push(p)
      columns.set(x, rows)
    }
    for (const [key, rows] of columns) {
      const patches = Array.from(rows.values(), patch)
      let capacity = 0
      for (const cell of patches) for (const p of cell.items) capacity += models.get(p.name)!.layers.length
      const batch = new LayerBatch(page, capacity, tint, true)
      if (key === 'tunnel') batch.tunnel(tunnel)
      else batch.reveal(focus)
      scene.add(batch.mesh)
      this.columns.push({ batch, patches, tunnel: key === 'tunnel', dirty: true })
    }
  }

  rebuild(plan: Plan, site?: Site, joinery?: Site) {
    for (const column of this.columns) for (const cell of column.patches) {
      const next = cell.items.filter(p => !blocksTrain(p, plan, site, joinery))
      if (next.length === cell.active.length && next.every((p, i) => p === cell.active[i])) continue
      cell.active = next
      column.dirty = true
    }
  }

  cull(frustum: Frustum, fx: Effects, scenery: boolean) {
    let layers = 0
    for (const column of this.columns) {
      const { patches, batch, tunnel } = column
      for (const cell of patches) {
        const visible = !!cell.active.length && (scenery || tunnel) && frustum.intersectsBox(cell.box)
        if (visible !== cell.visible) column.dirty = true
        cell.visible = visible
        if (!visible) continue
        for (const p of cell.active) {
          if (p.name === 'flowers' || p.name === 'poppy') continue
          const r = p.radius
          const fir = p.name === 'spruce' || p.name === 'fir'
          const onRoof = tunnel && p.name !== 'tunnel'
          fx.shadow(p.x, p.y, p.z, r * 2.66, r * 2.38, 0, .46, onRoof)
          if (r > .47) fx.shadow(p.x + r * .77, p.y + r * .36, p.z,
            r * (fir ? 4.2 : 3.5), r * 2.35, .46, .34, onRoof)
        }
      }
      if (column.dirty) {
        batch.count = 0
        for (const cell of patches) if (cell.visible) {
          for (const p of cell.active) batch.stack(models.get(p.name)!, p, p.scale)
        }
        batch.mesh.visible = batch.count > 0
        batch.upload()
        column.dirty = false
      }
      layers += batch.count
    }
    return layers
  }

  dispose() { for (const column of this.columns) column.batch.dispose() }
}
