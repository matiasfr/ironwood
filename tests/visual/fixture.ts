import { baseline, improved, opposing, replay } from '../../src/sim/replay.ts'
import { gap } from '../../src/sim/network.ts'
import { tableScene, type TableScene } from './table.ts'
import { fleet } from './fleet.ts'
import { measure } from './measure.ts'
import { visiblePixels } from './visibility.ts'

// This entry is excluded from normal production builds.
document.querySelector('output')!.textContent = JSON.stringify([
  replay(1830), replay(1830, [...baseline, { ...gap, bend: -1400 }], 1), replay(1830, improved), replay(1830, opposing),
])

declare global {
  interface Window {
    tableScene: TableScene
    fleet: ReturnType<typeof fleet>
    measurement: ReturnType<typeof measure>
    checkView: (distances: number[], angles: number[], workingDay?: 'solo' | 'passing') => ReturnType<typeof visiblePixels>
  }
}

const params = new URLSearchParams(location.search)
if (params.has('scene')) {
  const table = await tableScene(document.querySelector('canvas')!, params.has('raw'))
  table.render('orbit', .12)
  const first = performance.now()
  if (params.has('fleet')) window.fleet = fleet(table.world)
  window.measurement = measure(table, window.fleet, first)
  window.checkView = (distances, angles, day) => visiblePixels(table, distances, angles, day)
  window.tableScene = table
}
