import { z } from 'zod'
import { company, goldenEra } from './company.ts'
import { companies, difficulties, traits, type Charter, type Difficulty } from './companies.ts'
import { table } from './table.ts'
import { fingerprint } from '../sim/seed.ts'

export const engineIds = ['chestnut', 'kestrel', 'sovereign'] as const
export type EngineId = typeof engineIds[number]
export const stopIds = ['alder', 'mill', 'pine', 'quay', 'joinery', 'pavilion'] as const
export type Stop = typeof stopIds[number]
export type Cargo = 'logs' | 'lumber' | 'millwork'
export type Goods = Cargo | 'passengers'
export const passengerStops = ['alder', 'pine', 'pavilion'] as const
export type PassengerStop = typeof passengerStops[number]
export function passengerStop(stop: Stop): stop is PassengerStop { return passengerStops.some(id => id === stop) }
export const siteIds = ['meadow', 'orchard', 'hollow'] as const
export type Site = typeof siteIds[number]
export const industryIds = ['mill', 'joinery'] as const satisfies readonly Stop[]
export type IndustryId = typeof industryIds[number]
export type Works = Partial<Record<IndustryId, Site>>

const price = z.int().min(1).max(10000)
const engine = z.object({
  name: z.string(), speed: z.int().min(1000).max(7000), acceleration: price,
  costPerM: price, maxWagons: price, guard: z.boolean(),
}).readonly()
const lot = z.object({
  name: z.string(), anchor: z.string().refine(key => table.anchors.some(([id]) => id === key)),
  x: z.int().min(-13400).max(13400), y: z.int().min(-8000).max(8000),
}).readonly()
const coordinate = z.tuple([z.int().min(-18000).max(18000), z.int().min(-9000).max(9000)]).readonly()
const cubic = z.tuple([coordinate, coordinate, coordinate, coordinate]).readonly()
const siding = z.object({ berth: coordinate, curves: z.array(cubic).min(1).readonly() }).readonly()
const tariff = z.object({ base: price, demand: price, completion: z.int().nonnegative(), factor: price }).readonly()

// Mill sites are surveyed plots on the ground, beside existing rail anchors.
// Their loading apron and a train's clearance must still fit after any edit.
export const freight = z.object({
  version: z.literal(4), dayTicks: z.int().min(600).max(900), wagonCapacity: price,
  startingGrant: price, dailyGrant: price, millPrice: price, enginePrice: price, wagonPrice: price,
  sovereignPrice: price, coachPrice: price, seats: price, boardingTicks: price, craftTicks: price,
  trackPerM: price, upkeep: price, upkeepPerWagon: price, resalePercent: z.int().min(0).max(100),
  transferTicks: price, growthTicks: price, consumptionTicks: price, processTicks: price, supplyTimeout: price,
  engines: z.record(z.enum(engineIds), engine).readonly(),
  relief: z.object({ south: siding, north: siding }).readonly(),
  stores: z.object({ forest: price, mill: price, orders: price, market: price }).readonly(),
  sites: z.object({ meadow: lot, orchard: lot, hollow: lot }).readonly(),
  goods: z.object({ logs: tariff, lumber: tariff, millwork: tariff, passengers: tariff }).readonly(),
}).readonly().parse({
  version: 4, dayTicks: 880, wagonCapacity: 2, startingGrant: 800, dailyGrant: 55,
  millPrice: 260, enginePrice: 440, wagonPrice: 175, trackPerM: 10, upkeep: 24, upkeepPerWagon: 8,
  sovereignPrice: 1450, coachPrice: 320, seats: 6, boardingTicks: 20, craftTicks: 24,
  resalePercent: 75, transferTicks: 16, growthTicks: 110, consumptionTicks: 74, processTicks: 32, supplyTimeout: 44,
  engines: {
    chestnut: { name: 'Chestnut', speed: 3400, acceleration: 110, costPerM: 1, maxWagons: 2, guard: true },
    sovereign: { name: 'The Sovereign', speed: 5700, acceleration: 206, costPerM: 2, maxWagons: 2, guard: false },
    kestrel: { name: 'Kestrel', speed: 3950, acceleration: 128, costPerM: 2, maxWagons: 1, guard: false },
  },
  // Survey control points are millimetres. Some handles extend past the
  // edge of the plinth, while the fitted rails stay inside the border.
  relief: {
    south: { berth: [-8750, -6950], curves: [
      [[-12400, -900], [-12400, -1700], [-15800, -6950], [-9380, -6950]],
      [[-9380, -6950], [-8300, -6950], [-7500, -6950], [-6300, -6950]],
      [[-6300, -6950], [-3300, -6950], [-3100, -5250], [-2050, -5250]],
    ] },
    north: { berth: [5450, 3490], curves: [
      [[12400, 1000], [12400, 3160], [8670, 3490], [6600, 3490]],
      [[6600, 3490], [5290, 3490], [4200, 3490], [2900, 3490]],
      [[2900, 3490], [900, 3490], [400, 5100], [-1600, 5100]],
    ] },
  },
  stores: { forest: 8, mill: 12, orders: 10, market: 24 },
  sites: {
    meadow: { name: 'Brook Meadow', anchor: 'bend', x: 8000, y: -7350 },
    orchard: { name: 'Orchard Bank', anchor: 'east', x: 4650, y: -7350 },
    hollow: { name: 'Hollow Hill', anchor: 'hill', x: -10580, y: 7240 },
  },
  goods: {
    logs: { base: 40, demand: 8, completion: 0, factor: 2 },
    millwork: { base: 112, demand: 28, completion: 110, factor: 9 },
    passengers: { base: 22, demand: 6, completion: 0, factor: 5 },
    lumber: { base: 72, demand: 16, completion: 24, factor: 4 },
  },
})
export const engineName = (state: { company: { rebuilt: boolean } }, id: EngineId) =>
  id === 'chestnut' && state.company.rebuilt ? 'Monarch' : freight.engines[id].name
export const millSites = Object.keys(freight.sites) as Site[]
export const stopNames: Record<Stop, string> = { alder: 'Alderbrook', mill: 'Sawmill', pine: 'Pine Ridge', quay: 'Copper Quay',
  joinery: 'Timber Joinery', pavilion: 'Grand Pavilion' }
export const order: readonly Stop[] = ['alder', 'mill', 'pine']
// The planning catalogue owns the footprint clearances. Artwork and
// interaction live in places.ts, outside the headless rules pack.
export const industries = z.record(z.enum(industryIds), z.strictObject({
  name: z.string(), era: z.int().nonnegative(), price,
  sites: z.array(z.enum(siteIds)).nonempty().readonly(), halfWidth: price, halfDepth: price,
}).readonly()).readonly().parse({
  joinery: { name: 'joinery', era: goldenEra, price: 490, sites: millSites, halfWidth: 3520, halfDepth: 1720 },
  mill: { name: 'sawmill', era: 0, price: freight.millPrice, sites: millSites, halfWidth: 3520, halfDepth: 1720 },
})
export const availableWorks = (era: number) => industryIds.filter(id => industries[id].era <= era)
export const rulesVersion = 5
export const rulesHash = fingerprint([table, freight, company, companies, difficulties, traits, industries])
export const openingCash = ({ companyId, difficulty }: Charter) =>
  freight.startingGrant + companies[companyId].capital + difficulties[difficulty].capital
export const dailyGrant = (difficulty: Difficulty) => freight.dailyGrant + difficulties[difficulty].grant
export function byEngine<T>(create: () => T): Record<EngineId, T> {
  return Object.fromEntries(engineIds.map(id => [id, create()])) as Record<EngineId, T>
}
export const resale = (amount: number) => Math.floor(amount * freight.resalePercent / 100)
export const trackPrice = (length: number) => Math.round(length * freight.trackPerM / 1000)
