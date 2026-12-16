// A fresh production launch per engine. No verification clock, fixture
// pages or internal game access. Match each receipt and replay with Node.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'
import { controls } from '../tests/e2e/table.ts'
import { campaign } from './campaign.ts'
import { sample } from './sample-day.ts'

const out = '.local/measurements'
await mkdir(out, { recursive: true })
const format = new Intl.NumberFormat('en-US')
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  const base = server.resolvedUrls!.local[0]!
  for (const [engine, width, height, dpr, scenic] of [
    [webkit, 1210, 748, 2, true], [chromium, 1366, 768, 1, false],
  ] as const) {
    const expected = campaign(1830, scenic)
    const browser = await engine.launch({ args: engine === chromium && process.platform === 'darwin' ?
      ['--use-gl=angle', '--use-angle=metal'] : [] })
    try {
      const touch = dpr > 1
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch })
      const board = controls(page), choose = (name: string) => board.choose(name, touch)
      const errors: string[] = []
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
      page.on('request', req => { if (/^https?:/.test(req.url()) && !req.url().startsWith(base)) errors.push(req.url()) })
      await page.goto(base)
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
      for (const name of ['New company', 'Entrepreneur', 'Start company']) await choose(name)
      await choose('Choose Pioneer fair')
      await board.build(touch)
      const days = []
      let orbit
      for (const result of expected.days) {
        const { day } = result
        if (day === 2) {
          await choose(scenic ? 'Take Scenic Route' : 'Take Quick Hoist')
          if (scenic) {
            await choose('Scenic curve')
            await choose('Confirm track')
          }
          await choose('Train orders')
          await choose('Buy wagon $175')
          await choose('Done')
        } else if (day === 3) await choose(scenic ? 'Take Station Master' : 'Take Heavy Hauler')
        else if (day === 4) {
          await choose('Open the eastern leaf')
          await choose(scenic ? 'Choose Steamship launch' : 'Choose Great station roof')
          await choose(scenic ? 'Take Heavy Hauler' : 'Take Station Master')
          await choose(scenic ? 'Take Night Express' : 'Take Living History')
          await board.button('Visit Copper Quay').waitFor()
          if (scenic) {
            await choose('Visit Copper Quay')
            await choose('Show connection')
            await board.join(touch)
            await board.join(touch, true)
          }
          await choose('Equipment catalogue')
          await choose('Rebuild Chestnut · $2,100')
          await choose('Close panel')
          if (scenic) await choose('Serve quay')
          // The harbor build leaves the camera at the wharf. Compare the
          // same expanded table framing with Monarch in view on both runs.
          await choose('Fit table')
        } else if (day === 5) {
          await choose(scenic ? 'Rank up Station Master to II' : 'Rank up Heavy Hauler to II')
          await choose(scenic ? 'Rank up Heavy Hauler to II' : 'Rank up Station Master to II')
        } else if (day === 6) {
          await choose(scenic ? 'Rank up Station Master to III' : 'Rank up Heavy Hauler to III')
          await choose(scenic ? 'Rank up Scenic Route to II' : 'Rank up Living History to II')
        }
        if (day > 1) {
          await choose('Settings')
          await choose(day === 4 ? 'Run 5s spin check' : 'Copy diagnostics')
          const report = JSON.parse(await page.getByLabel('Diagnostics JSON').inputValue())
          assert.equal(report.milestone, 'D1')
          assert.equal(report.build, expected.buildId)
          assert.equal(report.contentHash, expected.contentHash)
          assert.equal(report.storage.failed, false)
          assert.ok(report.storage.generation > 0)
          assert.equal(report.simulation.company.companyId, expected.companyId)
          assert.equal(report.simulation.company.difficulty, expected.difficulty)
          assert.equal(report.simulation.trains[0].history.daysWorked, day - 1)
          assert.equal(report.simulation.lastDayHash, expected.days[day - 2]!.hash)
          assert.equal(report.simulation.company.acceptedDays, day - 1)
          assert.equal(report.simulation.company.routeLengthMm, result.length)
          assert.deepEqual(report.simulation.company.badges, result.badges)
          assert.equal(report.simulation.company.slots, result.slots)
          assert.equal(report.simulation.company.servingQuay, result.quay)
          assert.equal(report.simulation.company.quayConnected, result.quay)
          assert.deepEqual(report.errors, [])
          if (day === 4) {
            assert.ok(report.simulation.company.expanded && report.simulation.company.rebuilt)
            assert.ok(report.frameTiming.spin5s.samples)
            assert.equal(report.graphics.metrics.vehicles, 4, 'Fit Monarch, two wagons and the guard van in the orbit')
            orbit = { ...report.frameTiming.spin5s, ...report.graphics.metrics, renderer: report.graphics.webgl2.renderer }
          }
          await choose('Close panel')
        }
        if (day === 4) await choose('Follow Monarch')
        if (day === 5) await choose('Fit table')
        const [timing] = await Promise.all([sample(page), (async () => {
          await choose('Dispatch')
          await choose('4×')
        })()])
        assert.deepEqual(await page.locator('.receipt-totals b').allTextContents(),
          ['+$' + format.format(result.net), '+' + format.format(BigInt(result.valuation))])
        assert.ok((await page.locator('.era-account b').textContent())!.startsWith(format.format(BigInt(result.growth)) + ' / '))
        days.push({ day, hash: result.hash, ...timing })
        console.log(engine.name(), expected.route, day, timing.seconds + 's', timing.fps + 'fps', result.hash)
        await choose(day % 3 === 0 ? 'Accept day' : 'Plan day ' + (day + 1))
      }
      await page.getByRole('dialog', { name: 'Victory' }).waitFor()
      const hash = await page.locator('.decision code').textContent()
      assert.equal(hash, expected.finalHash)
      await choose('Restart')
      await choose('Choose Canal timber tender')
      await board.pins.nth(1).waitFor()
      assert.equal(await board.pins.count(), 2)
      assert.deepEqual(errors, [])
      const summary = { browser: engine.name(), version: browser.version(), width, height, dpr, speed: 4,
        build: expected.buildId, content: expected.contentHash, seed: expected.seed, route: expected.route,
        companyId: expected.companyId, difficulty: expected.difficulty,
        days, orbit, hash, result: expected.result, restart: true, errors }
      console.log(engine.name(), 'Victory, restart', hash, orbit)
      await writeFile(out + '/production-d1-' + engine.name() + '.json', JSON.stringify(summary, null, 2) + '\n')
    } finally { await browser.close() }
  }
} finally { await server.close() }
