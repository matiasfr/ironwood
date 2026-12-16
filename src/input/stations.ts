import { type Footprint, type VisitId, visitInfo } from '../content/table.ts'
import type { Stop } from '../content/freight.ts'
import { type ActivePlace, unknownPlace } from '../content/places.ts'
import { type View } from '../render/camera.ts'
import { clamp, type Point } from '../sim/geometry.ts'

export type Framing = { x: number; y: number; zoom: number; yaw: number; follow: boolean }

const deck = .135
const within = (box: Footprint, p: Point) =>
  Math.abs(p.x * 1000 - box.x) <= box.w / 2 && Math.abs(p.y * 1000 - box.y) <= box.h / 2

// The editor has first refusal on rails, handles and started lines. Test
// the remaining tap along its line of sight, from deck to roof. The mill
// stack is centred on its plot, unscaled, with no station platform.
export function placeAt(view: Pick<View, 'ground'>, screen: Point, places: readonly ActivePlace[]): Stop | undefined {
  const hit = (box: Footprint, z: number) => within(box, view.ground(screen.x, screen.y, z))
  for (const place of places) {
    switch (place.kind) {
      case 'station':
      case 'pavilion':
      case 'wharf':
        if (hit(place.info.platform, deck)) return place.id
        break
      case 'industry': break // Building only, no platform.
      default: unknownPlace(place)
    }
    const { building, roof } = place.info
    for (let z = roof / 1000; z > 0; z -= .25) {
      if (hit(building, z)) return place.id
    }
  }
}

// A fixed railfan view along the approach road, wide enough for the engine
// and both wagons to roll in and leave again. Orbit and zoom stay free.
export function watchFraming(id: VisitId, view: Pick<View, 'width' | 'height' | 'scale' | 'zoom'>): Framing {
  const { watch } = visitInfo[id]
  const base = view.scale / view.zoom
  const compact = view.height < 551 || view.width < 1000
  // The express trails almost six metres behind the stop mark. Keep its
  // second coach inside the camera tools and the roof below the badge tray.
  if (id === 'pavilion') {
    const scale = Math.min(88, view.width / (compact ? 22 : 16), (view.height - (compact ? 108 : 172)) / 9)
    const shift = (compact ? Math.min(184, view.width * .29) : -134) / scale
    const lift = compact ? 3.25 : .5
    const c = Math.cos(watch.yaw), s = Math.sin(watch.yaw)
    return { x: watch.x / 1000 + c * shift - s * lift, y: watch.y / 1000 + s * shift + c * lift,
      yaw: watch.yaw, zoom: clamp(scale / base, .7, 6), follow: false }
  }
  const scale = Math.min(104, view.width / watch.span, (view.height - (compact ? 108 : 172)) / (watch.span * .44))
  // The wharf plaque sits on the right on a phone, on the left on a
  // tablet. Keep both wagons in the unobstructed part of the frame.
  const shift = id !== 'quay' ? 0 : (compact ? Math.min(136, view.width * .2) : -218) / scale
  return { x: watch.x / 1000 + Math.cos(watch.yaw) * shift, y: watch.y / 1000 + Math.sin(watch.yaw) * shift,
    yaw: watch.yaw, zoom: clamp(scale / base, .7, 6), follow: false }
}
