import { freight, stopNames, type EngineId, type Site, type Stop } from '../content/freight.ts'
import { type Controls } from '../input/controls.ts'
import { type Session } from '../session/session.ts'
import { type Train, capacity, currentGoods } from '../sim/day.ts'
import { millPoint, quantity, stationPoint, tariff } from '../sim/ledger.ts'
import { survey, wrap } from '../sim/traffic.ts'
import { trainStatus } from '../session/journey.ts'
import { Icon, type SymbolName } from './icons.tsx'

const format = new Intl.NumberFormat('en-US')
export const number = (n: string | number) => format.format(BigInt(n))
export const money = (n: number) => (n < 0 ? '−$' : '$') + number(Math.abs(n))
export const signed = (n: string | number) => (BigInt(n) > 0 ? '+' : '') + number(n)
export const cashDelta = (n: number) => (n > 0 ? '+' : '') + money(n)
export const stopIcon: Record<Stop, SymbolName> = { alder: 'forest', mill: 'mill', pine: 'market' }
export function rates(site: Site) {
  const p = millPoint(site)
  return {
    logs: tariff('logs', stationPoint('alder'), p).amount,
    lumber: tariff('lumber', p, stationPoint('pine')).amount,
  }
}

export function siteLegs(s: Session, site: Site) {
  const route = s.routes[s.choice]
  const inspected = route && survey(s.plan, route, site, s.state.trains.length > 1)
  if (!inspected?.ok) return undefined
  const road = inspected.service.roads.chestnut
  return {
    forestToMill: road.stops.mill / 1000,
    millToTown: wrap(road.stops.pine - road.stops.mill, road.length) / 1000,
  }
}

export function Accounts({ session: s }: { session: Session }) {
  return <aside class="accounts plaque" aria-label="Railway accounts">
    <span class="day-no"><small>Day</small><b>{s.state.day}</b></span><i/>
    <span class="cash"><Icon name="cash" size={20}/><small>Cash</small><b>{money(s.state.cash)}</b></span><i/>
    <span class="worth"><Icon name="valuation" size={20}/><small>Valuation</small><b>{number(s.state.valuation)}</b></span>
  </aside>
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
  if (t.activity === 'supply') return 'clock'
  if (t.activity === 'loading') return 'lower'
  if (t.activity === 'unloading') return 'lift'
  return 'train'
}

export function TrainTicket({ game }: { game: Controls }) {
  const s = game.session
  return <div class={'objective service-ticket' + (s.trains.length === 2 ? ' pair' : '')}>
    <span class="sr" aria-live="polite">{s.phase === 'paused' ? 'Paused' : 'Running'} · {s.speed}× · {freight.engines[game.selected.id].name}</span>
    <span role="status" aria-live={s.phase === 'paused' ? 'polite' : 'off'} aria-atomic="true" class="train-lines">
      {s.phase === 'paused' && <span class="paused">Paused</span>}
      {s.trains.map(t => <span key={t.id} class={'train-line ' + t.activity + ' ' + t.id}>
        <span class="operator"><Icon name={serviceIcon(t)} size={18}/>{freight.engines[t.id].name}</span>{' '}
        <span>{trainStatus(t, s.state)}</span>{' '}
        <span class="tonnage"><Icon name={t.cargo[0]?.stage ?? (t.activity === 'loading' ? currentGoods(t) : 'wagon')} size={17}/>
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
  const logsWord = (n: number) => n + (n === 1 ? ' log' : ' logs')
  if (stop === 'alder') return 'Forest · ' + logsWord(quantity(state.forest))
  if (stop === 'pine') return 'Town · ' + state.demand + ' lumber wanted' +
    (stock ? ' · ' + state.town + ' in stock' : '')
  return logsWord(quantity(state.logs)) + ' · ' + quantity(state.lumber) + ' lumber'
}

export function ServiceToggle({ game }: { game: Controls }) {
  const id: EngineId = game.selected.id === 'chestnut' ? 'kestrel' : 'chestnut'
  if (game.session.trains.length === 1) return null
  return <button class={'tool engine-select ' + id} onClick={() => game.follow(id)}
    aria-label={'Follow ' + freight.engines[id].name + ' instead'} title={'Follow ' + freight.engines[id].name}>
    <Icon name="train"/><span>{freight.engines[id].name}</span>
  </button>
}
