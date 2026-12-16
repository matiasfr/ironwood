import { z } from 'zod'
import { company } from './company.ts'
import { fingerprint } from '../sim/seed.ts'

const id = z.string().regex(/^[a-z]+$/)
const coord = z.int().min(-16000).max(16000)
const schema = z.object({
  version: z.literal(1),
  id,
  name: z.string(),
  anchors: z.array(z.tuple([id, coord, coord, coord, coord]).readonly()).readonly(),
  sections: z.array(z.tuple([id, id, id, z.string(), z.boolean()]).readonly()).readonly(),
  stops: z.array(z.object({ id, name: z.string() }).readonly()).length(2).readonly(),
  engine: z.object({ id, name: z.string(), speed: z.int().min(1500).max(3000) }).readonly(),
}).superRefine((t, context) => {
  const keys = new Set(t.anchors.map(a => a[0]))
  if (keys.size !== t.anchors.length || new Set(t.sections.map(s => s[0])).size !== t.sections.length ||
      t.sections.some(([, a, b]) => a === b || !keys.has(a) || !keys.has(b)) ||
      t.stops.some(s => !keys.has(s.id))) {
    context.addIssue({ code: 'custom', message: 'Duplicate ID or missing track connection' })
  }
}).readonly()

export const table = schema.parse({
  version: 1,
  id: 'willowmere',
  name: 'Willowmere',
  engine: { id: 'chestnut', name: 'Chestnut', speed: 2380 },
  stops: [{ id: 'alder', name: 'Alderbrook' }, { id: 'pine', name: 'Pine Ridge' }],
  // [anchor, x, y, tangent x, tangent y]. Either tangent direction can be used.
  anchors: [
    ['alder', -5550, -5250, 1, 0], ['west', -2050, -5250, 1, 0],
    ['east', 4650, -5250, 1, 0], ['bend', 8000, -5250, 1, 0],
    ['foot', 12400, -850, 0, 1], ['head', 12400, 1000, 0, 1],
    ['rise', 8300, 5100, 1, 0], ['pine', 4600, 5100, 1, 0],
    ['cut', -1600, 5100, 1, 0], ['hill', -7500, 5100, 1, 0],
    ['wood', -12400, 350, 0, 1], ['grove', -12400, -900, 0, 1],
    ['home', -7900, -5250, 1, 0],
  ],
  // The platforms, fixed engineering works and the occupied depot siding
  // remain anchored to this handcrafted table.
  sections: [
    ['departure', 'alder', 'west', 'Alderbrook platform', true],
    ['meadow', 'east', 'bend', 'Meadow straight', false],
    ['shore', 'bend', 'foot', 'Lakeside bend', false],
    ['trestle', 'foot', 'head', 'Brook bridge', true],
    ['upper', 'head', 'rise', 'East curve', false],
    ['platform', 'rise', 'pine', 'Pine Ridge platform', true],
    ['ridge', 'pine', 'cut', 'Ridge straight', false],
    ['tunnel', 'cut', 'hill', 'Hollow Hill tunnel', true],
    ['westbend', 'hill', 'wood', 'West curve', false],
    ['walk', 'wood', 'grove', 'Footbridge', true],
    ['approach', 'grove', 'home', 'Depot approach', true],
    ['depot', 'home', 'alder', 'Depot siding', true],
  ],
})

export const contentHash = fingerprint(table)
export const buildId = 'ironwood-d2/0.5.0'
export const halfWidth = 15500
export const halfHeight = 9250
export const leafWidth = 16000
export const eastEdge = halfWidth + leafWidth
export const waterCrossing = 24800
export const harbor = company.quay
export const pavilion = company.pavilion

// Track centres must leave room for the running boards. Low scenery moves
// out of the construction corridor, permanent landmarks stay on the table.
export function obstruction(x: number, y: number, expanded = false, terrace = false): string | undefined {
  if (x > halfWidth + (expanded ? leafWidth : 0) - 900 || x < -(terrace ? eastEdge : halfWidth) + 900 || Math.abs(y) > halfHeight - 900) return 'Leave room at the table edge.'
  if (terrace && Math.abs(x - pavilion.x) < 3350 && y > pavilion.y + 640) return 'Leave room for Grand Pavilion.'
  if (terrace && ((x + 23900) / 3090) ** 2 + ((y - 1000) / 2250) ** 2 < 1) return 'Keep clear of the boating lake.'
  if (x > harbor.x - 3200 && x < harbor.x + 2600 && y > -4670 && y < -1140) return 'Leave room for Copper Quay.'
  if ((x - 350) ** 2 + (y + 2190) ** 2 < 1200 ** 2) return 'Leave space around Copper Folly.'
  const approach = Math.abs(x - 12400) <= 670 && (y <= -850 || y >= 1000)
  if (((x - 4750) / 3930) ** 2 + (y / 2820) ** 2 < 1 ||
      (x > 6900 && x < waterCrossing && Math.abs(y - (x > halfWidth ? 190 : 0)) < (x > halfWidth ? 1910 : 1210) && !approach)) return 'Keep clear of the water. Use the bridge.'
  if ((x > -7990 && x < -3070 && y > -4430 && y < -1480) ||
      (x > 2160 && x < 7180 && y > 5910)) return 'Leave space for the station.'
  if (x > -11150 && x < -8030 && y > -4130 && y < -800) return 'Leave room for the forest loading yard.'
  if (x > 7110 && x < 11300 && y > 5860) return 'Leave room for the Pine Ridge market.'
  if (x > -7320 && x < -1800 && y > 3000) return 'Connect at a tunnel entrance.'
  if (x < -9190 && (!terrace || x > -15700) && y > -900 && y < 350) return 'Connect at the footbridge.'
}

// Presentation only: selection, hit-testing and camera framing for the two
// stations. None of this is part of the fingerprinted rules above.
export const stationIds = ['alderbrook', 'pineridge'] as const
export type StationId = typeof stationIds[number]
// Centre and size in millimetres.
export type Footprint = Readonly<{ x: number; y: number; w: number; h: number }>
export type StationInfo = Readonly<{
  id: StationId; stop: 'alder' | 'pine'; name: string; subtitle: string
  building: Footprint; roof: number; platform: Footprint
  // Direction of an arriving train along the platform road.
  approach: Readonly<{ x: number; y: number }>
  // A stationary three-quarter view down the approach. The span is the
  // width of table, in metres, that has to fit across the screen.
  watch: Readonly<{ x: number; y: number; yaw: number; span: number }>
}>

export const stationInfo: Readonly<Record<StationId, StationInfo>> = {
  alderbrook: {
    id: 'alderbrook', stop: 'alder', name: 'Alderbrook', subtitle: 'Home depot · 1830',
    building: { x: -5550, y: -3080, w: 4200, h: 2700 }, roof: 3150,
    platform: { x: -5550, y: -3060, w: 4880, h: 2920 },
    approach: { x: 1, y: 0 },
    watch: { x: -6200, y: -4300, yaw: .62, span: 16 },
  },
  pineridge: {
    id: 'pineridge', stop: 'pine', name: 'Pine Ridge', subtitle: 'Countryside halt · 1830',
    building: { x: 4600, y: 7260, w: 3906, h: 2511 }, roof: 2930,
    platform: { x: 4600, y: 7280, w: 4880, h: 2920 },
    approach: { x: -1, y: 0 },
    watch: { x: 5700, y: 6000, yaw: -.62, span: 16 },
  },
}

// The two pioneer stations have cutaway roofs. The open freight wharf
// shares their picking, camera and journey controls without a roof toggle.
export const visitIds = [...stationIds, 'quay', 'pavilion'] as const
export type VisitId = typeof visitIds[number]
export const visitInfo = {
  ...stationInfo,
  pavilion: {
    id: 'pavilion', name: 'Grand Pavilion', stop: 'pavilion',
    building: { x: pavilion.x, y: 7350, w: 4200, h: 2600 }, roof: 3350,
    platform: { x: pavilion.x, y: 7270, w: 5470, h: 2980 },
    watch: { x: pavilion.x + 400, y: 5910, yaw: -.36, span: 16 },
  },
  quay: {
    id: 'quay', name: 'Copper Quay', stop: 'quay',
    building: { x: harbor.x + 240, y: -2950, w: 3330, h: 2380 }, roof: 3970,
    platform: { x: harbor.x, y: -3100, w: 5050, h: 3010 },
    watch: { x: harbor.x - 850, y: -3990, yaw: .46, span: 16 },
  },
} as const

export function stationOf(stop: string): StationId {
  const id = stationIds.find(id => stationInfo[id].stop === stop)
  if (!id) throw new Error('Unknown station ' + stop)
  return id
}
