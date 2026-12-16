import { OrthographicCamera, Vector3 } from 'three'
import { eastEdge, leafWidth } from '../content/table.ts'
import { clamp } from '../sim/geometry.ts'

const elevation = 34 * Math.PI / 180
const pitch = Math.sin(elevation), up = Math.cos(elevation)
const initial = 0.36
export class View {
  camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  yaw = initial
  zoom = 1
  x = 0
  y = 0
  width = 1
  height = 1
  scale = 1
  expanded = false
  terrace = false
  follow = false
  snap = true
  private scratch = new Vector3()
  private base = 1
  private offset = 0

  resize(width: number, height: number, top: number, bottom: number) {
    this.width = width
    this.height = height
    const border = height < 551 || width < 1000 ? 24 : 112
    this.base = Math.max(1, Math.min((width - border) / 36.6, (height - top - bottom) / 17.6))
    this.offset = (top - bottom) / 2
    this.update()
  }

  update() {
    const v = this.camera, s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    this.scale = this.base * this.zoom
    const w = this.width / this.scale, h = this.height / this.scale
    v.left = -w / 2
    v.right = w / 2
    v.top = h / 2 + this.offset / this.scale
    v.bottom = -h / 2 + this.offset / this.scale
    v.up.set(0, 0, 1)
    v.position.set(this.x + s * up * 70, this.y - c * up * 70, pitch * 70)
    v.lookAt(this.x, this.y, 0)
    v.updateProjectionMatrix()
    v.updateMatrixWorld()
  }

  project(x: number, y: number, z: number, out = { x: 0, y: 0 }) {
    const p = this.scratch.set(x, y, z).project(this.camera)
    out.x = (1 + p.x) * this.width / 2
    out.y = (1 - p.y) * this.height / 2
    return out
  }

  ground(px: number, py: number, z: number) {
    const u = (px - this.width / 2) / this.scale
    const v = ((this.height / 2 + this.offset - py) / this.scale - up * z) / pitch
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    return { x: this.x + u * c - v * s, y: this.y + u * s + v * c }
  }

  pan(dx: number, dy: number) {
    const from = this.ground(0, 0, 0), to = this.ground(dx, dy, 0)
    this.focus(this.x + from.x - to.x, this.y + from.y - to.y)
  }

  focus(x: number, y: number) {
    this.follow = false
    this.x = clamp(x, this.terrace ? -eastEdge / 1000 : -15.5, this.expanded ? eastEdge / 1000 : 15.5)
    this.y = clamp(y, -9.25, 9.25)
    this.update()
  }

  magnify(factor: number, x?: number, y?: number) {
    const px = x ?? this.width / 2, py = y ?? (this.height / 2 + this.offset)
    const before = this.ground(px, py, 0)
    this.zoom = clamp(this.zoom * factor, this.terrace ? .46 : .56, Math.max(6, 164 / this.base))
    this.update()
    if (this.follow) return
    const after = this.ground(px, py, 0)
    this.focus(this.x + before.x - after.x, this.y + before.y - after.y)
  }

  home(placing = false) {
    const compact = this.width < 1000 || this.height < 551
    // The Works plots stay on the original board as each leaf unfolds.
    // Angle Hollow Hill below the badge strip and leave at least 44px
    // between the Meadow and Orchard targets, 3.35m apart.
    if (placing && (this.expanded || this.base < 14.1)) {
      this.yaw = compact ? -.30 : .13
      this.zoom = compact ? Math.max(1, 14.5 / this.base) : .89
      this.focus(compact ? -.5 : 0, compact ? 3 : 0)
      return
    }
    const narrow = this.terrace && compact
    this.yaw = narrow ? .12 : this.terrace ? .275 : initial
    this.zoom = this.terrace ? .53 : this.expanded ? .7 : 1
    this.focus(this.expanded && !this.terrace ? leafWidth / 2000 : 0, narrow ? 5.4 : 0)
  }
}
