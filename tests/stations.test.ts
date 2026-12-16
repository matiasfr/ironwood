import { describe, expect, it } from 'vitest'
import { Camera, DataTexture, type InstancedBufferGeometry, type Mesh, Scene, Vector3 } from 'three'
import { Effects } from '../src/render/effects.ts'
import { engine } from '../src/render/engine.ts'
import { TunnelWindow } from '../src/render/tunnel.ts'
import { contentHash, stationIds, stationInfo, stationOf, table, visitIds, visitInfo } from '../src/content/table.ts'
import { freight, millSites } from '../src/content/freight.ts'
import { activePlaces } from '../src/content/places.ts'
import { placeAt, watchFraming } from '../src/input/stations.ts'
import { View } from '../src/render/camera.ts'
import { stations } from '../src/render/landmarks.ts'
import { lifeModels, staging, StationLife, type StationLifeManifest } from '../src/render/stationLife.ts'
import { journeyText, stationState, approachMm, brakingMm, clearMm } from '../src/session/journey.ts'
import { TimberSession as Session } from './timber.ts'
import { type Cue } from '../src/session/session.ts'
import { tickMs } from '../src/sim/motion.ts'
import { anchor, gap, startingPlan, unfold } from '../src/sim/network.ts'
import { baseline, replay } from '../src/sim/replay.ts'
import { marker, pick as pickTrack } from '../src/input/editor.ts'

function ready() {
  const game = new Session(1830)
  for (const command of baseline) expect(game.commit(command)).toBeUndefined()
  return game
}

const distinct = <T,>(list: T[]) => list.filter((v, i) => v !== list[i - 1])

describe('Station presentation', () => {
  it('describes both stops without touching the fingerprinted table', () => {
    expect(contentHash).toBe('05087ef7')
    expect(stationIds.map(id => stationInfo[id].stop)).toEqual(table.stops.map(s => s.id))
    for (const id of stationIds) {
      const info = stationInfo[id]
      expect(stationOf(info.stop)).toBe(id)
      expect(info.name).toBe(table.stops.find(s => s.id === info.stop)!.name)
      expect(stations[info.stop]).toMatchObject({ x: info.building.x / 1000, y: info.building.y / 1000 })
      expect(info.subtitle).toMatch(/ · 1830$/)
      // The platform road runs past the front of the platform, in the approach direction.
      const rail = anchor(startingPlan(), info.stop)
      expect(Math.abs(rail.x - info.platform.x)).toBeLessThan(100)
      expect(info.platform.y - info.platform.h / 2 - rail.y).toBeGreaterThan(600)
      expect(Math.hypot(info.approach.x, info.approach.y)).toBe(1)
      for (const prop of [staging[id].master, staging[id].semaphore]) {
        expect(prop.y * 1000 - rail.y, 'clear of the loading gauge').toBeGreaterThan(600)
      }
    }
    expect(() => stationOf('west')).toThrow()
  })

  it.each(millSites)('picks every destination with the mill at %s from 16 angles and leaves clear rails alone', site => {
    const view = new View(), plan = unfold(startingPlan())
    const active = activePlaces({ era: 2, expanded: plan.expanded, mill: site })
    const plot = freight.sites[site]
    // The camera flag deliberately disagrees with the surveyed plan.
    const pick = (p: { x: number; y: number }) => placeAt(view, p, active)
    for (const [w, h] of [[640, 360], [1366, 768]] as const) {
      view.resize(w, h, 48, 60)
      for (let i = 0; i < 16; i++) {
        view.yaw = i * Math.PI / 8
        view.update()
        for (const id of visitIds) {
          const { building, platform, roof, stop } = visitInfo[id]
          const deck = view.project(platform.x / 1000, (platform.y - platform.h / 2 + 150) / 1000, .135)
          expect(pick(deck), id + ' platform edge').toBe(stop)
          for (const z of [.4, 1.6, roof / 1000 - .2]) {
            expect(pick(view.project(building.x / 1000, building.y / 1000, z)), id + ' at ' + z).toBe(stop)
          }
        }
        for (const z of [.15, 1.35, 2.2, 3.12]) {
          expect(pick(view.project(plot.x / 1000, plot.y / 1000, z)), 'mill at ' + z).toBe('mill')
        }
        // A building may genuinely stand in front of its own rails from
        // the far side. Probe each road from its unobstructed side.
        const facing = Math.cos(view.yaw)
        // A mill can hide its neighbour's anchor at 45 degrees. Even
        // there the editor claims an exact anchor hit before placeAt runs.
        const withoutMill = activePlaces({ era: 1 })
        for (const node of plan.anchors) {
          const at = marker(view, node)
          if (facing > .7) expect(placeAt(view, at, withoutMill), node.id).toBeUndefined()
          if (pick(at)) expect(pickTrack(view, plan, at, 32), node.id).toBe(node.id)
        }
        if (facing * Math.sign(plot.y) > .7) {
          const rail = anchor(plan, plot.anchor)
          expect(pick(marker(view, rail)), plot.anchor).toBeUndefined()
          expect(pick(marker(view, { x: plot.x, y: rail.y })), 'beside the mill').toBeUndefined()
        }
        expect(pick(view.project(0, 2.2, 0))).toBeUndefined()
      }
    }
  })

  it('cannot pick a future wharf or an empty plot even with an expanded camera', () => {
    const view = new View()
    view.expanded = true
    view.resize(1366, 768, 76, 96)
    const pioneer = activePlaces({ era: 0 })
    for (const p of [visitInfo.quay.building, ...Object.values(freight.sites)]) {
      expect(placeAt(view, view.project(p.x / 1000, p.y / 1000, 1.35), pioneer)).toBeUndefined()
    }
  })

  it('frames each platform three-quarters along its approach without leaving the table', () => {
    const view = new View()
    for (const [w, h] of [[640, 360], [1024, 768], [1920, 1080]] as const) {
      view.resize(w, h, 48, 60)
      for (const id of stationIds) {
        const { approach, platform, watch } = stationInfo[id]
        const framing = watchFraming(id, view)
        expect(framing).toMatchObject({ x: watch.x / 1000, y: watch.y / 1000, follow: false })
        // The camera stands ahead of the arriving train and outside the rails.
        expect(Math.sin(framing.yaw) * approach.x).toBeGreaterThan(.4)
        expect(Math.abs(framing.yaw)).toBeLessThan(Math.PI / 4)
        expect(framing.zoom).toBeGreaterThan(1.4)
        expect(framing.zoom).toBeLessThan(6)
        // Both ends of the platform and a full train length beyond it fit on screen.
        Object.assign(view, { x: framing.x, y: framing.y, yaw: framing.yaw, zoom: framing.zoom })
        view.update()
        for (const reach of [-7.5, 7.5]) {
          const p = view.project(platform.x / 1000 + reach, (platform.y - platform.h / 2) / 1000 - .73, .2)
          expect(p.x, id + ' ' + reach).toBeGreaterThan(0)
          expect(p.x, id + ' ' + reach).toBeLessThan(w)
        }
        view.home()
      }
    }
  })
})

describe('A trip as the platforms see it', () => {
  it('walks both stations through approach, greeting and departure from the simulation alone', () => {
    const game = new Session(1830)
    for (const id of stationIds) expect(stationState(id, game).text).toBe('Circuit incomplete')
    for (const command of baseline) expect(game.commit(command)).toBeUndefined()
    expect(stationState('alderbrook', game)).toEqual({ pose: 'idle', signal: 'stop', text: 'Chestnut at platform', present: true })
    expect(stationState('pineridge', game)).toEqual({ pose: 'idle', signal: 'stop', text: 'Chestnut calls here', present: false })
    game.dispatch()
    const seen = { alderbrook: [] as string[], pineridge: [] as string[] }
    const poses = { alderbrook: [] as string[], pineridge: [] as string[] }
    const status: string[] = []
    while (!game.completed) {
      for (const id of stationIds) {
        const state = stationState(id, game)
        seen[id].push(state.text)
        poses[id].push(state.pose + ' ' + state.signal)
        if (state.present) expect(game.trains[0]!.at).toBe(stationInfo[id].stop)
      }
      status.push(journeyText(game))
      game.advance(tickMs)
    }
    expect(distinct(seen.pineridge)).toEqual(
      ['Chestnut calls here', 'Chestnut approaching', 'Chestnut · Unloading lumber', 'Departed for Alderbrook', 'Chestnut calls here'])
    expect(distinct(poses.pineridge)).toEqual(
      ['idle stop', 'approach clear', 'greet clear', 'depart clear', 'idle stop'])
    expect(distinct(seen.alderbrook)).toContain('Chestnut · Loading logs')
    expect(distinct(poses.alderbrook)).toEqual(
      ['idle stop', 'greet clear', 'depart clear', 'idle stop', 'approach clear', 'greet clear', 'depart clear', 'idle stop'])
    expect(distinct(status)).toEqual(expect.arrayContaining(['Chestnut · To Pine Ridge', 'Chestnut · Unloading lumber',
      'Chestnut · Waiting for lumber', 'Chestnut · To Alderbrook']))
    expect(game.completed).toBe(true)
    expect(game.lastHash).toBe(replay(1830).hashes.at(-1))
    expect(approachMm).toBeGreaterThan(brakingMm)
    expect(clearMm).toBeGreaterThan(approachMm)
  })

  it('keeps the leg of the journey on the ticket while paused', () => {
    const game = ready()
    game.dispatch()
    game.advance(250)
    game.pause()
    expect(journeyText(game)).toBe('Paused · Chestnut · Loading logs')
    game.resume()
    while (game.ticks < 380) game.advance(tickMs)
    game.pause()
    expect(journeyText(game)).toBe('Paused · Chestnut · Unloading lumber')
    expect(stationState('pineridge', game).text).toBe('Chestnut · Unloading lumber')
    game.resume()
    while (game.ticks < 420) game.advance(tickMs)
    game.pause()
    expect(journeyText(game)).toBe('Paused · Chestnut · To Alderbrook')
  })

  it('clicks the switch only when the route changes, without touching the run hash', () => {
    const game = ready()
    game.commit({ ...gap, bend: -1400 })
    const cues: (Cue | undefined)[] = []
    game.onChange = cue => cues.push(cue)
    const chosen = game.choice
    game.choose(chosen)
    game.choose(1 - chosen)
    game.choose(1 - chosen)
    game.choose(7)
    expect(cues).toEqual([undefined, 'switch', undefined])
    game.choose(1)
    game.dispatch()
    for (let i = 0; i < 400 && !game.completed; ++i) game.advance(250)
    expect(game.lastHash).toBe(replay(1830, [...baseline, { ...gap, bend: -1400 }], 1).hashes.at(-1))
    expect(game.run!.service.roads.chestnut.key).toBeTruthy()
  })
})

describe('Station life', () => {
  const stage = () => new StationLife(new Scene(), new Vector3(1, 1, 1), new Vector3())

  it('clears the old company’s steam, exhaust cadence and station signals before a new plan', () => {
    const scene = new Scene(), fx = new Effects(scene, new TunnelWindow()), camera = new Camera()
    const geometry = (scene.children[0]! as Mesh<InstancedBufferGeometry>).geometry
    const frame = (x: number) => {
      fx.steam({ x, y: 0, z: 0, yaw: 0 }, 1 / 60, 0, false, false, engine)
      fx.drift(camera, 1 / 60, false)
      fx.finish()
      return Array.from(geometry.getAttribute('at').array.slice(0, 4 * geometry.instanceCount))
    }
    const first = frame(-5)
    expect(first).toHaveLength(8)
    fx.burst('departure', { x: 19, y: 0, z: 0, yaw: 0 }, false)
    expect(frame(19).length).toBeGreaterThan(first.length)
    fx.reset()
    expect(frame(-5)).toEqual(first)
    fx.dispose()

    const life = stage(), s = ready()
    s.dispatch()
    s.advance(50)
    life.update(s, .016, true)
    life.ring('pineridge')
    expect(life.flare[1]).toBe(1)
    life.reset()
    life.update(new Session(), .016, false)
    expect(life.flare).toEqual([0, 0])
    for (const id of stationIds) expect(life.pose(id)).toEqual({ pose: 'idle', signal: 'stop' })
    life.dispose()
  })

  it('lights the wharf on demand even when paused, resets and retriggers in reduced motion', () => {
    const life = stage(), game = ready()
    game.dispatch()
    game.pause()
    const before = game.resultHash
    life.ring('quay')
    expect(life.quayFlare).toBe(1)
    life.update(game, 1, true)
    expect(life.quayFlare).toBeGreaterThan(0)
    life.ring('quay')
    life.update(game, 1.5, true)
    expect(life.quayFlare).toBeGreaterThan(0)
    life.update(game, .6, true)
    expect(life.quayFlare).toBe(0)
    life.ring('quay')
    life.reset()
    expect(life.quayFlare).toBe(0)
    expect(game.resultHash).toBe(before)
    life.dispose()
  })

  it('draws block miniatures until a bake arrives, then needs all fourteen models', () => {
    const life = stage()
    life.update(new Session(), 0, false)
    expect(life.layers).toBeGreaterThan(200)
    expect(lifeModels).toHaveLength(14)
    const bake = { width: 2, height: 2, pitch: .05, pivot: [1, 1, 0], layers: [[0, 0, 2, 2], [2, 0, 2, 2], [0, 0, 0, 0]] }
    const manifest = { size: [4, 2], models: Object.fromEntries(lifeModels.map(name => [name, bake])) } as unknown as StationLifeManifest
    const page = new DataTexture(new Uint8Array(32), 4, 2)
    const { semaphore_clear: _, ...partial } = manifest.models
    expect(() => life.attach(page, { size: [4, 2], models: partial } as StationLifeManifest)).toThrow(/semaphore_clear/)
    expect(() => life.attach(page, { ...manifest, size: [2, 2] })).toThrow()
    expect(life.layers).toBeGreaterThan(200)
    life.attach(page, manifest)
    life.update(new Session(), 0, false)
    // Two masters, two semaphores and four props, two drawn layers each.
    expect(life.layers).toBe(16)
    expect(life.bytes).toBe(0)
    life.dispose()
  })

  it('holds each pose long enough to read at 4×, flares the lamps and settles after the homecoming', () => {
    const life = stage(), game = ready()
    expect(life.update(game, .1, false)).toEqual([])
    game.setSpeed(4)
    game.dispatch()
    const frame = 1000 / 60
    const bursts: string[] = [], shown: string[] = [], signals: string[] = []
    let lamp = 0, changes = 0, since = Infinity, shortest = Infinity
    while (!game.completed) {
      game.advance(frame)
      bursts.push(...life.update(game, frame / 1000, false))
      const { pose, signal } = life.pose('pineridge')
      if (pose !== shown.at(-1)) {
        if (shown.length > 1) shortest = Math.min(shortest, since)
        since = 0
        changes++
      }
      since += frame / 1000
      shown.push(pose)
      signals.push(signal)
      lamp = Math.max(lamp, life.flare[1]!)
    }
    expect(distinct(shown)).toEqual(['idle', 'approach', 'greet', 'depart', 'idle'])
    expect(distinct(signals)).toEqual(['stop', 'clear', 'stop'])
    expect(changes).toBe(5)
    expect(shortest).toBeGreaterThanOrEqual(.4)
    expect(lamp).toBe(1)
    expect(bursts).toEqual(['blowoff', 'departure', 'blowoff', 'departure', 'blowoff', 'departure'])
    expect(game.accept()).toBe(true)
    for (let i = 0; i < 400; i++) expect(life.update(game, frame / 1000, false)).toEqual([])
    expect(life.pose('alderbrook')).toEqual({ pose: 'idle', signal: 'stop' })
    expect(life.flare).toEqual([0, 0])
    life.ring('pineridge')
    expect(life.flare).toEqual([0, 1])
    // Reduced motion changes pose at once and keeps the flare gentle.
    const calm = stage()
    game.dispatch()
    calm.update(game, 0, true)
    expect(calm.pose('alderbrook').pose).toBe('idle')
    while (game.trains[0]!.activity !== 'unloading' && !game.completed) game.advance(tickMs)
    calm.update(game, 0, true)
    expect(calm.pose('pineridge').pose).toBe('greet')
    expect(calm.flare[1]).toBeLessThanOrEqual(.6)
  })
})
