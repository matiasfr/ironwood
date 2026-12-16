import { type VisitId, visitInfo } from '../content/table.ts'
import { engineName, stopNames, type EngineId } from '../content/freight.ts'
import { type Railway, type Train, type Run, delay, currentGoods, nextBlock, waypoint } from '../sim/day.ts'
import { blockName, type Service } from '../sim/traffic.ts'
import { seconds } from '../sim/receipt.ts'
import { type Phase } from './session.ts'

export type Pose = 'idle' | 'approach' | 'greet' | 'depart'
export type Signal = 'stop' | 'clear'
export type StationState = { pose: Pose; signal: Signal; text: string; present: boolean }
export type Journey = {
  phase: Phase; distance: number; completed?: boolean; routes?: { length: number }
  state?: Railway; service?: Service; run?: Run | { speed: number }
}

export const approachMm = 5200
export const brakingMm = 2700
export const clearMm = 8000

const state = (pose: Pose, signal: Signal, text: string, present = false): StationState => ({ pose, signal, text, present })

export function trainStatus(t: Train, s: Railway, duration = false, service?: Service) {
  const wait = duration && delay(t, s)
  const time = wait ? ' · ' + seconds(wait.ticks) + (wait.behind ? ' behind ' + engineName(s, wait.behind) : '') : ''
  switch (t.activity) {
    case 'boarding': return 'Boarding · ' + stopNames[t.at]
    case 'loading': return 'Loading ' + currentGoods(t)
    case 'unloading': return 'Unloading ' + currentGoods(t)
    case 'traffic': return 'Traffic · ' + blockName(nextBlock(t), service) + time
    case 'queued': return 'Platform queue · ' + stopNames[t.at] + time
    case 'supply': return 'Waiting for ' + currentGoods(t) + time
    case 'platform': return 'At ' + stopNames[t.at]
    default: return 'To ' + stopNames[t.next]
  }
}

// Use the actual approaching service, whichever direction it is running.
export function stationState(id: VisitId, journey: Journey): StationState {
  const stop = visitInfo[id].stop, s = journey.state, service = journey.service
  if ((stop === 'quay' || stop === 'pavilion') && (!service || service.roads.chestnut.stops[stop] < 0)) {
    return state('idle', 'stop', 'No scheduled calls')
  }
  if (!s || !service) {
    if (!journey.routes?.length) return state('idle', 'stop', 'Circuit incomplete', stop === 'alder')
    const name = s ? engineName(s, 'chestnut') : 'Chestnut'
    return state('idle', 'stop', name + (stop === 'alder' ? ' at platform' : ' calls here'), stop === 'alder')
  }
  const present = s.trains.find(t => t.at === stop && t.activity !== 'moving' && t.activity !== 'queued')
  if (present) {
    const name = engineName(s, present.id)
    if (!journey.run && present.activity === 'platform') return state('idle', 'stop', name + ' at platform', true)
    const busy = present.activity === 'boarding' || present.activity === 'loading' || present.activity === 'unloading'
    return state(busy ? 'greet' : 'idle', busy ? 'clear' : 'stop', name + ' · ' + (present.activity === 'boarding' ? 'Boarding' : trainStatus(present, s, false, service)), true)
  }
  for (const t of s.trains) {
    if (t.activity !== 'moving') continue
    const road = service.roads[t.id], target = waypoint(t, road), name = engineName(s, t.id)
    if (target.stop === stop && target.at - t.distance <= approachMm) {
      return state(target.at - t.distance <= brakingMm ? 'greet' : 'approach', 'clear', name + ' approaching')
    }
    if (t.at === stop && t.distance - road.stops[stop] < clearMm) {
      return state('depart', 'clear', 'Departed for ' + stopNames[t.next])
    }
  }
  const caller = s.trains.find(t => t.order.includes(stop))
  return state('idle', 'stop', caller ? engineName(s, caller.id) + ' calls here' : 'No scheduled calls')
}

export function journeyText(journey: Journey, selected: EngineId = 'chestnut') {
  const s = journey.state
  if (!s) return 'Working day'
  const t = s.trains.find(t => t.id === selected) ?? s.trains[0]!
  return (journey.phase === 'paused' ? 'Paused · ' : '') + engineName(s, t.id) + ' · ' + trainStatus(t, s, false, journey.service)
}
