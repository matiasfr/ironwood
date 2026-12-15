import { sightLines, type Sight } from './badges.ts'
import { type EngineId, type Site, type Stop, freight } from '../content/freight.ts'
import { type Path, type Point, pathFrom, dist2 } from './geometry.ts'
import { type Circuit, type Plan, type Edge, anchor, section, startingPlan } from './network.ts'
import { centreOffset } from './motion.ts'
import { fingerprint } from './seed.ts'

export type Request = { id: string; since: number; resources: readonly string[] }
export type Claim = { id: string; resources: readonly string[]; clearAt: number }

// An admitted movement never requests a second block until its tail is in
// private track. Protect even the free parts of older, blocked requests.
// A finite trip therefore cannot be overtaken by a stream of shorter ones.
export function grants(requests: Request[], claims: Claim[]) {
  const busy = new Set(claims.flatMap(c => c.resources))
  const admitted: string[] = []
  for (const req of requests.toSorted((a, b) => a.since - b.since || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (!req.resources.some(id => busy.has(id))) admitted.push(req.id)
    for (const resource of req.resources) busy.add(resource)
  }
  return admitted
}

export function tailClear(claim: Claim, frontDistance: number, rearExtent: number) {
  return frontDistance - rearExtent >= claim.clearAt
}
export function tailLength(id: EngineId, wagons: number) {
  return centreOffset(wagons + Number(freight.engines[id].guard)) + 940
}

export type Block = 'bridge' | 'tunnel'
export const blockNames = { bridge: 'Brook bridge', tunnel: 'Hollow Hill tunnel' }
export type Road = Path & {
  id: EngineId
  site: Site
  stops: Record<Stop, number>
  sights: Sight[]
  // Each interval starts and ends in its own full-length station road.
  blocks: Record<Block, { start: number; end: number; clearAt: number; resources: string[] }>
  spans: { id: string; start: number; end: number }[]
  key: string
}
export type Service = { roads: Record<EngineId, Road>; sidings: Edge[] }
export type Survey = { ok: true; service: Service } | { ok: false; reason: string }

export const wrap = (d: number, length: number) => (d % length + length) % length

// Fixed station roads are supplied with Kestrel. Both merge beyond a
// complete consist. The middle section (including the mill) is single track.
type XY = readonly [number, number]
function curve(a: XY, b: XY, c: XY, d: XY) {
  return Array.from({ length: 97 }, (_, i) => {
    const t = i / 96, s = 1 - t
    const axis = (k: 0 | 1) => Math.round(a[k] * s ** 3 + 3 * b[k] * t * s * s + 3 * c[k] * t * t * s + d[k] * t ** 3)
    return { x: axis(0), y: axis(1) }
  })
}
const siding = (id: string, name: string, a: string, b: string, samples: Point[]): Edge =>
  ({ id, name, a, b, bend: 0, fixed: true, ...pathFrom(samples) })
const south = siding('southroad', 'Alderbrook relief road', 'grove', 'west',
  freight.relief.south.curves.flatMap(points => curve(...points)))
const north = siding('northroad', 'Pine Ridge relief road', 'head', 'cut',
  freight.relief.north.curves.flatMap(points => curve(...points)))
const berth = ([x, y]: XY) => ({ x, y })
const sidingEdges = [south, north]
const permanent = ['departure', 'trestle', 'platform', 'tunnel', 'walk', 'approach', 'depot']
const approaches = startingPlan().edges.filter(e => e.id === 'upper' || e.id === 'ridge')

// Match the two approaches by their actual rails. A rebuilt section can have
// a new ID, a reversed drawing direction, or be split at a turnout.
function follows(route: Path, reference: Edge) {
  const start = reference.samples[0]!
  const i = route.samples.findIndex(p => p.x === start.x && p.y === start.y)
  return i >= 0 && reference.samples.every((p, n) => {
    const q = route.samples[i + n]
    return q && q.x === p.x && q.y === p.y && q.z === p.z
  })
}

export function millConflict(plan: Plan, site: Site) {
  const { x, y, name } = freight.sites[site]
  if (plan.edges.some(edge => edge.samples.some(p =>
    Math.abs(p.x - x) < 3520 && Math.abs(p.y - y) < 1720))) {
    return 'Rails cross ' + name + '. Move the mill or adjust the track.'
  }
}

function routeRoad(plan: Plan, route: Circuit, site: Site, reverse: boolean): Road {
  const id = reverse ? 'kestrel' : 'chestnut'
  const spans: Road['spans'] = []
  let cursor = 'alder'
  const sections = route.edges.map(key => {
    const e = section(plan, key)
    const forward = e.a === cursor
    cursor = forward ? e.b : e.a
    return { ...e, samples: forward ? e.samples : e.samples.toReversed() }
  })
  // Start a reverse circuit at the same physical point on every revision.
  // Rotate the samples, never refit the player's curves.
  const slice = (from: string, to: string) => sections.slice(route.edges.indexOf(from), route.edges.indexOf(to) + 1)
  const quay = route.edges.includes('wharf')
  // Kestrel runs through its own passing road over the original Brook bridge.
  // The same reservation covers both eastern routes until the trains berth.
  const across = reverse && quay
    ? [...slice('departure', 'wharf').slice(1, -1), section(plan, 'shore'), section(plan, 'trestle')]
    : slice('departure', 'trestle').slice(1)
  const edges = reverse ? [south, ...across, north,
    ...slice('tunnel', 'walk')].reverse() : sections
  let length = 0
  const points = edges.flatMap(e => {
    spans.push({ id: e.id, start: length, end: length + e.length })
    length += e.length
    return reverse ? e.samples.toReversed() : e.samples
  })
  const nearest = (p: Point) => points.reduce((a, b) => dist2(p, a) < dist2(p, b) ? a : b)
  const start = reverse ? nearest(berth(freight.relief.south.berth)) : nearest({ x: -5310, y: -5250 })
  const index = points.indexOf(start)
  const shift = index === 0 ? 0 : pathFrom(points.slice(0, index + 1)).length
  const path = pathFrom([...points.slice(index), ...points.slice(0, index + 1)])
  const at = (p: Point) => path.samples.find(s => s.x === p.x && s.y === p.y)!.d
  const pine = reverse ? at(nearest(berth(freight.relief.north.berth))) : at(anchor(plan, 'pine')) + 1120
  const apron = at(anchor(plan, freight.sites[site].anchor))
  // On the westbound approach the loading apron starts at the tunnel
  // mouth. Pull both open wagons clear of the portal, even on days when
  // the shorter train is in service. Kestrel approaches from outdoors.
  const mill = site === 'hollow' && !reverse
    ? apron + centreOffset(freight.engines.chestnut.maxWagons) + 1100 : apron
  const block = (key: Block, from: number, to: number, exit: string) => ({
    start: from, end: to, clearAt: at(anchor(plan, exit)),
    resources: [key, ...(mill > from && mill < to ? ['mill'] : [])],
  })
  for (const e of spans) {
    const size = e.end - e.start
    e.start = wrap(e.start - shift, length)
    e.end = e.start + size
  }
  const blocks = reverse
    ? { tunnel: block('tunnel', 0, pine, 'cut'), bridge: block('bridge', pine, length, 'west') }
    : { bridge: block('bridge', 0, pine, quay ? 'bend' : 'head'), tunnel: block('tunnel', pine, length, 'grove') }
  const stops = { alder: 0, mill, pine, quay: quay && !reverse ? at(anchor(plan, 'quay')) : -1 }
  return { ...path, id, site, stops, blocks, spans, sights: sightLines(path), key: fingerprint([path.samples, spans, stops]) }
}

export function survey(plan: Plan, route: Circuit | undefined, site: Site | undefined, paired: boolean): Survey {
  if (!route) return { ok: false, reason: 'Join the open ends in a continuous circuit before dispatch.' }
  if (!site) return { ok: false, reason: 'Place a sawmill beside the line before dispatch.' }
  const issue = millConflict(plan, site)
  if (issue) return { ok: false, reason: issue }
  const ids = route.edges
  const quay = ids.includes('wharf')
  const required = quay ? ['departure', 'wharf', 'viaduct', ...permanent.slice(2)] : permanent
  if (!required.every((id, i) => ids.indexOf(id) > (i ? ids.indexOf(required[i - 1]!) : -1))) {
    return { ok: false, reason: 'Choose a through route over Brook bridge and through Hollow Hill.' }
  }
  const siteAt = anchor(plan, freight.sites[site].anchor)
  if (!route.samples.some(p => p.x === siteAt.x && p.y === siteAt.y)) {
    return { ok: false, reason: 'This route bypasses the mill. Choose another line or move the mill.' }
  }
  if (paired) {
    const bypass = section(plan, 'shore')
    if (quay && (!bypass || bypass.a !== 'bend' || bypass.b !== 'foot')) {
      return { ok: false, reason: 'Kestrel needs Lakeside bend to pass the quay train at Brook bridge.' }
    }
    if (!approaches.every(edge => (quay && edge.id === 'upper') || follows(route, edge))) {
      return { ok: false, reason: 'Kestrel needs the original East curve and Ridge straight for safe passing at Pine Ridge.' }
    }
    for (const edge of plan.edges) {
      // Include every nonessential branch in the clearance check, even if
      // the player has selected the other line.
      // The original east curve remains alongside the private road even
      // when Chestnut takes the viaduct. Its shared throat is surveyed.
      if (quay && approaches.some(e => e.id === 'upper' && follows(edge, e))) continue
      if (ids.includes(edge.id) && (['departure', 'platform', 'approach', 'depot'].includes(edge.id) ||
        ids.indexOf(edge.id) > ids.indexOf(quay ? 'viaduct' : 'trestle') && ids.indexOf(edge.id) < ids.indexOf('tunnel'))) continue
      for (const road of sidingEdges) {
        const joins = [road.a, road.b].filter(key => edge.a === key || edge.b === key)
        if (edge.samples.some(p => !joins.some(key => dist2(p, anchor(plan, key)) < 1600 ** 2) &&
          road.samples.some(q => dist2(p, q) < 1200 ** 2))) {
          return { ok: false, reason: edge.name + ' crosses the ' + road.name + '. Leave space for Kestrel.' }
        }
      }
    }
  }
  const chestnut = routeRoad(plan, route, site, false)
  const kestrel = paired ? routeRoad(plan, route, site, true) : chestnut
  for (const road of [chestnut, kestrel]) {
    for (const block of Object.values(road.blocks)) {
      if (block.end - block.clearAt < tailLength(road.id, freight.engines[road.id].maxWagons)) {
        return { ok: false, reason: 'The train cannot clear the points. Restore the station approaches.' }
      }
    }
  }
  return { ok: true, service: { roads: { chestnut, kestrel }, sidings: paired ? sidingEdges : [] } }
}
