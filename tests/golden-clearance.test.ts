import { createHash } from 'node:crypto'
import { Scene, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { type Blocks } from '../src/render/blocks.ts'
import { eastViaduct, landmarks, wharf } from '../src/render/landmarks.ts'
import { railHeight, Track } from '../src/render/track.ts'
import { pavilionLinks } from '../src/sim/network.ts'
import { chainage, frontLength } from '../src/sim/traffic.ts'
import { bodies, separation } from './clearance.ts'
import { goldenMorning } from './golden.ts'
import stock from '../art/rolling-stock.json' with { type: 'json' }

it('opens the western rail page without repainting the original line or changing a texel', () => {
  const scene = new Scene(), light = new Vector3(1, 1, 1)
  const original = new Track(scene, light), west = new Track(scene, light, true)
  const { plan } = goldenMorning('planning')
  original.rebuild({ ...plan, terrace: false, edges: plan.edges.filter(e => e.id !== 'excursion') })
  original.rebuild(plan)
  west.rebuild(plan)
  expect(original.dirty).toBe(0)
  expect(west.dirty).toBeGreaterThan(0)
  expect(original.bytes + west.bytes).toBe(21_415_680)
  // Read in world order across the seam. The hashes were measured on the
  // single 11-column page before splitting the western three columns off.
  const digest = () => {
    const hash = createHash('sha256')
    const pages = [west, original].map(rails => rails.mesh.material.uniforms.atlas!.value.image as
      { data: Uint8Array; width: number; height: number })
    for (let j = 0; j < pages[0]!.height; j++) for (const { data, width } of pages) {
      hash.update(data.subarray(j * width * 4, (j + 1) * width * 4))
    }
    return hash.digest('hex')
  }
  expect(digest()).toBe('92415842335e730a494fd395ee5db169eb8d7da0d1be018c7418f6fe67b41749')
  const full = goldenMorning()
  for (const page of [original, west]) page.rebuild({ ...full.plan, edges: [...full.plan.edges, ...full.service!.sidings] })
  expect(digest()).toBe('7523c29489e048e765a97414a2272ea79c8afccc8d1c447c544ce54d1552b529')
  west.dispose()
  expect(scene.children).toEqual([original.mesh])
  original.dispose()
})

// Capture the very same planks, beams and posts the renderer submits.
// Use the full rectangular pilot to include overhang into either bank.
function bridges() {
  const parts: ReturnType<typeof bodies> = []
  const block: Blocks['block'] = (x, y, z, w, h, depth, _color, yaw = 0) => {
    if (z + depth <= railHeight) return
    parts.push({ x, y, z, yaw, grade: 0, width: h / 2, body: w / 2, front: w / 2, rear: w / 2, id: 'kestrel' })
  }
  const local: Blocks['local'] = (p, u, v, z, w, h, depth, color) => block(
    p.x + u * Math.cos(p.yaw) - v * Math.sin(p.yaw), p.y + u * Math.sin(p.yaw) + v * Math.cos(p.yaw),
    p.z + z, w, h, depth, color, p.yaw)
  return { parts, blocks: { block, local } as Blocks }
}

it('measures the rebuilt engine and its guard independently of their operating IDs', () => {
  for (const rebuilt of [false, true]) {
    const game = goldenMorning('planning', 7, rebuilt)
    const lead = game.trains[0]!
    expect(lead.id).toBe('chestnut')
    const train = bodies(game.service!.roads.chestnut, lead, game.company.rebuilt)
    expect(train[0]).toMatchObject(rebuilt ? { front: 1.08, rear: 1.08, width: .494 } : { front: 1.18, rear: 1.10, width: .48 })
    expect(train[1]!.width).toBe(.51)
    expect(train.at(-1)!.width).toBe(.5)
  }
})

it('sweeps the express through both bridges, the arch, the footbridge and opposing platform roads at 10 mm intervals', () => {
  expect(frontLength('sovereign')).toBe(1400)
  const roof = stock.sovereign.chimney[2]! + railHeight
  let horizontal = Infinity, overhead = Infinity, portal = Infinity, meet = Infinity, consist = Infinity
  for (const route of [0, 1, 2, 3]) {
    const game = goldenMorning('planning')
    for (const link of pavilionLinks) expect(game.commit(link)).toBeUndefined()
    expect(game.choose(route)).toBeUndefined()
    for (const kind of ['engine', 'sovereign', 'coach'] as const) expect(game.commit({ kind, buy: true })).toBeUndefined()
    const { parts, blocks } = bridges()
    landmarks(blocks)
    wharf(blocks)
    eastViaduct(blocks, game.plan)
    const { sovereign, kestrel, chestnut } = game.service!.roads
    const royal = game.trains.find(t => t.id === 'sovereign')!, opposing = game.trains.find(t => t.id === 'kestrel')!
    expect(royal.wagons).toBe(2)
    expect(chainage(sovereign, sovereign.stops.pine)).toBe(chestnut.stops.pine)
    expect(sovereign.mainOffset).toBe(-233)
    const parked = [0, kestrel.stops.pine].flatMap(distance => bodies(kestrel, { ...opposing, distance }))
    for (let d = 0; d < sovereign.length; d += 10) {
      const train = bodies(sovereign, { ...royal, distance: d }), motor = train[0]!
      for (const part of parts) {
        if (Math.abs(motor.x - part.x) > 5 || Math.abs(motor.y - part.y) > 4) continue
        const side = separation(motor, part)
        if (part.z < roof) horizontal = Math.min(horizontal, side)
        if (side <= 0) overhead = Math.min(overhead, part.z - roof)
      }
      // Hollow Hill, 0.92 m radial opening above the 1.29 m spring line.
      // Check the boiler and chimney in the portal, including the lead-in.
      for (const u of [-1.1, 0, .9, 1.4]) {
        const x = motor.x + u * Math.cos(motor.yaw)
        if (motor.y < 3 || Math.abs(x + 4.55) > 2.67) continue
        const y = Math.abs(motor.y + u * Math.sin(motor.yaw) - 5.1)
        portal = Math.min(portal, .92 - Math.hypot(y + motor.width, railHeight + 1.6 - 1.29))
        if (u === .9) portal = Math.min(portal, .92 - Math.hypot(y + .19, roof - 1.29))
      }
      consist = Math.min(consist, separation(motor, train[1]!), separation(train[1]!, train[2]!))
      for (const piece of train) for (const other of parked) meet = Math.min(meet, separation(piece, other))
    }
    const express = [0, sovereign.stops.pine].flatMap(distance => bodies(sovereign, { ...royal, distance }))
    for (let d = 0; d < kestrel.length; d += 10) {
      for (const part of bodies(kestrel, { ...opposing, distance: d })) {
        for (const other of express) meet = Math.min(meet, separation(part, other))
      }
    }
  }
  expect(horizontal).toBeGreaterThan(.07)
  expect(overhead).toBeGreaterThan(.14)
  expect(portal).toBeGreaterThan(.08)
  expect(meet).toBeGreaterThan(.13)
  expect(consist).toBeGreaterThan(.04)
})

it('keeps both clerestories apart on a sustained 1.83 m minimum-radius curve', () => {
  const game = goldenMorning()
  const r = 1830, road = game.service!.roads.sovereign
  const samples = Array.from({ length: 1001 }, (_, i) => {
    const a = 2 * Math.PI * i / 1000
    return { x: r * Math.cos(a), y: r * Math.sin(a), z: 0, d: a * r }
  })
  const tight = { ...road, samples, length: 2 * Math.PI * r }
  const express = game.trains.find(t => t.id === 'sovereign')!
  expect(express.wagons).toBe(2)
  for (const { d: distance } of samples) {
    const cars = bodies(tight, { ...express, distance })
    expect(separation(cars[0]!, cars[1]!)).toBeGreaterThan(0)
    expect(separation(cars[1]!, cars[2]!)).toBeGreaterThan(0)
  }
})
