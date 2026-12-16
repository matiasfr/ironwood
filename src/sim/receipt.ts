import { badges, eraAt, lastEra } from '../content/company.ts'
import { targetFor, type Trait } from '../content/companies.ts'
import { eraValue, eventResult, stretch, targetMet } from './company.ts'
import { capacity, lumberBuyer, type Run } from './day.ts'
import { engineName, freight, passengerStops, type EngineId, type Goods, type Site, type Stop } from '../content/freight.ts'
import { blockName } from './traffic.ts'
import { isDelivery, type Delivery, type Settlement, quantity, totals } from './ledger.ts'
import { hz } from './motion.ts'

export const seconds = (ticks: number) => (ticks / hz).toFixed(1) + ' s'
export type Receipt = ReturnType<typeof receipt>
type Load = { id: EngineId; name: string; stage: Goods; count: number; next: Stop }
type Comparison = { units: { lumber: number }; capacity: number; site: Site; forestToMill: number }

export const crateLabel = (count: number) => count + (count === 1 ? ' crate' : ' crates')
export const goodsLabel = (goods: Goods, count: number) => goods === 'logs'
  ? count + (count === 1 ? ' log' : ' logs')
  : goods === 'millwork' ? crateLabel(count) + ' of Fine Millwork'
  : goods === 'passengers' ? count + (count === 1 ? ' passenger' : ' passengers')
  : count + (count === 1 ? ' bundle of lumber' : ' bundles of lumber')

function observation(run: Run, units: ReturnType<typeof totals>['units'], deliveries: Delivery[], previous?: Comparison) {
  const s = run.state, train = s.trains[0]!, stats = run.stats.chestnut
  const lead = engineName(s, train.id)
  const waits = s.trains.flatMap(t => (['bridge', 'tunnel'] as const).map(key =>
    ({ name: engineName(s, t.id), key, ticks: run.stats[t.id][key] }))).sort((a, b) => b.ticks - a.ticks)
  const worst = waits[0]!
  const { lumber, passengers, millwork } = units
  const more = previous && lumber > previous.units.lumber
  if (s.golden) {
    const arrivals = (stop: Stop) => deliveries.reduce((n, d) => n + (d.to === stop ? d.lot.count : 0), 0)
    const notes = []
    if (passengers) {
      const visitors = arrivals('pavilion')
      notes.push('The Sovereign carried ' + goodsLabel('passengers', passengers) +
        (visitors ? ', including ' + visitors + ' to Grand Pavilion.' : ' to their destinations.'))
    }
    const intake = arrivals('joinery')
    if (intake) notes.push('The Joinery paid for ' + goodsLabel('lumber', intake) + '.')
    if (millwork) notes.push('Buyers received ' + goodsLabel('millwork', millwork) + '.')
    if (notes.length) return notes.join(' ')
  }
  const sales = (run.state.company.era ? 'Buyers received ' : 'Pine Ridge received ') + goodsLabel('lumber', lumber)
  const increase = more ? ', up from ' + previous.units.lumber : ''
  if (more && previous.capacity < capacity(train) && stats.fullLoads) {
    return lead + ' hauled ' + capacity(train) + ' bundles per full load, up from ' + previous.capacity +
      '. ' + sales + increase + '.'
  }
  if (more && previous.site !== s.mill && stats.logs && train.order.includes('alder') &&
      train.order[(train.order.indexOf('alder') + 1) % train.order.length] === 'mill') {
    // Some finished lumber may date from yesterday. Compare the measured
    // route and the inbound work, without attributing carryover to the move.
    const saved = previous.forestToMill - run.service.roads.chestnut.stops.mill
    if (saved > 0) return 'Moving the mill shortened ' + lead + '’s run from Alderbrook by ' + (saved / 1000).toFixed(1) +
      ' m. ' + lead + ' brought ' + goodsLabel('logs', stats.logs) + ' to ' + freight.sites[s.mill!].name + '.'
  }
  if (run.fullYard > Math.max(hz * 2, worst.ticks)) {
    const buyer = run.service.roads.chestnut.stops.quay >= 0 && s.quayOrders ? 'Copper Quay' : 'Pine Ridge'
    return 'The sawmill yard stood full for ' + seconds(run.fullYard) + '. Send lumber to ' + buyer + ' to free space for cutting.'
  }
  if (worst.ticks >= hz * 2) {
    return worst.name + ' waited ' + seconds(worst.ticks) + ' for ' + blockName(worst.key, run.service) +
      (s.trains.length > 2 ? '. The line stays reserved until the last wagon clears.' : '. Both trains share this stretch until the last wagon clears.')
  }
  if (!s.trains.some(t => t.order.includes('pine'))) return 'No train called at Pine Ridge. All ' + s.demand + ' orders for lumber are still open.'
  if (stats.fullLoads && stats.leftBehind > 0) {
    const load = capacity(train)
    if (train.wagons > 1 && lumber) {
      return 'Two open wagons carried ' + load + ' bundles per full load. ' + sales + '.'
    }
    return lead + ' left Alderbrook full ' + (stats.fullLoads === 1 ? 'once' : stats.fullLoads === 2 ? 'twice' : stats.fullLoads + ' times') +
      '. The last load held ' + load + ' bundles and left ' + goodsLabel('logs', stats.leftBehind) + ' waiting.'
  }
  const idle = s.trains.toSorted((a, b) => run.stats[b.id].supply - run.stats[a.id].supply)[0]!
  if (run.stats[idle.id].supply) return engineName(s, idle.id) + ' waited ' + seconds(run.stats[idle.id].supply) +
    ' for fresh stock at the loading platform.'
  return lead + ' covered ' + (stats.distance / 1000).toFixed(1) + ' m and delivered ' + goodsLabel('lumber', stats.lumber) +
    '. Pine Ridge still needs ' + s.demand + ' more.'
}

export function receipt(run: Run, previous?: Comparison) {
  if (!run.done) throw new Error('Wait for sunset before printing.')
  const { state, ledger } = run
  const trace: Settlement[] = []
  const summary = totals(ledger.entries, trace)
  const deliveries = ledger.entries.filter(isDelivery)
  const takings = (stage: Delivery['lot']['stage']) =>
    deliveries.reduce((n, e) => n + (e.lot.stage === stage ? e.amount : 0), 0)
  const c = state.company
  const badgeReport = c.badges.map(({ id, rank }, slot) => {
    const activations = deliveries.flatMap(d => d.hits?.filter(hit => hit.slot === slot) ?? [])
    const uses = ledger.operations?.filter(op => op.slot === slot).length ?? 0
    const hit = activations[0]
    const repeats = [...new Set(activations.flatMap(h => h.repeat ? [h.repeat] : []))]
    const missed = id === 'master' && rank === 3 ? 'Neither adjacent Prestige multiplier fired.' : badges[id].miss
    return { id, rank, slot, uses, count: activations.length + uses, cash: activations.reduce((n, h) => n + h.cash, 0),
      factor: hit?.factor ?? 1, repeats, reason: !hit && !uses ? missed : undefined }
  })
  const changeEra = c.day === eraAt(c.era).days && targetMet(state) && !lastEra(c.era)
  return {
    companyId: state.companyId, difficulty: state.difficulty, target: targetFor(state.difficulty, c.era),
    era: c.era, eraDay: c.day, rescue: c.rescue, growth: eraValue(state).toString(), stretch: stretch(state),
    badgeReport, skipCash: ledger.skipCash ?? 0, event: eventResult(c, { units: summary.units, deliveries }),
    ...summary, day: state.day, site: state.mill!, forestToMill: run.service.roads.chestnut.stops.mill,
    observation: observation(run, summary.units, deliveries, previous),
    capacity: capacity(state.trains[0]!), openingCash: run.openingCash, closingCash: state.cash,
    openingValue: run.openingValue, closingValue: state.valuation,
    freight: { logs: takings('logs'), lumber: takings('lumber'), millwork: takings('millwork') },
    fares: takings('passengers'),
    engines: state.trains.map(t => ({
      id: t.id, name: engineName(state, t.id), ...run.stats[t.id],
      earned: t.history.traits.filter(id => t.history.earnedOn[id] === state.day)
        .concat(changeEra && !t.veteran && t.history.daysWorked ? ['veteran' as Trait] : []),
      running: ledger.entries.reduce((n, e) => n + (e.kind === 'running' && e.engine === t.id ? e.amount : 0), 0),
      net: summary.earned[t.id],
    })).sort((a, b) => b.net - a.net),
    deliveries, entries: ledger.entries, trace,
    aboard: state.trains.flatMap<Load>(t => {
      if (!t.cargo.length) return []
      const train = { id: t.id, name: engineName(state, t.id), stage: t.cargo[0]!.stage }
      if (t.id === 'sovereign') return passengerStops.flatMap(next => {
        const count = quantity(t.cargo.filter(l => l.destination === next))
        return count ? [{ ...train, count, next }] : []
      })
      return [{ ...train, count: quantity(t.cargo), next: lumberBuyer(t) ?? 'mill' as const }]
    }),
    unallocated: summary.running - trace.reduce((sum, line) => sum + line.running, 0),
  }
}
