import { freight, order, type EngineId, type Site, type Stop, type Goods } from '../content/freight.ts'
import { advanceMotion } from './motion.ts'
import { stream } from './seed.ts'
import { grants, tailClear, tailLength, type Block, type Road, type Service } from './traffic.ts'
import { type Ledger, type Lot, quantity, storeLot, take, cost, settle, stationPoint, millPoint, totals } from './ledger.ts'

export type Activity = 'platform' | 'loading' | 'unloading' | 'supply' | 'traffic' | 'queued' | 'ready' | 'moving'
export type Train = {
  id: EngineId; wagons: number; order: Stop[]; next: Stop; at: Stop
  distance: number; travelled: number; speed: number; remainder: number
  activity: Activity; since: number; block?: Block; cargo: Lot[]
}
export type Railway = {
  day: number; elapsed: number; cash: number; valuation: string; rng: number
  mill?: Site; trains: Train[]; settled: Ledger['settled']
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

export const newTrain = (id: EngineId): Train => ({
  id, wagons: 1, order: [...order], next: 'alder', at: 'alder', activity: 'platform',
  since: 0, distance: 0, travelled: 0, speed: 0, remainder: 0, cargo: [],
})
export function startingRailway(seed: number): Railway {
  return {
    day: 1, elapsed: 0, cash: freight.startingGrant, valuation: '0', rng: stream(seed, 'simulation'),
    trains: [newTrain('chestnut')], settled: {},
    forest: [{ first: 1, count: freight.stores.forest, origin: stationPoint('alder'), stage: 'logs', paid: [] }],
    logs: [], lumber: [], nextLog: freight.stores.forest + 1, demand: freight.stores.orders, town: 0, delivered: 0, felled: 0, growth: 0, processing: 0,
  }
}
export const capacity = (train: Train) => freight.wagonCapacity * train.wagons
export const forestLevel = (s: Railway) => Math.min(4, Math.floor(s.felled / 8))
export const forestLimit = (s: Railway) => freight.stores.forest + 2 * forestLevel(s)
export const demandLimit = (s: Railway) => Math.min(freight.stores.market, freight.stores.orders + 2 * Math.floor(s.delivered / 8))
export const yardLimit = freight.stores.mill
export const townLimit = freight.stores.market
export const upkeep = (s: Railway) => freight.upkeep + freight.upkeepPerWagon * s.trains.reduce((n, t) => n + t.wagons, 0)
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
    if ((here === 'pine' && goods === 'lumber') || (here === 'mill' && goods === 'logs')) {
      actions.push('Unload ' + goods)
      goods = undefined
    }
    if (here === 'alder' && goods !== 'lumber') {
      actions.push('Load logs')
      goods = 'logs'
    } else if (here === 'mill' && t.order.includes('pine')) {
      actions.push('Load lumber')
      goods = 'lumber'
    }
    if (here === stop) return actions.length ? actions.join(' · ') : goods ? 'Keep ' + goods + ' aboard' : 'Arrive empty'
  }
  return ''
}

export function orderError(stops: Stop[], t: Train) {
  if (stops.length < 2 || stops.length > 3 || stops.some(s => !order.includes(s)) ||
    new Set(stops).size !== stops.length) return 'Choose two or three different stops.'
  if (!stops.includes('mill')) return 'Include the sawmill to carry freight.'
  const lumber = t.cargo.some(lot => lot.stage === 'lumber') || (t.at === 'mill' && t.activity === 'loading')
  if (lumber && !stops.includes('pine')) return 'Keep Pine Ridge until the lumber is delivered.'
}

function counters(): Statistics {
  return { distance: 0, loaded: 0, fullLoads: 0, leftBehind: 0, trips: 0, logs: 0, lumber: 0,
    bridge: 0, tunnel: 0, queued: 0, supply: 0 }
}

export function startDay(railway: Railway, service: Service): Run {
  const state = structuredClone(railway)
  for (const train of state.trains) {
    // An edit may set a loaded train back at the mill. The occupied mill
    // reclaims its entire through route before station departures compete.
    if (train.at === 'mill' && !train.block) {
      const road = service.roads[train.id]
      train.block = road.blocks.bridge.resources.includes('mill') ? 'bridge' : 'tunnel'
    }
  }
  return { state, service, ticks: 0, done: false, openingCash: state.cash, openingValue: state.valuation,
    ledger: { day: state.day, entries: [], settled: state.settled }, calls: [],
    stats: { chestnut: counters(), kestrel: counters() }, fullForest: 0, fullYard: 0 }
}

export function nextDay(run: Run): Railway {
  if (!run.done) throw new Error('The working day has not closed.')
  const state = structuredClone(run.state)
  state.day++
  state.cash += freight.dailyGrant
  state.demand = demandLimit(state)
  return state
}

function industry(run: Run) {
  const s = run.state
  // The market gradually uses its timber, retaining recent deliveries at
  // sunset. Fresh orders arrive separately with the next morning's grant.
  if (s.town && s.elapsed % freight.consumptionTicks === 0) s.town--
  if (quantity(s.forest) >= forestLimit(s)) run.fullForest++
  else if (++s.growth >= freight.growthTicks - 10 * forestLevel(s)) {
    storeLot(s.forest, { first: s.nextLog++, count: 1, stage: 'logs', origin: stationPoint('alder'), paid: [] })
    s.growth = 0
  }
  if (quantity(s.lumber) >= yardLimit) run.fullYard++
  else if (s.mill && s.logs.length && ++s.processing >= freight.processTicks) {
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
    if (age < freight.transferTicks) return
    if (t.activity === 'unloading') {
      const lot = take(t.cargo)
      const delivery = settle(run.ledger, run.ticks, t.id, lot, t.at === 'pine' ? 'pine' : 'mill', s.mill!)
      if (!delivery) throw new Error('Duplicate or invalid delivery')
      stats[lot.stage]++
      if (lot.stage === 'logs') storeLot(s.logs, lot)
      else { s.demand--; s.delivered++; s.town++ }
    } else {
      const source = t.at === 'alder' ? s.forest : s.lumber
      storeLot(t.cargo, take(source))
      stats.loaded++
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
      (t.at === 'pine' && goods === 'lumber' && s.demand && s.town < townLimit)) {
    change(t, 'unloading', s.elapsed)
    return
  }
  if (((t.at === 'alder' && receivingSpace(s) > 0) || (t.at === 'mill' && t.order.includes('pine'))) &&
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
  if (t.next === 'mill' && road.stops.mill > t.distance && road.stops.mill < block.end) {
    return { stop: 'mill', at: road.stops.mill }
  }
  return { stop: block.end === road.length ? 'alder' : 'pine', at: block.end }
}

function move(run: Run, t: Train) {
  const s = run.state, road = run.service.roads[t.id], stats = run.stats[t.id]
  const target = waypoint(t, road), engine = freight.engines[t.id]
  const step = advanceMotion(t, target.at - t.distance, engine.speed, engine.acceleration)
  t.distance += step
  const before = Math.floor(t.travelled / 1000)
  t.travelled += step
  stats.distance += step
  const metres = Math.floor(t.travelled / 1000) - before
  if (metres) cost(run.ledger, run.ticks, metres * engine.costPerM, t.id)
  if (t.distance !== target.at) return
  t.at = target.stop
  if (t.at !== 'mill') {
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
    run.done = true
  }
  if (entries.length !== before) {
    const summary = totals(entries)
    s.cash = run.openingCash + summary.net
    s.valuation = (BigInt(run.openingValue) + BigInt(summary.valuation)).toString()
  }
}
