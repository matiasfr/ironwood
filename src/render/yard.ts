import type { Scene, Texture, Vector3 } from 'three'
import { byEngine, freight, type EngineId, type Cargo, type Site } from '../content/freight.ts'
import { company } from '../content/company.ts'
import { visitInfo } from '../content/table.ts'
import { craftTicks, processTicks, transferTicks } from '../sim/company.ts'
import { currentGoods, forestLevel, type Railway, type Train } from '../sim/day.ts'
import { clamp } from '../sim/geometry.ts'
import { type Pose, wheels } from '../sim/motion.ts'
import { quantity } from '../sim/ledger.ts'
import { type Blocks } from './blocks.ts'
import { type Effects } from './effects.ts'
import type { TunnelWindow } from './tunnel.ts'
import { LayerBatch, readStack, localPoint, type Placement } from './stack.ts'
import page from '../../assets/baked/freight.json'
import golden from '../../assets/baked/golden.json'

const fine = (key: keyof typeof golden.models) => readStack(golden.models[key], golden.size)
const coach = fine('coach'), joinery = fine('joinery'), palace = fine('pavilion')
const sovereign = {
  ...golden.vehicle, frames: golden.poses.map(i => fine(String(i) as keyof typeof golden.models)),
}
const pavilion = { x: visitInfo.pavilion.building.x / 1000, y: visitInfo.pavilion.building.y / 1000, z: .14, yaw: 0 }

const model = (key: keyof typeof page.models) => readStack(page.models[key], page.size)
const models = {
  mill: model('mill'), camp: model('camp'), market: model('market'), pine: model('pine'), stone: model('stone'),
  millwork: fine('millwork'), logs: model('logs'), lumber: model('lumber'), quay: model('quay'), barge: model('barge'), folly: model('folly'),
}
export const kestrel = {
  ...page.vehicle,
  frames: page.poses.map(i => model(String(i) as keyof typeof page.models)),
}
export const monarch = {
  ...page.rebuild,
  frames: page.poses.map(i => model(('monarch' + i) as keyof typeof page.models)),
}
const fleet = { chestnut: undefined, kestrel, sovereign } satisfies Record<EngineId, typeof kestrel | undefined>
export const stockModel = (id: EngineId, rebuilt = false) => id === 'chestnut' && rebuilt ? monarch : fleet[id]
export type Consist = { id: EngineId; train?: Train; cars: Pose[]; mileage: number }
const camp = { x: -9.57, y: -1.89, z: .015, yaw: .13 }
const folly = { x: company.vistas[0].x / 1000, y: company.vistas[0].y / 1000, z: 0, yaw: .15 }
const berth = company.quay.x / 1000
const quay = { x: visitInfo.quay.building.x / 1000, y: visitInfo.quay.building.y / 1000, z: 0, yaw: 0 }
const market = { x: 9.58, y: 7.14, z: .015, yaw: -.14 }
const ground = (x: number, y: number, yaw = 0) => ({ x, y, z: 0, yaw })
export function works(site: Site) {
  return ground(freight.sites[site].x / 1000, freight.sites[site].y / 1000)
}

type Rack = 'forest' | 'in' | 'out' | 'town' | 'quay' | 'boards' | 'crates'
type GoodsYard = { x: number; y: number; scale: number; depth: number; goods: Cargo }
const clearing: GoodsYard = { x: -9.52, y: -3.41, scale: .56, depth: 1, goods: 'logs' }
const square: GoodsYard = { x: 7.70, y: 6.99, scale: .415, depth: 2, goods: 'lumber' }
function yards(mill: Placement, shop = mill): Record<Rack, GoodsYard> {
  return {
    forest: clearing, town: square,
    boards: { x: shop.x - 2.41, y: shop.y, scale: .51, depth: 1, goods: 'lumber' },
    crates: { x: shop.x + 2.41, y: shop.y, scale: .51, depth: 1, goods: 'millwork' },
    quay: { x: berth - 2.14, y: -3.12, scale: .46, depth: 2, goods: 'lumber' },
    in: { x: mill.x - 2.41, y: mill.y, scale: .51, depth: 1, goods: 'logs' },
    out: { x: mill.x + 2.41, y: mill.y, scale: .51, depth: 1, goods: 'lumber' },
  }
}
const rackKeys: Rack[] = ['forest', 'town', 'quay', 'in', 'out', 'boards', 'crates']
type Load = Placement & { scale: number }
const loadPose = (): Load => ({ x: 0, y: 0, z: 0, yaw: 0, scale: 1 })
function stackSlot(yard: GoodsYard, i: number, out: Load) {
  const { x, y, goods, scale, depth } = yard
  const tier = Math.floor(i / (depth * 3))
  out.x = x + ((i % 3) - 1) * .79 * scale
  out.y = y + (Math.floor(i / 3) % depth - (depth - 1) * .5) * 1.49 * scale
  out.z = .16 + tier * scale * (goods === 'logs' ? .61 : .56)
  out.yaw = Math.PI / 2
  out.scale = scale
  return out
}
function wagonSlot(cars: Placement[], i: number, goods: Cargo, out: Load) {
  const v = cars[1 + Math.floor(i / freight.wagonCapacity)]!
  const z = .53 + (i % freight.wagonCapacity) * (goods === 'logs' ? .595 : .555)
  localPoint(v, 0, 0, z, out)
  out.yaw = v.yaw
  out.grade = v.grade
  out.scale = .97
  return out
}
const ease = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, u: number) => a + (b - a) * u

// Lift clear of the sideboards, swing the tackle, then settle in the bed.
// At both ends the parcel has the exact pose used by its static pile.
export function swing(a: Load, b: Load, t: number, mill = false, out = loadPose()): Load {
  const u = ease(clamp((t - .16) / .68, 0, 1))
  // Leave the side rack towards the track before slewing across the
  // front of the works. A straight diagonal can cut through the roof.
  const acrossRoof = mill && Math.abs(b.x - a.x) > .86
  const cross = acrossRoof ? ease(clamp((t - .34) / .5, 0, 1)) : u
  const reach = acrossRoof ? ease(clamp((t - .16) / .46, 0, 1)) : u
  let turn = b.yaw - a.yaw
  // Both bundles are symmetric about their centre.
  turn -= Math.round(turn / Math.PI) * Math.PI
  const lift = Math.sin(Math.PI * t)
  out.x = mix(a.x, b.x, cross)
  out.y = mix(a.y, b.y, reach)
  out.yaw = a.yaw + turn * u
  out.z = mix(a.z, b.z, u) + 1.53 * lift
  out.grade = mix(a.grade ?? 0, b.grade ?? 0, u)
  out.scale = mix(a.scale, b.scale, u)
  return out
}

function rack(b: Blocks, yard: GoodsYard) {
  const { x, y, scale, depth } = yard, width = scale * 2.52, length = scale * 1.57 * depth
  b.block(x, y, 0, width + .075, length + .11, .105, 0x573921)
  for (let i = -2; i <= 2; i++) {
    b.block(x, y + i * length / 5, .104, width, length * .184, .056, i % 2 ? 0xb46f3a : 0xcd904b)
  }
  for (let side = -1; side <= 1; side += 2) for (let end = -1; end <= 1; end += 2) {
    const u = x + side * width * .494, v = y + end * length * .42
    b.block(u, v, .105, .105, .105, .42, 0x64351f)
    b.block(u, v, .525, .12, .12, .08, 0xe4a149)
  }
}

function crane(b: Blocks, key: Rack, yard: GoodsYard, boom: Placement, parcel?: Load) {
  const toward = key !== 'forest' && key !== 'quay' && yard.y < 0 ? 1 : -1
  const x = yard.x + (key === 'forest' ? .54 : key === 'town' ? -.28 : 0)
  const y = yard.y + toward * (key === 'town' || key === 'quay' ? .91 : key === 'forest' ? .66 : 1.16)
  b.block(x, y, 0, .34, .34, .27, 0x45392d)
  b.block(x, y, .27, .21, .21, 1.76, 0x814426)
  b.block(x, y, 1.81, .27, .27, .16, 0xe9a43c)
  b.block(x, y, 2.03, .135, .135, .37, 0x3d3d37)
  const to = parcel ?? yard
  const dx = to.x - x, dy = to.y - y, reach = Math.hypot(dx, dy)
  const lift = parcel ? parcel.z + .75 * parcel.scale : 1.89
  const top = Math.max(2.36, lift + .38)
  const yaw = Math.atan2(dy, dx), grade = Math.atan2(top - 2.06, reach)
  boom.x = x + dx / 2
  boom.y = y + dy / 2
  boom.z = (top + 2.06) / 2
  boom.yaw = yaw
  boom.grade = grade
  const length = Math.hypot(reach, top - 2.06) + .28
  b.local(boom, 0, 0, -.105, length, .129, .13, 0x8c4824)
  b.local(boom, 0, 0, .025, length, .139, .045, 0xf2b44f)
  b.block(to.x, to.y, top - .11, .174, .174, .185, 0x343c37, yaw)
  b.block(to.x, to.y, lift, .05, .05, top - lift, 0x4e3926)
  b.block(to.x, to.y, lift - .115, .116, .13, .15, 0xf7b343)
  if (parcel) {
    b.local(parcel, 0, 0, .647 * parcel.scale, 1.05 * parcel.scale, .13, .08, 0x4d3e2d)
    for (let sign = -1; sign <= 1; sign += 2) {
      b.local(parcel, sign * .425 * parcel.scale, 0, .5 * parcel.scale, .078, .079, .2 * parcel.scale, 0xe4ad5e)
    }
  }
}

// Freight is a read-only projection of lots and transfer progress. During
// the lift exactly one bundle leaves its display stack, never the ledger.
export class FreightYard {
  private scenery: LayerBatch
  private freight: LayerBatch
  private buildings: LayerBatch
  private express: LayerBatch
  private drawn = ''
  private racks = yards(works('meadow'))
  // Stock is stamped immediately. A moving load is referenced again by
  // its crane, so each simultaneous lift needs its own placement.
  private stack = loadPose()
  private bed = loadPose()
  private boom = ground(0, 0)
  private parcels = byEngine(loadPose)
  private inventory: Record<Rack, number> = { forest: 0, in: 0, out: 0, town: 0, quay: 0, boards: 0, crates: 0 }
  private lifting: Partial<Record<Rack, Load>> = {}

  constructor(scene: Scene, tint: Vector3, window: TunnelWindow, texture: Texture, goldenTexture: Texture) {
    this.scenery = new LayerBatch(texture, 850, tint)
    // Keep the cab and the wagons visible through a mill in the foreground.
    this.scenery.tunnel(window)
    this.freight = new LayerBatch(texture, 2560, tint, true)
    this.buildings = new LayerBatch(goldenTexture, 128, tint)
    this.buildings.tunnel(window)
    this.express = new LayerBatch(goldenTexture, 1280, tint, true)
    scene.add(this.scenery.mesh, this.freight.mesh, this.buildings.mesh, this.express.mesh)
  }

  get layers() { return this.scenery.count + this.freight.count + this.buildings.count + this.express.count }
  dispose() {
    this.scenery.dispose()
    this.freight.dispose()
    this.buildings.dispose()
    this.express.dispose()
  }

  private parcel(goods: Cargo, load: Load) {
    const page = goods === 'millwork' ? this.express : this.freight
    page.stack(models[goods], load, load.scale)
  }

  private rebuild(site: Site | undefined, shop: Site | undefined, level: number, expanded: boolean, terrace: boolean) {
    const key = (site ?? '-') + (shop ?? '-') + level + expanded + terrace
    if (key === this.drawn) return
    this.drawn = key
    this.racks = yards(works(site ?? 'meadow'), works(shop ?? 'hollow'))
    this.buildings.count = 0
    if (terrace) this.buildings.stack(palace, pavilion)
    if (shop) this.buildings.stack(joinery, works(shop))
    this.buildings.upload()
    const batch = this.scenery
    batch.count = 0
    batch.stack(models.camp, camp, .88)
    batch.stack(models.market, market, .94)
    batch.stack(models.folly, folly, .78)
    if (expanded) {
      batch.stack(models.quay, quay, .89)
      batch.stack(models.barge, { x: berth - .22, y: .16, z: -.31, yaw: -.045 }, .94)
    }
    batch.stack(models.pine, ground(-8.11, -1.24, .31), .66 + .04 * level)
    batch.stack(models.pine, ground(-10.84, -1.55, 1.9), .56 + .057 * level)
    batch.stack(models.pine, ground(-7.73, -.38, 1.48), .8)
    if (site) {
      const mill = works(site)
      batch.stack(models.mill, mill)
      batch.stack(models.stone, ground(mill.x + 1.95, mill.y + Math.sign(mill.y) * .69, 1.13), .46)
      batch.stack(models.stone, ground(mill.x + 2.37, mill.y + Math.sign(mill.y) * .88, .52), .29)
    }
    batch.upload()
  }

  draw(s: Railway | undefined, trains: Consist[], b: Blocks, fx: Effects, site: Site | undefined, shop: Site | undefined, preview: Site | undefined,
    progress: number, lowMotion: boolean, evening: number, overview: boolean, expanded: boolean, quayFlare: number,
    terrace: boolean, pavilionFlare: number) {
    this.freight.count = this.express.count = 0
    this.buildings.mesh.visible = this.express.mesh.visible = !!s && terrace
    this.scenery.mesh.visible = !!s
    if (!s) { this.freight.upload(); return }
    this.rebuild(site, shop, forestLevel(s), expanded, terrace)
    const g = s.golden
    if (terrace && g) {
      const { x, y } = pavilion
      fx.shadow(x, y, .03, 6.22, 3.76, 0, .63)
      const boarding = s.trains.some(t => t.at === 'pavilion' && t.activity === 'boarding')
      const bell = pavilionFlare && lowMotion ? .95 : Math.min(1, pavilionFlare * 1.65)
      const glow = Math.max(evening * .8, bell, boarding ? .86 : 0)
      fx.glow(x, y, 2.81, 2.6, glow)
      for (const side of [-1, 1]) {
        fx.glow(x + side * 1.24, y - 1.23, 1.21, 2.72, glow)
        fx.glow(x + side * 2.38, y - 1.08, 1.38, 1.48, glow)
      }
      // Four pairs of travellers in holiday clothes. Thin the queue
      // as the coaches fill and leave the clock door open.
      const n = Math.min(8, Math.ceil((g.waiting.pavilion.alder + g.waiting.pavilion.pine) / 2))
      for (let i = 0; i < n; ++i) {
        const u = x + (i % 2 ? 1 : -1) * (.56 + Math.floor(i / 2) * .42)
        const v = y - 1.39 + (i % 3) * .04
        b.block(u, v, .14, .145, .12, .21, 0x403443)
        b.block(u, v, .34, .21, .155, .26, [0x9e3531, 0x2c565c, 0xd59038, 0x27436a][i % 4]!)
        b.block(u, v, .60, .14, .135, .132, 0xf3ba78)
        b.block(u, v, .72, .25, .22, .045, i % 2 ? 0x302c28 : 0xe5bb66)
        b.block(u, v, .76, .16, .15, .061, i % 2 ? 0x302c28 : 0xffefae)
      }
    }
    if (shop && g) {
      const p = works(shop)
      fx.shadow(p.x, p.y, .01, 5.94, 3.75, 0, .58)
      fx.glow(p.x, p.y - .89, 1.29, 2.52, evening * .8)
      if (g.crafting && g.intake.length) {
        const feed = (g.crafting + progress) / craftTicks(s)
        this.freight.stack(models.lumber, { ...p, x: p.x - 1.62 + feed * .64, y: p.y - .96, z: .54 }, .51)
        fx.glow(p.x - .85, p.y - .98, 1.12, 1.08, .55)
      }
    }
    fx.shadow(folly.x, folly.y, 0, 2.42, 2.08, 0, .59)
    if (expanded) {
      fx.shadow(quay.x, quay.y, 0, 4.58, 3.41, 0, .62)
      fx.glow(quay.x - .11, quay.y - .94, 1.21, 2.36, evening * .85)
      fx.glow(berth - .96, -.29, .47, 1.7, evening * .7)
      // Light both faces and the roof lanterns so the bell reads from
      // either bank. Hold steady in reduced motion, even with audio muted.
      if (quayFlare > 0) {
        const light = lowMotion ? .9 : Math.min(1, quayFlare * 1.6)
        for (const x of [quay.x - .65, quay.x + .65]) {
          fx.glow(x, quay.y - .97, 1.21, 2.2, light)
          fx.glow(x, quay.y + .97, 1.21, 2.2, light)
          fx.glow(x, quay.y, 2.46, 2.1, light)
        }
      }
    }
    fx.shadow(camp.x, camp.y, 0, 3.9, 2.57, camp.yaw, .56)
    fx.shadow(market.x, market.y, 0, 4.62, 3.41, market.yaw, .61)
    if (evening > 0) {
      fx.glow(camp.x - .3, camp.y - .7, .76, 1.95, evening * .74)
      fx.glow(market.x - .11, market.y - 1.05, .875, 2.13, evening * .74)
    }
    if (site) {
      const p = works(site)
      fx.shadow(p.x, p.y, .01, 5.94, 3.75, 0, .58)
      fx.glow(p.x - .65, p.y - .94, 1.145, 2.52, evening * .73)
    }
    if (preview) {
      const p = works(preview)
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        b.block(p.x + dx * 1.59, p.y + dy * 1.18, .02, .82, .114, .079, 0xffde6a)
        b.block(p.x + dx * 1.97, p.y + dy * .84, .02, .113, .83, .084, 0xffde6a)
      }
    }
    if (site) {
      const p = works(site)
      if (s.logs.length && s.processing > 0) {
        const feed = (s.processing + progress) / processTicks(s)
        this.freight.stack(models.logs, { ...p, x: p.x + .79, y: p.y + .72 - feed * .71, z: .81, yaw: Math.PI / 2 }, .61)
        fx.glow(p.x + .78, p.y - 1.09, 1.05, 1.01, .42)
        const turn = lowMotion ? 0 : feed * Math.PI * 4
        b.block(p.x + .785 + Math.cos(turn) * .34, p.y - .963, 1.12 + Math.sin(turn) * .34, .115, .06, .112, 0xfff4d7)
      }
    }
    const inventory = this.inventory, lifting = this.lifting
    inventory.forest = quantity(s.forest)
    inventory.in = quantity(s.logs) - Number(s.processing > 0)
    inventory.out = quantity(s.lumber)
    inventory.boards = g ? quantity(g.intake) - Number(g.crafting > 0) : 0
    inventory.crates = g ? quantity(g.millwork) : 0
    inventory.town = s.town
    inventory.quay = s.quayStock
    for (const key of rackKeys) lifting[key] = undefined
    for (const { id, train, cars, mileage } of trains) {
      if (!train || overview) continue
      const engine = stockModel(id, s.company.rebuilt)
      if (engine) {
        const i = wheels(mileage, engine.wheelRadius * 1000, engine.frames.length)
        if (id === 'sovereign') {
          this.express.stack(engine.frames[i]!, cars[0]!)
          for (let j = 1; j < cars.length; j++) this.express.stack(coach, cars[j]!)
          continue
        }
        this.freight.stack(engine.frames[i]!, cars[0]!)
      }
      let count = quantity(train.cargo)
      const unloading = train.activity === 'unloading'
      if (!lowMotion && (unloading || train.activity === 'loading')) {
        const key = train.at === 'alder' ? 'forest' : train.at === 'pine' ? 'town'
          : train.at === 'quay' ? 'quay' : train.at === 'joinery' ? unloading ? 'boards' : 'crates' : unloading ? 'in' : 'out'
        const goods = currentGoods(train)
        const bed = wagonSlot(cars, unloading ? --count : count, goods, this.bed)
        const stack = stackSlot(this.racks[key], unloading ? inventory[key] : --inventory[key], this.stack)
        const u = clamp((s.elapsed - train.since + progress) / transferTicks(s, train), 0, 1)
        const load = swing(stack, bed, unloading ? 1 - u : u, train.at === 'mill' || train.at === 'joinery', this.parcels[id])
        lifting[key] = load
        this.parcel(goods, load)
        fx.shadow(load.x, load.y, 0, 2.21, 1.48, load.yaw, .46)
      }
      for (let i = 0; i < count; i++) {
        const stage = train.cargo[0]!.stage
        if (stage !== 'passengers') this.parcel(stage, wagonSlot(cars, i, stage, this.bed))
      }
    }
    for (const key of rackKeys) {
      if (!expanded && key === 'quay') continue
      if (!site && (key === 'in' || key === 'out')) continue
      if (!shop && (key === 'boards' || key === 'crates')) continue
      const crates = g ? key === 'town' ? g.townCrates : key === 'quay' ? g.quayCrates : 0 : 0
      const yard = this.racks[key]
      rack(b, yard)
      if (!overview) crane(b, key, yard, this.boom, lifting[key])
      for (let i = 0; i < inventory[key]; i++) {
        const load = stackSlot(yard, i, this.stack)
        this.parcel(i >= inventory[key] - crates ? 'millwork' : yard.goods, load)
      }
    }
    this.freight.upload()
    this.express.upload()
  }
}
