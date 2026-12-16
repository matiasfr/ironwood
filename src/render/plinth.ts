import {
  BoxGeometry, Group, type Mesh, MeshBasicMaterial, type Scene, type Texture, SRGBColorSpace, InstancedMesh,
  Matrix4, Vector3, Quaternion, Color, PlaneGeometry, ShaderMaterial, Mesh as Surface,
} from 'three'
import { leafWidth } from '../content/table.ts'
import { type Blocks } from './blocks.ts'
import { LayerBatch, readStack } from './stack.ts'
import terrain from '../../assets/baked/terrain.json'

const extension = leafWidth / 1000

export class Plinth {
  private timber: InstancedMesh<BoxGeometry, MeshBasicMaterial>
  private shadow: Mesh<PlaneGeometry, ShaderMaterial>
  private ground: LayerBatch

  constructor(scene: Scene, daylight: Vector3, page: Texture, grain: Texture, trim: Blocks, expanded = false, terrace = false) {
    const extra = extension * (Number(expanded) + Number(terrace)), centre = terrace ? 0 : extra / 2
    this.ground = new LayerBatch(page, terrace ? 15 : expanded ? 10 : 5, daylight)
    this.ground.stack(readStack(terrain.models.meadow, terrain.size), { x: 0, y: 0, z: 0, yaw: 0 })
    if (expanded) this.ground.stack(readStack(terrain.models.leaf, terrain.size), { x: 15.5 + extension / 2, y: 0, z: 0, yaw: 0 })
    if (terrace) this.ground.stack(readStack(terrain.models.terrace, terrain.size), { x: -15.5 - extension / 2, y: 0, z: 0, yaw: 0 })
    this.ground.upload()
    scene.add(this.ground.mesh)

    this.shadow = new Surface(new PlaneGeometry(44 + extra, 32), new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `varying vec2 room;
        void main() {
          room = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `varying vec2 room;
        void main() {
          vec2 edge = max(abs(room) - vec2(${14.8 + extra / 2},8.25), vec2(0.));
          float dim = 1.0 - smoothstep(0.0, 5.5, length(edge));
          gl_FragColor = vec4(0.065,0.037,0.023, dim*0.75);
        }`,
    }))
    this.shadow.position.set(centre + 0.4, -0.16, -1.4)
    this.shadow.renderOrder = -10
    scene.add(this.shadow)

    // Moulded walnut rim. Texture grain follows each board's long axis.
    grain.colorSpace = SRGBColorSpace
    grain.needsUpdate = true
    const frame = this.timber = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ map: grain }), 64)
    let count = 0
    const insert = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, yaw = 0) => {
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), yaw)
      frame.setMatrixAt(count, new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(w, h, d)))
      frame.setColorAt(count++, new Color(tint, tint, tint))
    }
    insert(centre, 0, -0.745, 31.82 + extra, 19.32, 0.86, 0.74)
    insert(centre, 0, -1.17, 32 + extra, 19.5, 0.16, 0.52)
    insert(centre, 0, -1.27, 31.84 + extra, 19.34, 0.07, 0.27)
    insert(centre, 0, -1.045, 31.89 + extra, 19.39, 0.058, 1.22)
    insert(centre, 0, -0.56, 31.88 + extra, 19.38, 0.075, 0.33)
    insert(centre, 0, -0.435, 32.12 + extra, 19.62, 0.16, 1.14)
    for (const sign of [-1, 1]) {
      for (const side of [false, true]) {
        const span = side ? 18.5 : 32.12 + extra, edge = side ? 15.5 + extra / 2 : 9.25
        const x = side ? sign : 0, y = side ? 0 : sign, yaw = side ? Math.PI / 2 : 0
        insert(centre + x * (edge + 0.28), y * (edge + 0.28), -0.17, span, 0.56, 0.38, 1.05, yaw)
        insert(centre + x * (edge + 0.28), y * (edge + 0.28), 0.026, span, 0.48, 0.055, 1.72, yaw)
        insert(centre + x * (edge + 0.28), y * (edge + 0.28), 0.056, span, 0.39, 0.045, 1.29, yaw)
        trim.block(centre + x * (edge + .125), y * (edge + .125), .075, span - .08, .042, .017, 0xebbb68, yaw)
        trim.block(centre + x * (edge + .426), y * (edge + .426), .075, span - .08, .037, .017, 0x80441e, yaw)
        for (const end of [-1, 1]) {
          const bx = centre + (side ? (15.78 + extra / 2) * sign : (15.24 + extra / 2) * end)
          const by = side ? 8.73 * end : 9.53 * sign
          trim.block(bx, by, -.39, side ? 1.06 : 1.69, .615, .49, 0x956329, yaw)
          trim.block(bx, by, .1, side ? 1.06 : 1.69, .603, .032, 0xe6ac54, yaw)
          trim.block(bx, by, .132, side ? .98 : 1.61, .48, .031, 0xc1873a, yaw)
          for (const t of [-.31, .31]) {
            const px = bx + (side ? 0 : t), py = by + (side ? t : 0)
            trim.block(px, py, .162, .11, .11, .034, 0x704225, .785)
            trim.block(px, py, .196, .08, .08, .025, 0xf7d476, .785)
          }
        }
      }
    }
    if (expanded) for (const hinge of terrace ? [-15.5, 15.5] : [15.5]) for (const sign of [-1, 1]) {
      const y = sign * 9.51
      for (const side of [-1, 1]) {
        trim.block(hinge + side * .32, y, .09, .56, .51, .08, 0xbb8039)
        trim.block(hinge + side * .38, y, .17, .1, .1, .04, 0xffdb82, .785)
      }
      for (let i = -2; i <= 2; i++) trim.block(hinge, y + i * .115, .085, .17, .105, .17,
        i % 2 ? 0xb57e36 : 0xeeb65c)
    }
    frame.count = count
    scene.add(frame)
  }

  dispose() {
    this.ground.dispose()
    for (const m of [this.shadow, this.timber]) {
      m.removeFromParent()
      m.material.dispose()
      m.geometry.dispose()
    }
    this.timber.dispose()
  }
}

// A temporary hinged panel is only alive during the reveal. Rotating the
// real terrain and walnut about the joint leaves the old railway untouched.
// At rest both leaves share the same ground, timber and hardware draws.
export class FoldingLeaf {
  private hinge = new Group()
  private panel: Surface<BoxGeometry, MeshBasicMaterial>
  private ground: LayerBatch
  private elapsed = 0
  readonly side: number

  constructor(scene: Scene, daylight: Vector3, page: Texture, grain: Texture, west = false) {
    this.side = west ? -1 : 1
    this.hinge.position.x = this.side * 15.5
    this.panel = new Surface(new BoxGeometry(extension + .53, 19.48, 1.2), new MeshBasicMaterial({ map: grain }))
    this.panel.position.set(this.side * (extension / 2 + .26), 0, -.71)
    this.ground = new LayerBatch(page, 5, daylight)
    this.ground.stack(readStack(west ? terrain.models.terrace : terrain.models.leaf, terrain.size), { x: this.side * extension / 2, y: 0, z: 0, yaw: 0 })
    this.ground.upload()
    this.hinge.add(this.panel, this.ground.mesh)
    scene.add(this.hinge)
  }

  advance(ms: number) {
    this.elapsed += ms
    const u = Math.min(1, this.elapsed / 980)
    this.hinge.rotation.y = -this.side * (1 - u * u * (3 - 2 * u)) * 1.24
    return u === 1
  }

  dispose() {
    this.hinge.removeFromParent()
    this.panel.geometry.dispose()
    this.panel.material.dispose()
    this.ground.dispose()
  }
}
