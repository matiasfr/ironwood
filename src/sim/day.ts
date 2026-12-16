import { byEngine, dailyGrant, freight, openingCash, order, stopIds, stopNames, type EngineId, type Works, type Stop, type Goods } from '../content/freight.ts'
import { applyBadges, used, validateStrip } from './badges.ts'
import { company, hasHarbor } from '../content/company.ts'
import { charterSchema, classic, companies, traits, type Charter } from '../content/companies.ts'
import { applyPremiums, commissioning, closeService, type History } from './history.ts'
import { type Company, openCompany, performanceFor, transferTicks, processTicks } from './company.ts'
import { advanceMotion } from './motion.ts'
import { stream } from './seed.ts'
import { grants, tailClear, tailLength, type Block, type Road, type Service } from './traffic.ts'
import { type Ledger, type Lot, quantity, storeLot, take, cost, settle, stationPoint, millPoint, totals, destination } from './ledger.ts'

export type Activity = 'platform' | 'loading' | 'unloading' | 'supply' | 'traffic' | 'queued' | 'ready' | 'moving'
export type Train = {
  id: EngineId; wagons: number; order: Stop[]; next: Stop; at: Stop
  distance: number; travelled: number; speed: number; remainder: number
  activity: Activity; since: number; block?: Block; cargo: Lot[]
  full: boolean; veteran: boolean; history: History
}
export type Railway = Charter & Works & {
  company: Company; quayOrders: number; quayStock: number
  day: number; elapsed: number; cash: number; valuation: string; rng: number
  trains: Train[]; settled: Ledger['settled']
  forest: Lot[]; logs: Lot[]; lumber: Lot[]; nextLog: number
  demand: number; town: number; delivered: number; felled: number; growth: number; processing: number
}
export type Statistics = {
  distance: number; loaded: number; fullLoads: number; leftBehind: number; trips: number
  logs: number; lumber: number; bridge: number; tunnel: number; queued: number; supply: number
}
export type Run = {
  state: Railway; service: Service; ticks: number; done: boolean; ledger: Ledger
  stats: Record<EngineId, Statistics>; calls: { engine: EngineId; stop: Stop; tick: number }[]
  openingCash: number; openingValue: string; fullForest: number; fullYard: number
}

export const newTrain = (id: EngineId, era = 0): Train => ({
  id, wagons: 1, order: [...order], next: 'alder', at: 'alder', activity: 'platform',
  full: false, veteran: false, since: 0, distance: 0, travelled: 0, speed: 0, remainder: 0, cargo: [], history: commissioning(era),
})
export function startingRailway(seed: number, charter: Charter = classic): Railway {
  return {
    ...charterSchema.parse(charter),
    company: openCompany(seed), quayOrders: 0, quayStock: 0,
    day: 1, elapsed: 0, cash: openingCash(charter), valuation: '0', rng: stream(seed, 'simulation'),
    trains: [newTrain('chestnut')], settled: {},
    forest: [{ first: 1, count: freight.stores.forest, origin: stationPoint('alder'), stage: 'logs', paid: [] }],
    logs: [], lumber: [], nextLog: freight.stores.forest + 1, demand: freight.stores.orders, town: 0, delivered: 0, felled: 0, growth: 0, processing: 0,
  }
}
export const capacity = (train: Train) => freight.wagonCapacity * train.wagons
export const forestLevel = (s: Railway) => Math.min(4, Math.floor(s.felled / 8))
export const forestLimit = (s: Railway) => freight.stores.forest + 2 * forestLevel(s) + Number(hasHarbor(s.company.era)) * company.quay.supply
export const demandLimit = (s: Railway) => Math.min(freight.stores.market, freight.stores.orders + 2 * Math.floor(s.delivered / 8))
export const yardLimit = freight.stores.mill
export const townLimit = freight.stores.market
export const upkeep = (s: Railway) => freight.upkeep + companies[s.companyId].upkeep + freight.upkeepPerWagon * s.trains.reduce((n, t) => n + t.wagons, 0)
export const nextBlock = (t: Train): Block => (t.id === 'chestnut') === (t.at === 'alder') ? 'bridge' : 'tunnel'
// Read-only details for the map, manifest and device report. The two
// station loading crews and the two stretches have independent queues.
export function delay(t: Train, s: Railway) {
  const ticks = s.elapsed - t.since
  if (t.activity === 'supply') return { reason: 'supply', ticks, count: 0 }
  if (t.activity !== 'queued' && t.activity !== 'traffic') return
  const crew = t.activity === 'queued'
  const block = nextBlock(t)
  const count = s.trains.filter(q => q.activity === t.activity && (crew ? q.at === t.at : nextBlock(q) === block)).length
  const holder = s.trains.find(q => q.id !== t.id && (crew
    ? q.at === t.at && (q.activity === 'loading' || q.activity === 'unloading' || q.activity === 'supply')
    : q.block === block))
  return { reason: crew ? 'crew' : block, ticks, count, behind: holder?.id }
}

export const loadingGoods = (t: Train): Goods => t.at === 'alder' ? 'logs' : 'lumber'
export const currentGoods = (t: Train) => t.activity === 'unloading' ? t.cargo[0]!.stage : loadingGoods(t)
// Preview one pass through the calls starting with the actual load, without
// forecasting production or throughput. A scheduled visit need not be a sale.
export function expected(t: Train, stop: Stop) {
  let goods: Goods | undefined = t.cargo[0]?.stage
  const first = t.order.indexOf(t.next)
  for (let n = 0; n < t.order.length; ++n) {
    const here = t.order[(first + n) % t.order.length]!
    const actions = []
    if (((here === 'pine' || here === 'quay') && goods === 'lumber') || (here === 'mill' && goods === 'logs')) {
      actions.push('Unload ' + goods)
      goods = undefined
    }
    if (here === 'alder' && goods !== 'lumber') {
      actions.push('Load logs')
      goods = 'logs'
    } else if (here === 'mill' && buyer(t.order)) {
      actions.push('Load lumber')
      goods = 'lumber'
    }
    if (here === stop) return actions.length ? actions.join(' · ') : goods ? 'Keep ' + goods + ' aboard' : 'Arrive empty'
  }
  return ''
}

const buyer = (stops: Stop[]) => stops.includes('pine') || stops.includes('quay')
// During a lift or supply wait, next is still the mill. Follow the
// repeating calls from there to find the buyer for this load.
export function lumberBuyer(t: Train, stops = t.order) {
  if (t.cargo[0]?.stage !== 'lumber' && !(t.at === 'mill' && t.activity === 'loading')) return
  const start = Math.max(0, stops.indexOf(t.next))
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[(start + i) % stops.length]
    if (stop === 'pine' || stop === 'quay') return stop
  }
}

export function orderError(stops: Stop[], t: Train) {
  if (stops.length < 2 || stops.length > stopIds.length || stops.some(s => !stopIds.includes(s)) ||
    new Set(stops).size !== stops.length) return 'Choose at least two different stops.'
  if (!stops.includes('mill')) return 'Include the sawmill to carry freight.'
  const due = lumberBuyer(t)
  if (due && due !== lumberBuyer(t, stops)) return 'Keep ' + stopNames[due] + ' as the next buyer until the lumber is delivered.'
}

function counters(): Statistics {
  return { distance: 0, loaded: 0, fullLoads: 0, leftBehind: 0, trips: 0, logs: 0, lumber: 0,
    bridge: 0, tunnel: 0, queued: 0, supply: 0 }
}

export function startDay(railway: Railway, service: Service): Run {
  validateStrip(railway.company.badges, railway.company.era)
  const state = structuredClone(railway)
  for (const train of state.trains) {
    // An edit may set a loaded train back at the mill. The occupied mill
    // reclaims its entire through route before station departures compete.
    if (train.at === 'quay' && !train.block) train.block = 'bridge'
    if (train.at === 'mill' && !train.block) {
      const road = service.roads[train.id]
      train.block = road.blocks.bridge.resources.includes('mill') ? 'bridge' : 'tunnel'
    }
  }
  return { state, service, ticks: 0, done: false, openingCash: state.cash, openingValue: state.valuation,
    ledger: { day: state.day, skipCash: state.company.skipCash, entries: [], settled: state.settled }, calls: [],
    stats: byEngine(counters), fullForest: 0, fullYard: 0 }
}

export function nextDay(run: Run, grant = dailyGrant(run.state.difficulty)): Railway {
  if (!run.done) throw new Error('The working day has not closed.')
  const state = structuredClone(run.state)
  state.day++
  state.company.skipCash = 0
  state.cash += grant
  delete state.company.hire
  if (hasHarbor(state.company.era)) state.quayOrders = company.quay.orders
  state.demand = demandLimit(state)
  return state
}

function industry(run: Run) {
  const s = run.state
  // The market gradually uses its timber, retaining recent deliveries at
  // sunset. Fresh orders arrive separately with the next morning's grant.
  if (s.quayStock && s.elapsed % freight.consumptionTicks === 0) s.quayStock--
  if (s.town && s.elapsed % freight.consumptionTicks === 0) s.town--
  if (quantity(s.forest) >= forestLimit(s)) run.fullForest++
  else if (++s.growth >= freight.growthTicks - 10 * forestLevel(s)) {
    storeLot(s.forest, { first: s.nextLog++, count: 1, stage: 'logs', origin: stationPoint('alder'), paid: [] })
    s.growth = 0
  }
  if (quantity(s.lumber) >= yardLimit) run.fullYard++
  else if (s.mill && s.logs.length && ++s.processing >= processTicks(s)) {
    storeLot(s.lumber, { ...take(s.logs), stage: 'lumber', processedAt: millPoint(s.mill) })
    s.processing = 0
  }
}

function change(t: Train, activity: Activity, now: number) {
  t.activity = activity
  t.since = now
}

function finishCall(s: Railway, t: Train) {
  if (t.at === t.next) t.next = t.order[(t.order.indexOf(t.at) + 1) % t.order.length]!
  change(t, 'ready', s.elapsed)
}

// A log already aboard either train has a place in the mill's receiving
// yard. Otherwise a full lumber rack could leave every wagon carrying logs,
// with no empty wagon available to take the lumber away.
export function receivingSpace(s: Railway) {
  const inbound = s.trains.reduce((n, t) => n + (t.cargo[0]?.stage === 'logs' ? quantity(t.cargo) : 0), 0)
  return yardLimit - quantity(s.logs) - inbound
}

// One loading crew per station. A mill on single track has a finite call:
// if the yard is full or no timber materialises, leave with cargo intact.
// This bounds the time before a reserved block becomes free.
function serviceTrain(run: Run, t: Train) {
  const s = run.state, stats = run.stats[t.id]
  const age = s.elapsed - t.since
  if (t.activity === 'loading' || t.activity === 'unloading') {
    if (age < transferTicks(s, t)) return
    used(run.ledger, s.company.badges, t.id, run.ticks, 'hoist')
    if (t.activity === 'unloading') {
      const lot = take(t.cargo)
      if (t.at === 'alder') throw new Error('Cannot unload at the forest')
      const delivery = settle(run.ledger, run.ticks, t.id, lot, t.at, s.mill!)
      if (!delivery) throw new Error('Duplicate or invalid delivery')
      applyBadges(s, t, run.ledger, delivery, destination(t.at, s.mill!))
      applyPremiums(s, t, delivery)
      if (!t.cargo.length) t.full = false
      delete lot.sights
      stats[lot.stage]++
      if (lot.stage === 'logs') storeLot(s.logs, lot)
      else {
        s.delivered++
        if (t.at === 'quay') { s.quayOrders--; s.quayStock++ }
        else { s.demand--; s.town++ }
      }
    } else {
      const source = t.at === 'alder' ? s.forest : s.lumber
      storeLot(t.cargo, take(source))
      stats.loaded++
      t.full = quantity(t.cargo) === capacity(t)
      if (t.at === 'alder') {
        s.felled++
        if (quantity(t.cargo) === capacity(t)) {
          stats.fullLoads++
          stats.leftBehind = quantity(s.forest)
        }
      }
    }
    change(t, 'platform', s.elapsed)
  }
  const goods = t.cargo[0]?.stage
  if ((t.at === 'mill' && goods === 'logs' && quantity(s.logs) < yardLimit) ||
      (t.at === 'pine' && goods === 'lumber' && s.demand && s.town < townLimit) ||
      (t.at === 'quay' && goods === 'lumber' && s.quayOrders && s.quayStock < townLimit)) {
    change(t, 'unloading', s.elapsed)
    return
  }
  if (((t.at === 'alder' && receivingSpace(s) > 0) || (t.at === 'mill' && buyer(t.order))) &&
      (!goods || goods === loadingGoods(t)) && quantity(t.cargo) < capacity(t)) {
    if ((t.at === 'alder' ? s.forest : s.lumber).length) {
      change(t, 'loading', s.elapsed)
      return
    }
    if (t.activity !== 'supply') change(t, 'supply', s.elapsed)
    if (s.elapsed - t.since < freight.supplyTimeout) {
      stats.supply++
      return
    }
  }
  finishCall(s, t)
}

export function waypoint(t: Train, road: Road): { stop: Stop; at: number } {
  const block = road.blocks[t.block ?? nextBlock(t)]
  if ((t.next === 'mill' || t.next === 'quay') && road.stops[t.next] > t.distance && road.stops[t.next] < block.end) {
    return { stop: t.next, at: road.stops[t.next] }
  }
  return { stop: block.end === road.length ? 'alder' : 'pine', at: block.end }
}

function move(run: Run, t: Train) {
  const s = run.state, road = run.service.roads[t.id], stats = run.stats[t.id]
  const target = waypoint(t, road), engine = performanceFor(s, t)
  const step = advanceMotion(t, target.at - t.distance, engine.speed, engine.acceleration)
  if (s.company.badges.length) {
    if (t.speed > engine.standard) used(run.ledger, s.company.badges, t.id, run.ticks, 'boiler', 'express')
    else used(run.ledger, s.company.badges, t.id, run.ticks, 'boiler')
  }
  if (t.cargo.length) for (const sight of road.sights) {
    if (t.distance <= sight.to && t.distance + step >= sight.from) {
      for (const lot of t.cargo) lot.sights = (lot.sights ?? 0) | sight.bit
    }
  }
  t.distance += step
  const before = Math.floor(t.travelled / 1000)
  t.travelled += step
  stats.distance += step
  const metres = Math.floor(t.travelled / 1000) - before
  if (metres && engine.costPerM) {
    const saving = t.history.traits.includes('distance')
      ? (Math.floor((before + metres) / 10) - Math.floor(before / 10)) * traits.distance.amount : 0
    const charge = metres * engine.costPerM - saving
    if (charge > 0) cost(run.ledger, run.ticks, charge, t.id)
  }
  if (t.distance !== target.at) return
  t.at = target.stop
  if (t.at !== 'mill' && t.at !== 'quay') {
    // Keep ownership all the way to rest in the private berth. Merely
    // clearing the last rail misses the throat where the two roads diverge.
    const exit = road.blocks[t.block!]
    if (!tailClear({ id: t.id, ...exit }, t.distance, tailLength(t.id, t.wagons))) {
      throw new Error('Unsafe station clearance')
    }
    delete t.block
    stats.trips++
  }
  if (t.distance === road.length) t.distance = 0
  change(t, t.at === t.next ? 'platform' : 'ready', s.elapsed)
  if (t.at === t.next) run.calls.push({ engine: t.id, tick: run.ticks, stop: t.at })
}

export function tick(run: Run) {
  if (run.done) return
  const s = run.state, trains = s.trains, roads = run.service.roads
  run.ticks++
  s.elapsed++
  const entries = run.ledger.entries
  const before = entries.length
  industry(run)
  for (const t of trains) if (t.activity === 'moving') move(run, t)
  // Existing transfers finish before the oldest waiting call gets the crew.
  const jobs = trains.filter(t => !['moving', 'ready', 'traffic'].includes(t.activity))
  jobs.sort((a, b) => {
    const busy = (t: Train) => +(t.activity === 'platform' || t.activity === 'queued')
    return busy(a) - busy(b) || a.since - b.since || (a.id < b.id ? -1 : 1)
  })
  const occupied = new Set<Stop>()
  for (const t of jobs) {
    if (occupied.has(t.at)) {
      if (t.activity !== 'queued') change(t, 'queued', s.elapsed)
      run.stats[t.id].queued++
    } else {
      occupied.add(t.at)
      if (t.next === t.at) serviceTrain(run, t)
      else finishCall(s, t)
    }
  }
  const waiting = trains.filter(t => t.activity === 'traffic' || t.activity === 'ready')
  const claims = trains.flatMap(t => t.block ? [{ id: t.id, ...roads[t.id].blocks[t.block] }] : [])
  const admitted = grants(waiting.filter(t => !t.block).map(t => ({
    id: t.id, since: t.since, resources: roads[t.id].blocks[nextBlock(t)].resources,
  })), claims)
  for (const t of waiting) {
    if (t.block || admitted.includes(t.id)) {
      t.block ??= nextBlock(t)
      change(t, 'moving', s.elapsed)
    } else {
      if (t.activity !== 'traffic') change(t, 'traffic', s.elapsed)
      run.stats[t.id][nextBlock(t)]++
    }
  }
  if (run.ticks === freight.dayTicks) {
    cost(run.ledger, run.ticks, upkeep(s))
    closeService(run)
    run.done = true
  }
  if (entries.length !== before) {
    const summary = totals(entries)
    s.cash = run.openingCash + summary.net
    s.valuation = (BigInt(run.openingValue) + BigInt(summary.valuation)).toString()
  }
}
