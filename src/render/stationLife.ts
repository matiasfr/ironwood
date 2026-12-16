import { type Scene, type Texture, type Vector3 } from 'three'
import { type StationId, type VisitId, stationIds } from '../content/table.ts'
import { type Journey, type Pose, type Signal, stationState } from '../session/journey.ts'
import { Blocks } from './blocks.ts'
import { type Burst } from './effects.ts'
import { LayerBatch, readStack, type Placement, type Stack } from './stack.ts'

// Platform staff, signals and furniture. The baked page is optional: until
// one is attached every model is drawn as a small block miniature instead.
export const lifeModels = [
  'master_alder_idle', 'master_alder_approach', 'master_alder_greet', 'master_alder_depart',
  'master_pine_idle', 'master_pine_approach', 'master_pine_greet', 'master_pine_depart',
  'semaphore_stop', 'semaphore_clear',
  'water_column', 'tool_rack', 'flower_baskets', 'shelter_bench',
] as const
export type LifeModel = typeof lifeModels[number]
type Bake = Omit<Stack, 'layers'> & { layers: number[][] }
export type StationLifeManifest = { size: number[]; models: Record<LifeModel, Bake> }

// Model +X is the way a figure faces, the way a signal arm points and the
// open side of the furniture. Origins are at the centre of each base.
const deck = .135, trackward = -Math.PI / 2
type Staging = {
  key: 'alder' | 'pine'
  master: Placement
  // Local +Y side of the master that a departing train leaves towards.
  away: 1 | -1
  semaphore: Placement
  props: readonly (readonly [LifeModel, Placement])[]
}
export const staging: Record<StationId, Staging> = {
  alderbrook: {
    key: 'alder', away: 1,
    master: { x: -3.77, y: -4, z: deck, yaw: trackward },
    semaphore: { x: -2.74, y: -4.34, z: 0, yaw: 0 },
    props: [
      ['water_column', { x: -8.52, y: -4.34, z: 0, yaw: trackward }],
      ['tool_rack', { x: -8.4, y: -3.42, z: 0, yaw: 0 }],
    ],
  },
  pineridge: {
    key: 'pine', away: -1,
    master: { x: 2.86, y: 6.23, z: deck, yaw: trackward },
    semaphore: { x: 1.83, y: 5.96, z: 0, yaw: Math.PI },
    props: [
      ['flower_baskets', { x: 6.22, y: 6.09, z: deck, yaw: 0 }],
      ['shelter_bench', { x: 4.35, y: 6.32, z: deck, yaw: 0 }],
    ],
  },
}

// A pose is held long enough to read, even when the trip runs at 4×.
const hold = .42, welcome = 2.6

type Part = (u: number, v: number, z: number, w: number, h: number, depth: number, color: number) => void
const liveries = {
  alder: { coat: 0x9c3a26, trim: 0xf0c060, cap: 0x2a2f35, band: 0xd9a441, flag: 0x3f8f4c },
  pine: { coat: 0x2c5f54, trim: 0xf3dfa8, cap: 0x2b3a34, band: 0xb9482d, flag: 0x3f8f4c },
}

export function masterPlacement(id: StationId, pose: Pose): Placement {
  const at = staging[id].master
  // Both baked flag arms extend to the model's right. Signal along the
  // platform when the arm is outstretched, then step up for the salute.
  const signalling = pose === 'approach' || pose === 'depart'
  const forward = pose === 'greet' ? .12 : id === 'pineridge' ? 0 : signalling ? .12 : .06
  return { ...at, yaw: at.yaw - (signalling ? Math.PI / 4 : 0),
    x: at.x + Math.cos(at.yaw) * forward, y: at.y + Math.sin(at.yaw) * forward }
}

function master(part: Part, key: 'alder' | 'pine', pose: Pose, away: number) {
  const { coat, trim, cap, band, flag } = liveries[key]
  const skin = 0xe9b98a, cloth = 0x243a52
  for (const v of [-.06, .06]) part(.01, v, 0, .12, .09, .06, 0x2a2220)
  part(0, 0, .06, .11, .2, .3, cloth)
  part(0, 0, .36, .15, .27, .29, coat)
  for (const z of [.44, .54]) part(.08, 0, z, .02, .05, .04, trim)
  part(0, 0, .65, .13, .14, .13, skin)
  const lifted = key === 'pine' && pose === 'greet'
  if (lifted) part(0, 0, .78, .14, .15, .03, 0x6b4a2e)
  else {
    part(0, 0, .78, .17, .18, .02, band)
    part(0, 0, .8, .16, .17, .05, cap)
    part(.1, 0, .78, .07, .15, .02, cap)
  }
  // The signalling arm is on the side the train leaves towards.
  const near = away * .17, far = -near
  part(0, far, .38, .08, .07, .25, coat)
  part(0, far, .32, .07, .07, .06, skin)
  if (pose === 'idle') {
    part(0, near, .38, .08, .07, .25, coat)
    part(0, near, .32, .07, .07, .06, skin)
    part(.02, near + away * .06, .08, .03, .03, .5, 0x6a4526)
    part(.02, near + away * .06, .08, .05, .05, .2, flag)
  } else if (pose === 'approach') {
    part(.1, near, .5, .24, .07, .08, coat)
    part(.24, near, .5, .07, .07, .08, skin)
    part(.25, near, .3, .03, .03, .5, 0x6a4526)
    part(.34, near, .64, .16, .03, .14, flag)
  } else if (lifted) {
    part(0, near, .62, .08, .07, .3, coat)
    part(0, near, .92, .07, .07, .06, skin)
    part(0, near, .98, .17, .18, .02, band)
    part(0, near, 1, .16, .17, .05, cap)
  } else if (pose === 'greet') {
    part(0, near, .62, .08, .07, .3, coat)
    part(0, near, .92, .07, .07, .06, skin)
    part(0, near, .86, .03, .03, .52, 0x6a4526)
    part(.1, near, 1.2, .18, .03, .16, flag)
  } else {
    part(0, near + away * .1, .54, .07, .26, .08, coat)
    part(0, near + away * .26, .54, .07, .07, .08, skin)
    part(0, near + away * .27, .36, .03, .03, .5, 0x6a4526)
    part(0, near + away * .37, .7, .03, .17, .14, flag)
  }
}

function semaphore(b: Blocks, p: Placement, clear: boolean) {
  const part: Part = (...box) => b.local(p, ...box)
  part(0, 0, 0, .3, .3, .07, 0x3a2a22)
  part(0, 0, .07, .12, .12, .5, 0x3a2a22)
  part(0, 0, .57, .1, .1, 1.5, 0xf1e6c8)
  part(0, 0, 2.07, .16, .16, .05, 0x3a2a22)
  part(0, 0, 2.12, .08, .08, .1, 0xe3b96d)
  // Oil lamp and coloured spectacle beside the arm pivot.
  part(-.12, 0, 1.6, .14, .14, .17, 0x2a2f35)
  part(-.12, 0, 1.64, .16, .08, .08, clear ? 0x58e07c : 0xff5a3c)
  const arm = { x: p.x, y: p.y, z: p.z + 1.86, yaw: p.yaw, grade: clear ? -.72 : 0 }
  b.local(arm, .34, 0, -.08, .56, .08, .15, 0xc0392b)
  b.local(arm, .5, 0, -.08, .09, .09, .15, 0xf5ecd2)
  b.local(arm, 0, 0, -.05, .1, .12, .1, 0x2a2f35)
}

function furniture(part: Part, model: LifeModel) {
  if (model === 'water_column') {
    part(0, 0, 0, .34, .34, .08, 0x3d3930)
    part(0, 0, .08, .15, .15, 1.34, 0x29453d)
    part(0, 0, .72, .2, .2, .06, 0xe3b96d)
    part(0, 0, 1.42, .21, .21, .1, 0x3d3930)
    part(0, 0, 1.52, .11, .11, .1, 0xe3b96d)
    part(.36, 0, 1.3, .62, .1, .1, 0x29453d)
    part(.63, 0, .98, .1, .1, .32, 0x7a4a2a)
    part(-.13, 0, .86, .05, .2, .2, 0xb9482d)
  } else if (model === 'tool_rack') {
    for (const v of [-.36, .36]) part(0, v, 0, .07, .07, .86, 0x6a4526)
    part(-.02, 0, .34, .04, .78, .44, 0xb98450)
    part(0, 0, .86, .16, .86, .05, 0x7a3a22)
    part(.04, -.2, .08, .03, .03, .74, 0xd9b27a)
    part(.04, -.2, .08, .04, .13, .15, 0x6f7578)
    part(.04, 0, .1, .03, .03, .72, 0xd9b27a)
    part(.04, 0, .08, .05, .2, .09, 0xc9973f)
    part(.06, .22, .44, .1, .12, .13, 0xb9482d)
    part(.06, .22, .57, .03, .1, .03, 0x3d3930)
    part(.14, -.34, 0, .16, .16, .18, 0xb9482d)
    part(.14, -.34, .18, .12, .12, .02, 0x7ec3d6)
  } else if (model === 'flower_baskets') {
    part(0, 0, 0, .2, .2, .05, 0x3d3930)
    part(0, 0, .05, .06, .06, 1, 0x29453d)
    part(0, 0, 1.05, .08, .56, .05, 0x29453d)
    for (const v of [-.24, .24]) {
      part(0, v, .72, .03, .03, .33, 0x3d3930)
      part(0, v, .6, .2, .2, .13, 0x7a4a2a)
      part(0, v, .73, .24, .24, .06, 0x3e743b)
      part(.05, v, .79, .1, .1, .06, v < 0 ? 0xffba39 : 0xf06a4a)
      part(-.06, v, .79, .09, .09, .05, 0xffe9ab)
    }
  } else {
    for (const v of [-.42, .42]) {
      part(-.13, v, 0, .06, .06, .98, 0x6a4526)
      part(.13, v, 0, .06, .06, .86, 0x6a4526)
    }
    part(-.15, 0, .16, .03, .86, .72, 0xb98450)
    part(0, 0, .86, .44, 1, .05, 0x2f5a52)
    part(-.04, 0, .91, .34, 1, .04, 0x3c7164)
    part(-.02, 0, .22, .22, .76, .05, 0xad5129)
    for (const v of [-.3, .3]) part(-.02, v, 0, .16, .06, .22, 0x43382c)
  }
}

function sketch(b: Blocks, model: LifeModel, p: Placement, away: number) {
  const part: Part = (...box) => b.local(p, ...box)
  const figure = /^master_(alder|pine)_(\w+)$/.exec(model)
  if (figure) master(part, figure[1] as 'alder' | 'pine', figure[2] as Pose, away)
  else if (model === 'semaphore_stop' || model === 'semaphore_clear') semaphore(b, p, model === 'semaphore_clear')
  else furniture(part, model)
}

type Cast = { pose: Pose; target: Pose; signal: Signal; held: number; dwell: boolean }
const freshCast = () => stationIds.map<Cast>(() => ({ pose: 'idle', target: 'idle', signal: 'stop', held: hold, dwell: false }))

export class StationLife {
  // Extra warmth for the Alderbrook and Pine Ridge platform lamps, 0 to 1.
  readonly flare = [0, 0]
  quayFlare = 0
  pavilionFlare = 0
  private blocks?: Blocks
  private baked?: { batch: LayerBatch; stacks: Map<LifeModel, Stack> }
  private cast = freshCast()
  private drawn = ''
  private running = false
  private home = 0
  private scene: Scene
  private daylight: Vector3
  private focus: Vector3

  constructor(scene: Scene, daylight: Vector3, focus: Vector3, page?: Texture, manifest?: StationLifeManifest) {
    this.scene = scene
    this.daylight = daylight
    this.focus = focus
    if (page && manifest) this.attach(page, manifest)
    else {
      this.blocks = new Blocks(scene, daylight, 1200, true)
      this.blocks.batch.reveal(focus)
    }
  }

  get layers() { return (this.baked?.batch ?? this.blocks!.batch).count }
  get bytes() { return this.blocks?.page.rgba.byteLength ?? 0 }

  // Swap the block miniatures for a baked page. The manifest has to carry all 14 models.
  attach(page: Texture, manifest: StationLifeManifest) {
    const stacks = new Map(lifeModels.map(name => {
      if (!manifest.models[name]) throw new Error('Station life bake is missing ' + name)
      return [name, readStack(manifest.models[name], manifest.size)] as const
    }))
    const most = (names: readonly LifeModel[]) => Math.max(...names.map(n => stacks.get(n)!.layers.length))
    const capacity = stationIds.reduce((n, id) => n + most(this.models(id, true)) +
      most(['semaphore_stop', 'semaphore_clear']) + staging[id].props.reduce((m, [name]) => m + most([name]), 0), 0)
    const batch = new LayerBatch(page, capacity, this.daylight, true)
    batch.reveal(this.focus)
    this.baked?.batch.dispose()
    this.blocks?.dispose()
    this.blocks = undefined
    this.scene.add(batch.mesh)
    this.baked = { batch, stacks }
    this.drawn = ''
  }

  private models(id: StationId, all = false): LifeModel[] {
    const key = staging[id].key
    return (['idle', 'approach', 'greet', 'depart'] as const).filter(p => all || p === this.cast[stationIds.indexOf(id)]!.pose)
      .map(p => `master_${key}_${p}` as const)
  }

  reset() {
    this.cast = freshCast()
    this.flare.fill(0)
    this.quayFlare = this.pavilionFlare = 0
    this.home = 0
    this.running = false
  }

  ring(id: VisitId) {
    if (id === 'quay') this.quayFlare = 1
    else if (id === 'pavilion') this.pavilionFlare = 1
    else this.flare[stationIds.indexOf(id)] = 1
  }

  pose(id: StationId) {
    const { pose, signal } = this.cast[stationIds.indexOf(id)]!
    return { pose, signal }
  }

  // Follow the trip, and report the steam that belongs to each moment.
  update(journey: Journey, seconds: number, reduced: boolean): Burst[] {
    const bursts: Burst[] = []
    const running = !!journey.run
    if (this.running && !running && journey.completed && !journey.state) {
      this.home = welcome
      bursts.push('blowoff')
    }
    this.running = running
    this.home = Math.max(0, this.home - seconds)
    this.pavilionFlare = Math.max(0, this.pavilionFlare - seconds / 2)
    this.quayFlare = Math.max(0, this.quayFlare - seconds / 2)
    stationIds.forEach((id, i) => {
      const now = stationState(id, journey), actor = this.cast[i]!
      const target = !running && id === 'alderbrook' && this.home > 0 ? 'greet' : now.pose
      const dwell = running && now.present && target === 'greet'
      if (dwell && !actor.dwell) bursts.push('blowoff')
      actor.dwell = dwell
      this.flare[i] = Math.max(target === 'greet' ? .5 : 0, this.flare[i]! - seconds / 1.5)
      if (target !== actor.target) {
        if (target === 'greet') this.flare[i] = Math.max(this.flare[i]!, reduced ? .6 : 1)
        if (target === 'depart') bursts.push('departure')
        actor.target = target
      }
      actor.held += seconds
      if (actor.pose !== target && (reduced || actor.held >= hold)) {
        actor.pose = target
        actor.held = 0
      }
      actor.signal = now.signal
    })
    this.draw()
    return bursts
  }

  private draw() {
    const key = this.cast.map(a => a.pose + a.signal).join()
    if (key === this.drawn) return
    this.drawn = key
    const batch = this.baked?.batch ?? this.blocks!.batch
    batch.count = 0
    stationIds.forEach((id, i) => {
      const stage = staging[id], actor = this.cast[i]!
      const master = masterPlacement(id, actor.pose)
      const scene: (readonly [LifeModel, Placement])[] = [
        [this.models(id)[0]!, master],
        [actor.signal === 'clear' ? 'semaphore_clear' : 'semaphore_stop', stage.semaphore],
        ...stage.props,
      ]
      for (const [model, at] of scene) {
        if (this.baked) this.baked.batch.stack(this.baked.stacks.get(model)!, at)
        else sketch(this.blocks!, model, at, stage.away)
      }
    })
    batch.upload()
  }

  dispose() {
    this.baked?.batch.dispose()
    this.blocks?.dispose()
  }
}
