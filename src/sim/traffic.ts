import { harbor, obstruction } from '../content/table.ts'
import { sightLines, type Sight } from './badges.ts'
import { type EngineId, type Site, type Stop, type IndustryId, industries, freight } from '../content/freight.ts'
import { type Path, type Point, pathFrom, dist2, unit, sub, nearSamples, tooTight } from './geometry.ts'
import { type Circuit, type Plan, type Edge, anchor, section } from './network.ts'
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
export function blockName(key: Block, service?: Service) {
  if (key === 'tunnel') return 'Hollow Hill tunnel'
  return service && service.roads.chestnut.stops.quay >= 0 ? 'East viaduct' : 'Brook bridge'
}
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
// On the harbor route the relief road must meet the player's actual
// return curve, far enough from Pine Ridge for the longest guard's van.
// Its diamond over the inactive Brook approach is inside the same block.
function quayRelief(plan: Plan, route: Circuit, y = 3490) {
  const start = route.via - section(plan, 'platform').length - 9000
  const i = route.samples.findIndex(p => p.d >= start)
  const at = route.samples[i]!, dir = unit(sub(route.samples[i + 2]!, route.samples[i - 2]!), 2000)
  const [, middle, end] = freight.relief.north.curves
  const lead = curve([at.x, at.y], [at.x + dir.x, at.y + dir.y], [13800, y], [11600, y])
  const clear = curve([11600, y], [10200, y], [8000, 3490], middle![0])
  return siding('harborroad', 'Pine Ridge harbor relief', 'return', 'cut',
    [...lead, ...clear, ...curve(...middle!), ...curve(...end!)])
}

// A return that joins partway round the East curve can come in below
// the usual straight. Keep the same fork and private platform. Try a
// lower lead only where it clears both the river and the running line.
function alternateRelief(plan: Plan, route: Circuit) {
  for (const y of [2990, 2490, 1990, 1590]) {
    const side = quayRelief(plan, route, y)
    const s = side.samples
    if (s.slice(0, 193).some((p, i) => obstruction(p.x, p.y, true) ||
      (i >= 10 && tooTight(s[i - 10]!, p, s[i + 10]!)))) continue
    if (clearApproaches(route, side)) return side
  }
}

// Check the actual separation of the station roads, not the identity of
// two factory curves. The shared switch throats are under reservation.
function clearApproaches(route: Circuit, relief: Edge) {
  const first = relief.samples[0]!, last = relief.samples.at(-1)!
  const start = route.samples.find(p => p.x === first.x && p.y === first.y)!.d
  const end = route.samples.find(p => p.x === last.x && p.y === last.y)!.d
  const throat = relief === north ? 4000 : 5500
  for (const p of route.samples) {
    if (p.d < start + throat || p.d > end - 3600) continue
    if (nearSamples(relief, p).some(q => dist2(p, q) < 1200 ** 2)) return false
  }
  return true
}

export function onPlot(p: Point, site: Site, id: IndustryId = 'mill') {
  const { x, y } = freight.sites[site]
  return Math.abs(p.x - x) < industries[id].halfWidth && Math.abs(p.y - y) < industries[id].halfDepth
}

export const millConflict = (plan: Plan, site: Site) => industryConflict(plan, 'mill', site)
export function industryConflict(plan: Plan, id: IndustryId, site: Site) {
  if (plan.edges.some(edge => edge.samples.some(p => onPlot(p, site, id)))) {
    return 'Rails cross ' + freight.sites[site].name + '. Move the ' + industries[id].name + ' or adjust the track.'
  }
}

export function sidingConflict(plan: Plan, edge: Edge, route: Circuit, sidings: Edge[]) {
  const ids = route.edges, quay = ids.includes('wharf')
  // Main and relief approaches are checked together by clearApproaches.
  if (ids.includes(edge.id) && (['departure', 'platform', 'approach', 'depot'].includes(edge.id) ||
    ids.indexOf(edge.id) > ids.indexOf(quay ? 'wharf' : 'trestle') && ids.indexOf(edge.id) < ids.indexOf('tunnel'))) return
  for (const road of sidings) {
    if (quay && road.id === 'harborroad' && !ids.includes(edge.id)) continue
    const joins = [road.a, road.b].filter(key => edge.a === key || edge.b === key).map(id => anchor(plan, id))
    if (edge.samples.some(p => !joins.some(q => dist2(p, q) < 1600 ** 2) &&
      nearSamples(road, p).some(q => dist2(p, q) < 1200 ** 2))) {
      return edge.name + ' crosses the ' + road.name + '. Leave space for Kestrel.'
    }
  }
}

function routeRoad(plan: Plan, route: Circuit, site: Site, reverse: boolean, relief: Edge): Road {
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
  const across = slice('departure', quay ? 'platform' : 'trestle').slice(1)
  if (quay && reverse) {
    // Keep exact shared samples up to the relief turnout, even after an
    // approach is split, reshaped or drawn in the opposite direction.
    const fork = relief.samples[0]!
    while (across.length) {
      const edge = across.pop()!
      const i = edge.samples.findIndex(p => p.x === fork.x && p.y === fork.y)
      if (i < 0) continue
      if (i) across.push({ ...edge, ...pathFrom(edge.samples.slice(0, i + 1)) })
      break
    }
  }
  const edges = reverse ? [south, ...across, relief, ...slice('tunnel', 'walk')].reverse() : sections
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
  const block = (key: Block, from: number, to: number, exit: string | Point) => ({
    start: from, end: to, clearAt: at(typeof exit === 'string' ? anchor(plan, exit) : exit),
    resources: [key, ...(mill > from && mill < to ? ['mill'] : [])],
  })
  for (const e of spans) {
    const size = e.end - e.start
    e.start = wrap(e.start - shift, length)
    e.end = e.start + size
  }
  const blocks = reverse
    ? { tunnel: block('tunnel', 0, pine, 'cut'), bridge: block('bridge', pine, length, 'west') }
    : { bridge: block('bridge', 0, pine, quay ? relief.samples[0]! : 'head'), tunnel: block('tunnel', pine, length, 'grove') }
  const stops = { alder: 0, mill, pine, quay: quay ? at(nearest(harbor)) : -1 }
  return { ...path, id, site, stops, blocks, spans, sights: sightLines(path), key: fingerprint([path.samples, spans, stops]) }
}

type Inspection = { ok: true; relief: Edge; sidings: Edge[] } | { ok: false; reason: string }
export function inspectCircuit(plan: Plan, route: Circuit, site: Site, paired: boolean): Inspection {
  const ids = route.edges
  const quay = ids.includes('wharf')
  const required = quay ? ['departure', 'wharf', ...permanent.slice(2)] : permanent
  if (!required.every((id, i) => ids.indexOf(id) > (i ? ids.indexOf(required[i - 1]!) : -1))) {
    return { ok: false, reason: quay ? 'Choose a through route past Copper Quay and through Hollow Hill.' :
      'Choose a through route over Brook bridge and through Hollow Hill.' }
  }
  const siteAt = anchor(plan, freight.sites[site].anchor)
  if (!route.samples.some(p => p.x === siteAt.x && p.y === siteAt.y)) {
    return { ok: false, reason: 'This route bypasses the mill. Choose another line or move the mill.' }
  }
  let relief = quay ? quayRelief(plan, route) : north
  if (paired && !clearApproaches(route, relief)) {
    const alternate = quay && alternateRelief(plan, route)
    if (!alternate) return { ok: false, reason: 'Leave space at the East curve and Ridge straight for Kestrel to pass.' }
    relief = alternate
  }
  const sidings = quay ? [south, relief] : sidingEdges
  if (paired) {
    for (const edge of plan.edges) {
      const reason = sidingConflict(plan, edge, route, sidings)
      if (reason) return { ok: false, reason }
    }
  }
  return { ok: true, relief, sidings }
}

export function survey(plan: Plan, route: Circuit | undefined, site: Site | undefined, paired: boolean): Survey {
  if (!route) return { ok: false, reason: 'Join the open ends in a continuous circuit before dispatch.' }
  if (!site) return { ok: false, reason: 'Place a sawmill beside the line before dispatch.' }
  const issue = millConflict(plan, site)
  if (issue) return { ok: false, reason: issue }
  const inspection = inspectCircuit(plan, route, site, paired)
  if (!inspection.ok) return inspection
  const { relief, sidings } = inspection
  const chestnut = routeRoad(plan, route, site, false, relief)
  const kestrel = paired ? routeRoad(plan, route, site, true, relief) : chestnut
  for (const road of [chestnut, kestrel]) {
    for (const block of Object.values(road.blocks)) {
      if (block.end - block.clearAt < tailLength(road.id, freight.engines[road.id].maxWagons)) {
        return { ok: false, reason: 'The train cannot clear the points. Restore the station approaches.' }
      }
    }
  }
  return { ok: true, service: { roads: { chestnut, kestrel }, sidings: paired ? sidings : [] } }
}
