import { company } from '../content/company.ts'
import { eraValue } from '../sim/company.ts'
import { engineName, freight, passengerStops, stopNames, type PassengerStop, type Site, type Stop } from '../content/freight.ts'
import { type Controls } from '../input/controls.ts'
import { type Session } from '../session/session.ts'
import { type Train, capacity, currentGoods } from '../sim/day.ts'
import { crateLabel, goodsLabel } from '../sim/receipt.ts'
import { fare } from '../sim/passengers.ts'
import { paired } from '../sim/planning.ts'
import { freightRate, millPoint, quantity, stationPoint, tariff } from '../sim/ledger.ts'
import { survey, wrap } from '../sim/traffic.ts'
import { trainStatus } from '../session/journey.ts'
import { Icon, type SymbolName } from './icons.tsx'

const format = new Intl.NumberFormat('en-US')
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 4 })
export const number = (n: string | number) => format.format(BigInt(n))
export const money = (n: number) => (n < 0 ? '−$' : '$') + number(Math.abs(n))
export const signed = (n: string | number) => (BigInt(n) > 0 ? '+' : '') + number(n)
export const cashDelta = (n: number) => (n > 0 ? '+' : '') + money(n)
export const stopIcon: Record<Stop, SymbolName> = { alder: 'forest', mill: 'mill', pine: 'market', quay: 'quay', pavilion: 'pavilion', joinery: 'joinery' }
export function rates(site: Site) {
  const p = millPoint(site)
  return {
    logs: tariff('logs', stationPoint('alder'), p).amount,
    lumber: tariff('lumber', p, stationPoint('pine')).amount,
    quay: tariff('lumber', p, company.quay).amount + company.quay.premium,
  }
}

export function joineryRates(site: Site, mill?: Site) {
  const point = millPoint(site)
  return {
    lumber: mill && freightRate('lumber', millPoint(mill), 'joinery', mill, site).amount,
    pine: freightRate('millwork', point, 'pine', mill ?? site, site).amount,
    quay: freightRate('millwork', point, 'quay', mill ?? site, site).amount,
  }
}

export function fares(s: Session, from: PassengerStop) {
  const waiting = s.state.golden?.waiting[from]
  if (!waiting) return []
  return passengerStops.filter(to => to !== from).map(to => ({
    to, passengers: waiting[to], price: fare(from, to).amount,
  }))
}

export function lineName(edges: string[]) {
  return (edges.includes('wharf') ? 'Copper Quay' : 'Brook bridge') + (edges.includes('excursion') ? ' & Pavilion' : '')
}

export function siteLegs(s: Session, site: Site) {
  const route = s.routes[s.choice]
  const inspected = route && survey(s.plan, route, site, paired(s.state), s.state.joinery)
  if (!inspected?.ok) return undefined
  const road = inspected.service.roads.chestnut
  return {
    forestToMill: road.stops.mill / 1000,
    millToTown: wrap(road.stops.pine - road.stops.mill, road.length) / 1000,
  }
}

export function Accounts({ game }: { game: Controls }) {
  const s = game.session
  const value = eraValue(s.state), target = s.era.target
  const percent = Math.min(100, Math.max(0, Number(value * 100n / BigInt(target))))
  const finalDay = s.state.day + s.era.days - s.company.day
  const name = s.operator.name + ' · ' + s.mode.name
  return <button class="accounts plaque" aria-label="Hobby Room" aria-describedby="account-detail"
    title={'Hobby Room · ' + name} onClick={() => game.openRoom()}>
    <span class="day-no"><small>{s.company.rescue ? 'Extra' : 'Day'}</small><b>{s.company.rescue ? 'R' :
      s.sandbox && s.company.day > s.era.days ? s.state.day : s.state.day + '/' + finalDay}</b></span><i/>
    <span class="cash"><Icon name="cash" size={20}/><small>{game.saves.offline ? 'Unsaved' : 'Cash'}</small><b>{money(s.state.cash)}</b></span><i/>
    <span class={'worth' + (value >= target ? ' passed' : '')}><Icon name="valuation" size={20}/>
      <small><span class="long">{s.mode.name}{!s.sandbox && ' · '}</span>
        {!s.sandbox && <><span class="short">Goal </span>{number(target)}</>}
        {s.sandbox && <span class="short">Sandbox</span>}</small>
      <b>{game.view.width < 886 && value >= 10000000n ? compact.format(value) : number(value.toString())}</b>
      <span class="meter" aria-hidden="true"><span style={{ width: percent + '%' }}/></span>
    </span>
    <span class="room-key"><Icon name="cup" size={16}/><small>Room</small></span>
    <span class="sr" id="account-detail">{name} · {money(s.state.cash)} available · {number(value.toString())} valuation
      {s.sandbox ? ' · Unlimited rewinds' : ' of ' + number(target) + ' · ' + s.rewinds +
        (s.rewinds === 1 ? ' rewind · ' : ' rewinds · ') + s.rescues + (s.rescues === 1 ? ' rescue' : ' rescues')}</span>
  </button>
}

export function clockTime(tick: number) {
  const minutes = 360 + Math.floor(720 * tick / freight.dayTicks)
  const hours = Math.floor(minutes / 60)
  return (hours % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hours < 12 ? ' am' : ' pm')
}

export function Clock({ ticks }: { ticks: number }) {
  const progress = ticks / freight.dayTicks
  return <div class="timepiece" aria-label="Working-day clock">
    <span class="dial" aria-hidden="true">
      <i class="hour" style={{ transform: 'rotate(' + (180 + progress * 360) + 'deg)' }}/>
      <i class="minute" style={{ transform: 'rotate(' + (progress * 4320) + 'deg)' }}/>
    </span>
    <span><small>{ticks === freight.dayTicks ? 'Sunset' : ticks < 74 ? 'Sunrise' : 'Local time'}</small>
      <strong>{clockTime(ticks)}</strong></span>
  </div>
}

export function serviceIcon(t: Train): SymbolName {
  if (t.activity === 'traffic' || t.activity === 'queued') return 'stop'
  if (t.activity === 'boarding') return 'passengers'
  if (t.activity === 'supply') return 'clock'
  if (t.activity === 'loading') return 'lower'
  if (t.activity === 'unloading') return 'lift'
  return t.id === 'sovereign' ? 'sovereign' : 'train'
}

export function TrainTicket({ game }: { game: Controls }) {
  const s = game.session
  const roster = s.trains.length > 2 ? [game.selected] : s.trains
  return <div class={'objective service-ticket' + (roster.length > 1 ? ' pair' : s.trains.length > 2 ? ' fleet-ticket' : '')}>
    <span class="sr" aria-live="polite">{s.phase === 'paused' ? 'Paused' : 'Running'} · {s.speed}× · {engineName(s.state, game.selected.id)}</span>
    <span role="status" aria-live={s.phase === 'paused' ? 'polite' : 'off'} aria-atomic="true" class="train-lines">
      {s.phase === 'paused' && <span class="paused">Paused</span>}
      {roster.map(t => <span key={t.id} class={'train-line ' + t.activity + ' ' + t.id}>
        <span class="operator"><Icon name={serviceIcon(t)} size={18}/>{engineName(s.state, t.id)}</span>{' '}
        <span>{t.activity === 'boarding' && game.view.width < 790 ? 'Boarding' : trainStatus(t, s.state, false, s.service)}</span>{' '}
        <span class="tonnage"><Icon name={t.cargo[0]?.stage ?? (t.id === 'sovereign' ? 'coach' : t.activity === 'loading' ? currentGoods(t) : 'wagon')} size={17}/>
          <span class="sr">{t.cargo[0]?.stage ?? 'Empty'} </span>{quantity(t.cargo)}/{capacity(t)}</span>
      </span>)}
    </span>
  </div>
}

export function routePreview(s: Session, train: Train) {
  const { order, next } = train
  const at = order.indexOf(next)
  return [...order.slice(at), ...order.slice(0, at)].map(stop => stopNames[stop]).join(' → ') +
    (s.planning && !s.state.mill ? ' · Mill needed' : '')
}

export function stopDetails(s: Session, stop: Stop, stock = false) {
  const state = s.state
  if (stop === 'joinery') return quantity(state.golden!.intake) + ' lumber · ' + crateLabel(quantity(state.golden!.millwork))
  if (stop === 'pavilion') return goodsLabel('passengers', fares(s, stop).reduce((sum, f) => sum + f.passengers, 0)) + ' waiting'
  if (stop === 'alder') return 'Forest · ' + goodsLabel('logs', quantity(state.forest))
  const demand = (n: number) => state.joinery || state.golden?.crafted
    ? n + (n === 1 ? ' freight order' : ' freight orders') : n + ' lumber wanted'
  if (stop === 'quay') return demand(state.quayOrders) + (stock ? ' · ' + state.quayStock + ' on wharf' : '')
  if (stop === 'pine') return 'Town · ' + demand(state.demand) + (stock ? ' · ' + state.town + ' in stock' : '')
  return goodsLabel('logs', quantity(state.logs)) + ' · ' + quantity(state.lumber) + ' lumber'
}

export function ServiceToggle({ game }: { game: Controls }) {
  const fleet = game.session.trains
  if (fleet.length < 2) return null
  const id = fleet[(fleet.indexOf(game.selected) + 1) % fleet.length]!.id
  return <button class={'tool engine-select ' + id} onClick={() => game.follow(id)}
    aria-label={'Follow ' + engineName(game.session.state, id) + ' instead'} title={'Follow ' + engineName(game.session.state, id)}>
    <Icon name={id === 'sovereign' ? 'sovereign' : 'train'}/><span>{engineName(game.session.state, id)}</span>
  </button>
}
