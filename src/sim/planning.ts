import { engineName, freight, industries, industryIds, type IndustryId, resale, stopNames, trackPrice, type EngineId, type Site, type Stop } from '../content/freight.ts'
import { hasHarbor, hasTerrace } from '../content/company.ts'
import { type Outfit, outfitError, outfit } from './company.ts'
import { quantity } from './ledger.ts'
import { type Railway, type Train, followingGap, lumberBuyer, newTrain, nextBlock, orderError, startingRailway } from './day.ts'
import { type Circuit, type Edge, type Edit, type Plan, type Proposal, circuits, propose, quayLinks, startingPlan, section, unfold, unfoldTerrace } from './network.ts'
import { type Road, type Service, chainage, frontLength, inspectCircuit, industryConflict, sidingConflict, survey, tailLength, wrap } from './traffic.ts'

export type Manage = Outfit
  | { kind: 'mill'; site: Site } // C+ journal spelling
  | { kind: 'industry'; industry: IndustryId; site: Site }
  | { kind: 'sellWorks'; industry: IndustryId }
  | { kind: 'sovereign' | 'coach'; buy: boolean }
  | { kind: 'wagon'; buy: boolean }
  | { kind: 'engine'; buy: boolean }
  | { kind: 'order'; engine: EngineId; stops: Stop[] }
  | { kind: 'route'; choice: number }
export type Command = Edit | Manage
// Uncommitted construction is always the first part to be refunded.
type TrackValue = { value: number; committed: number }
type Ownership = { track: Record<string, TrackValue>; wagon: boolean; kestrel: boolean; rebuilt: boolean
  sovereign: boolean; coach: boolean; works: IndustryId[] }
export type Revision = {
  plan: Plan; choice: number; routes: Circuit[]; state: Railway; owned: Ownership
  service?: Service; issue?: string
  // A temporary return to the last call may span several edits while the line is open.
  displaced?: EngineId[]
}
type Result = { ok: true; revision: Revision; affected: string[]; notice?: string } | { ok: false; reason: string }
export type Quote = { price: number; affected: string[]; notice?: string; reason?: string; issue?: string }
const error = (reason: string) => ({ ok: false as const, reason })

// Brook Meadow stops exactly on the normal turnout. When the lead
// buffer is on those points, suggest an ordinary rail cut beyond the
// engine. No cut is committed until the player confirms the proposal.
export function quayApproach(rev: Revision) {
  const train = rev.state.trains[0]!, shore = section(rev.plan, 'shore')
  const normal = quayLinks[0]
  if (!shore || shore.a !== 'bend' || rev.state.mill !== 'meadow' || train.at !== 'mill' ||
      train.distance !== rev.service?.roads.chestnut.stops.mill) return normal
  const index = shore.samples.findIndex(sample => sample.d >= 1700)
  if (index < 0) return normal
  const alternate = { ...normal, from: { edge: shore.id, index } }
  return propose(rev.plan, alternate).ok ? alternate : normal
}

export function beginPlan(seed: number, previous?: Revision, resumed?: Railway): Revision {
  const state = resumed ?? startingRailway(seed)
  const original = previous?.plan ?? startingPlan()
  const east = hasHarbor(state.company.era) ? unfold(original) : original
  const plan = hasTerrace(state.company.era) ? unfoldTerrace(east) : east
  const routes = plan === original ? previous?.routes ?? [] : circuits(plan)
  const previousRoute = previous?.routes[previous.choice]
  const choice = previousRoute ? routes.findIndex(r => r.edges.join() === previousRoute.edges.join()) : 0
  if (choice < 0) throw new Error('The expansion removed an active route')
  const extension = plan !== original && plan.terrace && survey(plan, routes[choice], state.mill, paired(state), state.joinery)
  const track = Object.fromEntries(plan.edges.map(e => {
    const value = previous?.owned.track[e.id]?.value ?? trackPrice(e.length)
    return [e.id, { value, committed: value }]
  }))
  return {
    plan, state, choice, routes,
    service: extension && extension.ok ? extension.service : previous?.service, issue: previous ? undefined : 'Connect the two track ends before dispatch.',
    owned: { track, wagon: state.trains[0]!.wagons > 1, kestrel: paired(state), rebuilt: state.company.rebuilt,
      sovereign: !!express(state), coach: express(state)?.wagons === 2, works: industryIds.filter(id => state[id]) },
  }
}

export const paired = (state: Railway) => state.trains.some(t => t.id === 'kestrel')
export const express = (state: Railway) => state.trains.find(t => t.id === 'sovereign')

// A new express joins a free platform, never a berth occupied by the
// departing van or the nose of an arriving train.
function berthFor(state: Railway, road: Road, train: Train) {
  const other = state.trains[0]!
  return (['alder', 'pine'] as const).find(stop => {
    const position = chainage(road, road.stops[stop])
    return wrap(other.distance - position, road.length) > followingGap(train, other) &&
      wrap(position - other.distance, road.length) > followingGap(other, train)
  })
}

function touches(t: Train, road: Road, id: string) {
  const tail = tailLength(t.id, t.wagons)
  return road.spans.some(span => span.id === id && [-road.length, 0, road.length].some(shift =>
    span.start + shift <= t.distance + frontLength(t.id) && span.end + shift >= t.distance - tail))
}

function priceTrack(rev: Revision, edit: Edit, result: Extract<Proposal, { ok: true }>) {
  const edge = result.edge
  if (edit.kind === 'build') return trackPrice(edge.length)
  const old = rev.owned.track[edge.id]!
  const value = edit.kind === 'remove' ? 0 : trackPrice(edge.length)
  const refund = (v: number) => Math.max(0, v - old.committed) + resale(Math.min(old.committed, v))
  return value >= old.value ? value - old.value : refund(value) - refund(old.value)
}

// Use the same route choice and surveyed roads as commit. A new section
// can change the running line, even though no one occupied its new ID.
export function quoteTrack(rev: Revision, edit: Edit, result: Extract<Proposal, { ok: true }>): Quote {
  const trial = changePlan(rev, edit, result)
  if (!trial.ok) return { price: priceTrack(rev, edit, result), affected: [], reason: trial.reason }
  const { routes, choice, state, plan } = trial.revision
  let issue = trial.revision.issue
  // Also check a newly completed, inactive circuit. A green return
  // should be usable when the player subsequently throws the switch.
  if (!issue && state.mill && edit.kind === 'build' && !routes[choice]?.edges.includes(result.edge.id)) {
    for (const route of routes) {
      if (!route.edges.includes(result.edge.id)) continue
      const inspection = inspectCircuit(plan, route, state.mill, paired(state), state.joinery)
      if (inspection.ok) { issue = undefined; break }
      issue = inspection.reason
    }
  }
  return { price: rev.state.cash - state.cash, affected: trial.affected, notice: trial.notice, issue }
}

export function previewTrack(rev: Revision, edit: Edit) {
  const result = propose(rev.plan, edit)
  if (!result.ok) return result
  const quote = quoteTrack(rev, edit, result)
  if (quote.reason) return { ok: false as const, reason: quote.reason, edge: result.edge }
  return { ...result, ...quote }
}

export function salePrice(rev: Revision, kind: 'wagon' | 'engine' | 'sovereign' | 'coach') {
  const value = { wagon: freight.wagonPrice, engine: freight.enginePrice, sovereign: freight.sovereignPrice, coach: freight.coachPrice }[kind]
  return rev.owned[kind === 'engine' ? 'kestrel' : kind] ? resale(value) : value
}
export function worksPrice(rev: Revision, id: IndustryId) {
  return rev.owned.works.includes(id) ? resale(industries[id].price) : industries[id].price
}
export function plotError(s: Railway, id: IndustryId, site: Site) {
  const p = freight.sites[site]
  for (const other of industryIds) {
    const current = s[other]
    if (other === id || !current) continue
    if (current === site) return 'Another industry occupies that plot.'
    const q = freight.sites[current]
    if (Math.abs(p.x - q.x) < industries[id].halfWidth + industries[other].halfWidth &&
        Math.abs(p.y - q.y) < industries[id].halfDepth + industries[other].halfDepth) {
      return 'The loading yards would overlap. Try Hollow Hill or move the other works.'
    }
  }
}
export function planningError(rev: Revision, cmd: Manage) {
  const s = rev.state, chestnut = s.trains[0]!, kestrel = s.trains.find(t => t.id === 'kestrel'), royal = express(s)
  if (['wagon', 'engine', 'rebuild', 'hire', 'sovereign', 'coach'].includes(cmd.kind) && (!('buy' in cmd) || typeof cmd.buy !== 'boolean')) {
    return 'Choose whether to buy or return the equipment.'
  }
  switch (cmd.kind) {
    case 'mill':
    case 'industry': {
      const id = cmd.kind === 'mill' ? 'mill' : cmd.industry
      if (!industryIds.includes(id) || industries[id].era > s.company.era) return 'These works are not available yet.'
      const works = industries[id]
      if (!works.sites.includes(cmd.site)) return 'Choose a marked plot beside the railway.'
      const conflict = plotError(s, id, cmd.site)
      if (conflict) return conflict
      if (!s[id] && s.cash < works.price) return 'Leave $' + works.price + ' for the ' + works.name + '.'
      return industryConflict(rev.plan, id, cmd.site)
    }
    case 'sellWorks': {
      const id = cmd.industry
      if (!industryIds.includes(id) || !s[id]) return 'Choose a building to sell.'
      const stock = id === 'mill' ? s.logs.length + s.lumber.length : s.golden!.intake.length + s.golden!.millwork.length
      if (stock || s.trains.some(t => t.at === id && ['loading', 'unloading'].includes(t.activity) ||
        (id === 'mill' ? t.cargo[0]?.stage === 'logs' || t.at === 'alder' && t.activity === 'loading' : lumberBuyer(t) === id))) {
        return 'Clear the racks and deliver outstanding consignments before selling.'
      }
      return
    }
    case 'sovereign':
    case 'coach':
      if (!hasTerrace(s.company.era)) return 'Express equipment arrives in 1910.'
      if (cmd.kind === 'coach') {
        if (!royal) return 'Commission The Sovereign first.'
        if (cmd.buy && royal.wagons >= freight.engines.sovereign.maxWagons) return 'Two coaches fill the express platform.'
        if (cmd.buy && s.cash < freight.coachPrice) return 'Not enough cash for another coach.'
        if (!cmd.buy && royal.wagons === 1) return 'Keep one coach on The Sovereign.'
        if (!cmd.buy && quantity(royal.cargo) > freight.seats) return 'Passengers are still using the second coach.'
      } else if (cmd.buy) {
        if (royal) return 'The Sovereign is already in service.'
        if (s.cash < freight.sovereignPrice) return 'Not enough cash to commission The Sovereign.'
        if (rev.issue || !rev.service) return rev.issue ?? 'Connect the railway first.'
      } else {
        if (!royal) return 'The Sovereign has not been commissioned.'
        if (royal.cargo.length || royal.activity === 'boarding') return 'Finish passenger service before selling.'
        if (royal.wagons > 1) return 'Return the extra coach first.'
      }
      return
    case 'wagon':
      if (cmd.buy) {
        if (chestnut.wagons >= freight.engines.chestnut.maxWagons) return 'A longer train would foul the station points.'
        if (s.cash < freight.wagonPrice) return 'Not enough cash for another wagon.'
      } else {
        if (chestnut.wagons === 1) return 'Keep one open wagon on ' + engineName(s, chestnut.id) + '.'
        const inTransfer = Number(chestnut.activity === 'loading')
        if (quantity(chestnut.cargo) + inTransfer > (chestnut.wagons - 1) * freight.wagonCapacity) {
          return 'That wagon still carries freight. Deliver it before selling.'
        }
      }
      return
    case 'engine':
      if (cmd.buy) {
        if (kestrel) return 'Kestrel is already in service.'
        if (s.cash < freight.enginePrice) return 'Not enough cash to commission Kestrel.'
        const inspection = survey(rev.plan, rev.routes[rev.choice], s.mill, true, s.joinery)
        if (!inspection.ok) return inspection.reason
      } else {
        if (!kestrel) return 'Kestrel has not been commissioned.'
        if (kestrel.cargo.length || kestrel.activity === 'loading') return 'Kestrel still has a consignment. Deliver it before selling.'
      }
      return
    case 'order': {
      const t = s.trains.find(t => t.id === cmd.engine)
      if (!t) return 'Choose a commissioned train.'
      if (!Array.isArray(cmd.stops)) return 'Choose a list of stops.'
      if (cmd.stops.includes('joinery') && !s.joinery) return 'Place a joinery first.'
      if (cmd.stops.includes('pavilion') && !rev.routes[rev.choice]?.edges.includes('excursion')) return 'Choose the Grand Pavilion route first.'
      if (cmd.stops.includes('quay') && !rev.routes[rev.choice]?.edges.includes('wharf')) return 'Choose the Copper Quay route first.'
      return orderError(cmd.stops, t)
    }
    case 'route':
      if (!Number.isSafeInteger(cmd.choice) || !rev.routes[cmd.choice]) return 'Choose a connected route.'
      return
    default: return outfitError(s, cmd, rev.owned.rebuilt)
  }
}

function reprice(rev: Revision, plan: Plan, result: Extract<Proposal, { ok: true }>, edit: Edit) {
  const track = { ...rev.owned.track }
  const e = result.edge
  if (edit.kind === 'remove') delete track[e.id]
  else {
    if (edit.kind === 'build') {
      // A junction cuts a section without changing its total refund basis.
      for (const target of [edit.from, edit.to]) {
        if (typeof target !== 'object' || !('edge' in target)) continue
        const old = section(rev.plan, target.edge), left = section(plan, target.edge)
        const right = plan.edges.find(edge => edge.a === left.b && edge.b === old.b && edge.id !== e.id)!
        const total = track[old.id]!
        const value = Math.round(total.value * left.length / old.length)
        const committed = Math.round(total.committed * left.length / old.length)
        track[left.id] = { value, committed }
        track[right.id] = { value: total.value - value, committed: total.committed - committed }
      }
    }
    const value = trackPrice(e.length)
    track[e.id] = { value, committed: Math.min(value, track[e.id]?.committed ?? 0) }
  }
  return track
}

function displace(t: Train, road: Road, state: Railway, stop = t.at) {
  const working = t.at === stop && t.next === stop && t.activity !== 'moving' && t.activity !== 'ready'
  t.at = stop
  t.distance = road.stops[t.at]
  t.remainder = t.speed = 0
  delete t.block
  // A transfer already in progress keeps its crew, age and buyer. Setting
  // back a moving train never counts as arriving at its next booked call.
  if (!working) {
    t.activity = 'ready'
    t.since = state.elapsed
  }
  return engineName(state, t.id) + ' returns to ' + stopNames[t.at] + ' with cargo intact'
}

// Keep both names and both destinations legible on one narrow ticket.
function returnNotice(state: Railway, affected: string[]) {
  if (affected.length < 2) return affected[0]
  if (state.trains.length > 2) return affected.map(n => n.replace(' returns to ', ' to ').replace(' with cargo intact', '')).join(' · ') + ' · Loads retained'
  const first = state.trains[0]!, second = state.trains[1]!
  const a = engineName(state, first.id), b = engineName(state, second.id)
  return first.at === second.at
    ? a + ' & ' + b + ' return to ' + stopNames[first.at] + ' with cargo intact'
    : a + ' to ' + stopNames[first.at] + ' · ' + b + ' to ' + stopNames[second.at] + ' · Both keep cargo'
}

// Compare the actual occupied chords from the front buffer to the last axle.
// A turnout just behind the cab is still occupied by the wagons. Inserting
// a junction on an unchanged alignment retains the same integer samples.
function sameFootprint(t: Train, before: Road, from: number, road: Road) {
  const tail = tailLength(t.id, t.wagons)
  const here = new Map(road.samples.map(p => [p.d, p]))
  for (const sample of before.samples) {
    const offset = wrap(sample.d - from + tail, before.length) - tail
    if (offset > frontLength(t.id)) continue
    const q = here.get(wrap(t.distance + offset, road.length))
    if (!q || q.x !== sample.x || q.y !== sample.y || q.z !== sample.z) return false
  }
  return true
}

function remap(t: Train, before: Road, road: Road, state: Railway, returned: boolean) {
  if (before.key === road.key) return
  const old = t.distance
  const movedMill = t.at === 'mill' && before.site !== road.site || t.at === 'joinery' && before.joinery !== road.joinery
  const lostQuay = (t.at === 'quay' || t.at === 'pavilion') && road.stops[t.at] < 0
  // The last private berth *behind* the train, never the far side of
  // the crossing. Kestrel runs in the opposite direction to Chestnut.
  const origin = old < before.stops.pine ? 'alder' : 'pine'
  const stop = lostQuay || movedMill ? origin : t.at
  if (returned && !movedMill && !lostQuay) {
    t.distance = road.stops[stop]
    return
  }
  const chord = before.samples.findLast(p => p.d <= old)!
  const at = road.samples.find(p => p.x === chord.x && p.y === chord.y && p.z === chord.z)
  if (at) t.distance = wrap(at.d + old - chord.d, road.length)
  if (!at || !sameFootprint(t, before, old, road)) return displace(t, road, state, stop)
  if (lostQuay) t.at = origin
  if (movedMill) {
    // Relocating the works leaves the train on the original rails. It keeps
    // its consignment and reservation, even after a return during repairs.
    t.at = t.distance < road.stops.pine ? 'alder' : 'pine'
    t.block = nextBlock(t)
    if (t.activity !== 'moving') {
      t.activity = 'moving'
      t.since = state.elapsed
    }
  }
}

export function changePlan(rev: Revision, cmd: Command, proposal?: Proposal): Result {
  let { plan, routes, choice } = rev
  const owned = { ...rev.owned }
  const state = structuredClone(rev.state)
  const displaced = new Set(rev.displaced)
  const affected: string[] = []
  let addition: Edge | undefined
  if (cmd.kind === 'remove' || cmd.kind === 'reshape' || cmd.kind === 'build') {
    const result = proposal ?? propose(plan, cmd)
    if (!result.ok) return result
    const price = priceTrack(rev, cmd, result)
    if (price > state.cash && price > 0) return error('Not enough cash to lay this track.')
    if (cmd.kind !== 'remove') for (const id of industryIds) {
      const site = state[id]
      if (!site) continue
      const reason = industryConflict(result.plan, id, site)
      if (reason) return error(reason)
    }
    state.cash -= price
    plan = result.plan
    owned.track = reprice(rev, plan, result, cmd)
    // A loose end cannot close a circuit. Splitting an existing rail
    // still needs new span IDs on both roads, even for a loose end.
    const loose = cmd.kind === 'build' && [cmd.from, cmd.to].some(p => typeof p === 'object' && 'x' in p)
    routes = loose && plan.edges.length === rev.plan.edges.length + 1 ? rev.routes : circuits(plan)
    const previous = rev.routes[choice]
    let last = routes.findIndex(r => r.edges.join() === previous?.edges.join())
    // A split inserts an ID in the old route without moving any rails.
    if (last < 0 && previous && cmd.kind === 'build') {
      last = routes.findIndex(r => r.length === previous.length && r.samples.length === previous.samples.length &&
        r.samples.every((p, i) => p.x === previous.samples[i]!.x && p.y === previous.samples[i]!.y))
    }
    const prefer = routes.findIndex(r => r.edges.includes(result.edge.id))
    choice = last >= 0 && (state.day > 1 || prefer < 0) ? last : Math.max(0, prefer)
    if (cmd.kind === 'build' && choice === last && plan.edges.length === rev.plan.edges.length + 1) addition = result.edge
  } else {
    const reason = planningError(rev, cmd)
    if (reason) return error(reason)
    switch (cmd.kind) {
      case 'mill':
      case 'industry': {
        const id = cmd.kind === 'mill' ? 'mill' : cmd.industry
        if (!state[id]) state.cash -= industries[id].price
        const placing = !state[id]
        state[id] = cmd.site
        if (id === 'joinery' && placing) {
          for (const t of state.trains) {
            if (t.id === 'sovereign' || !t.order.some(stop => stop === 'pine' || stop === 'quay')) continue
            const calls = [...t.order]
            calls.splice(calls.indexOf('mill') + 1, 0, 'joinery')
            // Never divert an unfinished lift or overwrite a promised buyer.
            if (!orderError(calls, t)) t.order = calls
          }
        }
        break
      }
      case 'sellWorks': {
        const id = cmd.industry
        state.cash += worksPrice(rev, id)
        delete state[id]
        owned.works = owned.works.filter(other => other !== id)
        if (id === 'joinery') for (const t of state.trains) {
          if (t.next === id) t.next = t.order[(t.order.indexOf(id) + 1) % t.order.length]!
          t.order = t.order.filter(stop => stop !== id)
        }
        break
      }
      case 'sovereign':
        if (cmd.buy) {
          const train = newTrain('sovereign', state.company.era), road = rev.service!.roads.sovereign
          const berth = berthFor(state, road, train)
          if (!berth) return error('No clear express platform. Wait for the freight train to depart.')
          train.next = train.at = berth
          train.distance = road.stops[berth]
          if (road.stops.pavilion >= 0) train.order.push('pavilion')
          state.trains.push({ ...train, since: state.elapsed })
          state.cash -= freight.sovereignPrice
        } else {
          state.trains = state.trains.filter(t => t.id !== 'sovereign')
          state.cash += salePrice(rev, 'sovereign')
          owned.sovereign = false
        }
        break
      case 'coach':
        express(state)!.wagons += cmd.buy ? 1 : -1
        express(state)!.full = quantity(express(state)!.cargo) === express(state)!.wagons * freight.seats
        state.cash += cmd.buy ? -freight.coachPrice : salePrice(rev, 'coach')
        if (!cmd.buy) owned.coach = false
        break
      case 'wagon':
        state.trains[0]!.wagons += cmd.buy ? 1 : -1
        state.cash += cmd.buy ? -freight.wagonPrice : salePrice(rev, 'wagon')
        if (!cmd.buy) owned.wagon = false
        break
      case 'engine':
        if (cmd.buy) {
          state.cash -= freight.enginePrice
          const train = newTrain('kestrel', state.company.era)
          if (routes[choice]?.edges.includes('wharf')) train.order = ['alder', 'mill', 'quay']
          state.trains.splice(1, 0, { ...train, since: state.elapsed })
        } else {
          state.cash += salePrice(rev, 'engine')
          owned.kestrel = false
          state.trains.splice(1, 1)
        }
        break
      case 'order': {
        const t = state.trains.find(t => t.id === cmd.engine)!
        t.order = [...cmd.stops]
        // Keep an unfinished station transfer or queue when that stop stays in the order.
        const working = t.at === t.next &&
          (t.activity === 'loading' || t.activity === 'unloading' || t.activity === 'supply' || t.activity === 'queued' || t.activity === 'boarding')
        if (working && t.order.includes(t.at)) break
        // A loaded consignment keeps its destination. Otherwise honour the
        // chosen first call, including on the first morning at the depot.
        t.next = t.id === 'sovereign' ? t.cargo[0]?.destination ?? t.order[0]! :
          lumberBuyer(t) ?? (t.cargo.length ? 'mill' : t.order[0]!)
        if (t.activity !== 'moving' && t.at !== t.next && t.activity !== 'traffic') {
          t.activity = 'ready'
          t.since = state.elapsed
        } else if (t.at === t.next && (t.activity === 'ready' || t.activity === 'traffic')) t.activity = 'platform'
        break
      }
      case 'route': choice = cmd.choice; break
      default:
        outfit(state, cmd)
        return { ok: true, revision: { ...rev, state }, affected }
    }
  }
  // A new, inactive branch only needs checking against the relief roads.
  // The unchanged survey already covers the longest supported consist.
  const reuse = (addition || cmd.kind === 'order' || cmd.kind === 'wagon') && rev.service && !rev.issue
  const conflict = reuse && addition && sidingConflict(plan, addition, routes[choice]!, rev.service!.sidings)
  let result = conflict ? error(conflict) : reuse ? { ok: true as const, service: rev.service! }
    : survey(plan, routes[choice], state.mill, paired(state), state.joinery)
  // A new through line can replace Kestrel's old turnout. Prefer the
  // current circuit whenever it is still safe, otherwise use the new
  // line's surveyed passing road and quote any resulting returns.
  if (!result.ok && cmd.kind === 'build' && !rev.issue && rev.service) {
    const added = plan.edges.at(-1)!
    for (const [i, route] of routes.entries()) {
      if (i === choice || !route.edges.includes(added.id)) continue
      const alternate = survey(plan, route, state.mill, paired(state), state.joinery)
      if (alternate.ok) { choice = i; result = alternate; break }
    }
  }
  const service = result.ok ? result.service : rev.service
  // While a repair leaves the line open we still display the last valid
  // roads. Return only trains on the lifted section until we can resurvey.
  if (!result.ok && rev.service && (cmd.kind === 'remove' ||
    (cmd.kind === 'reshape' && section(rev.plan, cmd.id).bend !== section(plan, cmd.id).bend))) {
    for (const t of state.trains) {
      const road = rev.service.roads[t.id]
      if (!displaced.has(t.id) && touches(t, road, cmd.id)) {
        affected.push(displace(t, road, state))
        displaced.add(t.id)
      }
    }
  }
  if (result.ok && rev.service) {
    for (const t of state.trains) {
      if (!rev.state.trains.some(train => train.id === t.id)) continue
      const before = rev.service.roads[t.id], after = result.service.roads[t.id]
      if (t.id === 'sovereign') {
        if (before.stops.pavilion < 0 && after.stops.pavilion >= 0) t.order.push('pavilion')
        if (after.stops.pavilion < 0 && t.order.includes('pavilion')) {
          if (t.cargo.some(lot => lot.destination === 'pavilion')) return error('Passengers hold tickets to Grand Pavilion. Deliver them before switching.')
          t.order = ['alder', 'pine']
          if (t.next === 'pavilion') t.next = 'alder'
        }
      } else if (before.stops.quay !== after.stops.quay) {
        // A through service adds the new buyer just before the town. A
        // loaded train keeps its already-promised destination on the switch.
        const due = lumberBuyer(t)
        if (before.stops.quay < 0 && t.order.includes('pine')) {
          // Kestrel runs in reverse. A second town call after the quay
          // would send the empty train around again before collecting logs.
          if (t.id === 'kestrel' && !due && t.next !== 'pine') t.order[t.order.indexOf('pine')] = 'quay'
          else {
            const index = t.order.indexOf('pine')
            t.order.splice(index, 0, 'quay')
            // Add the new buyer after any outstanding Pine Ridge delivery.
            if (due && due !== lumberBuyer(t)) t.order.splice(index, 2, 'pine', 'quay')
          }
        }
        if (after.stops.quay < 0 && t.order.includes('quay')) {
          t.order = t.order.filter(stop => stop !== 'quay')
          if (!t.order.includes('pine')) t.order.push('pine')
          if (t.next === 'quay') t.next = 'pine'
        }
        if (due && due !== lumberBuyer(t)) return error(engineName(state, t.id) +
          ' has lumber promised to ' + stopNames[due] + '. Deliver it before switching routes.')
      }
      const notice = remap(t, before, after, state, displaced.has(t.id))
      if (notice) affected.push(notice)
    }
  }
  const royal = express(state), lead = state.trains[0]!
  if (royal && service) {
    const length = service.roads.chestnut.length
    const position = chainage(service.roads.sovereign, royal.distance)
    if (wrap(position - lead.distance, length) < followingGap(lead, royal) ||
        wrap(lead.distance - position, length) < followingGap(royal, lead)) {
      return error('Leave room for the express. Dispatch once to clear the platform.')
    }
  }
  const issue = result.ok ? undefined : result.reason
  return { ok: true, revision: { plan, routes, choice, state, owned, service, issue,
    displaced: issue && displaced.size ? [...displaced] : undefined }, affected, notice: returnNotice(state, affected) }
}

export function routeIssue(rev: Revision) {
  if (rev.issue || !rev.service) return rev.issue ?? 'Connect the two track ends before dispatch.'
  for (const t of rev.state.trains) {
    const reason = orderError(t.order, t)
    if (reason) return reason
    if (t.order.includes('pavilion') && rev.service.roads[t.id].stops.pavilion < 0) return 'Choose the Grand Pavilion circuit.'
    if (t.order.includes('joinery') && !rev.state.joinery) return 'Place a joinery for this order.'
    if (t.order.includes('quay') && rev.service.roads[t.id].stops.quay < 0) return 'Choose the Copper Quay route for the wharf call.'
    if (!t.order.includes(t.next)) return 'Choose the next stop for ' + engineName(rev.state, t.id) + '.'
  }
  const stops = rev.state.trains.filter(t => t.id !== 'sovereign').flatMap(t => t.order)
  if (!stops.includes('alder')) return 'Give one train a forest stop at Alderbrook to supply the mill.'
  return undefined
}
