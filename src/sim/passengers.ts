import { company } from '../content/company.ts'
import { traits } from '../content/companies.ts'
import { freight, passengerStop, passengerStops, type PassengerStop } from '../content/freight.ts'
import { applyBadges, used } from './badges.ts'
import { boardingTicks } from './company.ts'
import type { Railway, Run, Train } from './day.ts'
import { applyPremiums } from './history.ts'
import { quantity, stationPoint, tariff, type Delivery, type Lot } from './ledger.ts'

const queues = () => ({ alder: 0, pine: 0, pavilion: 0 })
export function goldenState() {
  return {
    intake: [] as Lot[], millwork: [] as Lot[], crafting: 0, crafted: 0, townCrates: 0, quayCrates: 0,
    waiting: { alder: queues(), pine: queues(), pavilion: queues() }, nextTicket: 1, arrived: 0,
  }
}
export type GoldenState = ReturnType<typeof goldenState>

export function demandFor(s: Railway, from: PassengerStop, to: PassengerStop) {
  if (from === to) return 0
  const growth = Math.min(4, Math.floor(s.delivered / 12))
  return (to === 'pavilion' ? 10 : from === 'pavilion' ? 7 : 5) + growth
}

// Each station has two queues. An unopened line can advertise latent
// demand, but no ticket is issued until both stops are on the same train.
export function generatePassengers(s: Railway, sunrise = false) {
  if (!s.golden) return
  for (const from of passengerStops) for (const to of passengerStops) {
    if (from === to) continue
    const q = s.golden.waiting[from], limit = demandFor(s, from, to)
    if (sunrise) q[to] = limit
    else if (s.trains.some(t => t.id === 'sovereign' && t.order.includes(from) && t.order.includes(to))) {
      q[to] = Math.min(limit, q[to] + 1)
    }
  }
}
export const stationLocation = (stop: PassengerStop) => stop === 'pavilion' ? company.pavilion : stationPoint(stop)
export function fare(from: PassengerStop, to: PassengerStop) {
  const rate = tariff('passengers', stationLocation(from), stationLocation(to))
  if (from === 'pavilion' || to === 'pavilion') {
    rate.demand += company.pavilion.premium
    rate.amount += company.pavilion.premium
  }
  return rate
}

function alight(run: Run, t: Train, stop: PassengerStop) {
  const { state: s, ledger } = run
  const stats = run.stats[t.id]
  t.cargo = t.cargo.filter(lot => {
    if (lot.destination !== stop) return true
    if (lot.stage !== 'passengers' || lot.paid.length || !lot.from || lot.from === stop) throw new Error('Invalid ticket')
    const rate = fare(lot.from, stop), id = 'fare-' + lot.first + '/' + lot.count
    // A whole destination party travels together. Check the serials too,
    // so even a split or partially overlapping ticket cannot be paid twice.
    for (let i = 0; i < lot.count; i++) {
      const key = 'fare-' + (lot.first + i)
      if (ledger.settled[key]) throw new Error('Duplicate fare')
      ledger.settled[key] = id
    }
    const entry: Delivery = { kind: 'fare', id, tick: run.ticks, engine: t.id, to: stop,
      lot: { ...lot, paid: [id] }, ...rate, amount: rate.amount * lot.count }
    ledger.entries.push(entry)
    applyBadges(s, t, ledger, entry, stationLocation(stop))
    applyPremiums(s, t, entry)
    if (t.history.traits.includes('conductor')) {
      const amount = lot.count * traits.conductor.amount
      entry.conductor = amount
      entry.amount += amount
      entry.premium = (entry.premium ?? 0) + amount
    }
    stats.passengers += lot.count
    s.golden!.arrived += lot.count
    return false
  })
}

// One timed call includes alighting and boarding. Through parties retain
// their original endpoint, serial range and scenic stamps across stops.
export function callExpress(run: Run, t: Train): boolean {
  const s = run.state, g = s.golden!, from = t.at
  if (!passengerStop(from)) throw new Error('No passenger platform')
  if (t.activity !== 'boarding') {
    t.activity = 'boarding'
    t.since = s.elapsed
    return false
  }
  if (s.elapsed - t.since < boardingTicks(s)) return false
  used(run.ledger, s.company.badges, t.id, run.ticks, 'timetable')
  alight(run, t, from)
  const capacity = t.wagons * freight.seats
  const queue = g.waiting[from]
  const others = t.order.filter(passengerStop).filter(to => to !== from)
  let seats = capacity - quantity(t.cargo)
  // Share spare seats between destinations. Give an odd seat to the
  // attraction and refill from another queue if one runs dry.
  const parties = queues()
  while (seats) {
    const before = seats
    for (const to of others.toReversed()) {
      if (!seats || !queue[to]) continue
      queue[to]--
      parties[to]++
      seats--
    }
    if (before === seats) break
  }
  for (const to of others) {
    const count = parties[to]
    if (!count) continue
    t.cargo.push({ stage: 'passengers', first: g.nextTicket, from, destination: to, origin: stationLocation(from), count, paid: [] })
    g.nextTicket += count
    run.stats[t.id].loaded += count
  }
  t.full = seats === 0
  if (t.full) run.stats[t.id].fullLoads++
  return true
}
