import { chromium, firefox, webkit } from '@playwright/test'
import { preview } from 'vite'
import { parseArgs } from 'node:util'
import { arch, cpus, platform, release } from 'node:os'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const { values } = parseArgs({ options: {
  browser: { type: 'string', default: 'webkit' },
  passes: { type: 'string', default: '4' },
  frames: { type: 'string', default: '120' },
} })
const passes = Number(values.passes), frames = Number(values.frames)
if (!Number.isSafeInteger(passes) || !Number.isSafeInteger(frames) || passes < 1 || frames < 8) {
  throw new Error('Use an integer --frames of at least eight and a positive --passes.')
}
const engines = { webkit, chromium, firefox }
if (!['all', ...Object.keys(engines)].includes(values.browser)) throw new Error('Choose chromium, firefox, webkit or all.')
const out = '.local/measurements'
const dist = '.local/verification'
await mkdir(out, { recursive: true })
const html = await readFile(dist + '/tests/visual/fixture.html')
const build = createHash('sha256').update(html).digest('hex')
const host = { os: platform() + ' ' + release() + ' ' + arch(), cpu: cpus()[0]?.model }
const server = await preview({ build: { outDir: dist }, preview: { port: 4288, host: '127.0.0.1' } })
try {
  for (const [name, engine] of Object.entries(engines)) {
    if (values.browser !== 'all' && values.browser !== name) continue
    const args = name === 'chromium'
      ? platform() === 'win32'
        ? ['--enable-gpu', '--use-angle=d3d11']
        : platform() === 'darwin'
          ? ['--use-gl=angle', '--use-angle=metal']
          : []
      : []
    const browser = await engine.launch({ args })
    try {
      for (const raw of [false, true]) {
        const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
        const page = await context.newPage()
        const errors: string[] = []
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
        page.on('pageerror', e => errors.push(e.message))
        const atlas = raw ? 'original' : 'packed'
        await page.goto(server.resolvedUrls!.local[0]! + 'tests/visual/fixture.html?scene&' + (raw ? 'raw' : 'fleet'))
        await page.waitForFunction(() => !!window.measurement)
        const { info, modes } = await page.evaluate(() => ({ info: window.measurement.info, modes: window.measurement.modes }))
        const runs = []
        console.log(name, browser.version(), atlas, info.gpu, info.firstFrameSubmitMs, 'ms to first submit')
        for (let pass = 0; pass < passes; pass++) {
          for (const mode of modes) {
            const data = await page.evaluate(({ mode, frames }) => window.measurement.run(mode, frames), { mode, frames })
            runs.push({ pass, ...data })
            console.log(pass, mode, data.fps, 'fps, p95', data.frame.p95, 'ms, CPU p95', data.cpu.p95,
              'ms, GPU p95', data.gpu.ms?.p95 ?? 'unavailable', 'over 50ms', data.over50)
            if (data.minTrainCentres !== undefined && data.minTrainCentres < 12) errors.push('Crowded view too sparse')
            if (data.over50 || errors.length || pass === 0) {
              await page.screenshot({ path: out + '/' + [name, atlas, pass, mode.replaceAll(' ', '-')].join('-') + '.png' })
            }
          }
        }
        const edits = raw ? undefined : await page.evaluate(() => window.measurement.edits(40))
        if (edits && JSON.stringify(edits.before) !== JSON.stringify(edits.after)) errors.push('Resource count changed')
        if (!raw) {
          for (let i = 0; i < 8; i++) {
            await page.evaluate(angle => {
              window.fleet.hide()
              window.tableScene.render('snap', angle / 8)
            }, i)
            await page.screenshot({ path: out + '/' + name + '-angle-' + i + '.png' })
          }
        }
        const report = { build, host, name, version: browser.version(), args, atlas, info, passes, frames, runs, edits, errors }
        await writeFile(out + '/' + name + '-' + atlas + '.json', JSON.stringify(report, null, 2) + '\n')
        await context.close()
        if (errors.length) throw new Error(errors.join('\n'))
      }
    } finally { await browser.close() }
  }
} finally { await server.close() }
