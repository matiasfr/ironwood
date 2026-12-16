import { z } from 'zod'

// D24–D48. One first-party pack, validated before a company opens its books.
// Identifiers double as the typed effect keys. No formulas arrive as text.
export const goldenBadges = ['excursion', 'joiner', 'comfort', 'timetable'] as const
export const badgeIds = ['contract', 'bounty', 'export', 'boiler', 'hoist', 'express',
  'full', 'scenic', 'junction', 'history', 'distance', 'master', ...goldenBadges] as const
export type Badge = typeof badgeIds[number]
export const hireIds = ['blades', 'tackle', 'coal', 'porters', 'insurance', 'patent'] as const
export type Rank = 1 | 2 | 3
export type Pin = Readonly<{ id: Badge; rank: Rank }>
export const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const
export type Hire = typeof hireIds[number]
export const eventIds = ['canal', 'fair', 'steamship', 'roof', 'regatta', 'exhibition'] as const
export type EventId = typeof eventIds[number]
export type Era = number
const price = z.int().positive().max(10000)
const text = z.string().min(1)
const effect = z.object({ value: price, rule: text }).strict().readonly()
const masterwork = z.object({ value: price, rule: text, bonus: z.int().min(0).max(20000) }).strict().readonly()
const badge = z.object({
  name: text, group: z.enum(['Economic', 'Engineering', 'Prestige']),
  rarity: z.enum(['Common', 'Uncommon', 'Rare']), miss: text,
  ranks: z.tuple([effect, effect, masterwork]).readonly(),
}).strict().refine(({ ranks: [a, b, c] }) => a.value < b.value && b.value <= c.value, 'Badge progression').readonly()
const event = z.object({
  name: text, headline: text, measure: z.enum(['logs', 'lumber', 'quay', 'pavilion', 'millwork']),
  goal: price, reward: price, objective: text,
}).readonly()
const era = z.object({
  name: text, year: price, target: z.int().positive(),
  days: z.int().min(1).max(9), slots: z.int().min(1).max(numerals.length), picks: z.int().min(1).max(3),
  leaf: z.enum(['willowmere', 'harbor', 'terrace']),
  events: z.tuple([z.enum(eventIds), z.enum(eventIds)]).readonly(),
}).readonly()
const equipment = z.object({ name: text, price, value: price, rule: text }).readonly()
const vista = z.object({ name: text, x: z.int(), y: z.int(), radius: price }).readonly()

export const company = z.object({
  version: z.literal(3), eras: z.array(era).min(1).readonly(),
  badges: z.record(z.enum(badgeIds), badge).readonly(),
  events: z.record(z.enum(eventIds), event).readonly(),
  hires: z.record(z.enum(hireIds), equipment).readonly(),
  skipCash: price, reroll: price, rescueCost: price,
  rebuild: z.object({ price, speed: price, acceleration: price, costPerM: price }).readonly(),
  quay: z.object({ x: z.int(), y: z.int(), halfBerth: price, radius: price, orders: price, premium: price, supply: price }).readonly(),
  pavilion: z.object({ x: z.int(), y: z.int(), halfBerth: price, premium: price }).readonly(),
  vistas: z.tuple([vista, vista]).readonly(), scenicBend: price,
}).refine(c => c.eras.length * 2 === eventIds.length &&
  new Set(c.eras.flatMap(e => e.events)).size === eventIds.length, 'Missing or duplicate event')
  .refine(c => c.eras.every((e, i) => !i || (e.year > c.eras[i - 1]!.year && e.slots >= c.eras[i - 1]!.slots)), 'Invalid era sequence')
  .readonly().parse({
  version: 3, skipCash: 120, reroll: 65, rescueCost: 350,
  eras: [
    { name: 'Pioneer', year: 1830, target: 7400, days: 3, slots: 3, picks: 1, leaf: 'willowmere', events: ['canal', 'fair'] },
    { name: 'Industrial', year: 1870, target: 75000, days: 3, slots: 4, picks: 2, leaf: 'harbor', events: ['steamship', 'roof'] },
    { name: 'Golden Age', year: 1910, target: 1250000, days: 3, slots: 5, picks: 2, leaf: 'terrace', events: ['regatta', 'exhibition'] },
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
    regatta: { name: 'Willowmere regatta', headline: 'A grandstand by the water',
      measure: 'pavilion', goal: 6, reward: 850, objective: 'Bring 6 passengers to Grand Pavilion' },
    exhibition: { name: 'Arts & Crafts exhibition', headline: 'Oak cabinets for the exhibition',
      measure: 'millwork', goal: 3, reward: 950, objective: 'Sell 3 crates of Fine Millwork' },
  },
  badges: {
    contract: {
      name: 'Freight Contract', group: 'Economic', rarity: 'Common', miss: 'No freight changed hands.',
      ranks: [
        { value: 9, rule: '+$9 per unit of freight delivered.' },
        { value: 16, rule: '+$16 per unit of freight delivered.' },
        { value: 20, bonus: 25, rule: '+$20 per freight unit, plus $25 on hauls of 13 m or more.' },
      ],
    },
    bounty: {
      name: 'Timber Bounty', group: 'Economic', rarity: 'Common', miss: 'No qualifying log delivery.',
      ranks: [
        { value: 22, rule: '+$22 per log from a full train.' },
        { value: 35, rule: '+$35 per log from a full train.' },
        { value: 45, bonus: 0, rule: '+$45 per log, even on partial loads.' },
      ],
    },
    export: {
      name: 'Board Merchant', group: 'Economic', rarity: 'Uncommon', miss: 'No lumber sold at Pine Ridge or Copper Quay.',
      ranks: [
        { value: 35, rule: '+$35 per lumber bundle sold in town or at the quay.' },
        { value: 55, rule: '+$55 per lumber bundle sold in town or at the quay.' },
        { value: 70, bonus: 45, rule: '+$70 per bundle sold in town, $115 at the quay.' },
      ],
    },
    boiler: {
      name: 'Improved Boiler', group: 'Engineering', rarity: 'Common', miss: 'No engine moved.',
      ranks: [
        { value: 40, rule: 'Accelerate and brake 40% faster.' },
        { value: 65, rule: 'Accelerate and brake 65% faster.' },
        { value: 85, bonus: 1, rule: '85% faster starts and stops. Two wagons or coaches save $1/m.' },
      ],
    },
    hoist: {
      name: 'Quick Hoist', group: 'Engineering', rarity: 'Uncommon', miss: 'No lift finished.',
      ranks: [
        { value: 4, rule: 'Save 0.2 s on every lift.' },
        { value: 6, rule: 'Save 0.3 s on every lift.' },
        { value: 8, bonus: 8, rule: 'Save 0.4 s on every lift and every log sawn.' },
      ],
    },
    express: {
      name: 'Night Express', group: 'Engineering', rarity: 'Rare', miss: 'No train exceeded its usual speed limit.',
      ranks: [
        { value: 20, rule: 'Raise every speed limit by 20%.' },
        { value: 30, rule: 'Raise every speed limit by 30%.' },
        { value: 40, bonus: 15, rule: '+40% speed. Trains calling at Copper Quay get +55% instead.' },
      ],
    },
    full: {
      name: 'Heavy Hauler', group: 'Prestige', rarity: 'Common', miss: 'No profitable load met the wagon rule.',
      ranks: [
        { value: 2, rule: '×2 valuation on full trains.' },
        { value: 3, rule: '×3 valuation on full trains.' },
        { value: 4, bonus: 0, rule: '×4 on full trains or any train with two wagons or coaches.' },
      ],
    },
    scenic: {
      name: 'Scenic Route', group: 'Prestige', rarity: 'Rare', miss: 'No profitable load passed both sights. Try the inland curve.',
      ranks: [
        { value: 9, rule: '×9 past the folly and lake. Bend the gap inland.' },
        { value: 14, rule: '×14 past both the folly and the lake.' },
        { value: 20, bonus: 35, rule: '×20 and +$35 per passenger or freight unit past both sights.' },
      ],
    },
    junction: {
      name: 'Grand Junction', group: 'Prestige', rarity: 'Uncommon', miss: 'No qualifying delivery after another engine.',
      ranks: [
        { value: 3, rule: '×3 after another engine delivers here today.' },
        { value: 4, rule: '×4 after another engine delivers here today.' },
        { value: 5, bonus: 0, rule: '×5 after another engine delivers anywhere today.' },
      ],
    },
    history: {
      name: 'Living History', group: 'Prestige', rarity: 'Rare', miss: 'No profitable service with a veteran.',
      ranks: [
        { value: 2, rule: '×2 for an engine that worked in an earlier era.' },
        { value: 3, rule: '×3 for a veteran of an earlier era.' },
        { value: 4, bonus: 0, rule: '×4 for the whole fleet if one engine is a veteran.' },
      ],
    },
    distance: {
      name: 'Long Haul', group: 'Prestige', rarity: 'Uncommon', miss: 'No profitable delivery spanned the required distance.',
      ranks: [
        { value: 3, rule: '×3 between yards at least 13 m apart.' },
        { value: 4, rule: '×4 between yards at least 13 m apart.' },
        { value: 5, bonus: 11000, rule: '×5 between yards just 11 m apart or more.' },
      ],
    },
    master: {
      name: 'Station Master', group: 'Prestige', rarity: 'Rare', miss: 'No Prestige effect fired immediately to the left.',
      ranks: [
        { value: 1, rule: 'Repeat the Prestige multiplier immediately to the left.' },
        { value: 2, rule: 'Repeat the left Prestige multiplier with +1 (×2 becomes ×3).' },
        { value: 2, bonus: 0, rule: 'Repeat both adjacent Prestige multipliers with +1 each.' },
      ],
    },
    excursion: {
      name: 'Excursion Express', group: 'Prestige', rarity: 'Rare', miss: 'No profitable excursion reached Grand Pavilion.',
      ranks: [
        { value: 3, rule: '×3 on passenger fares into Grand Pavilion.' },
        { value: 5, rule: '×5 on passenger fares into Grand Pavilion.' },
        { value: 7, bonus: 28, rule: '×7 into Grand Pavilion, plus $28 per passenger past both sights.' },
      ],
    },
    joiner: {
      name: 'Master Joiner', group: 'Prestige', rarity: 'Rare', miss: 'No profitable Fine Millwork sale.',
      ranks: [
        { value: 4, rule: '×4 on Fine Millwork sold after three paid legs.' },
        { value: 6, rule: '×6 on completed Fine Millwork deliveries.' },
        { value: 9, bonus: 90, rule: '×9 on Fine Millwork, plus $90 per export crate.' },
      ],
    },
    comfort: {
      name: 'Pullman Comfort', group: 'Economic', rarity: 'Uncommon', miss: 'No passengers alighted today.',
      ranks: [
        { value: 8, rule: '+$8 per passenger on arrival.' },
        { value: 14, rule: '+$14 per passenger on arrival.' },
        { value: 20, bonus: 12, rule: '+$20 per passenger, plus $12 with two coaches or a full express.' },
      ],
    },
    timetable: {
      name: 'Golden Timetable', group: 'Engineering', rarity: 'Uncommon', miss: 'No express movement, boarding or joinery work.',
      ranks: [
        { value: 15, rule: '+15% express speed. Save 0.15 s on boarding and crafting.' },
        { value: 25, rule: '+25% express speed. Save 0.25 s on boarding and crafting.' },
        { value: 40, bonus: 0, rule: '+40% express speed. Save 0.4 s on boarding and crafting.' },
      ],
    },
  },
  hires: {
    blades: { name: 'Circular saw', price: 130, value: 16, rule: 'Saw a log every 0.8 seconds instead of 1.6.' },
    tackle: { name: 'Steam winch', price: 225, value: 5, rule: 'Cut 0.25 seconds off every lift.' },
    coal: { name: 'Welsh coal', price: 270, value: 24, rule: 'Raise all speed limits by 24%.' },
    porters: { name: 'Yard crew', price: 165, value: 30, rule: 'Accelerate and brake 30% faster.' },
    insurance: { name: 'Mileage bond', price: 140, value: 1, rule: 'Save $1 per metre on each engine.' },
    patent: { name: 'Patent regulator', price: 390, value: 38, rule: 'Raise acceleration and top speed by 38%.' },
  },
  rebuild: { price: 2100, speed: 4900, acceleration: 180, costPerM: 2 },
  quay: { x: 21400, y: -5250, halfBerth: 2200, radius: 4000, orders: 8, premium: 90, supply: 4 },
  pavilion: { x: -21300, y: 5100, halfBerth: 2600, premium: 25 },
  scenicBend: 1400, vistas: [
    { name: 'Copper Folly', x: 350, y: -2190, radius: 2080 },
    { name: 'Willowmere Lake', x: 2460, y: -2060, radius: 2240 },
  ],
})

export const { badges, events, eras, hires } = company
export function eraAt(index: Era) {
  const entry = eras[index]
  if (!entry) throw new Error('Unknown era')
  return entry
}
// A table leaf remains open in every later era, even if another leaf
// is added. Keep the unlock in content rather than relying on era numbers.
const harborEra = eras.findIndex(era => era.leaf === 'harbor')
export const hasHarbor = (index: Era) => harborEra >= 0 && index >= harborEra
export const goldenEra = eras.findIndex(era => era.leaf === 'terrace')
export const hasTerrace = (index: Era) => goldenEra >= 0 && index >= goldenEra
export const availableBadge = (id: Badge, index: Era) => hasTerrace(index) || !goldenBadges.some(b => b === id)
export const lastEra = (index: Era) => index === eras.length - 1
export const slotCount = (index: Era) => eraAt(index).slots
export const picksPerDay = (index: Era) => eraAt(index).picks

export const effectOf = (pin: Pin) => badges[pin.id].ranks[pin.rank - 1]!
export function rankOf(strip: readonly Pin[], id: Badge) {
  for (let i = 0; i < strip.length; i++) if (strip[i]!.id === id) return strip[i]!.rank
}
