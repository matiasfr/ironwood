import { afterEach, describe, expect, it, vi } from 'vitest'
import { order, freight, stopNames, type Site, type Stop } from '../src/content/freight.ts'
import { activePlaces, places } from '../src/content/places.ts'
import { stationInfo, table, visitInfo } from '../src/content/table.ts'
import { Controls } from '../src/input/controls.ts'
import { View } from '../src/render/camera.ts'
import type { World } from '../src/render/world.ts'
import { gap, startingPlan, unfold } from '../src/sim/network.ts'
import { replay } from '../src/sim/replay.ts'
import { closeDay } from '../tools/campaign.ts'

const plots = Object.keys(freight.sites) as Site[]
const stops = Object.keys(stopNames) as Stop[]

describe('Service destinations', () => {
  it('covers the freight stops and uses the surveyed stations and wharf', () => {
    expect(Object.keys(places).sort()).toEqual([...stops].sort())
    for (const id of stops) expect(places[id].id).toBe(id)
    for (const { id, name } of table.stops) {
      const place = places[id as Stop]
      if (place.kind !== 'station') throw new Error('Missing station ' + name)
      expect(place.info).toBe(stationInfo[place.info.id])
      expect(place.info.stop).toBe(id)
      expect(stopNames[place.id]).toBe(name)
    }
    expect(places.quay.info).toBe(visitInfo.quay)
    expect(places.quay.info.stop).toBe('quay')
    expect(places.quay.info.name).toBe(stopNames.quay)
    expect(unfold(startingPlan()).anchors.some(a => a.id === places.quay.id)).toBe(true)
    expect(places.mill.kind).toBe('industry')
  })

  it.each([0, 1, 2, 5])('keeps all unlocked stops across every committed layout in era %i', era => {
    const expected = era === 0 ? order : stops.filter(id => id !== 'joinery' && (id !== 'pavilion' || era >= 2))
    for (const mill of [undefined, ...plots]) {
      const active = activePlaces({ era, mill })
      expect(active.map(p => p.id).sort()).toEqual(expected.filter(id => id !== 'mill' || mill).sort())
      if (mill) {
        const { name, x, y } = freight.sites[mill]
        expect(active.find(p => p.id === 'mill')).toMatchObject({ kind: 'industry', site: mill, info: { name, building: { x, y } } })
      }
    }
  })

  it('uses an explicit layout ahead of the era default', () => {
    expect(activePlaces({ era: 0, expanded: true }).map(p => p.id)).toContain('quay')
    expect(activePlaces({ era: 2, expanded: false }).map(p => p.id)).not.toContain('quay')
  })
})

// Use real controls, editor, camera and planning history. Only the browser
// event targets, audio support, frame pump and GL renderer are absent here.
function board() {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout: () => 0 }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    createElement: () => ({ canPlayType: () => '' }), documentElement: { removeAttribute() {} },
  }))
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const canvas = Object.assign(new EventTarget(), { focus() {}, clientWidth: 1210, clientHeight: 748 })
  const view = new View()
  const world = { view, peek: {}, resize: view.resize.bind(view), resetEffects() {}, dispose() {} }
  const game = new Controls(canvas as HTMLCanvasElement, world as unknown as World, () => {})
  game.session.selectEvent('fair')
  expect(game.session.commit(gap)).toBeUndefined()
  return game
}

describe('Visiting a committed mill', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('leaves ghosts out of visits and restores the real building when Find interrupts a move', () => {
    const game = board()
    game.siteMill('meadow')
    game.openPlace('mill', 'find')
    expect(game.selectedPlace).toBeUndefined()
    expect(game.site).toBe('meadow')
    game.confirmSite()
    const before = game.session.resultHash, journal = game.session.snapshot()
    game.openPlace('mill', 'nameplate')
    expect(game.selectedPlace).toBe('mill')
    game.siteMill('hollow')
    expect(game.selectedPlace).toBeUndefined()
    expect(game.site).toBe('hollow')
    expect(game.places.find(p => p.id === 'mill')).toMatchObject({ site: 'meadow' })
    game.openPlace('mill', 'model')
    expect(game.selectedPlace).toBeUndefined()
    game.togglePanel('network')
    game.openPlace('mill', 'find')
    expect(game.panel).toBeUndefined()
    expect(game.site).toBeUndefined()
    expect(game.selectedPlace).toBe('mill')
    expect(game.view.x).toBe(freight.sites.meadow.x / 1000)
    expect(game.session.resultHash).toBe(before)
    expect(game.session.snapshot()).toEqual(journal)
    game.destroy()
  })

  it('clears a removed or relocated selection and cannot resurrect it on redo or reset', () => {
    const game = board()
    for (const site of plots) {
      game.siteMill(site)
      game.confirmSite()
      expect(game.session.state.mill).toBe(site)
      game.openPlace('mill', 'model')
      expect(game.selectedPlace).toBe('mill')
    }
    for (const site of [...plots].reverse()) {
      expect(game.places.find(p => p.id === 'mill')).toMatchObject({ site })
      game.openPlace('mill', 'model')
      game.history('undo')
      expect(game.selectedPlace).toBeUndefined()
    }
    expect(game.places.some(p => p.id === 'mill')).toBe(false)
    for (const site of plots) {
      game.history('redo')
      expect(game.selectedPlace).toBeUndefined()
      expect(game.places.find(p => p.id === 'mill')).toMatchObject({ site })
      game.openPlace('mill', 'find')
    }
    game.history('reset')
    expect(game.selectedPlace).toBeUndefined()
    expect(game.places.some(p => p.id === 'mill')).toBe(false)
    game.destroy()
  })

  it('rewinds to the same stop and dispatch hash without a stale plaque or preview', () => {
    const game = board(), s = game.session
    game.siteMill('meadow')
    game.confirmSite()
    const dispatch = () => {
      game.dispatch()
      for (let i = 0; i < 200 && !s.completed; ++i) s.advance(250)
      expect(s.completed).toBe(true)
      expect(s.lastHash).toBe(replay(1830).hashes.at(-1))
    }
    game.openPlace('mill', 'find')
    dispatch()
    game.rewind()
    expect(game.selectedPlace).toBeUndefined()
    expect(game.site).toBeUndefined()
    expect(game.places.find(p => p.id === 'mill')).toMatchObject({ site: 'meadow' })
    dispatch()
    game.destroy()
  })

  it('drops the selected mill on restart, even if the next company builds on the same plot', () => {
    const game = board(), s = game.session
    game.siteMill('meadow')
    game.confirmSite()
    for (let day = 1; day <= 3; ++day) {
      closeDay(s, 4)
      expect(s.accept()).toBe(true)
      if (day < 3) expect(s.draft()).toBe(true)
    }
    expect(s.restructure('mortgage')).toBe(true)
    game.openPlace('mill', 'find')
    closeDay(s, 4)
    expect(s.accept()).toBe(true)
    expect(s.phase).toBe('defeat')
    expect(game.selectedPlace).toBe('mill')
    game.restart()
    expect(s.phase).toBe('event')
    expect(game.selectedPlace).toBeUndefined()
    expect(game.places.map(p => p.id)).toEqual(table.stops.map(p => p.id))
    s.selectEvent('fair')
    game.siteMill('meadow')
    game.confirmSite()
    expect(s.state.mill).toBe('meadow')
    expect(game.selectedPlace).toBeUndefined()
    game.destroy()
  })
})
