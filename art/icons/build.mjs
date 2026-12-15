// Builds Ironwood's UI icon set from icons.clipen.
//
//   node art/icons/build.mjs [--clipen path/to/clipen.exe] [--audit] [--force]
//
// Each `// @icon name` block in icons.clipen is evaluated by Clipen on a 24×24
// artboard (strict lint). The visible geometry is a single filled silhouette;
// its path is compacted (near-flat curves → lines, Douglas–Peucker at
// 0.04px, relative l/h/v commands at 0.01px), written to svg/<name>.svg and spliced
// into src/ui/icons.tsx between the clipen:shapes markers. Unchanged icons are
// served from .audit/.cache.json and changed icons build in parallel. Pass
// --audit to also render 4-panel per-icon audit PNGs and palette contact sheets.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const flag = process.argv.indexOf('--clipen')
const clipenBin = process.platform === 'win32' ? 'clipen.exe' : 'clipen'
const clipen = flag > 0 ? process.argv[flag + 1]
  : process.env.CLIPEN ?? join(root, 'tools/bin', clipenBin)
const withAudit = process.argv.includes('--audit')
const force = process.argv.includes('--force') || withAudit
const audit = join(here, '.audit')
const cachePath = join(audit, '.cache.json')

const source = readFileSync(join(here, 'icons.clipen'), 'utf8')
const [header, ...blocks] = source.split(/^\/\/ @icon /m)
const icons = blocks.map(block => {
  const name = block.slice(0, block.indexOf('\n')).trim()
  return { name, body: block.slice(block.indexOf('\n') + 1).trim() }
})

const run = (args, input) => new Promise((resolveRun, rejectRun) => {
  const child = execFile(clipen, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) rejectRun(new Error(`${err.message}\n${stderr || stdout}`))
    else resolveRun(stdout)
  })
  if (input !== undefined) child.stdin.end(input)
})

const hash = text => createHash('sha256').update(text).digest('hex')
const selfHash = hash(readFileSync(fileURLToPath(import.meta.url), 'utf8'))
const binStat = statSync(clipen)
const envKey = `${selfHash}:${binStat.size}:${binStat.mtimeMs}`

if (withAudit) rmSync(audit, { recursive: true, force: true })
mkdirSync(audit, { recursive: true })
mkdirSync(join(here, 'svg'), { recursive: true })

let cache = {}
if (!force && existsSync(cachePath)) {
  try {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8'))
    if (parsed.envKey === envKey) cache = parsed.icons ?? {}
  } catch {}
}

const nextCache = {}
const shapes = {}
let built = 0
const concurrency = Math.max(1, Math.min(availableParallelism(), icons.length))
let cursor = 0

async function buildIcon({ name, body }) {
  const script = `artboard(w=24, h=24, units="px", bg="#1c3932");\n${header.trim()}\n${body}\n`
  const key = hash(script)
  const svgPath = join(here, 'svg', `${name}.svg`)
  const cached = cache[name]
  if (!force && cached?.key === key && existsSync(svgPath)) {
    const expectedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="${cached.d}"/></svg>\n`
    if (readFileSync(svgPath, 'utf8') === expectedSvg) {
      shapes[name] = cached.d
      nextCache[name] = cached
      return
    }
  }
  built++
  const dir = join(audit, name)
  mkdirSync(dir, { recursive: true })
  const outputs = withAudit ? 'svg_compact,audit_png' : 'svg_compact'
  const report = await run(['eval', '--strict', '--size', '480x480', '--out', outputs, '--out-dir', dir], script)
  if (!/SI=0 OPEN_FILL=0 SLIVER=0 OOB=0/.test(report)) throw new Error(`${name}: lint\n${report}`)
  const svg = readFileSync(join(dir, 'output.min.svg'), 'utf8')
  const paths = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map(m => m[1])
  if (paths.length !== 1) throw new Error(`${name}: expected one visible shape, got ${paths.length}`)
  const d = compact(paths[0])
  writeFileSync(svgPath, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="${d}"/></svg>\n`)
  // Round-trip the shipped path through Clipen's importer: the compacted
  // outline must keep its holes and match the authored area within 1%.
  const area = text => Number(text.match(/^  \w+: .*area=([\d.]+)/m)?.[1])
  const shipped = area(await run(['import', svgPath, '--svg', join(dir, 'shipped.svg')]))
  const authored = area(report.split('\n').find(line => line.startsWith('  icon:')))
  if (!(Math.abs(shipped - authored) / authored < 0.01)) throw new Error(`${name}: shipped area ${shipped} ≠ authored ${authored}`)
  shapes[name] = d
  nextCache[name] = { key, d }
}

await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < icons.length) await buildIcon(icons[cursor++])
}))

writeFileSync(cachePath, JSON.stringify({ envKey, icons: nextCache }, null, 2) + '\n')

// Contact sheet: the same Clipen geometry, renamed per icon and laid out on
// three palette rows (enamel green, brass button, railway ticket).
if (withAudit) {
  const palettes = [['#1c3932', '#f8edcf'], ['#ebbc69', '#352718'], ['#f3dfb3', '#8d5027']]
  const cell = 30, cols = icons.length
  let sheet = `artboard(w=${cols * cell}, h=${palettes.length * cell}, units="px", bg="#0f1d19");\n${header.trim()}\n`
  palettes.forEach(([bg, ink], row) => {
    sheet += `row${row} = rect(${cols * cell}, ${cell}, at=(0, ${row * cell})) | fill("${bg}") | no_stroke();\n`
    icons.forEach(({ name, body }, col) => {
      const prefix = `r${row}_${name}_`
      const local = [...body.matchAll(/^\s*(\w+)\s*=/gm)].map(m => m[1])
      let renamed = body
      for (const id of local) renamed = renamed.replace(new RegExp(`\\b${id}\\b`, 'g'), prefix + id)
      renamed = renamed.replace(new RegExp(`\\b${prefix}icon\\b\\s*=([^;]*);`),
        (_, expr) => `${prefix}icon =${expr} | move(${col * cell + 3}, ${row * cell + 3}) | fill("${ink}");`)
      sheet += renamed.replaceAll('"$ink"', `"${ink}"`) + '\n'
    })
  })
  writeFileSync(join(audit, 'sheet.clipen'), sheet)
  await Promise.all([
    run(['eval', '--size', `${cols * cell * 3}x${palettes.length * cell * 3}`, '--png', join(audit, 'sheet.png'), join(audit, 'sheet.clipen')]),
    run(['eval', '--size', `${cols * cell}x${palettes.length * cell}`, '--png', join(audit, 'sheet-1x.png'), join(audit, 'sheet.clipen')]),
  ])
}

const target = join(root, 'src/ui/icons.tsx')
const tsx = readFileSync(target, 'utf8')
const table = icons.map(({ name }) => `  ${name}: '${shapes[name]}',`).join('\n')
const markers = /(\/\/ <clipen:shapes>)[\s\S]*?(\n[ ]*\/\/ <\/clipen:shapes>)/
if (!markers.test(tsx)) throw new Error('clipen:shapes markers not found in src/ui/icons.tsx')
const next = tsx.replace(markers, (_, open, close) => `${open}\n${table}${close}`)
if (next !== tsx) writeFileSync(target, next)
// Stable across path separators, checkout line endings and parallel build order.
const stamp = {
  source: hash(source.replaceAll('\r\n', '\n')),
  builder: hash(readFileSync(fileURLToPath(import.meta.url), 'utf8').replaceAll('\r\n', '\n')),
  paths: Object.fromEntries(icons.map(({ name }) => [name, hash(shapes[name])])),
}
writeFileSync(join(here, 'provenance.json'), JSON.stringify(stamp, null, 2) + '\n')
const bytes = Object.values(shapes).reduce((n, d) => n + d.length, 0)
console.log(`${icons.length} icons (${built} built, ${icons.length - built} cached), ${bytes} path bytes → src/ui/icons.tsx, art/icons/svg${withAudit ? ', art/icons/.audit' : ''}`)

// ---------------------------------------------------------------- compaction
function compact(d) {
  return parse(d).map(ring => simplify(ring, 0.04)).map(ring => {
    const q = ring.map(([x, y]) => [Math.round(x * 100), Math.round(y * 100)])
    let out = 'M' + list([q[0][0], q[0][1]]), cmd = 'M'
    for (let i = 1; i < q.length; i++) {
      const dx = q[i][0] - q[i - 1][0], dy = q[i][1] - q[i - 1][1]
      if (!dx && !dy) continue
      const [next, args] = !dy ? ['h', [dx]] : !dx ? ['v', [dy]] : ['l', [dx, dy]]
      out += (next === cmd ? joiner(out, args[0]) : next) + list(args)
      cmd = next
    }
    return out + 'z'
  }).join('')
}
// Numbers in hundredths → shortest SVG text, with separators only where needed.
function list(values) {
  return values.reduce((text, v) => text + (text ? joiner(text, v) : '') + num(v), '')
}
function joiner(text, v) {
  const s = num(v), last = text.slice(text.lastIndexOf(text.match(/[-\d.]+$/)?.[0] ?? '') || 0)
  if (/[a-zA-Z]$/.test(text) || s.startsWith('-')) return ''
  return s.startsWith('.') && /\.\d*$/.test(last) ? '' : ' '
}
function num(n) { return (n / 100).toString().replace(/^(-?)0\./, '$1.') }
function parse(d) {
  const tokens = d.match(/[MLCZmlcz]|-?\d*\.?\d+(?:e-?\d+)?/g)
  const rings = []; let ring = null, cmd = '', i = 0, at = [0, 0]
  const read = () => Number(tokens[i++])
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++]
    if (cmd === 'M') { ring = [[read(), read()]]; rings.push(ring); at = ring[0]; cmd = 'L' }
    else if (cmd === 'L') { at = [read(), read()]; ring.push(at) }
    else if (cmd === 'C') {
      const c1 = [read(), read()], c2 = [read(), read()], p = [read(), read()]
      for (let s = 1; s <= 8; s++) ring.push(bezier(at, c1, c2, p, s / 8))
      at = p
    } else if (cmd === 'Z') { cmd = '' }
    else throw new Error(`unsupported path command ${cmd} in ${d.slice(0, 60)}`)
  }
  return rings.map(r => {
    const a = r[0], b = r[r.length - 1]
    return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6 ? r.slice(0, -1) : r
  })
}
function bezier(a, b, c, d, t) {
  const u = 1 - t
  return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])
}
function simplify(ring, tol) {
  // Douglas–Peucker on a closed ring, anchored at the two most distant points.
  let far = 0, best = -1
  for (let i = 1; i < ring.length; i++) {
    const dist = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1])
    if (dist > best) { best = dist; far = i }
  }
  const half = (from, to) => {
    const pts = []; for (let i = from; i !== to; i = (i + 1) % ring.length) pts.push(ring[i])
    pts.push(ring[to]); return dp(pts, tol)
  }
  const a = half(0, far), b = half(far, 0)
  return [...a.slice(0, -1), ...b.slice(0, -1)]
}
function dp(pts, tol) {
  if (pts.length < 3) return pts
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1]
  const len = Math.hypot(bx - ax, by - ay) || 1e-9
  let index = 0, max = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const dist = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len
    if (dist > max) { max = dist; index = i }
  }
  if (max <= tol) return [pts[0], pts[pts.length - 1]]
  return [...dp(pts.slice(0, index + 1), tol).slice(0, -1), ...dp(pts.slice(index), tol)]
}
