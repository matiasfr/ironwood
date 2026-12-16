import { companies, traits, type Trait } from '../content/companies.ts'
import type { Era } from '../content/company.ts'
import type { Railway, Run, Train } from './day.ts'
import { totals, type Delivery, type Settlement } from './ledger.ts'

export type History = {
  distanceMeters: number; deliveries: number; logsHauled: number; lumberHauled: number; quayExports: number
  passengers?: number; millworkHauled?: number
  bestDeliveryValuation: string; eraCommissioned: Era; daysWorked: number; traits: Trait[]
  earnedOn: Partial<Record<Trait, number>>
}

export function commissioning(era: Era): History {
  return { distanceMeters: 0, deliveries: 0, logsHauled: 0, lumberHauled: 0, quayExports: 0,
    bestDeliveryValuation: '0', eraCommissioned: era, daysWorked: 0, traits: [], earnedOn: {} }
}

function award(book: History, trait: Trait, day: number) {
  if (book.traits.includes(trait)) return
  book.traits.push(trait)
  book.earnedOn[trait] = day
}

// Only the running copy receives these entries. Until acceptance the watch
// can still discard the entire day's service, including any new distinction.
export function closeService(run: Run) {
  const trace: Settlement[] = []
  totals(run.ledger.entries, trace)
  for (const t of run.state.trains) {
    const book = t.history, stats = run.stats[t.id], day = run.state.day
    if (stats.loaded || stats.distance || stats.logs || stats.lumber) book.daysWorked++
    book.distanceMeters = Math.floor(t.travelled / 1000)
    book.logsHauled += stats.logs
    book.lumberHauled += stats.lumber
    if (stats.millwork) book.millworkHauled = (book.millworkHauled ?? 0) + stats.millwork
    if (stats.passengers) book.passengers = (book.passengers ?? 0) + stats.passengers
    if ((book.passengers ?? 0) >= traits.conductor.threshold) award(book, 'conductor', day)
    for (const { delivery, valuation } of trace) {
      if (delivery.engine !== t.id) continue
      if (delivery.to === 'quay') book.quayExports += delivery.lot.count
      if (!book.deliveries || BigInt(valuation) > BigInt(book.bestDeliveryValuation)) book.bestDeliveryValuation = valuation
      book.deliveries++
    }
    if (book.deliveries >= traits.workhorse.threshold) award(book, 'workhorse', day)
    if (book.distanceMeters >= traits.distance.threshold) award(book, 'distance', day)
    if (book.quayExports >= traits.wharf.threshold) award(book, 'wharf', day)
  }
}

export function markVeterans(state: Railway) {
  for (const t of state.trains) {
    if (t.history.daysWorked >= traits.veteran.threshold) award(t.history, 'veteran', state.day - 1)
    t.veteran = t.history.traits.includes('veteran')
  }
}

// Like economic badges, these are itemized cash premiums. None enter
// the margin multiplied for Prestige, even in a combined award.
export function applyPremiums(state: Railway, t: Train, entry: Delivery) {
  const { companyId } = state
  const qualifies = companyId === 'blackstone' ? entry.kind === 'freight' && t.full && t.wagons > 1 :
    companyId === 'crown' && (t.veteran || entry.lot.sights === 3)
  const charter = qualifies ? companies[companyId].premium * entry.lot.count : 0
  const wharf = entry.to === 'quay' && state.trains.length > 1 && t.history.traits.includes('wharf')
    ? traits.wharf.amount * entry.lot.count : 0
  if (charter) entry.charter = charter
  if (wharf) entry.wharf = wharf
  if (charter || wharf) {
    entry.premium = (entry.premium ?? 0) + charter + wharf
    entry.amount += charter + wharf
  }
}
