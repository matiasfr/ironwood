import { availableBadge, goldenBadges, hasTerrace, badgeIds, badges, company, eraAt, events, hireIds, hires, rankOf, slotCount, type Pin, type Badge, type Era, type EventId, type Hire } from '../content/company.ts'
import { targetFor, traits } from '../content/companies.ts'
import { freight } from '../content/freight.ts'
import { next, stream } from './seed.ts'
import type { Railway, Train } from './day.ts'
import type { Delivery } from './ledger.ts'

export type Company = {
  era: Era; day: number; event?: EventId; rescue: boolean; base: string
  badges: Pin[]; draft: Badge[]; picks: number; skipCash: number
  offers: Hire[]; hire?: Hire; rebuilt: boolean
  draftRng: number; shopRng: number; stretch: number; surrendered?: Badge; earlierSurrenders?: Badge[]
}

export function openCompany(seed: number): Company {
  const c: Company = {
    era: 0, day: 1, rescue: false, base: '0', badges: [], draft: [], picks: 0, skipCash: 0, offers: [], rebuilt: false,
    draftRng: stream(seed, 'draft'), shopRng: stream(seed, 'catalogue'), stretch: 0,
  }
  rotate(c)
  return c
}

export const eraValue = (s: Railway) => BigInt(s.valuation) - BigInt(s.company.base)
export const targetMet = (s: Railway) => s.difficulty === 'sandbox' || eraValue(s) >= targetFor(s.difficulty, s.company.era)
export function stretch(s: Railway) {
  const target = BigInt(targetFor(s.difficulty, s.company.era)), growth = eraValue(s)
  return growth * 2n >= 5n * target ? 2 : growth * 2n >= 3n * target ? 1 : 0
}

export function eventResult(c: Company, receipt: { units: { logs: number; lumber: number; millwork: number }; deliveries: Delivery[] }) {
  if (!c.event || c.day !== eraAt(c.era).days || c.rescue) return
  const event = events[c.event]
  const count = event.measure === 'quay' || event.measure === 'pavilion' ? receipt.deliveries.reduce((n, d) => n + (d.to === event.measure ? d.lot.count : 0), 0)
    : receipt.units[event.measure]
  return { id: c.event, count, reward: count >= event.goal ? event.reward : 0 }
}

export function rotate(c: Company) {
  const pool = hireIds.filter(id => id !== 'patent')
  const count = 2 + Number(c.stretch >= 1)
  const previous = c.offers
  const offers: Hire[] = []
  for (let i = 0; i < count; ++i) {
    c.shopRng = next(c.shopRng)
    // At least one genuinely new offer even on a paid reroll.
    const choices = i ? pool : pool.filter(id => !previous.includes(id))
    const index = pool.indexOf(choices[c.shopRng % choices.length]!)
    offers.push(pool.splice(index, 1)[0]!)
  }
  if (c.stretch >= 2) offers.push('patent')
  c.offers = offers
}

// Keep the three draws independent of catalogue rerolls. A relevant badge,
// an unrestricted pull and a rarer invitation to build something different.
export function draw(s: Railway) {
  const c = s.company
  const pool = badgeIds.filter(id => availableBadge(id, c.era) && id !== c.surrendered && !c.earlierSurrenders?.includes(id) && !rankOf(c.badges, id))
  const take = (choices: Badge[]) => {
    c.draftRng = next(c.draftRng)
    const ids = choices.length ? choices : pool
    return pool.splice(pool.indexOf(ids[c.draftRng % ids.length]!), 1)[0]!
  }
  const relevant: Badge[] = ['contract', 'boiler', 'hoist', 'full', 'bounty']
  if (s.delivered) relevant.push('export')
  if (s.trains.length > 1) relevant.push('junction')
  if (c.era) relevant.push('history')
  if (s.mill === 'meadow') relevant.push('distance')
  // Keep one unowned Golden Age badge available for the third card.
  // Otherwise the wildcard can take the last one and be replaced by a
  // rank-up. Keep both historic RNG streams and the three draws intact.
  const golden = hasTerrace(c.era) ? goldenBadges.filter(id => pool.includes(id)) : []
  const first = take(pool.filter(id => relevant.includes(id)))
  const second = take(golden.length === 1 ? pool.filter(id => id !== golden[0]) : pool)
  const rare = pool.filter(id => badges[id].rarity === 'Rare' && (id !== 'history' || c.era) &&
    (id !== 'master' || c.badges.some(b => badges[b.id].group === 'Prestige')))
  const third = take(golden.length ? pool.filter(id => golden.some(g => g === id)) : rare.reverse())
  // Use the same three draws even when the shape of the hand changes.
  // Preserve a playable synergy from the wildcard pull where possible.
  const vertical = c.badges.filter(p => p.rank < 3).map(p => p.id)
  if (!vertical.length) { c.draft = [first, second, third]; return }
  const upgrade = vertical.splice(c.draftRng % vertical.length, 1)[0]!
  const wild = badges[second].group === 'Prestige' && (second !== 'history' || c.era) &&
    (second !== 'master' || c.badges.some(p => badges[p.id].group === 'Prestige'))
  const pivot = wild && (badges[first].group !== 'Prestige' || second === 'master') ? second : first
  c.draft = c.badges.length === slotCount(c.era) && vertical.length
    ? [upgrade, vertical[Math.floor(c.draftRng / c.badges.length) % vertical.length]!, hasTerrace(c.era) ? third : pivot]
    : [pivot, upgrade, third]
}

export type Outfit =
  | { kind: 'swap'; from: number; to: number }
  | { kind: 'hire'; item: Hire; buy: boolean }
  | { kind: 'reroll' }
  | { kind: 'rebuild'; buy: boolean }

export function outfitError(s: Railway, cmd: Outfit, committed: boolean) {
  const c = s.company
  switch (cmd.kind) {
    case 'swap':
      return !Number.isInteger(cmd.from) || !Number.isInteger(cmd.to) || !c.badges[cmd.from] || !c.badges[cmd.to] ||
        cmd.from === cmd.to ? 'Choose two different occupied slots.' : undefined
    case 'reroll':
      if (c.hire) return 'Return the hire before requesting new stock.'
      if (s.cash < company.reroll) return 'Not enough cash to reroll.'
      return
    case 'hire':
      if (!c.offers.includes(cmd.item)) return 'That hire is not in the catalogue.'
      if (cmd.buy ? !!c.hire : c.hire !== cmd.item) return 'Only one hire per day. Return it to choose again.'
      if (cmd.buy && s.cash < hires[cmd.item].price) return 'Not enough cash for this hire.'
      return
    case 'rebuild':
      if (!c.era) return 'The Monarch rebuild arrives in 1870.'
      if (cmd.buy === c.rebuilt || committed) return 'The rebuild is already fitted or unavailable.'
      if (cmd.buy && s.cash < company.rebuild.price) return 'Not enough cash for the rebuild.'
      return
    default: return 'Unknown company decision.'
  }
}

export function outfit(s: Railway, cmd: Outfit) {
  const c = s.company
  switch (cmd.kind) {
    case 'swap': {
      const slot = c.badges[cmd.from]!
      c.badges[cmd.from] = c.badges[cmd.to]!
      c.badges[cmd.to] = slot
      break
    }
    case 'reroll':
      s.cash -= company.reroll
      rotate(c)
      break
    case 'hire':
      s.cash += (cmd.buy ? -1 : 1) * hires[cmd.item].price
      if (cmd.buy) c.hire = cmd.item
      else delete c.hire
      break
    case 'rebuild':
      s.cash += (cmd.buy ? -1 : 1) * company.rebuild.price
      c.rebuilt = cmd.buy
  }
}

export const processTicks = (s: Railway) => (s.company.hire === 'blades' ? hires.blades.value : freight.processTicks) -
  (rankOf(s.company.badges, 'hoist') === 3 ? badges.hoist.ranks[2].bonus : 0)
export function transferTicks(s: Railway, train?: Train) {
  const rank = rankOf(s.company.badges, 'hoist')
  const handling = s.company.hire && train?.history.traits.includes('workhorse') ? traits.workhorse.amount : 0
  return Math.max(1, freight.transferTicks - (s.company.hire === 'tackle' ? hires.tackle.value : 0) -
    (rank ? badges.hoist.ranks[rank - 1]!.value : 0) - handling)
}
const scheduleBonus = (s: Railway) => {
  const rank = rankOf(s.company.badges, 'timetable')
  return rank ? badges.timetable.ranks[rank - 1]!.value : 0
}
export const boardingTicks = (s: Railway) => freight.boardingTicks - scheduleBonus(s) / 5
export const craftTicks = (s: Railway) => freight.craftTicks - scheduleBonus(s) / 5
export function performanceFor(s: Railway, train: Train) {
  const c = s.company
  const model = c.rebuilt && train.id === 'chestnut' ? company.rebuild : freight.engines[train.id]
  const hire = c.hire, patent = hire === 'patent'
  const boiler = rankOf(c.badges, 'boiler'), express = rankOf(c.badges, 'express')
  const acc = (hire === 'porters' || patent ? hires[hire].value : 0) + (boiler ? badges.boiler.ranks[boiler - 1]!.value : 0)
  const saving = boiler === 3 && train.wagons > 1 ? badges.boiler.ranks[2].bonus : 0
  const speed = hire === 'coal' || patent ? hires[hire].value : 0
  const timetable = train.id === 'sovereign' ? scheduleBonus(s) : 0
  const boost = (express ? badges.express.ranks[express - 1]!.value : 0) +
    (express === 3 && train.order.includes('quay') ? badges.express.ranks[2].bonus : 0)
  return {
    speed: Math.floor(model.speed * (100 + speed + boost + timetable) / 100),
    standard: Math.floor(model.speed * (100 + speed + timetable) / 100),
    unscheduled: Math.floor(model.speed * (100 + speed + boost) / 100),
    acceleration: Math.floor(model.acceleration * (100 + acc) / 100),
    costPerM: Math.max(0, model.costPerM - (hire === 'insurance' ? hires.insurance.value : 0) - saving),
  }
}
