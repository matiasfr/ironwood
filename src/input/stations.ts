import { type Footprint, type StationId, stationIds, stationInfo } from '../content/table.ts'
import { type View } from '../render/camera.ts'
import { clamp, type Point } from '../sim/geometry.ts'

export type Framing = { x: number; y: number; zoom: number; yaw: number; follow: boolean }

const deck = .135
const within = (box: Footprint, p: Point, margin = 0) =>
  Math.abs(p.x * 1000 - box.x) <= box.w / 2 + margin && Math.abs(p.y * 1000 - box.y) <= box.h / 2 + margin

// The station under a screen point: its platform deck, or anywhere up the
// walls and roof of its building along the line of sight.
export function stationAt(view: Pick<View, 'ground'>, screen: Point): StationId | undefined {
  for (const id of stationIds) {
    const { platform, building, roof } = stationInfo[id]
    if (within(platform, view.ground(screen.x, screen.y, deck))) return id
    for (let z = deck + .25; z <= roof / 1000; z += .25) {
      if (within(building, view.ground(screen.x, screen.y, z))) return id
    }
  }
}

// A fixed railfan view along the approach road, wide enough for the engine
// and both wagons to roll in and leave again. Orbit and zoom stay free.
export function watchFraming(id: StationId, view: Pick<View, 'width' | 'height' | 'scale' | 'zoom'>): Framing {
  const { watch } = stationInfo[id]
  const base = view.scale / view.zoom
  const compact = view.height < 551 || view.width < 1000
  const scale = Math.min(104, view.width / watch.span, (view.height - (compact ? 108 : 172)) / (watch.span * .44))
  return { x: watch.x / 1000, y: watch.y / 1000, yaw: watch.yaw, zoom: clamp(scale / base, .7, 6), follow: false }
}
