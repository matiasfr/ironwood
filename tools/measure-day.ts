// Measure the shipped game with all HTML controls and the normal clock.
// Unlike the renderer fixture, this includes the actual cost of compositing
// the scenery, HUD and moving labels on each browser and display size.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit, firefox, type Page } from '@playwright/test'
import { preview } from 'vite'
import { baseline, improved, opposing, replay } from '../src/sim/replay.ts'
import { freight } from '../src/content/freight.ts'
import { quantity } from '../src/sim/ledger.ts'
import { controls } from '../tests/e2e/table.ts'

const cases = [
  [webkit, 1920, 1080, 1, 1, baseline],
  [webkit, 1210, 748, 2, 4, opposing],
  [webkit, 640, 360, 2, 4, improved],
  [chromium, 1920, 1080, 1, 4, baseline],
  [firefox, 1366, 768, 1, 4, opposing],
] as const

function sample(page: Page) {
  return page.evaluate(async () => {
    const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
    const started = performance.now(), times: number[] = [], states = new Set<string>()
    while (performance.now() - started < 80000) {
      const now = await frame()
      if (document.querySelector('.train-lines')) {
        times.push(now)
        for (const el of document.querySelectorAll('.train-line')) states.add(el.classList[1]!)
      }
      if (times.length > 1 && document.querySelector('.slip')) {
        const intervals = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b)
        const duration = now - times[0]!
        return {
          seconds: Number((duration / 1000).toFixed(3)), frames: times.length,
          fps: Number((1000 * times.length / duration).toFixed(1)),
          p95Ms: Number(intervals[Math.ceil(.95 * intervals.length) - 1]!.toFixed(2)),
          maxMs: Number(intervals.at(-1)!.toFixed(2)), over50: intervals.filter(i => i > 50).length,
          states: [...states],
        }
      }
    }
    throw new Error('No sunset receipt after 80 s')
  })
}

const out = '.local/measurements'
await mkdir(out, { recursive: true })
const results = []
const server = await preview({ preview: { host: '127.0.0.1', port: 4290 } })
try {
  const url = server.resolvedUrls!.local[0]!
  for (const [engine, width, height, dpr, speed, plan] of cases) {
    const args = engine === chromium
      ? process.platform === 'win32'
        ? ['--enable-gpu', '--use-angle=d3d11']
        : process.platform === 'darwin'
          ? ['--use-gl=angle', '--use-angle=metal']
          : []
      : []
    const browser = await engine.launch({ args })
    try {
      const touch = dpr > 1, errors: string[] = []
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch })
      page.on('pageerror', err => errors.push(err.message))
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
      page.on('request', req => { if (/^https?:/.test(req.url()) && !req.url().startsWith(url)) errors.push(req.url()) })
      await page.goto(url)
      const board = controls(page), choose = (name: string) => board.choose(name, touch)
      await board.pins.nth(1).waitFor()
      // Read the manual-copy field without touching the system clipboard.
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
      if (speed === 1) await board.press('KeyN', 'Enter', 'KeyN', 'Enter', 'Enter', 'KeyM', 'Enter')
      else await board.build(touch)
      if (plan !== baseline) {
        await choose('Train orders')
        await choose(plan === opposing ? 'Commission Kestrel $440' : 'Buy wagon $175')
        await choose('Done')
      }
      if (width > 700) await board.press('KeyF')
      if (speed === 4) await board.press('Digit3')
      const [data] = await Promise.all([sample(page), choose('Dispatch')])
      const expected = replay(1830, plan)
      assert.equal(await page.locator('.observation p').textContent(), expected.observation)
      const format = new Intl.NumberFormat('en-US')
      assert.deepEqual(await page.locator('.receipt-totals b').allTextContents(),
        ['+$' + format.format(expected.net), '+' + format.format(BigInt(expected.valuation))])
      await choose('Plan day 2')
      await choose('Settings')
      await choose('Copy diagnostics')
      const report = JSON.parse(await page.getByLabel('Diagnostics JSON').inputValue())
      const sim = report.simulation
      assert.equal(sim.lastDayHash, expected.hashes.at(-1))
      assert.equal(sim.workingDay, 2)
      assert.equal(sim.cash, expected.cash + freight.dailyGrant)
      assert.equal(sim.valuation, expected.valuation)
      assert.equal(sim.replay1830.contentHash, expected.contentHash)
      assert.equal(sim.trains.length, expected.trains.length)
      for (const [i, t] of expected.trains.entries()) {
        const actual = sim.trains[i]
        assert.equal(actual.id, t.id)
        assert.equal(actual.distanceMm, t.distance)
        assert.equal(actual.reserved, t.block)
        assert.equal(actual.activity, t.activity)
        assert.equal(actual.next, t.next)
        assert.equal(actual.bundles, quantity(t.cargo))
        assert.equal(actual.cargo, t.cargo[0]?.stage)
      }
      assert.deepEqual(errors, [])
      assert.deepEqual(report.errors, [])
      const result = {
        browser: engine.name(), version: browser.version(), width, height, dpr, speed,
        plan: plan === opposing ? 'opposing' : plan === improved ? 'improved' : 'baseline',
        build: expected.buildId, seed: expected.seed, contentHash: expected.contentHash,
        ...data, hash: sim.lastDayHash, units: expected.units, net: expected.net,
        closingCash: expected.cash, valuation: expected.valuation, observation: expected.observation,
        nextMorning: sim.trains, errors,
      }
      console.log(result)
      results.push(result)
    } finally { await browser.close() }
  }
  await writeFile(out + '/production-b.json', JSON.stringify(results, null, 2) + '\n')
} finally { await server.close() }
