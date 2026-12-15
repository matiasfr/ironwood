import {
  BoxGeometry, type Mesh, MeshBasicMaterial, type Scene, type Texture, SRGBColorSpace, InstancedMesh,
  Matrix4, Vector3, Quaternion, Color, PlaneGeometry, ShaderMaterial, Mesh as Surface,
} from 'three'
import { type Blocks } from './blocks.ts'
import { LayerBatch, readStack } from './stack.ts'
import terrain from '../../assets/baked/terrain.json'

export class Plinth {
  private timber: InstancedMesh<BoxGeometry, MeshBasicMaterial>
  private shadow: Mesh<PlaneGeometry, ShaderMaterial>
  private ground: LayerBatch

  constructor(scene: Scene, daylight: Vector3, page: Texture, grain: Texture, trim: Blocks) {
    this.ground = new LayerBatch(page, 5, daylight)
    this.ground.stack(readStack(terrain.models.meadow, terrain.size), { x: 0, y: 0, z: 0, yaw: 0 })
    this.ground.upload()
    scene.add(this.ground.mesh)

    this.shadow = new Surface(new PlaneGeometry(44, 32), new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `varying vec2 room;
        void main() {
          room = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `varying vec2 room;
        void main() {
          vec2 edge = max(abs(room) - vec2(14.8,8.25), vec2(0.));
          float dim = 1.0 - smoothstep(0.0, 5.5, length(edge));
          gl_FragColor = vec4(0.065,0.037,0.023, dim*0.75);
        }`,
    }))
    this.shadow.position.set(0.4, -0.16, -1.4)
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
    insert(0, 0, -0.745, 31.82, 19.32, 0.86, 0.74)
    insert(0, 0, -1.17, 32, 19.5, 0.16, 0.52)
    insert(0, 0, -1.27, 31.84, 19.34, 0.07, 0.27)
    insert(0, 0, -1.045, 31.89, 19.39, 0.058, 1.22)
    insert(0, 0, -0.56, 31.88, 19.38, 0.075, 0.33)
    insert(0, 0, -0.435, 32.12, 19.62, 0.16, 1.14)
    for (const sign of [-1, 1]) {
      for (const side of [false, true]) {
        const span = side ? 18.5 : 32.12, edge = side ? 15.5 : 9.25
        const x = side ? sign : 0, y = side ? 0 : sign, yaw = side ? Math.PI / 2 : 0
        insert(x * (edge + 0.28), y * (edge + 0.28), -0.17, span, 0.56, 0.38, 1.05, yaw)
        insert(x * (edge + 0.28), y * (edge + 0.28), 0.026, span, 0.48, 0.055, 1.72, yaw)
        insert(x * (edge + 0.28), y * (edge + 0.28), 0.056, span, 0.39, 0.045, 1.29, yaw)
        trim.block(x * (edge + .125), y * (edge + .125), .075, span - .08, .042, .017, 0xebbb68, yaw)
        trim.block(x * (edge + .426), y * (edge + .426), .075, span - .08, .037, .017, 0x80441e, yaw)
        for (const end of [-1, 1]) {
          const bx = side ? 15.78 * sign : 15.24 * end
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
