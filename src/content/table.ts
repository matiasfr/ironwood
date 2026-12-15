import { z } from 'zod'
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
export const buildId = 'ironwood-a/0.1.0'
export const halfWidth = 15500
export const halfHeight = 9250

// Track centres must leave room for the running boards. Low scenery moves
// out of the construction corridor, permanent landmarks stay on the table.
export function obstruction(x: number, y: number): string | undefined {
  if (Math.abs(x) > halfWidth - 900 || Math.abs(y) > halfHeight - 900) return 'Leave room at the table edge.'
  const approach = Math.abs(x - 12400) <= 670 && (y <= -850 || y >= 1000)
  if (((x - 4750) / 3930) ** 2 + (y / 2820) ** 2 < 1 ||
      (x > 6900 && Math.abs(y) < 1210 && !approach)) return 'Keep clear of the water. Use the bridge.'
  if ((x > -7990 && x < -3070 && y > -4430 && y < -1480) ||
      (x > 2160 && x < 7180 && y > 5910)) return 'Leave space for the station.'
  if (x > -7320 && x < -1800 && y > 3000) return 'Connect at a tunnel entrance.'
  if (x < -9190 && y > -900 && y < 350) return 'Connect at the footbridge.'
}
