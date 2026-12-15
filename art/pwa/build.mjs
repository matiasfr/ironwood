// Builds Ironwood's Home Screen / PWA icons from app-icon.clipen.
//
//   node art/pwa/build.mjs [--clipen path/to/clipen] [--preview]
//
// app-icon.clipen is split into `// @part` blocks on a 1120×1120 artboard.
// Two variants are composed and rasterised once each by Clipen (strict lint)
// at 2× — the artboard always sits at the origin, because Clipen's PNG
// rasteriser does not offset gradients for a shifted artboard. Each target is
// then cut from its window with an area filter in linear light and written as
// an opaque 8-bit RGB PNG (iOS paints transparent Home Screen pixels black):
//
//   public/apple-touch-icon.png   180  any       plate + brass rim, full bleed
//   public/icon-192.png           192  any
//   public/icon-512.png           512  any
//   public/icon-maskable-512.png  512  maskable  brass roundel and engine inside
//                                                the central 80% safe circle
//
// Pixels depend only on app-icon.clipen, this script and the Clipen binary.
// --preview also writes 1024px copies of both variants to .local/pwa-icon.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, inflateSync } from 'node:zlib'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const flag = process.argv.indexOf('--clipen')
const clipenBin = process.platform === 'win32' ? 'clipen.exe' : 'clipen'
const clipen = flag > 0 ? process.argv[flag + 1]
  : process.env.CLIPEN ?? join(root, 'tools/bin', clipenBin)
const withPreview = process.argv.includes('--preview')
const work = join(root, '.local/pwa-icon')
const out = join(root, 'public')

const ARTBOARD = 1120, SCALE = 2
const ENAMEL = [0x18, 0x3a, 0x32]
const variants = {
  // Window (design px) cut from the artboard; `any` frames the brass rim.
  any: { parts: ['ground', 'frame', 'emblem'], window: { x: 92, y: 80, size: 936 } },
  maskable: { parts: ['ground', 'roundel', 'emblem'], window: { x: 0, y: 0, size: ARTBOARD } },
}
const targets = [
  ['apple-touch-icon.png', 'any', 180],
  ['icon-192.png', 'any', 192],
  ['icon-512.png', 'any', 512],
  ['icon-maskable-512.png', 'maskable', 512],
]

const source = readFileSync(join(here, 'app-icon.clipen'), 'utf8').replace(/\r\n/g, '\n')
const [header, ...blocks] = source.split(/^\/\/ @part /m)
const parts = Object.fromEntries(blocks.map(block => {
  const end = block.indexOf('\n')
  return [block.slice(0, end).trim(), block.slice(end + 1).trim()]
}))

mkdirSync(work, { recursive: true })
mkdirSync(out, { recursive: true })

const rendered = {}
for (const [name, { parts: wanted }] of Object.entries(variants)) {
  const script = [
    `artboard(w=${ARTBOARD}, h=${ARTBOARD}, units="px", bg="#183a32");`,
    header.trim(),
    ...wanted.map(part => {
      if (!parts[part]) throw new Error(`app-icon.clipen has no "// @part ${part}" block`)
      return parts[part]
    }),
  ].join('\n') + '\n'
  const file = join(work, `${name}.clipen`), png = join(work, `${name}.png`)
  writeFileSync(file, script)
  const size = ARTBOARD * SCALE
  const report = execFileSync(clipen, ['eval', '--strict', '--size', `${size}x${size}`, '--png', png, file],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  // The ground and mount deliberately overrun the artboard, so OOB is allowed.
  if (!/SI=0 OPEN_FILL=0 SLIVER=0/.test(report)) throw new Error(`${name}: lint\n${report}`)
  rendered[name] = toLinear(decodePng(readFileSync(png)))
}

const summary = []
for (const [file, variant, size] of targets) {
  const { window } = variants[variant]
  const rgb = resample(rendered[variant], window, size)
  writeFileSync(join(out, file), encodePng(rgb, size))
  summary.push(`${file} ${size}px ${createHash('sha256').update(rgb).digest('hex').slice(0, 12)}`)
}
if (withPreview) {
  for (const [name, { window }] of Object.entries(variants)) {
    writeFileSync(join(work, `preview-${name}.png`), encodePng(resample(rendered[name], window, 1024), 1024))
  }
}
console.log(`${targets.length} icons → public/ (pixel sha256)\n  ${summary.join('\n  ')}`)

// ------------------------------------------------------------------ raster
// Clipen's render, alpha-flattened onto enamel and converted to linear light.
function toLinear({ width, height, channels, data }) {
  const lut = Float64Array.from({ length: 256 }, (_, v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const pixels = new Float64Array(width * height * 3)
  for (let i = 0, o = 0; i < data.length; i += channels, o += 3) {
    const a = channels === 4 ? data[i + 3] / 255 : 1
    for (let k = 0; k < 3; k++) pixels[o + k] = lut[data[i + k]] * a + lut[ENAMEL[k]] * (1 - a)
  }
  return { width, height, pixels }
}

// Area-weighted box filter: every output pixel integrates its exact footprint
// in the 2× render, then is encoded back to sRGB.
function resample({ width, height, pixels }, window, size) {
  const x0 = window.x * SCALE, y0 = window.y * SCALE, step = window.size * SCALE / size
  const spans = origin => Array.from({ length: size }, (_, i) => {
    const from = origin + i * step, to = from + step, taps = []
    for (let p = Math.floor(from); p < to; p++) {
      const weight = Math.min(to, p + 1) - Math.max(from, p)
      if (weight > 1e-9) taps.push([p, weight / step])
    }
    return taps
  })
  const cols = spans(x0), rows = spans(y0)
  if (cols.at(-1).at(-1)[0] >= width || rows.at(-1).at(-1)[0] >= height) throw new Error('window overruns the render')
  // Horizontal pass over the rows the window touches, then vertical.
  const first = Math.floor(y0), last = rows.at(-1).at(-1)[0]
  const band = new Float64Array((last - first + 1) * size * 3)
  for (let y = first; y <= last; y++) {
    for (let x = 0; x < size; x++) {
      const o = ((y - first) * size + x) * 3
      for (const [p, weight] of cols[x]) {
        const i = (y * width + p) * 3
        band[o] += pixels[i] * weight; band[o + 1] += pixels[i + 1] * weight; band[o + 2] += pixels[i + 2] * weight
      }
    }
  }
  const rgb = Buffer.alloc(size * size * 3)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0]
      for (const [p, weight] of rows[y]) {
        const i = ((p - first) * size + x) * 3
        sum[0] += band[i] * weight; sum[1] += band[i + 1] * weight; sum[2] += band[i + 2] * weight
      }
      for (let k = 0; k < 3; k++) {
        const c = Math.min(1, Math.max(0, sum[k]))
        const srgb = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
        rgb[(y * size + x) * 3 + k] = Math.round(srgb * 255)
      }
    }
  }
  return rgb
}

// --------------------------------------------------------------------- PNG
function decodePng(file) {
  if (file.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let width = 0, height = 0, channels = 0
  const idat = []
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8)
    const body = file.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4)
      const depth = body[8], colour = body[9], interlace = body[12]
      channels = colour === 6 ? 4 : colour === 2 ? 3 : 0
      if (depth !== 8 || !channels || interlace) throw new Error(`unsupported PNG (depth ${depth}, colour ${colour})`)
    } else if (type === 'IDAT') idat.push(body)
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels
  const data = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = y * (stride + 1) + 1, row = y * stride
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? data[row + x - channels] : 0
      const up = y ? data[row + x - stride] : 0
      const corner = y && x >= channels ? data[row + x - stride - channels] : 0
      let predicted = 0
      if (filter === 1) predicted = left
      else if (filter === 2) predicted = up
      else if (filter === 3) predicted = (left + up) >> 1
      else if (filter === 4) {
        const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner)
        predicted = a <= b && a <= c ? left : b <= c ? up : corner
      }
      data[row + x] = (raw[line + x] + predicted) & 255
    }
  }
  return { width, height, channels, data }
}

// Opaque truecolour PNG: no alpha channel, unfiltered scanlines, sRGB chunk.
function encodePng(rgb, size) {
  const stride = size * 3, raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ])
}
function chunk(type, body) {
  const head = Buffer.alloc(8), tail = Buffer.alloc(4)
  head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1')
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
  return Buffer.concat([head, body, tail])
}
function crc32(bytes) {
  let crc = ~0
  for (const byte of bytes) {
    crc ^= byte
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return ~crc >>> 0
}
