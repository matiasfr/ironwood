import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readStack, localPoint } from '../src/render/stack.ts'
import { engine } from '../src/render/engine.ts'
import { leafWidth, table } from '../src/content/table.ts'
import { wheels } from '../src/sim/motion.ts'
import { dSoundMeta } from '../src/render/sound.ts'
import { score } from '../src/render/cues.ts'
import emblems from '../art/icons/provenance.json'
import packed from '../assets/baked/engine.json'
import golden from '../assets/baked/golden.json'
import stockSpec from '../art/rolling-stock.json'
import metrics from '../art/golden/metrics.json'
import freight from '../assets/baked/freight.json'
import life from '../assets/baked/station-life.json'
import stock from '../assets/baked/railway.json'
import decor from '../assets/baked/decor.json'
import terrain from '../assets/baked/terrain.json'
import provenance from '../assets/baked/provenance.json'

describe('The baked stacks can ship without authoring tools', () => {
  it('preserves the 2× brass rims, transparent corners and shadow space around the enamel panels', () => {
    for (const [file, width, height] of [
      ['plaque', 192, 70], ['compact', 144, 54], ['camera', 62, 140], ['rotation', 114, 62],
    ] as const) {
      const png = readFileSync(new URL('../assets/enamel/' + file + '.png', import.meta.url))
      expect(png[25], file + ' must have an alpha channel').toBe(6)
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([(width + 80) * 2, (height + 80) * 2])
    }
  })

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
    for (const name of [
      'badge-snap', 'badge-chime-1', 'badge-chime-2', 'badge-chime-3',
      'rewind', 'era-newspaper', 'whistle-era2', 'victory', 'restructure',
    ]) {
      const bytes = readFileSync(new URL('../assets/sound/c/' + name + '.wav', import.meta.url))
      expect(bytes.toString('ascii', 0, 4), name).toBe('RIFF')
      expect(bytes.readUInt16LE(20), name).toBe(1)
      expect(bytes.readUInt16LE(22), name).toBe(1)
      expect(bytes.readUInt32LE(24), name).toBe(22050)
      expect(bytes.readUInt32LE(40), name).toBe(bytes.length - 44)
      let peak = 0
      for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)))
      const dbfs = 20 * Math.log10(peak / 32768)
      expect(dbfs, name + ' peak dBFS').toBeGreaterThan(-3.1)
      expect(dbfs, name + ' peak dBFS').toBeLessThan(-0.9)
    }
  })

  it('locks the eight native Golden Age masters, gains and PCM lengths', () => {
    const masters = [
      ['whistle-era3', 0.22, 28665, '81cc3fe280c9fec09f3fed3f9ab4913cb266801c13bca83a03b6a5460dbe99dd'],
      ['passenger-bell', 0.36, 14553, '95262fdeddc5c09d22a08fce90776b2d6e3c8a662a9055f78c93d092a013e0e8'],
      ['joinery-craft', 0.28, 9702, 'd422d0ad4815a2c71add996b3bd4044a92b0f700913779575e2a8a5886363b21'],
      ['trait-earned', 0.18, 18522, 'e7f10d69d5ef5f0b2f91037052603d3abb340ec2d295254f7c1ae9373b15c765'],
      ['save-stamp', 0.30, 4410, 'b090ef6ede3096b1eb76ca08bf7216add97e5e8ed62380b5c832569e97670f93'],
      ['hobby-open', 0.16, 10143, '225bfe6cfe0bc46cc2c9cf8f5df0cb1671ebb49fee43501cf5185e38ba550782'],
      ['company-seal', 0.42, 17640, 'a673fe899791b5cdf665ccdc81414cc2a9c109f88403dee02b04d6f4479974cd'],
      ['badge-chime-4', 0.24, 12348, 'b4bdaed4576e66fd0840e953235a10e40117e9c0f7174dd0ccc092d0fd97e7af'],
    ] as const
    expect(Object.keys(dSoundMeta)).toHaveLength(masters.length)
    for (const [name, gain, samples, hash] of masters) {
      const bytes = readFileSync(new URL('../assets/sound/d/' + name + '.wav', import.meta.url))
      expect(createHash('sha256').update(bytes).digest('hex'), name).toBe(hash)
      expect(dSoundMeta[name].gain).toBe(gain)
      expect([bytes.readUInt16LE(20), bytes.readUInt16LE(22), bytes.readUInt32LE(24),
        bytes.readUInt16LE(34), bytes.readUInt32LE(40)]).toEqual([1, 1, 22050, 16, samples * 2])
      let peak = 0
      for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)))
      expect(20 * Math.log10(peak / 32768)).toBeGreaterThan(-1.8)
      expect(20 * Math.log10(peak / 32768)).toBeLessThan(-1.2)
    }
  })

  it('ships valid opaque PWA icons, relative web manifest, and LF index.html tags', () => {
    const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'))
    expect(manifest).toMatchObject({
      short_name: 'Ironwood',
      start_url: './',
      scope: './',
      display: 'standalone',
      orientation: 'landscape',
      background_color: '#183a32',
      theme_color: '#183a32',
    })
    for (const [file, size] of [
      ['apple-touch-icon.png', 180], ['icon-192.png', 192],
      ['icon-512.png', 512], ['icon-maskable-512.png', 512],
    ] as const) {
      const png = readFileSync(new URL('../public/' + file, import.meta.url))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([size, size])
      expect(png[25], file + ' must be opaque RGB (no alpha for iOS Home Screen)').toBe(2)
    }
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(html.includes('\r\n')).toBe(false)
    expect(html).toContain('href="./manifest.webmanifest"')
    expect(html).toContain('href="./apple-touch-icon.png"')
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"')
  })

  it('matches all eight shipped PNGs and confines every rectangle to its page', () => {
    expect(Object.keys(provenance.pages)).toHaveLength(8)
    for (const [name, hash] of Object.entries(provenance.pages)) {
      const bytes = readFileSync(new URL('../assets/baked/' + name, import.meta.url))
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(hash)
      const page = [packed, stock, decor, terrain, freight, golden, life].find(p => name === p.id + '.png')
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

  it('pins the freight tools, sources, and the checked-in slicing and paint passes', () => {
    expect(Object.keys(provenance.sources)).toHaveLength(28)
    expect(Object.keys(provenance.glb)).toHaveLength(26)
    for (const [path, digest] of Object.entries({
      'tools/glb_to_slices.py': provenance.slicer, 'tools/finish.py': provenance.corrections,
      'tools/bake_table.py': provenance.baker, 'art/rolling-stock.json': provenance.metadata,
      'tools/landscape.py': provenance.landscape, 'tools/props.py': provenance.props,
    })) {
      const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
      expect(createHash('sha256').update(source).digest('hex'), path).toBe(digest)
    }
    for (const [file, key] of Object.entries({
      'camp.sculta': 'camp', 'kestrel.sculta': 'kestrel', 'logs.sculta': 'logs', 'lumber.sculta': 'lumber',
      'market.sculta': 'market', 'mill.sculta': 'mill', 'pine.rc': 'pine', 'outcrop.rc': 'outcrop',
      'stone.hull': 'stone', 'studio.jolt': 'studio', 'kestrel.bd': 'saddle',
    } as const)) {
      const source = readFileSync(new URL('../art/freight/' + file, import.meta.url), 'utf8')
        .replaceAll('\r\n', '\n').replace(/\n\s*\|/g, ' |').replace('"kestrel.glb"', '"${kestrel:file}"')
      expect(createHash('sha256').update(source).digest('hex'), file).toBe(provenance.sources[key])
    }
  })

  it('links every Clipen silhouette to the source, generator, SVG and bundled path', () => {
    const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
    const digest = (value: string) => createHash('sha256').update(value).digest('hex')
    const source = read('art/icons/icons.clipen')
    expect(digest(source)).toBe(emblems.source)
    expect(digest(read('art/icons/build.mjs'))).toBe(emblems.builder)
    expect(Object.keys(emblems.paths)).toEqual([...source.matchAll(/^\/\/ @icon (\w+)/gm)].map(m => m[1]))
    const generated = read('src/ui/icons.tsx')
    for (const [id, hash] of Object.entries(emblems.paths)) {
      const path = read('art/icons/svg/' + id + '.svg').match(/<path d="([^"]+)"/)?.[1] ?? ''
      expect(digest(path), id).toBe(hash)
      expect(generated).toContain(id + ": '" + path + "'")
    }
  })

  it('reproduces the Golden Age graph, atlas, axles and measured pivots', () => {
    const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
    const digest = (value: string) => createHash('sha256').update(value).digest('hex')
    const source = (path: string) => read('art/' + path).replace(/\n\s*\|/g, ' |')
    for (const id of ['sovereign', 'coach', 'millwork', 'joinery', 'pavilion', 'express', 'golden_studio'] as const) {
      const file = id === 'express' ? 'sovereign.bd' : id === 'golden_studio' ? 'studio.jolt' : id + '.sculta'
      const code = (id === 'coach' ? source('wagon.sculta') + '\n' : '') +
        source('golden/' + file).replace('"sovereign.glb"', '"$' + '{sovereign:file}"')
      expect(digest(code), id).toBe(provenance.sources[id])
    }
    expect(provenance.pages['golden.png']).toBe('ed37471e8191c52a49026648e2cac216f3bf9ea114aa51c91570b00231377f7f')
    expect(digest(read('assets/baked/golden.json'))).toBe('abea4804beba8f0a06c6dab8d8a3958c9fbad41e03ca5cb05603d7c4a5f6c22a')
    expect(provenance.pages['terrain.png']).toBe('7aa2ed4f6f5f1d1983cb2ba2246665fb90ce1817ae7eec1253c1f50e5572a7af')
    expect(digest(read('assets/baked/terrain.json'))).toBe('f8508bfd3ead8f39ca0aa42ed2c8905297556434e5206d396ebb61ddf38e8016')
    expect(digest(read('art/icons/provenance.json'))).toBe('444253de8456ac7614ab87bccbc5f7ee6697da9db27b4c486068c8e0e67b0f83')
    expect(golden.size[0]! * golden.size[1]! * 4).toBe(4366336)
    expect(golden.vehicle).toEqual(stockSpec.sovereign)
    expect(golden.coach).toEqual(stockSpec.coach)
    expect({ sovereign: golden.vehicle, coach: golden.coach }).toEqual(metrics.rollingStock)
    const frames = golden.poses.map(i => golden.models[String(i) as '0'])
    expect(new Set(frames.map(frame => JSON.stringify(frame.layers))).size).toBe(12)
    for (const [key, model] of Object.entries(golden.models)) {
      const spec = metrics.models[(Number.isNaN(+key) ? key : 'sovereign') as keyof typeof metrics.models]
      expect([model.width, model.height], key).toEqual(spec.cell)
      expect(model.pivot).toEqual(spec.pivot)
      expect(model.pitch).toBe(1 / spec.texelsPerMetre)
      expect(model.layers).toHaveLength(spec.layers)
    }
    for (let i = 0; i < 36; ++i) {
      expect(wheels((i + .5) * Math.PI * 600 / 12, golden.vehicle.wheelRadius * 1000)).toBe(i % 12)
    }
  })

  it('pins the Industrial leaf, cargo port and every pose of the Monarch rebuild', () => {
    for (const id of ['monarch', 'rebuild', 'barge', 'folly', 'quay'] as const) {
      const file = id === 'rebuild' ? 'monarch.bd' : id + '.sculta'
      const source = readFileSync(new URL('../art/industrial/' + file, import.meta.url), 'utf8')
        .replaceAll('\r\n', '\n').replace(/\n\s*\|/g, ' |').replace('"monarch.glb"', '"${monarch:file}"')
      expect(createHash('sha256').update(source).digest('hex'), file).toBe(provenance.sources[id])
    }
    expect(terrain.models.terrace.layers).toHaveLength(5)
    expect(terrain.models.terrace.pivot).toEqual(terrain.models.leaf.pivot)
    expect(terrain.models.terrace.width * terrain.models.terrace.pitch * 1000).toBe(leafWidth)
    expect(terrain.models.leaf.pitch).toEqual(terrain.models.meadow.pitch)
    expect(terrain.models.leaf.layers).toHaveLength(5)
    const { width, height, pitch, pivot } = terrain.models.leaf
    expect(width * pitch * 1000).toBe(leafWidth)
    expect(pivot).toEqual([width / 2, height / 2, terrain.models.meadow.pivot[2]])
    expect(freight.rebuild.axles).toEqual(engine.axles)
    expect(freight.rebuild.id).toBe('monarch')
    const frames = freight.poses.map(i => freight.models[('monarch' + i) as 'monarch0'])
    expect(new Set(frames.map(frame => JSON.stringify(frame.layers))).size).toBe(12)
    for (const frame of frames) {
      expect(frame.layers).toHaveLength(48)
      expect(frame.pitch).toBe(1 / 26)
    }
  })

  it('retains distinct driving poses, cargo bundles and timber works on one freight page', () => {
    const models = freight.models
    expect(freight.vehicle.id).toBe('kestrel')
    expect(provenance.texelsPerMetre.kestrel).toBe(26)
    for (const stack of [models[0], models.logs, models.lumber]) expect(stack.pitch).toBe(1 / 26)
    expect(freight.vehicle.axles).toEqual(engine.axles)
    expect(freight.poses).toHaveLength(12)
    const frames = freight.poses.map(i => models[String(i) as '0'])
    for (const [i, frame] of frames.entries()) {
      expect(frame.layers).toHaveLength(46)
      expect(frame.layers).not.toEqual(frames[(i + 1) % frames.length]!.layers)
    }
    expect(models.logs.layers).not.toEqual(models.lumber.layers)
    for (const prop of [models.mill, models.camp, models.market, models.stone, models.pine]) {
      expect(prop.pitch).toBe(1 / 20)
    }
  })

  it('rotates the coupling, lamp and chimney offsets with both yaw and grade', () => {
    const p = { x: 4, y: 1, z: 2, yaw: Math.PI / 2, grade: Math.PI / 6 }
    const q = localPoint(p, 1, .5, 2)
    expect(q.x).toBeCloseTo(3.5)
    expect(q.y).toBeCloseTo(Math.cos(p.grade))
    expect(q.z).toBeCloseTo(2.5 + Math.sqrt(3))
  })
})
