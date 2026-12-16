import freightPage from '../../assets/baked/freight.json' with { type: 'json' }
import { hasHarbor } from './company.ts'
import { freight, type IndustryId, type Site, type Stop, type Works } from './freight.ts'
import { harbor, type Footprint, type StationInfo, stationInfo, visitInfo } from './table.ts'

// Presentation only. A service stop has one identity across the table, Find
// and the open plaque. Its platform actor can have a different (visit) ID.
export type StationPlace = { kind: 'station'; id: StationInfo['stop']; info: StationInfo }
export type IndustryPlace = { kind: 'industry'; id: IndustryId }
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
type Layout = Works & { era: number; expanded?: boolean }
const catalogue: readonly PlaceSpec[] = Object.values(places)

// The unscaled stack is centred on the plot. Use the same millimetres as
// the station survey so signs, cameras and picking share one footprint.
const models = { mill: freightPage.models.mill } satisfies Record<IndustryId, { pitch: number }>
function industryInfo(id: IndustryId, site: Site) {
  const model = models[id], mm = model.pitch * 1000
  const { x, y, name } = freight.sites[site]
  return { name, building: { x, y, w: model.width * mm, h: model.height * mm }, roof: model.layers.length * mm }
}

export function unknownPlace(place: never): never {
  throw new Error('Unknown destination ' + JSON.stringify(place))
}

// A preview is a construction ghost. Only committed works can be visited.
// Prefer the surveyed layout when present. The eastern leaf persists after
// Industrial, independent of camera framing or the unfolding animation.
export function activePlaces(layout: Layout): ActivePlace[] {
  const { era, expanded } = layout
  const active: ActivePlace[] = []
  for (const place of catalogue) {
    switch (place.kind) {
      case 'station': active.push(place); break
      case 'industry': {
        const site = layout[place.id]
        if (site) active.push({ ...place, site, info: industryInfo(place.id, site) })
        break
      }
      case 'wharf': if (expanded ?? hasHarbor(era)) active.push(place); break
      default: unknownPlace(place)
    }
  }
  return active
}

// A payment follows the receiving yard, independently of the label's
// collision rules. The map reads this registry for actual settlements only.
export const paymentAnchors = {
  mill: (works: Works) => {
    const plot = freight.sites[works.mill!]
    return [plot.x / 1000, plot.y / 1000, 3.26] as const
  },
  pine: () => [7.68, 6.98, 2.68] as const,
  quay: () => [harbor.x / 1000 - .68, -2.88, 3.6] as const,
} satisfies Record<Exclude<Stop, 'alder'>, (works: Works) => readonly [number, number, number]>
