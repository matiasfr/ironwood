import { describe, expect, it } from 'vitest'
import { DataTexture, Scene, Vector3 } from 'three'
import { contentHash, stationIds, stationInfo, stationOf, table } from '../src/content/table.ts'
import { stationAt, watchFraming } from '../src/input/stations.ts'
import { View } from '../src/render/camera.ts'
import { stationPoint } from '../src/render/landmarks.ts'
import { lifeModels, staging, StationLife, type StationLifeManifest } from '../src/render/stationLife.ts'
import { journeyText, stationState, approachMm, brakingMm, clearMm } from '../src/session/journey.ts'
import { Session, type Cue } from '../src/session/session.ts'
import { hashRun, tickMs } from '../src/sim/motion.ts'
import { anchor, gap, startingPlan } from '../src/sim/network.ts'
import { replay } from '../src/sim/replay.ts'
import { marker } from '../src/input/editor.ts'

function ready() {
  const game = new Session(1830)
  expect(game.commit({ ...gap, bend: 1000 })).toBeUndefined()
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
      expect({ x: info.building.x, y: info.building.y }).toEqual(stationPoint(info.stop))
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

  it('finds a station under its platform, walls and roof at every angle, and nowhere else', () => {
    const view = new View(), plan = startingPlan()
    for (const [w, h] of [[640, 360], [1366, 768]] as const) {
      view.resize(w, h, 48, 60)
      for (let i = 0; i < 16; i++) {
        view.home()
        view.yaw = i * Math.PI / 8
        view.update()
        for (const id of stationIds) {
          const { building, platform, roof } = stationInfo[id]
          const deck = view.project(platform.x / 1000, (platform.y - platform.h / 2 + 150) / 1000, .135)
          expect(stationAt(view, deck), id + ' platform edge').toBe(id)
          for (const z of [.4, 1.6, roof / 1000 - .2]) {
            expect(stationAt(view, view.project(building.x / 1000, building.y / 1000, z)), id + ' at ' + z).toBe(id)
          }
        }
        // Rails, both open ends and open meadow stay with the track tools.
        // From the far side a building really does stand in front of its own rails.
        if (Math.cos(view.yaw) > .7) {
          for (const node of plan.anchors) expect(stationAt(view, marker(view, node)), node.id).toBeUndefined()
        }
        expect(stationAt(view, view.project(0, 2.2, 0))).toBeUndefined()
      }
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
    expect(game.commit({ ...gap, bend: 1000 })).toBeUndefined()
    expect(stationState('alderbrook', game)).toEqual({ pose: 'idle', signal: 'stop', text: 'Chestnut at platform', present: true })
    expect(stationState('pineridge', game)).toEqual({ pose: 'idle', signal: 'stop', text: 'Chestnut calls here', present: false })
    game.dispatch()
    const seen = { alderbrook: [] as string[], pineridge: [] as string[] }
    const poses = { alderbrook: [] as string[], pineridge: [] as string[] }
    const status: string[] = []
    while (game.run) {
      for (const id of stationIds) {
        const state = stationState(id, game)
        seen[id].push(state.text)
        poses[id].push(state.pose + ' ' + state.signal)
        expect(state.present).toBe(id === 'pineridge' && !!game.run.dwell)
      }
      status.push(journeyText(game))
      game.advance(tickMs)
    }
    expect(distinct(seen.pineridge)).toEqual(
      ['Chestnut calls here', 'Chestnut approaching', 'Chestnut at platform', 'Departed for Alderbrook'])
    expect(distinct(poses.pineridge)).toEqual(
      ['idle stop', 'approach clear', 'greet clear', 'depart clear', 'idle stop'])
    expect(distinct(seen.alderbrook)).toEqual(
      ['Departed for Pine Ridge', 'Chestnut at Pine Ridge', 'Chestnut homeward bound', 'Chestnut approaching'])
    expect(distinct(poses.alderbrook)).toEqual(
      ['depart clear', 'idle stop', 'approach clear', 'greet clear'])
    expect(distinct(status)).toEqual(['Chestnut to Pine Ridge', 'Chestnut at Pine Ridge', 'Chestnut to Alderbrook'])
    expect(game.completed).toBe(true)
    for (const id of stationIds) {
      expect(stationState(id, game)).toMatchObject({ text: 'Back at Alderbrook', pose: 'idle', present: id === 'alderbrook' })
    }
    // Reading the trip never changes it.
    expect(game.lastHash).toBe(replay(1830).hashes.at(-1))
    expect(game.lastHash).toBe('56adfe58')
    expect(approachMm).toBeGreaterThan(brakingMm)
    expect(clearMm).toBeGreaterThan(approachMm)
  })

  it('keeps the leg of the journey on the ticket while paused', () => {
    const game = ready()
    game.dispatch()
    game.advance(250)
    game.pause()
    expect(journeyText(game)).toBe('Paused · Chestnut to Pine Ridge')
    game.resume()
    while (!game.run!.dwell) game.advance(tickMs)
    game.pause()
    expect(journeyText(game)).toBe('Paused · Chestnut at Pine Ridge')
    expect(stationState('pineridge', game).text).toBe('Chestnut at platform')
    game.resume()
    while (game.run!.dwell) game.advance(tickMs)
    game.advance(250)
    game.pause()
    expect(journeyText(game)).toBe('Paused · Chestnut to Alderbrook')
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
    for (let i = 0; i < 400 && game.run; ++i) game.advance(250)
    expect(game.lastHash).toBe(replay(1830, [{ ...gap, bend: 1000 }, { ...gap, bend: -1400 }], 1).hashes.at(-1))
    expect(hashRun).toBeTypeOf('function')
  })
})

describe('Station life', () => {
  const stage = () => new StationLife(new Scene(), new Vector3(1, 1, 1), new Vector3())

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
    while (game.run) {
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
    // Leaving Alderbrook, stopping at Pine Ridge, leaving it, and the last stop at home.
    expect(bursts.concat(life.update(game, frame / 1000, false))).toEqual(['departure', 'blowoff', 'departure', 'blowoff'])
    expect(life.pose('alderbrook').pose).toBe('greet')
    expect(life.flare[0]).toBeGreaterThanOrEqual(.5)
    for (let i = 0; i < 400; i++) expect(life.update(game, frame / 1000, false)).toEqual([])
    expect(life.pose('alderbrook')).toEqual({ pose: 'idle', signal: 'stop' })
    expect(life.flare).toEqual([0, 0])
    life.ring('pineridge')
    expect(life.flare).toEqual([0, 1])
    // Reduced motion changes pose at once and keeps the flare gentle.
    const calm = stage()
    game.dispatch()
    calm.update(game, 0, true)
    expect(calm.pose('alderbrook').pose).toBe('depart')
    while (!game.run!.dwell) game.advance(tickMs)
    calm.update(game, 0, true)
    expect(calm.pose('pineridge').pose).toBe('greet')
    expect(calm.flare[1]).toBeLessThanOrEqual(.6)
  })
})
