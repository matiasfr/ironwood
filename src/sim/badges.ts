import { availableBadge, badges, company, effectOf, eras, slotCount, type Badge, type Era, type Pin, type Rank } from '../content/company.ts'
import { destination, isDelivery, millPoint, stationPoint, nextBuyer, type Delivery, type Ledger } from './ledger.ts'
import type { Railway, Train } from './day.ts'
import type { Road, Service } from './traffic.ts'
import { dist2, mmLength, type Path, type Point } from './geometry.ts'
import type { EngineId, Goods, Stop } from '../content/freight.ts'

const maxSlots = Math.max(...eras.map(e => e.slots))
export const maxTriggers = maxSlots + 1
export type Trigger = { slot: number; badge: Badge; rank: Rank; repeat?: Badge; cash: number; factor: number }
export type Operation = { slot: number; badge: Badge; rank: Rank; tick: number; engine: EngineId }
export type Sight = { from: number; to: number; bit: number }

// Compress the two sight circles to actual distance intervals on each
// surveyed road. An unloaded lap or a plan change cannot earn a stamp.
export function sightLines(path: Path): Sight[] {
  return company.vistas.flatMap((p, i) => {
    const runs: Sight[] = []
    let active: Sight | undefined
    for (const q of path.samples) {
      if (dist2(p, q) > p.radius ** 2) { active = undefined; continue }
      if (!active) runs.push(active = { from: q.d, to: q.d, bit: 1 << i })
      active.to = q.d
    }
    return runs
  })
}
export const scenic = (road: Pick<Road, 'sights'>) => road.sights.reduce((mask, s) => mask | s.bit, 0) === 3

// A gold Master can consult two neighbours. Copies read only ordinary
// results. Validate a whole graph before enforcing the one-hop limit.
type Links = readonly (number | readonly number[] | null)[]
export function checkCopies(links: Links) {
  if (links.length > maxSlots) throw new Error('Too many badge slots')
  const graph = links.map(to => to === null ? [] : typeof to === 'number' ? [to] : to)
  const visit = (slot: number, path: Set<number>) => {
    if (!Number.isInteger(slot) || !graph[slot]) throw new Error('Unknown badge slot')
    if (path.has(slot)) throw new Error('Cyclic badge copy')
    path.add(slot)
    for (const next of graph[slot]) visit(next, path)
    path.delete(slot)
  }
  graph.forEach((_, i) => visit(i, new Set()))
  for (const to of graph) {
    if (to.length > 2 || new Set(to).size !== to.length || to.some(i => graph[i]!.length)) {
      throw new Error('Only one repeat per neighbour is allowed')
    }
  }
}
function neighbours(strip: readonly Pin[], slot: number) {
  const offsets = strip[slot]?.rank === 3 ? [-1, 1] : [-1]
  return offsets.map(d => slot + d).filter(i => strip[i] && badges[strip[i].id].group === 'Prestige')
}
export function validateStrip(strip: readonly Pin[], era: Era) {
  if (strip.length > slotCount(era) || new Set(strip.map(p => p.id)).size !== strip.length ||
      strip.some(p => !Object.hasOwn(badges, p.id) || !availableBadge(p.id, era) || ![1, 2, 3].includes(p.rank))) throw new Error('Invalid badge strip')
  checkCopies(strip.map((p, i) => p.id === 'master' ? neighbours(strip, i) : null))
}

const longHaul = (a: Point, b: Point, rank?: Rank) =>
  mmLength(a, b) >= (rank === 3 ? badges.distance.ranks[2].bonus : 13000)

// Readiness describes the paid legs in the orders, before traffic, stock
// and profit are known. Include work already aboard after a yard is moved
// or sold. Passing a passenger platform does not make it a freight buyer.
function legs(s: Railway, t: Train) {
  const result: { from: Point; to: Stop; stage: Goods }[] = []
  const at = (stop: Stop) => destination(stop, s.mill!, s.joinery)
  if (t.id === 'sovereign') {
    for (const from of t.order) for (const to of t.order) {
      if (from !== to) result.push({ from: at(from), to, stage: 'passengers' })
    }
  } else {
    if (t.order.includes('alder')) result.push({ from: stationPoint('alder'), to: 'mill', stage: 'logs' })
    const boards = nextBuyer(t.order, 'mill', 'lumber')
    if (boards) result.push({ from: millPoint(s.mill!), to: boards, stage: 'lumber' })
    if (s.joinery && t.order.includes('joinery')) {
      const crates = nextBuyer(t.order, 'joinery', 'millwork')
      if (crates) result.push({ from: millPoint(s.joinery), to: crates, stage: 'millwork' })
    }
  }
  for (const lot of t.cargo) {
    const stage = lot.stage
    const to = stage === 'passengers' ? lot.destination : stage === 'logs' ? 'mill' : nextBuyer(t.order, t.next, stage)
    if (to) result.push({ from: lot.processedAt ?? lot.origin, to, stage })
  }
  return result
}

export function eligible(s: Railway, service: Service | undefined, slot: number): boolean {
  const strip = s.company.badges, pin = strip[slot]
  if (!pin || !s.mill || !service) return false
  const { id, rank } = pin
  switch (id) {
    case 'excursion': return s.trains.some(t => t.id === 'sovereign' && t.order.includes('pavilion'))
    case 'comfort': return s.trains.some(t => t.id === 'sovereign')
    case 'joiner': return s.trains.some(t => legs(s, t).some(l => l.stage === 'millwork'))
    case 'timetable': return !!s.joinery || s.trains.some(t => t.id === 'sovereign')
    case 'scenic': return s.trains.some(t => scenic(service.roads[t.id]) || t.cargo.some(l => l.sights === 3))
    case 'junction': {
      if (s.trains.length < 2) return false
      const previous = new Set<Stop>()
      for (const t of s.trains) {
        const calls = legs(s, t)
        if (calls.some(l => rank === 3 ? previous.size > 0 : previous.has(l.to))) return true
        for (const l of calls) previous.add(l.to)
      }
      return false
    }
    case 'history': return s.trains.some(t => t.veteran)
    case 'export': return s.trains.some(t => legs(s, t).some(l => l.stage === 'lumber' && l.to !== 'joinery'))
    case 'distance': return s.trains.some(t => legs(s, t).some(l =>
      longHaul(l.from, destination(l.to, s.mill!, s.joinery), rank)))
    case 'master': return neighbours(strip, slot).some(i => strip[i]!.id !== 'master' && eligible(s, service, i))
    default: return true
  }
}

// Record only the first actual use per engine and slot.
export function used(book: Ledger, strip: Pin[], engine: EngineId, tick: number, first: Badge, second?: Badge) {
  for (let slot = 0; slot < strip.length; slot++) {
    const { id: badge, rank } = strip[slot]!
    if (badge !== first && badge !== second) continue
    const operations = book.operations ??= []
    if (!operations.some(e => e.slot === slot && e.engine === engine)) operations.push({ tick, slot, badge, rank, engine })
  }
}

export function applyBadges(s: Railway, t: Train, book: Ledger, entry: Delivery, destination: Point) {
  const strip = s.company.badges
  if (!strip.length) return
  let running = 0, shared = false, other = false
  for (const item of book.entries) {
    if (item === entry) break
    if (isDelivery(item) && item.engine !== t.id) {
      other = true
      if (item.to === entry.to) shared = true
    }
    if (item.engine === t.id) running = isDelivery(item) ? 0 : running + item.amount
  }
  const profitable = entry.amount > running
  const from = entry.lot.processedAt ?? entry.lot.origin
  const hits: Trigger[] = []
  let master = -1
  // Resolve each physical condition once, including the right neighbour.
  // Then insert the Master's results in strip order, without replaying cash.
  for (const [slot, pin] of strip.entries()) {
    const { id: badge, rank } = pin
    const def = badges[badge], value = effectOf(pin).value
    const gold = rank === 3, bonus = gold ? def.ranks[2].bonus : 0
    let fires = false, cash = 0
    switch (badge) {
      case 'excursion': fires = entry.kind === 'fare' && entry.to === 'pavilion'
        cash = entry.lot.sights === 3 ? bonus : 0
        break
      case 'joiner': fires = entry.lot.stage === 'millwork' && entry.lot.paid.length === 3
        cash = entry.to === 'quay' ? bonus : 0
        break
      case 'comfort': fires = entry.kind === 'fare'; cash = value + (t.full || t.wagons > 1 ? bonus : 0); break
      case 'contract': fires = entry.kind === 'freight'; cash = value + (gold && longHaul(from, destination) ? bonus : 0); break
      case 'bounty': fires = (gold || t.full) && entry.lot.stage === 'logs'; cash = value; break
      case 'export': fires = entry.lot.stage === 'lumber' && entry.to !== 'joinery'; cash = value + (entry.to === 'quay' ? bonus : 0); break
      case 'full': fires = t.full || gold && t.wagons > 1; break
      case 'scenic': fires = entry.lot.sights === 3; cash = bonus; break
      case 'junction': fires = gold ? other : shared; break
      case 'history': fires = t.veteran || gold && s.trains.some(train => train.veteran); break
      case 'distance': fires = longHaul(from, destination, rank); break
      case 'master': master = slot; continue
    }
    const economic = def.group === 'Economic'
    if (fires && (economic || profitable)) hits.push({ slot, badge, rank,
      cash: cash * entry.lot.count, factor: economic ? 1 : value })
  }
  if (master >= 0) {
    const pin = strip[master]!
    const copies = hits.filter(h => h.factor > 1 && (h.slot === master - 1 || pin.rank === 3 && h.slot === master + 1))
    for (const hit of copies) hits.push({ slot: master, badge: 'master', rank: pin.rank, repeat: hit.badge,
      cash: 0, factor: hit.factor + effectOf(pin).value - 1 })
    if (copies.length) hits.sort((a, b) => a.slot - b.slot)
  }
  if (hits.length > maxTriggers) throw new Error('Badge trigger limit exceeded')
  if (hits.length) {
    entry.hits = hits
    entry.premium = hits.reduce((sum, hit) => sum + hit.cash, 0)
    entry.amount += entry.premium
    for (const hit of hits) entry.factor *= hit.factor
  }
}
