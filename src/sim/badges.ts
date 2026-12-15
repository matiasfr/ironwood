import { badges, company, type Badge } from '../content/company.ts'
import { destination, millPoint, stationPoint, type Delivery, type Ledger } from './ledger.ts'
import type { Railway, Train } from './day.ts'
import type { Road, Service } from './traffic.ts'
import { dist2, mmLength, type Path, type Point } from './geometry.ts'
import type { EngineId } from '../content/freight.ts'

export const slots = 3
export type Trigger = { slot: number; badge: Badge; repeat?: Badge; cash: number; factor: number }
export type Operation = { slot: number; badge: Badge; tick: number; engine: EngineId }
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

// Each slot has at most one dependency. Reject cycles and chains before
// scoring. A copy is a single replay of the earlier result, never recursion.
export function checkCopies(links: readonly (number | null)[]) {
  if (links.length > slots) throw new Error('Too many badge slots')
  for (let i = 0; i < links.length; i++) {
    const seen = new Set<number>([i])
    let link = links[i]
    while (link !== null) {
      if (link === undefined || !Number.isInteger(link) || link < 0 || link >= links.length) throw new Error('Unknown badge slot')
      if (seen.has(link)) throw new Error('Cyclic badge copy')
      seen.add(link)
      link = links[link]
    }
    if (seen.size > 2) throw new Error('Only one repeat is allowed')
  }
}
export function validateStrip(strip: readonly Badge[]) {
  if (new Set(strip).size !== strip.length || strip.some(id => !Object.hasOwn(badges, id))) throw new Error('Invalid badge strip')
  checkCopies(strip.map((id, i) => id === 'master' && i ? i - 1 : null))
}

const longHaul = (a: Point, b: Point) => mmLength(a, b) >= 13000

export function eligible(s: Railway, service: Service | undefined, slot: number): boolean {
  const strip = s.company.badges
  const id = strip[slot]
  if (!id || !s.mill || !service) return false
  switch (id) {
    case 'scenic': return s.trains.some(t => scenic(service.roads[t.id]) || t.cargo.some(l => l.sights === 3))
    case 'junction':
      // Calling at the same works is insufficient. A dedicated log train
      // and a dedicated board train deliver to different receiving yards.
      return s.trains.length > 1 && (s.trains.every(t => t.order.includes('alder') || t.cargo[0]?.stage === 'logs') ||
        s.trains.every(t => t.order.includes('pine')))
    case 'history': return s.trains.some(t => t.veteran)
    case 'export': return s.trains.some(t => t.order.includes('pine') || t.order.includes('quay'))
    case 'distance': {
      const yard = millPoint(s.mill)
      return s.trains.some(t => t.order.some(call =>
        call === 'alder' ? longHaul(stationPoint('alder'), yard) : call !== 'mill' && longHaul(yard, destination(call, s.mill!))))
    }
    case 'master': {
      const left = strip[slot - 1]
      return !!left && badges[left].group === 'Prestige' && left !== 'master' && eligible(s, service, slot - 1)
    }
    default: return true
  }
}

// Operational effects are already in the physics. Record the first real
// use per engine in the same book as settlements, independently of revenue.
export function used(book: Ledger, strip: Badge[], engine: EngineId, tick: number, ...effects: Badge[]) {
  if (!strip.length) return
  const operations = book.operations ??= []
  for (const [slot, badge] of strip.entries()) {
    if (effects.includes(badge) && !operations.some(e => e.slot === slot && e.engine === engine)) {
      operations.push({ tick, slot, badge, engine })
    }
  }
}

export function applyBadges(s: Railway, t: Train, book: Ledger, entry: Delivery, destination: { x: number; y: number }) {
  const strip = s.company.badges
  if (!strip.length) return
  let running = 0, shared = false
  for (const item of book.entries) {
    if (item === entry) break
    if (item.kind === 'freight' && item.to === entry.to && item.engine !== t.id) shared = true
    if (item.engine === t.id) running = item.kind === 'freight' ? 0 : running + item.amount
  }
  const profitable = entry.amount > running
  const from = entry.lot.processedAt ?? entry.lot.origin
  const hits: Trigger[] = []
  for (const [slot, badge] of strip.entries()) {
    const def = badges[badge]
    let fires = false
    switch (badge) {
      case 'contract': fires = true; break
      case 'bounty': fires = t.full && entry.lot.stage === 'logs'; break
      case 'export': fires = entry.lot.stage === 'lumber'; break
      case 'full': fires = t.full; break
      case 'scenic': fires = entry.lot.sights === 3; break
      case 'junction': fires = shared; break
      case 'history': fires = t.veteran; break
      case 'distance': fires = longHaul(from, destination); break
      case 'master': {
        const left = hits.at(-1)
        if (left && left.slot === slot - 1 && left.factor > 1 && !left.repeat) {
          hits.push({ slot, badge, repeat: left.badge, cash: 0, factor: left.factor })
        }
        continue
      }
    }
    if (!fires) continue
    const economic = def.group === 'Economic'
    if (economic || profitable) hits.push({ slot, badge,
      cash: economic ? def.value * entry.lot.count : 0, factor: economic ? 1 : def.value })
  }
  if (hits.length > slots) throw new Error('Badge trigger limit exceeded')
  if (hits.length) {
    entry.hits = hits
    entry.premium = hits.reduce((sum, hit) => sum + hit.cash, 0)
    entry.amount += entry.premium
    for (const hit of hits) entry.factor *= hit.factor
  }
}
