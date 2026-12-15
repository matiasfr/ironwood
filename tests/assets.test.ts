import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readStack, localPoint } from '../src/render/stack.ts'
import { engine } from '../src/render/engine.ts'
import { table } from '../src/content/table.ts'
import { wheels } from '../src/sim/motion.ts'
import { score } from '../src/render/cues.ts'
import packed from '../assets/baked/engine.json'
import stock from '../assets/baked/railway.json'
import decor from '../assets/baked/decor.json'
import terrain from '../assets/baked/terrain.json'
import provenance from '../assets/baked/provenance.json'

describe('The baked stacks can ship without authoring tools', () => {
  it('includes non-silent mono PCM for every cue on WebKit without an AudioContext', () => {
    for (const name of Object.keys(score)) {
      const bytes = readFileSync(new URL('../assets/sound/' + name + '.wav', import.meta.url))
      expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
      expect(bytes.readUInt16LE(20)).toBe(1)
      expect(bytes.readUInt16LE(22)).toBe(1)
      expect(bytes.readUInt32LE(24)).toBe(22050)
      expect(bytes.readUInt32LE(40)).toBe(bytes.length - 44)
      let peak = 0
      for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)))
      expect(peak).toBeGreaterThan(1000)
      expect(peak).toBeLessThan(32767)
    }
  })

  it('matches all five shipped PNGs and confines every rectangle to its page', () => {
    expect(Object.keys(provenance.pages)).toHaveLength(5)
    for (const [name, hash] of Object.entries(provenance.pages)) {
      const bytes = readFileSync(new URL('../assets/baked/' + name, import.meta.url))
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(hash)
      const page = [packed, stock, decor, terrain].find(p => name === p.id + '.png')
      if (!page) { expect(name).toBe('walnut.png'); continue }
      expect(page.version).toBe(1)
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual(page.size)
      for (const model of Object.values(page.models)) {
        const result = readStack(model, page.size)
        expect(result.layers.some(c => c[2] > 0)).toBe(true)
      }
    }
    expect(() => readStack(stock.models.van, [8, 8])).toThrow()
  })

  it('maps 492 locomotive layers to 172 distinct rectangles with the same rotation period', () => {
    expect(engine.id).toBe(table.engine.id)
    expect(engine.frames).toHaveLength(12)
    const layers = engine.frames.flatMap(f => f.layers.map(c => c.join(',')))
    expect(layers).toHaveLength(492)
    expect(new Set(layers).size).toBe(172)
    const circumference = Math.PI * 2 * engine.wheelRadius * 1000
    for (let i = 0; i < 36; i++) {
      expect(wheels((i + .5) * circumference / 12)).toBe(i % 12)
    }
    expect(engine.axles).toEqual([-.38, .38])
    expect(stock.vehicles.van.axles).toEqual([-.53, .53])
    expect(stock.vehicles.open.axles).toEqual(stock.vehicles.van.axles)
  })

  it('rotates the coupling, lamp and chimney offsets with both yaw and grade', () => {
    const p = { x: 4, y: 1, z: 2, yaw: Math.PI / 2, grade: Math.PI / 6 }
    const q = localPoint(p, 1, .5, 2)
    expect(q.x).toBeCloseTo(3.5)
    expect(q.y).toBeCloseTo(Math.cos(p.grade))
    expect(q.z).toBeCloseTo(2.5 + Math.sqrt(3))
  })
})
