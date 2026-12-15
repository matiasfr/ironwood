import {
  BufferAttribute, DataTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, NearestFilter, ShaderMaterial, Texture, TextureLoader, Vector2, Vector3,
} from 'three'
import { dither, tunnelMask, type TunnelWindow } from './tunnel.ts'

export type Placement = { x: number; y: number; z: number; yaw: number; grade?: number }
export type Cell = readonly [number, number, number, number]
export type Stack = { width: number; height: number; pitch: number; pivot: readonly number[]; layers: readonly Cell[] }

export function readStack(data: Omit<Stack, 'layers'> & { layers: number[][] }, size: number[]): Stack {
  if (size.length !== 2 || !size.every(n => Number.isSafeInteger(n) && n > 0 && n <= 4096) ||
      !Number.isFinite(data.pitch) || data.pitch <= 0 || data.width <= 0 || data.height <= 0 ||
      data.pivot.length !== 3 || !data.pivot.every(Number.isFinite) ||
      !data.layers.length || data.layers.some(c => c.length !== 4 ||
        c.some(i => !Number.isInteger(i) || i < 0) ||
        (!c.every(i => i === 0) && (c[2] !== data.width || c[3] !== data.height ||
          c[0]! + data.width > size[0]! || c[1]! + data.height > size[1]!)))) {
    throw new Error('Invalid sprite bake')
  }
  return { ...data, layers: data.layers.map(c => [c[0]!, c[1]!, c[2]!, c[3]!]) }
}

// Apply the same grade, yaw and translation as the stack shader.
export function localPoint(p: Placement, x: number, y: number, z: number, out = { x: 0, y: 0, z: 0 }) {
  const grade = p.grade ?? 0
  const along = x * Math.cos(grade) - z * Math.sin(grade)
  out.x = p.x + along * Math.cos(p.yaw) - y * Math.sin(p.yaw)
  out.y = p.y + along * Math.sin(p.yaw) + y * Math.cos(p.yaw)
  out.z = p.z + x * Math.sin(grade) + z * Math.cos(grade)
  return out
}

export async function loadPage(url: string, limit: number) {
  const page = await new TextureLoader().loadAsync(url).catch(() => {
    throw new Error('Ironwood could not load the artwork. Check the connection and try again.')
  })
  if (page.image.width > limit || page.image.height > limit) {
    page.dispose()
    throw new Error('This table needs a larger WebGL texture size.')
  }
  return prepare(page)
}

export function pixels(w: number, h: number) {
  const rgba = new Uint8Array(w * h * 4)
  const texture = prepare(new DataTexture(rgba, w, h))
  return { rgba, texture }
}

function prepare<T extends Texture>(texture: T) {
  texture.flipY = false // atlas row 0 faces world +Y
  texture.generateMipmaps = false
  texture.minFilter = texture.magFilter = NearestFilter
  texture.needsUpdate = true
  return texture
}

const vertexShader = `
attribute vec4 originYaw;
attribute vec4 extent;
attribute vec4 cell;
uniform vec2 pageSize;
uniform vec3 focus;
varying vec2 texel;
varying vec3 eye;
#ifdef OPEN_ROOF
uniform vec3 peek[2];
varying float aboveRoof;
#endif

void main() {
  float s = sin(originYaw.w), c = cos(originYaw.w);
  float rise = sin(extent.z), run = cos(extent.z);
  vec3 p = vec3(position.xy * extent.xy, position.z * extent.w);
  vec2 along = vec2(p.x * run - p.z * rise, p.y);
  vec3 world = originYaw.xyz + vec3(c * along.x - s * along.y, s * along.x + c * along.y,
                                   p.x * rise + p.z * run);
  texel = (cell.xy + vec2(position.x + 0.5, 0.5 - position.y) * cell.zw) / pageSize;
  vec4 cameraPoint = modelViewMatrix * vec4(world, 1.0);
  eye = cameraPoint.xyz;
  #ifdef OPEN_ROOF
    vec3 base = (modelViewMatrix * vec4(originYaw.xy, 0., 1.)).xyz - focus;
    float amount = smoothstep(.08, .88, base.z) * (1. - smoothstep(2.25, 4.32, abs(base.x))) *
      smoothstep(-3.42, -2.0, base.y);
    // A deliberate look inside: xy is a building centre, z how far its roof is lifted.
    for (int i = 0; i < 2; i++) {
      vec2 away = originYaw.xy - peek[i].xy;
      if (dot(away, away) < 9.) amount = max(amount, peek[i].z);
    }
    aboveRoof = world.z - mix(3.5, .735, amount);
  #endif
  gl_Position = projectionMatrix * cameraPoint;
}`
const fragmentShader = `
uniform sampler2D atlas;
uniform vec3 daylight;
uniform vec3 focus;
varying vec2 texel;
varying vec3 eye;
${dither}
#ifdef TUNNEL
${tunnelMask}
#endif
#ifdef OPEN_ROOF
varying float aboveRoof;
#endif

void main() {
  vec4 pixel = texture2D(atlas, texel);
  if (pixel.a < 0.5) discard;
  #ifdef OPEN_ROOF
  if (aboveRoof > 0.) discard;
  #elif defined(TUNNEL)
  if (insideWindow(eye)) discard;
  #else
  // A small, feathered peephole in foreground scenery only. Use the
  // same ordered pattern on every stratum to see through the entire stack.
  if (eye.z > focus.z + .28) {
    vec2 v = (eye.xy - focus.xy) / vec2(1.64, 1.26);
    float r = dot(v, v);
    if (r < 1.52) {
      if (screenThreshold() >= smoothstep(.53, 1.52, r)) discard;
    }
  }
  #endif
  // The bake already contains display-referred four-band shading.
  gl_FragColor = vec4(pixel.rgb * daylight, 1.0);
}`

// Each instance describes a horizontal cross-section, in metres and atlas
// pixels. A second plane half a pitch lower closes one-texel-wide silhouettes
// at the fixed viewing elevation. The two planes share one instance record.
export class LayerBatch {
  readonly geometry = new InstancedBufferGeometry()
  readonly material: ShaderMaterial
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private at: Placement = { x: 0, y: 0, z: 0, yaw: 0 }
  private origin: InstancedBufferAttribute
  private size: InstancedBufferAttribute
  private uv: InstancedBufferAttribute
  count = 0

  constructor(page: Texture, capacity: number, daylight: Vector3, dynamic = false, closeSides = true) {
    const g = this.geometry
    const coords: number[] = [], indices: number[] = []
    for (const height of closeSides ? [0, -0.5] : [0]) {
      const i = coords.length / 3
      coords.push(-0.5, -0.5, height, 0.5, -0.5, height, 0.5, 0.5, height, -0.5, 0.5, height)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(coords), 3))
    g.setIndex(indices)
    const attribute = (key: string) => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
      if (dynamic) a.setUsage(DynamicDrawUsage)
      g.setAttribute(key, a)
      return a
    }
    this.origin = attribute('originYaw')
    this.size = attribute('extent')
    this.uv = attribute('cell')
    const image = page.image as { width: number; height: number }
    this.material = new ShaderMaterial({
      uniforms: {
        atlas: { value: page }, pageSize: { value: new Vector2(image.width, image.height) },
        daylight: { value: daylight },
        focus: { value: new Vector3() },
      },
      vertexShader, fragmentShader, depthWrite: true, depthTest: true,
    })
    this.mesh = new Mesh(g, this.material)
    this.mesh.frustumCulled = false // instance regions are culled by the table
    g.instanceCount = 0
  }

  tunnel(mask: TunnelWindow) {
    this.material.defines = { TUNNEL: 1 }
    this.material.uniforms.tunnelAxis = { value: mask.axis }
  }

  reveal(focus: Vector3, roof = false, peek = [new Vector3(), new Vector3()]) {
    this.material.uniforms.focus!.value = focus
    if (!roof) return
    this.material.defines = { OPEN_ROOF: 1 }
    this.material.uniforms.peek = { value: peek }
  }

  layer(p: Placement, width: number, height: number, pitch: number, cell: Cell) {
    if (this.count >= this.origin.count) throw new RangeError('Layer batch capacity exceeded')
    this.origin.setXYZW(this.count, p.x, p.y, p.z, p.yaw)
    this.size.setXYZW(this.count, width, height, p.grade ?? 0, pitch)
    this.uv.setXYZW(this.count, cell[0], cell[1], cell[2], cell[3])
    this.count++
  }

  stack(model: Stack, p: Placement, scale = 1) {
    const pitch = model.pitch * scale
    const grade = p.grade ?? 0, sin = Math.sin(grade), cos = Math.cos(grade)
    const x = (model.width / 2 - model.pivot[0]!) * pitch
    const y = (model.pivot[1]! - model.height / 2) * pitch
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
    const at = this.at
    at.yaw = p.yaw
    at.grade = grade
    for (let i = 0; i < model.layers.length; ++i) {
      const cell = model.layers[i]!
      if (!cell[2]) continue
      const z = (i + 0.75 - model.pivot[2]!) * pitch
      const along = x * cos - z * sin
      at.x = p.x + c * along - s * y
      at.y = p.y + s * along + c * y
      at.z = p.z + x * sin + z * cos
      this.layer(at, model.width * pitch, model.height * pitch, pitch, cell)
    }
  }

  upload() {
    this.geometry.instanceCount = this.count
    for (const a of [this.origin, this.size, this.uv]) {
      a.clearUpdateRanges()
      if (this.count) a.addUpdateRange(0, this.count * 4)
      a.needsUpdate = true
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}
