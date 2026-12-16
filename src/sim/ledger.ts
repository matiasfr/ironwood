import { company } from '../content/company.ts'
import type { Operation, Trigger } from './badges.ts'
import { byEngine, freight, type EngineId, type Goods, type Stop, type PassengerStop, type Site } from '../content/freight.ts'
import { table } from '../content/table.ts'
import { mmLength, type Point } from './geometry.ts'

// A range is a contiguous group of like units from the same cutting. Splits
// keep the original ordinal and settlement references, even after milling.
export type Lot = {
  first: number; count: number; origin: Point; stage: Goods; processedAt?: Point; paid: string[]
  // Only the current productive leg can earn scenic stamps.
  sights?: number
  from?: PassengerStop; destination?: PassengerStop
}
export const quantity = (lots: Lot[]) => lots.reduce((n, lot) => n + lot.count, 0)
export function take(lots: Lot[], count = 1) {
  const lot = lots[0]
  if (!lot || !Number.isSafeInteger(count) || count < 1 || count > lot.count) throw new Error('Invalid freight split')
  const result = { ...lot, count, paid: [...lot.paid] }
  if (count === lot.count) lots.shift()
  else { lot.first += count; lot.count -= count }
  return result
}
export function storeLot(lots: Lot[], lot: Lot) {
  const last = lots.at(-1)
  if (last && last.first + last.count === lot.first && last.stage === lot.stage && last.sights === lot.sights &&
    last.from === lot.from && last.destination === lot.destination &&
    last.origin.x === lot.origin.x && last.origin.y === lot.origin.y &&
    last.processedAt?.x === lot.processedAt?.x && last.processedAt?.y === lot.processedAt?.y &&
    last.paid.length === lot.paid.length && last.paid.every((id, i) => id === lot.paid[i])) last.count += lot.count
  else lots.push(lot)
}

export type Delivery = {
  kind: 'freight' | 'fare'; id: string; tick: number; engine: EngineId; lot: Lot; to: Stop
  hits?: Trigger[]; premium?: number; charter?: number; wharf?: number; conductor?: number
  base: number; distance: number; demand: number; completion: number; amount: number; factor: number
}
export type Cost = {
  kind: 'running' | 'upkeep'; id: string; tick: number; engine?: EngineId; amount: number
}
export type Entry = Delivery | Cost
export const isDelivery = (e: Entry): e is Delivery => e.kind === 'freight' || e.kind === 'fare'
export type Ledger = { day: number; skipCash?: number; entries: Entry[]; operations?: Operation[]; settled: Record<string, string> }

export const stationPoint = (stop: 'alder' | 'pine') => {
  const [, x, y] = table.anchors.find(a => a[0] === stop)!
  return { x, y }
}
export function millPoint(site: Site) {
  const { x, y } = freight.sites[site]
  return { x, y }
}
export function tariff(stage: Goods, from: Point, to: Point) {
  const { base, demand, completion, factor } = freight.goods[stage]
  // The premium uses geographical distance with diminishing returns.
  const d = mmLength(from, to)
  const distance = Math.floor(24 * d / (d + 10000))
  return { base, demand, completion, factor, distance, amount: base + demand + completion + distance }
}

// Look forward through a repeating order, including an unfinished lift
// or delivery at the current call. Only lumber can go to the Joinery.
export function nextBuyer(order: readonly Stop[], from: Stop, stage: 'lumber' | 'millwork') {
  const start = Math.max(0, order.indexOf(from))
  for (let i = 0; i < order.length; ++i) {
    const stop = order[(start + i) % order.length]
    if (stop === 'pine' || stop === 'quay' || (stage === 'lumber' && stop === 'joinery')) return stop
  }
}

export function destination(to: Stop, site: Site, joinery?: Site) {
  switch (to) {
    case 'mill': return millPoint(site)
    case 'joinery': return millPoint(joinery!)
    case 'quay': return company.quay
    case 'pavilion': return company.pavilion
    default: return stationPoint(to)
  }
}

// A sale closes the chain. A paid intake keeps the unit in circulation
// with a distinct receipt, so sold boards cannot be resubmitted as crates.
export function freightRate(stage: Goods, from: Point, to: Stop, site: Site, joinery?: Site) {
  const rate = tariff(stage, from, destination(to, site, joinery))
  if (to === 'joinery') {
    rate.amount -= rate.completion
    rate.completion = 0
  }
  if (to === 'quay') {
    rate.amount += company.quay.premium
    rate.demand += company.quay.premium
  }
  return rate
}

export function settle(book: Ledger, tick: number, engine: EngineId, lot: Lot, to: Stop, site: Site, joinery?: Site) {
  const legs = lot.stage === 'logs' ? 0 : lot.stage === 'lumber' ? 1 : 2
  const valid = to === 'mill' ? legs === 0 : to === 'joinery' ? !!joinery && legs === 1 :
    (to === 'pine' || to === 'quay') && legs > 0
  if (!valid || lot.stage === 'passengers' || !Number.isSafeInteger(lot.first) || lot.first < 1 ||
      !Number.isSafeInteger(lot.first + lot.count) || !Number.isSafeInteger(lot.count) || lot.count <= 0 ||
      lot.paid.length !== legs || !!legs !== !!lot.processedAt) return
  const unit = (i: number) => lot.stage + '-' + (lot.first + i)
  for (let i = 0; i < lot.count; i++) {
    const ordinal = lot.first + i
    if (book.settled[unit(i)] ||
        (legs && (!lot.paid[0] || book.settled['logs-' + ordinal] !== lot.paid[0])) ||
        (legs === 2 && (!lot.paid[1]?.endsWith('@joinery') || book.settled['lumber-' + ordinal] !== lot.paid[1]))) return
  }
  const id = unit(0) + '/' + lot.count + (to === 'joinery' ? '@joinery' : '')
  const rate = freightRate(lot.stage, lot.processedAt ?? lot.origin, to, site, joinery)
  const entry: Delivery = { id, tick, engine, kind: 'freight', to, lot: { ...lot, paid: [...lot.paid, id] },
    ...rate, amount: rate.amount * lot.count }
  for (let i = 0; i < lot.count; i++) book.settled[unit(i)] = id
  book.entries.push(entry)
  lot.paid.push(id)
  return entry
}

export function cost(book: Ledger, tick: number, amount: number, engine?: EngineId) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid operating expense')
  const kind = engine ? 'running' : 'upkeep'
  const id = engine ? 'run-' + book.day + '-' + engine + '-' + tick : 'upkeep-' + book.day
  if (book.entries.some(e => e.id === id)) return
  book.entries.push({ kind, id, tick, amount, engine })
}

// Attribute each engine's direct costs since its last settlement to the
// next delivery. Unfinished and empty legs are expensed at face value once
// at close, as is shared upkeep. No multipliers ever enter the cash column.
export type Settlement = { delivery: Delivery; running: number; valuation: string }
export function totals(entries: Entry[], trace?: Settlement[]) {
  let revenue = 0, running = 0, upkeep = 0, valuation = 0n
  const units = { logs: 0, lumber: 0, millwork: 0, passengers: 0 }
  const pending = byEngine(() => 0)
  const earned = byEngine(() => 0)
  for (const e of entries) {
    if (isDelivery(e)) {
      revenue += e.amount
      earned[e.engine] += e.amount
      units[e.lot.stage] += e.lot.count
      const net = e.amount - (e.premium ?? 0) - pending[e.engine]
      const growth = BigInt(net) * BigInt(net > 0 ? e.factor : 1)
      valuation += growth
      trace?.push({ delivery: e, running: pending[e.engine], valuation: growth.toString() })
      pending[e.engine] = 0
    } else if (e.kind === 'upkeep') upkeep += e.amount
    else {
      running += e.amount
      pending[e.engine!] += e.amount
      earned[e.engine!] -= e.amount
    }
  }
  valuation -= BigInt(upkeep + Object.values(pending).reduce((sum, value) => sum + value, 0))
  return { revenue, running, upkeep, units, net: revenue - running - upkeep, earned, valuation: valuation.toString() }
}
