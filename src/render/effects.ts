import {
  BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  ShaderMaterial, type Scene, type Vector3, type Camera,
} from 'three'
import { clamp } from '../sim/geometry.ts'
import { localPoint, type Placement } from './stack.ts'
import { attachment, engine } from './engine.ts'
import { railHeight } from './track.ts'
import { dither, tunnelMask, type TunnelWindow } from './tunnel.ts'

// Transparent pass. Contacts are on horizontal supporting surfaces. Lamp
// glows and individual steam puffs are camera-facing, still depth-tested.
const vertexShader = `
attribute vec4 at;
attribute vec4 shape;
varying vec2 local;
varying vec3 eye;
varying float kind;
varying float strength;
void main() {
  local = position.xy * 2.;
  kind = at.w;
  strength = shape.w;
  vec2 size = position.xy * shape.xy;
  float c = cos(shape.z), s = sin(shape.z);
  vec2 offset = vec2(size.x * c - size.y * s, size.x * s + size.y * c);
  vec4 centre = modelViewMatrix * vec4(at.xyz, 1.);
  if(kind < .5) centre += modelViewMatrix * vec4(offset,0.,0.);
  else centre.xy += offset;
  eye = centre.xyz;
  gl_Position = projectionMatrix * centre;
}`
const fragmentShader = `
varying vec2 local;
varying vec3 eye;
varying float kind;
varying float strength;
${dither}
${tunnelMask}
void main() {
  float r = length(local);
  if (r > 1.) discard;
  if (kind < .5) {
    if (kind < -.5 && insideWindow(eye)) discard;
    gl_FragColor = vec4(.094,.06,.041, strength * (1.-smoothstep(.13,1.,r)));
  } else if (kind < 1.5) {
    gl_FragColor = vec4(1.,.71,.23, strength * pow(1.-r,2.3));
  } else {
    vec2 cell = floor(local * 6.+.5) / 6.;
    float d = length(cell);
    if (d > .91) discard;
    vec3 steam = cell.y < -.35 ? vec3(.75,.72,.67) : vec3(1.,.972,.87);
    gl_FragColor = vec4(steam, strength * (d > .73 ? .6 : 1.));
  }
}`

const limit = 1600
const field = () => new InstancedBufferAttribute(new Float32Array(limit * 4), 4).setUsage(DynamicDrawUsage)
type Puff = {
  x: number; y: number; z: number; age: number; size: number; depth: number
  vx: number; vy: number; lift: number
}
export type Burst = 'toot' | 'blowoff' | 'departure'

export class Effects {
  enabled = true
  private mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private locations = field()
  private shapes = field()
  private count = 0
  private puffs: Puff[] = []
  private timers = new Map<string, number>()
  private phase = 0

  constructor(scene: Scene, tunnel: TunnelWindow) {
    const g = new InstancedBufferGeometry()
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('position', new BufferAttribute(new Float32Array([
      -.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0,
    ]), 3))
    g.setAttribute('at', this.locations)
    g.setAttribute('shape', this.shapes)
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader, fragmentShader,
      uniforms: { tunnelAxis: { value: tunnel.axis } },
      depthTest: true, depthWrite: false, transparent: true }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 10
    scene.add(this.mesh)
  }

  private add(kind: number, x: number, y: number, z: number, w: number, h: number, yaw: number, alpha: number) {
    if (!this.enabled) return
    if (this.count === limit) return
    this.locations.setXYZW(this.count, x, y, z, kind)
    this.shapes.setXYZW(this.count++, w, h, yaw, alpha)
  }

  shadow(x: number, y: number, z: number, w: number, h: number, yaw = 0, alpha = .35, onRoof = false) {
    this.add(onRoof ? -1 : 0, x, y, z + .012, w, h, yaw, alpha)
  }

  glow(x: number, y: number, z: number, diameter = 1.45, power = .6) {
    this.add(1, x, y, z, diameter, diameter, 0, power)
  }

  rolling(stock: Placement[]) {
    for (const v of stock) {
      this.shadow(v.x, v.y, v.z, 2.7, 1.32, v.yaw, .71)
      this.shadow(v.x + .32, v.y + .18, v.z - railHeight, 3.2, 1.77, v.yaw, .4)
    }
  }

  // One puff carried on the table's light westerly breeze.
  private exhaust(at: { x: number; y: number; z: number }, size: number, spread: number, lift = 1, vx = 0, vy = 0) {
    const phase = ++this.phase * 2.4, bias = Math.sin(phase)
    this.puffs.push({ ...at, age: 0, size: size + spread * Math.cos(phase), depth: 0, lift,
      vx: vx - (.35 + .24 * bias) * lift, vy: vy + (.13 + .18 * bias) * lift })
  }

  // Short cosmetic releases: a whistle toot, the cylinder drain cocks on
  // arrival, and a strong first exhaust beat on departure.
  burst(kind: Burst, p: Placement, reduced: boolean, chimneyPoint = engine.chimney) {
    if (!this.enabled || this.puffs.length > 44) return
    const chimney = attachment(p, chimneyPoint)
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
    if (kind !== 'blowoff') {
      const n = reduced ? 1 : kind === 'toot' ? 4 : 3
      for (let i = 0; i < n; i++) {
        this.exhaust({ x: chimney.x, y: chimney.y, z: chimney.z + i * .16 }, kind === 'toot' ? .3 : .38, .08, 1.15)
      }
    }
    if (kind === 'toot' || reduced) return
    for (const side of [-1, 1]) {
      for (let i = 0; i < (kind === 'blowoff' ? 3 : 1); i++) {
        const at = localPoint(p, .86 - i * .13, side * .52, .27)
        this.exhaust(at, .2 + i * .05, .03, .16, -s * side * (.95 - i * .2), c * side * (.95 - i * .2))
      }
    }
  }

  steam(p: Placement, seconds: number, speed: number, reduced: boolean, inTunnel: boolean,
    stock: Pick<typeof engine, 'id' | 'lamp' | 'chimney'>, settle = 0) {
    if (!this.enabled) return
    const lamp = attachment(p, stock.lamp, .06)
    this.glow(lamp.x, lamp.y, lamp.z, 1.35, .84)
    let timer = (this.timers.get(stock.id) ?? 0) - seconds
    if (!inTunnel && timer <= 0 && this.puffs.length < 44 && seconds) {
      timer = (reduced ? .68 : speed ? .105 : .38) - settle * .2
      this.exhaust(attachment(p, stock.chimney), .27, .07)
    }
    this.timers.set(stock.id, timer)
  }

  drift(camera: Camera, seconds: number, reduced: boolean) {
    if (!this.enabled) return
    const m = camera.matrixWorldInverse.elements
    for (let i = this.puffs.length - 1; i >= 0; --i) {
      const a = this.puffs[i]!
      a.age += seconds * (reduced ? 1.7 : 1)
      if (a.age > 1.66) { this.puffs.splice(i, 1); continue }
      a.z += seconds * (1.42 - .37 * a.age) * a.lift
      a.x += seconds * a.vx
      a.y += seconds * a.vy
      a.depth = a.x * m[2]! + a.y * m[6]! + a.z * m[10]!
    }
    this.puffs.sort((a, b) => a.depth - b.depth)
    for (const a of this.puffs) {
      const size = a.size + a.age * .68
      this.add(2, a.x, a.y, a.z, size, size, 0, clamp(.8 - a.age * .49, 0, reduced ? .34 : .72))
    }
  }

  finish() {
    this.mesh.geometry.instanceCount = this.count
    for (const attr of [this.locations, this.shapes]) {
      attr.clearUpdateRanges()
      if (this.count) attr.addUpdateRange(0, this.count * 4)
      attr.needsUpdate = true
    }
    this.count = 0
  }

  reset() {
    this.puffs.length = this.phase = this.count = 0
    this.timers.clear()
    this.mesh.geometry.instanceCount = 0
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export function daylight(tint: Vector3, progress: number, evening = 0) {
  // Morning gold, clear noon, then amber light held at sunset.
  const dawn = clamp(1 - progress * 4, 0, 1) * (1 - evening)
  const dusk = Math.max(clamp((progress - .65) / .35, 0, 1), evening)
  tint.set(1.01 + dawn * .065 + dusk * .02, 1 - dawn * .035 - dusk * .19, .99 - dawn * .1 - dusk * .26)
}
