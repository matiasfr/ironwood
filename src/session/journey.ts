import { type StationId } from '../content/table.ts'

// Read-only views of a trip for the plaque, the status ticket and the
// platform staff. Nothing here feeds back into the rules or their hashes.
export type Pose = 'idle' | 'approach' | 'greet' | 'depart'
export type Signal = 'stop' | 'clear'
export type StationState = { pose: Pose; signal: Signal; text: string; present: boolean }
export type Journey = {
  phase: 'planning' | 'running' | 'paused'
  distance: number
  completed?: boolean
  routes?: { length: number }
  run?: { dwell?: number; stops?: readonly string[]; route?: { via: number; length: number } }
}

// Distances in millimetres along the route. Braking from line speed takes
// about 1.9 m, and the guard van clears a platform end after about 7 m.
export const approachMm = 4500
export const brakingMm = 1900
export const clearMm = 7000

const state = (pose: Pose, signal: Signal, text: string, present = false): StationState => ({ pose, signal, text, present })

function arriving(remaining: number, far: string) {
  if (remaining <= brakingMm) return state('greet', 'clear', 'Chestnut approaching')
  if (remaining <= approachMm) return state('approach', 'clear', 'Chestnut approaching')
  return state('idle', 'stop', far)
}

function leaving(gone: number, text: string) {
  return gone < clearMm ? state('depart', 'clear', text) : state('idle', 'stop', text)
}

export function stationState(id: StationId, journey: Journey): StationState {
  const home = id === 'alderbrook'
  const run = journey.run, route = run?.route
  if (!run || !route) {
    if (journey.completed) return state('idle', 'stop', 'Back at Alderbrook', home)
    if (!journey.routes?.length) return state('idle', 'stop', 'Circuit incomplete', home)
    return state('idle', 'stop', home ? 'Chestnut at platform' : 'Chestnut calls here', home)
  }
  const d = journey.distance
  const outbound = (run.stops?.length ?? 1) === 1
  if (home) {
    if (outbound) return leaving(d, 'Departed for Pine Ridge')
    if (run.dwell) return state('idle', 'stop', 'Chestnut at Pine Ridge')
    return arriving(route.length - d, 'Chestnut homeward bound')
  }
  if (outbound) return arriving(route.via - d, 'Chestnut calls here')
  if (run.dwell) return state('greet', 'clear', 'Chestnut at platform', true)
  return leaving(d - route.via, 'Departed for Alderbrook')
}

// The trip as the status ticket words it, with or without a pause.
export function journeyText(journey: Journey) {
  const run = journey.run
  const leg = run?.dwell ? 'Chestnut at Pine Ridge'
    : 'Chestnut to ' + ((run?.stops?.length ?? 1) === 1 ? 'Pine Ridge' : 'Alderbrook')
  return journey.phase === 'paused' ? 'Paused · ' + leg : leg
}
