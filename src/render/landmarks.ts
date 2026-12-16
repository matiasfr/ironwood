import { harbor, visitInfo, stationInfo, type StationInfo, waterCrossing } from '../content/table.ts'
import { sample } from '../sim/geometry.ts'
import type { Plan } from '../sim/network.ts'
import type { Blocks } from './blocks.ts'
import type { Effects } from './effects.ts'

// The platform anchors lie on the rails. Labels and map searches point
// to the buildings on the far side of those platforms.
const building = ({ building: p }: StationInfo) => ({ x: p.x / 1000, y: p.y / 1000, z: .11, yaw: 0 })
export const stations = {
  alder: building(stationInfo.alderbrook),
  pine: building(stationInfo.pineridge),
}

const posts = [[-7.53, -4.16], [-3.28, -4.02], [2.29, 6.35], [6.6, 6.14],
  [-13.55, -.27], [-11.25, -.27]] as const

function platform(b: Blocks, x: number, y: number, bank: 0 | 2) {
  b.block(x, y, 0, 4.88, 2.92, .10, 0x6e4930)
  for (let i = 0; i < 29; i++) {
    b.block(x - 2.34 + i * .167, y, .10, .15, 2.88, .035, [0xc9955d, 0xba8352, 0xcf9d65, 0xbc8e59][i % 4]!)
  }
  b.block(x, y - 1.39, .135, 4.95, .105, .042, 0xf2d090)
  for (const side of [-1, 1]) {
    const [px, py] = posts[bank + Number(side > 0)]!
    b.block(px, py, .14, .24, .24, .14, 0x61462b)
    // Keep the signalling corner clear of the post and window box.
    const staff = side === (bank === 0 ? 1 : -1)
    const box = x + side * (staff ? 1 : 1.22)
    b.block(box, y - .83, .14, staff ? .68 : .84, .25, .22, 0x8e492b)
    b.block(box, y - .83, .36, staff ? .72 : .9, staff ? .25 : .3, .07, 0x3e743b)
    for (let i = -2; i <= 2; i++) b.block(box + i * (staff ? .13 : .17), y - .88, .43,
      .135, .14, .09 + .07 * (i % 2), i % 2 ? 0xffba39 : 0xffe9ab)
    for (let i = 0; i < 2; ++i) {
      b.block(x + side * 2.12, y + .2 + (i - .5) * .62, .13, .18, .1, .28, 0x43382c)
    }
    b.block(x + side * 2.12, y + .2, .38, .38, .94, .07, 0xad5129)
    b.block(x + side * 1.97, y + .2, .45, .07, .94, .25, 0x9e522b)
    b.block(x + side * 1.97, y + .2, .7, .07, .94, .04, 0xd98e4b)
  }
}

function lantern(b: Blocks, x: number, y: number, z: number) {
  b.block(x, y, z, .10, .10, 1.09, 0x29453d)
  b.block(x, y, z + .99, .2, .2, .11, 0x3d3930)
  b.block(x, y, z + 1.1, .17, .17, .25, 0xffdb77)
  b.block(x, y, z + 1.35, .28, .28, .063, 0x3b443b)
  b.block(x, y, z + 1.413, .18, .18, .09, 0x596255)
  b.block(x, y, z + 1.503, .07, .07, .11, 0xecbb60)
}

function trestle(b: Blocks) {
  for (const sign of [-1, 1]) {
    // Include the swept pilot as it comes off a minimum-radius curve.
    const x = 12.4 + sign * 1.045
    b.block(x, .05, -.2, .16, 2.43, .25, 0x593620)
    b.block(x, .05, .05, .17, 2.46, .1, 0x994927)
    for (let k = 0; k < 5; k++) {
      const y = -1.06 + .55 * k
      b.block(x, y, -.26, .12, .14, .76, 0x67361e)
      b.block(x, y, .46, .15, .17, .08, 0xc7853e)
    }
    b.block(x, .05, .34, .085, 2.32, .09, 0x9f5428)
    b.block(x, .05, .43, .081, 2.32, .045, 0xde9b50)
  }
  for (let i = 0; i < 12; i++) {
    b.block(12.4, -.96 + i * .18, -.065, 2.28, .16, .136, i % 2 ? 0x945631 : 0xb26d36)
  }
}

function footbridge(b: Blocks) {
  const x = -12.4, y = -.27
  for (const side of [-1, 1]) {
    const u = x + side * 1.09
    b.block(u, y, 0, .42, .92, .26, 0x716356)
    b.block(u, y, .26, .32, .87, 2.02, 0x9c856e)
    for (let i = 0; i < 7; i++) b.block(u, y, .45 + i * .267, .345, .89, .055, 0x705c4f)
    for (let i = 0; i < 10; i++) {
      const px = x + side * (1.37 + i * .171), z = 2.34 - i * .232
      // An open staircase, with stepped rails rather than full-height infill.
      b.block(px, y, z - .195, .187, .87, .195, 0x693923)
      b.block(px, y, z, .189, .91, .065, i % 2 ? 0xd4924d : 0xbb753b)
      for (const v of [-.406, .406]) {
        if (i % 3 === 0) b.block(px, y + v, z, .085, .085, .49, 0x753020)
        b.block(px, y + v, z + .47, .197, .087, .228, 0xaf4929)
        b.block(px, y + v, z + .698, .197, .087, .033, 0xe08445)
      }
    }
    for (let i = 0; i < 3; ++i) {
      b.block(x + side * (1.44 + i * .53), y, 0, .135, .58, 2.25 - i * .72, 0x5a3526)
    }
    const v = y + side * .42
    b.block(x, v, 2.17, 2.66, .12, .15, 0x523024)
    b.block(x, v, 2.31, 2.66, .125, .14, 0x96331f)
    for (let i = 0; i < 11; i++) b.block(x + (i - 5) * .235, v, 2.45, .08, .08, .51, 0xb84225)
    b.block(x, v, 2.9, 2.65, .1, .09, 0xaa351e)
    b.block(x, v, 2.99, 2.65, .12, .043, 0xffaa5a)
  }
  for (let i = 0; i < 13; i++) b.block(x + (i-6) * .20, y, 2.24, .189, .9, .17, i % 2 ? 0xc78647 : 0xc17a42)
}

function jetty(b: Blocks) {
  const x = 2.67
  for (const side of [-1, 1]) {
    for (const y of [-1.76, -1.19, -.56]) {
      b.block(x + side * .35, y, -.26, .12, .12, .56, 0x69402c)
      b.block(x + side * .35, y, .3, .13, .13, .05, 0xe2b578)
    }
  }
  for (let i = 0; i < 11; ++i) b.block(x, -2.05 + i * .158, .01, .74, .135, .063,
    [0xb87a44, 0xca8b53, 0xbb824a][i % 3]!)
  // A little clinker dinghy at the end of the landing.
  const boat = { x: 3.6, y: -.87, z: -.249, yaw: .57 }
  for (let i = -4; i <= 4; i++) {
    const w = .56 - .022 * i * i
    b.local(boat, i * .158, 0, .0, .17, w, .127, 0x934328)
    b.local(boat, i * .158, 0, .127, .17, w, .056, 0xefc791)
    b.local(boat, i * .158, 0, .183, .17, w - .1, .014, 0x814225)
    if (i % 3 === 0) b.local(boat, i * .158, 0, .2, .119, w, .053, 0xd89f5a)
  }
}

export function landmarks(b: Blocks) {
  const { alderbrook, pineridge } = stationInfo
  platform(b, alderbrook.platform.x / 1000, alderbrook.platform.y / 1000, 0)
  platform(b, pineridge.platform.x / 1000, pineridge.platform.y / 1000, 2)
  trestle(b)
  footbridge(b)
  jetty(b)
  for (const [x, y] of posts) lantern(b, x, y, x < -11 ? 2.42 : .18)
}

// The first two pairs of posts stand on the Alderbrook and Pine Ridge platforms.
export function glows(fx: Effects, dusk: number, flare: readonly number[] = []) {
  posts.forEach(([x, y], i) => {
    const warm = dusk + (flare[i >> 1] ?? 0)
    fx.glow(x, y, x < -11 ? 3.66 : 1.42, 1.42 + warm, Math.min(1, .46 + warm * .5))
  })
  fx.shadow(12.56, .13, -.25, 2.52, 3.6, 0, .72)
  fx.shadow(3.66, -.81, -.25, 1.9, .98, .57, .47)
  fx.shadow(-12.4, -.17, railPlane, 3.98, 1.72, 0, .58)
}

const railPlane = .195

// Fixed loading apron, mooring posts and bollards. The viaduct is built separately.
export function wharf(b: Blocks) {
  const x = harbor.x / 1000
  for (const side of [-1, 1]) {
    b.block(x - .4, .19 + side * 1.6, -.27, 4.05, .17, .33, 0x62341e)
    for (let i = -2; i <= 2; i++) {
      const y = .19 + side * 1.63
      b.block(x - .4 + i * .89, y, -.25, .145, .145, .56, 0x76412a)
      b.block(x - .4 + i * .89, y, .31, .18, .17, .067, 0xdd9744)
    }
  }
  for (let i = -11; i <= 11; i++) {
    b.block(x + .216 * i, -4.18, .025, .207, .83, .12, i % 2 ? 0x8e5831 : 0xaa6f36)
  }
  b.block(x, -4.58, .04, 4.99, .09, .12, 0xe7a453)
}

// Follow the surveyed chords, even after a split or a change of bend. The
// deck itself lives in the track raster. Only a plan edit rebuilds this trim.
export function eastViaduct(b: Blocks, plan: Plan) {
  for (const edge of plan.edges) {
    if (!edge.samples.some(p => p.x >= waterCrossing && Math.abs(p.y - 190) < 1940)) continue
    const count = Math.ceil(edge.length / 600), step = edge.length / count
    for (let i = 0; i < count; i++) {
      const p = sample(edge, step * (i + .5))
      if (p.x < waterCrossing / 1000 || Math.abs(p.y - .19) > 1.98) continue
      const q = sample(edge, step * (i + .51))
      const at = { ...p, yaw: Math.atan2(q.y - p.y, q.x - p.x) }
      for (const side of [-1.045, 1.045]) {
        b.local(at, 0, side, -.19, step * .001 + .06, .19, .31, 0x283f3d)
        b.local(at, 0, side, .12, .12, .12, .52, 0x324c49)
        b.local(at, 0, side, .61, step * .001 + .08, .15, .09, 0xe7a453)
        b.local(at, 0, side, .7, .17, .17, .065, 0xf4bd65)
      }
    }
  }
}

// Broad ivory steps face the excursion road. A pair of sailing dinghies
// and their mooring stand entirely inside the protected boating lake.
export function terrace(b: Blocks) {
  const { x, y, w, h } = visitInfo.pavilion.platform
  b.block(x / 1000, y / 1000, 0, w / 1000, h / 1000, .11, 0xbc9566)
  for (let i = -10; i <= 10; i++) b.block(x / 1000 + i * .259, y / 1000, .105, .251, 2.96, .035,
    [0xf4d69f, 0xefc68e, 0xe5ba80][Math.abs(i) % 3]!)
  b.block(x / 1000, y / 1000 - 1.41, .14, 5.46, .085, .035, 0xffea9c)
  for (const side of [-1, 1]) {
    const u = x / 1000 + side * 2.38
    lantern(b, u, y / 1000 - 1, .14)
    b.block(u, y / 1000 + .17, .14, .44, 1.25, .26, 0x985032)
    b.block(u, y / 1000 + .17, .4, .49, 1.29, .12, 0x376a37)
    for (let i = -2; i <= 2; i++) b.block(u + .04 * (i % 2), y / 1000 + .17 + i * .215, .5, .19, .14, .16, i % 2 ? 0xd12731 : 0xfff9c2)
  }
  for (const side of [-1, 1]) {
    const boat = { x: -23.9 + side * .86, y: 1 + side * .42, z: -.24, yaw: side * .32 }
    const colour = side > 0 ? 0xad3434 : 0x1a5f63
    for (let i = -4; i <= 4; ++i) {
      const w = .47 - .018 * i * i
      b.local(boat, i * .135, 0, 0, .142, w, .135, colour)
      b.local(boat, i * .135, 0, .135, .142, w, .065, 0xffdc94)
    }
    b.local(boat, .1, 0, .18, .054, .054, 1.13, 0x733b22)
    for (let i = 0; i < 12; i++) {
      const w = .57 - i * .044
      b.local(boat, .06 - w / 2, -.03, .34 + i * .069, w, .054, .072, i === 3 ? colour : 0xffedbe)
    }
    b.local(boat, .005, 0, 1.19, .23, .075, .094, 0xcd412b)
  }
}
