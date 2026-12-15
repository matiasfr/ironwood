import freightPage from '../../assets/baked/freight.json' with { type: 'json' }
import { freight, type Site, type Stop } from './freight.ts'
import { type Footprint, type StationInfo, stationInfo, visitInfo } from './table.ts'

// Presentation only. A service stop has one identity across the table, Find
// and the open plaque. Its platform actor can have a different (visit) ID.
export type StationPlace = { kind: 'station'; id: StationInfo['stop']; info: StationInfo }
export type IndustryPlace = { kind: 'industry'; id: 'mill' }
export type WharfPlace = { kind: 'wharf'; id: 'quay'; info: typeof visitInfo.quay }
export type PlaceSpec = StationPlace | IndustryPlace | WharfPlace

export const places = {
  alder: { kind: 'station', id: 'alder', info: stationInfo.alderbrook },
  pine: { kind: 'station', id: 'pine', info: stationInfo.pineridge },
  mill: { kind: 'industry', id: 'mill' },
  quay: { kind: 'wharf', id: 'quay', info: visitInfo.quay },
} as const satisfies Record<Stop, PlaceSpec>

export type ActivePlace = Exclude<PlaceSpec, IndustryPlace> | (IndustryPlace & {
  site: Site; info: { name: string; building: Footprint; roof: number }
})
type Layout = { era: number; expanded?: boolean; mill?: Site }
const catalogue: readonly PlaceSpec[] = Object.values(places)

// The unscaled stack is centred on the plot. Use the same millimetres as
// the station survey so signs, cameras and picking share one footprint.
const model = freightPage.models.mill
const mm = model.pitch * 1000
function millInfo(site: Site) {
  const { x, y, name } = freight.sites[site]
  return { name, building: { x, y, w: model.width * mm, h: model.height * mm }, roof: model.layers.length * mm }
}

export function unknownPlace(place: never): never {
  throw new Error('Unknown destination ' + JSON.stringify(place))
}

// A preview is a construction ghost. Only a committed mill can be visited.
// Prefer the surveyed layout when present. The eastern leaf persists after
// Industrial, independent of camera framing or the unfolding animation.
export function activePlaces({ era, expanded, mill }: Layout): ActivePlace[] {
  const active: ActivePlace[] = []
  for (const place of catalogue) {
    switch (place.kind) {
      case 'station': active.push(place); break
      case 'industry': if (mill) active.push({ ...place, site: mill, info: millInfo(mill) }); break
      case 'wharf': if (expanded ?? (era >= 1)) active.push(place); break
      default: unknownPlace(place)
    }
  }
  return active
}
