import { it, expect } from 'vitest'
import { type Blocks } from '../src/render/blocks.ts'
import { eastViaduct, landmarks, wharf } from '../src/render/landmarks.ts'
import { railHeight } from '../src/render/track.ts'
import { pavilionLinks } from '../src/sim/network.ts'
import { chainage, frontLength } from '../src/sim/traffic.ts'
import { bodies, separation } from './clearance.ts'
import { goldenMorning } from './golden.ts'
import stock from '../art/rolling-stock.json' with { type: 'json' }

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
    const royal = game.trains[2]!, opposing = game.trains[1]!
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
  for (const { d: distance } of samples) {
    const cars = bodies(tight, { ...game.trains[2]!, distance })
    expect(separation(cars[0]!, cars[1]!)).toBeGreaterThan(0)
    expect(separation(cars[1]!, cars[2]!)).toBeGreaterThan(0)
  }
})
