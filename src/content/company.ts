import { z } from 'zod'

// D24–D48. One first-party pack, validated before a company opens its books.
// Identifiers double as the typed effect keys. No formulas arrive as text.
export const badgeIds = ['contract', 'bounty', 'export', 'boiler', 'hoist', 'express',
  'full', 'scenic', 'junction', 'history', 'distance', 'master'] as const
export type Badge = typeof badgeIds[number]
export const hireIds = ['blades', 'tackle', 'coal', 'porters', 'insurance', 'patent'] as const
export type Hire = typeof hireIds[number]
export const eventIds = ['canal', 'fair', 'steamship', 'roof'] as const
export type EventId = typeof eventIds[number]
export type Era = 0 | 1
const price = z.int().positive().max(10000)
const text = z.string().min(1)
const badge = z.object({
  name: text, group: z.enum(['Economic', 'Engineering', 'Prestige']),
  rarity: z.enum(['Common', 'Uncommon', 'Rare']), value: z.int().positive().max(100),
  rule: text, miss: text,
}).readonly()
const event = z.object({
  name: text, headline: text, measure: z.enum(['logs', 'lumber', 'quay']),
  goal: price, reward: price, objective: text,
}).readonly()
const era = z.object({
  name: text, year: price, target: z.int().positive().max(1000000),
  events: z.tuple([z.enum(eventIds), z.enum(eventIds)]).readonly(),
}).readonly()
const equipment = z.object({ name: text, price, value: price, rule: text }).readonly()
const vista = z.object({ name: text, x: z.int(), y: z.int(), radius: price }).readonly()

export const company = z.object({
  version: z.literal(1), eras: z.tuple([era, era]).readonly(),
  badges: z.record(z.enum(badgeIds), badge).readonly(),
  events: z.record(z.enum(eventIds), event).readonly(),
  hires: z.record(z.enum(hireIds), equipment).readonly(),
  reroll: price, rescueCost: price,
  rebuild: z.object({ price, speed: price, acceleration: price, costPerM: price }).readonly(),
  quay: z.object({ x: z.int(), y: z.int(), orders: price, premium: price, supply: price }).readonly(),
  vistas: z.tuple([vista, vista]).readonly(), scenicBend: price,
}).refine(c => new Set(c.eras.flatMap(e => e.events)).size === eventIds.length, 'Duplicate event')
  .readonly().parse({
  version: 1, reroll: 65, rescueCost: 350,
  eras: [
    { name: 'Pioneer', year: 1830, target: 7400, events: ['canal', 'fair'] },
    { name: 'Industrial', year: 1870, target: 40000, events: ['steamship', 'roof'] },
  ],
  events: {
    canal: { name: 'Canal timber tender', headline: 'Oak for the new lock gates',
      measure: 'logs', goal: 6, reward: 320, objective: 'Deliver 6 logs to the mill' },
    fair: { name: 'Pioneer fair', headline: 'A showground at Pine Ridge',
      measure: 'lumber', goal: 4, reward: 210, objective: 'Sell 4 bundles of lumber' },
    steamship: { name: 'Steamship launch', headline: 'All hands at Copper Quay',
      measure: 'quay', goal: 4, reward: 520, objective: 'Sell 4 bundles at Copper Quay' },
    roof: { name: 'Great station roof', headline: 'Rafters for the new train shed',
      measure: 'lumber', goal: 6, reward: 360, objective: 'Sell 6 bundles of lumber anywhere' },
  },
  badges: {
    contract: { name: 'Freight Contract', group: 'Economic', rarity: 'Common', value: 9,
      rule: '+$9 cash per paid bundle, logs or lumber.', miss: 'No freight changed hands.' },
    bounty: { name: 'Timber Bounty', group: 'Economic', rarity: 'Common', value: 22,
      rule: '+$22 per log from a full train.', miss: 'No full train delivered logs.' },
    export: { name: 'Board Merchant', group: 'Economic', rarity: 'Uncommon', value: 35,
      rule: '+$35 per finished lumber bundle.', miss: 'No lumber reached a buyer.' },
    boiler: { name: 'Improved Boiler', group: 'Engineering', rarity: 'Common', value: 40,
      rule: 'Steam engines accelerate and brake 40% faster.', miss: 'No engine moved.' },
    hoist: { name: 'Quick Hoist', group: 'Engineering', rarity: 'Uncommon', value: 4,
      rule: 'Save 0.2 seconds on every lift, loading or unloading.', miss: 'No lift finished.' },
    express: { name: 'Night Express', group: 'Engineering', rarity: 'Rare', value: 20,
      rule: 'Raise the speed limit of every engine by 20%.', miss: 'No train exceeded its usual speed limit.' },
    full: { name: 'Heavy Hauler', group: 'Prestige', rarity: 'Common', value: 2,
      rule: '×2 valuation on freight carried in a full train.', miss: 'No profitable load arrived full.' },
    scenic: { name: 'Scenic Route', group: 'Prestige', rarity: 'Rare', value: 9,
      rule: '×9 valuation on loads carried past both the folly and the lake. Bend the gap inland.',
      miss: 'No profitable load passed both sights. Try the inland curve.' },
    junction: { name: 'Grand Junction', group: 'Prestige', rarity: 'Uncommon', value: 3,
      rule: '×3 once both routes deliver to the same stop today, starting with the second engine.',
      miss: 'The two engines never made a profitable delivery to a shared stop.' },
    history: { name: 'Living History', group: 'Prestige', rarity: 'Rare', value: 2,
      rule: '×2 for an engine that worked in the previous era.', miss: 'No profit from a Pioneer veteran yet.' },
    distance: { name: 'Long Haul', group: 'Prestige', rarity: 'Uncommon', value: 3,
      rule: '×3 when the two freight yards are at least 13 m apart.', miss: 'No profitable delivery spanned 13 m as the crow flies.' },
    master: { name: 'Station Master', group: 'Prestige', rarity: 'Rare', value: 1,
      rule: 'Repeat the Prestige badge immediately to the left once.', miss: 'No Prestige effect fired immediately to the left.' },
  },
  hires: {
    blades: { name: 'Circular saw', price: 130, value: 16, rule: 'Saw a log every 0.8 seconds instead of 1.6.' },
    tackle: { name: 'Steam winch', price: 225, value: 5, rule: 'Cut 0.25 seconds off every lift.' },
    coal: { name: 'Welsh coal', price: 270, value: 24, rule: 'Raise both speed limits by 24%.' },
    porters: { name: 'Yard crew', price: 165, value: 30, rule: 'Accelerate and brake 30% faster.' },
    insurance: { name: 'Mileage bond', price: 140, value: 1, rule: 'Save $1 per metre on both engines.' },
    patent: { name: 'Patent regulator', price: 390, value: 38, rule: 'Raise acceleration and top speed by 38%.' },
  },
  rebuild: { price: 2100, speed: 4900, acceleration: 180, costPerM: 2 },
  quay: { x: 18500, y: -5250, orders: 8, premium: 90, supply: 4 },
  scenicBend: 1400, vistas: [
    { name: 'Copper Folly', x: 350, y: -2190, radius: 2080 },
    { name: 'Willowmere Lake', x: 2460, y: -2060, radius: 2240 },
  ],
})

export const { badges, events, eras, hires } = company
