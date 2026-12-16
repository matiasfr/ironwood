// A fresh production launch per engine. No verification clock, fixture
// pages or internal game access. Match each receipt and replay with Node.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'
import { controls } from '../tests/e2e/table.ts'
import { commissionExpress, goldenPicks, openTerrace } from '../tests/e2e/golden.ts'
import { campaign } from './campaign.ts'
import { sample } from './sample-day.ts'

const phone = process.argv.includes('--phone')
const out = phone ? '.local/measurements/phone' : '.local/measurements'
const runs = phone ? [
  [webkit, 640, 360, 2, 'golden'], [chromium, 640, 360, 2, 'golden'],
] as const : [
  [webkit, 1210, 748, 2, true], [chromium, 1366, 768, 1, false],
  [webkit, 1210, 748, 2, 'golden'], [chromium, 1366, 768, 1, 'golden'],
] as const
await mkdir(out, { recursive: true })
const format = new Intl.NumberFormat('en-US')
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  const base = server.resolvedUrls!.local[0]!
  for (const [engine, width, height, dpr, strategy] of runs) {
    const scenic = !!strategy, golden = strategy === 'golden'
    const expected = campaign(1830, strategy)
    const browser = await engine.launch({ args: engine === chromium && process.platform === 'darwin' ?
      ['--use-gl=angle', '--use-angle=metal'] : [] })
    try {
      const touch = dpr > 1
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch })
      const board = controls(page), choose = (name: string) => board.choose(name, touch)
      const camera = async (name: string) => {
        if (phone) await choose('Camera tools')
        await choose(name)
        if (phone) await choose('Camera tools')
      }
      const errors: string[] = []
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
      page.on('request', req => { if (/^https?:/.test(req.url()) && !req.url().startsWith(base)) errors.push(req.url()) })
      await page.goto(base)
      assert.equal(await page.evaluate(() => '__inspectTable' in window || '__fastSim' in window), false)
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
      for (const name of ['New company', 'Entrepreneur', 'Start company']) await choose(name)
      await choose('Choose Pioneer fair')
      if (phone) {
        await choose('Settings')
        await page.getByLabel('Interface size').selectOption('1.3')
        await choose('Close panel')
      }
      await board.build(touch)
      const days = []
      const orbits = []
      for (const result of expected.days) {
        const { day } = result
        if (day === 2) {
          await choose(scenic ? 'Take Scenic Route' : 'Take Quick Hoist')
          if (scenic) {
            if (phone) {
              await choose('Equipment catalogue')
              await choose('Routes')
              await choose('Preview scenic curve')
            } else await choose('Scenic curve')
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
          await board.button(phone ? 'Connect quay' : 'Visit Copper Quay').waitFor()
          if (scenic) {
            if (phone) await choose('Connect quay')
            else {
              await choose('Visit Copper Quay')
              await choose('Show connection')
            }
            await board.join(touch)
            await board.join(touch, true)
          }
          await choose('Equipment catalogue')
          await choose('Rebuild Chestnut · $2,100')
          await choose('Close panel')
          if (scenic) await choose('Serve quay')
          // The harbor build leaves the camera at the wharf. Compare the
          // same expanded table framing with Monarch in view on both runs.
          await camera('Fit table')
        } else if (day === 5) {
          await choose(scenic ? 'Rank up Station Master to II' : 'Rank up Heavy Hauler to II')
          await choose(scenic ? 'Rank up Heavy Hauler to II' : 'Rank up Station Master to II')
        } else if (day === 6) {
          await choose(scenic ? 'Rank up Station Master to III' : 'Rank up Heavy Hauler to III')
          await choose(scenic ? 'Rank up Scenic Route to II' : 'Rank up Living History to II')
        } else if (day === 7) {
          if (golden) {
            await openTerrace(page, touch)
            await choose('Connect Pavilion')
            await board.join(touch)
            await board.join(touch)
            await choose('Serve Pavilion')
            await choose('Works')
            await choose('Place joinery')
            await choose('Confirm joinery')
            await commissionExpress(page, touch)
          } else {
            await choose('Open the western terrace')
            await choose('Choose Arts & Crafts exhibition')
            await choose('Take Long Haul')
            await choose(scenic ? 'Rank up Night Express to II' : 'Rank up Living History to III')
          }
          await camera('Fit table')
        } else if (day > 7 && golden) await goldenPicks(page, day, touch)
        else if (day === 8) {
          await choose(scenic ? 'Rank up Heavy Hauler to III' : 'Rank up Station Master to III')
          await choose(scenic ? 'Rank up Scenic Route to III' : 'Rank up Long Haul to II')
        } else if (day === 9) {
          await choose(scenic ? 'Rank up Night Express to III' : 'Rank up Long Haul to III')
          await choose(scenic ? 'Rank up Long Haul to II' : 'Rank up Quick Hoist to II')
        }
        let graphics
        if (day > 1) {
          await choose('Settings')
          const spin = day === 4 || day === 7
          await choose(spin ? 'Run 5s spin check' : 'Copy diagnostics')
          const report = JSON.parse(await page.getByLabel('Diagnostics JSON').inputValue())
          assert.equal(report.device.uiScale, phone ? 1.3 : 1)
          assert.equal(report.milestone, 'D2')
          assert.equal(report.rules, 5)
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
          const express = golden && day >= 7
          assert.equal(report.simulation.company.terrace, day >= 7)
          assert.equal(report.simulation.company.pavilionConnected, express)
          assert.equal(report.simulation.company.servingPavilion, express)
          assert.equal(report.simulation.trains.length, express ? 3 : 1)
          if (express) {
            assert.equal(report.simulation.joinery, 'hollow')
            assert.equal(report.simulation.routes, 4)
            assert.equal(report.simulation.trains.find((t: { id: string }) => t.id === 'sovereign').wagons, 2)
          }
          graphics = report.graphics.metrics
          // Nine decoded art sheets, two small palettes and five strata of
          // rail chunks. The western leaf adds three columns to the existing eight.
          assert.equal(graphics.bytes, day >= 7 ? 49234400 : 43393760)
          assert.ok(graphics.draws > 0 && graphics.draws < 40, 'Unexpected table draw count: ' + graphics.draws)
          if (spin) {
            assert.ok(report.simulation.company.expanded && report.simulation.company.rebuilt)
            assert.ok(report.frameTiming.spin5s.samples)
            assert.equal(graphics.vehicles, express ? 9 : 4, 'Fit the entire fleet in the orbit')
            orbits.push({ day, ...report.frameTiming.spin5s, ...graphics, renderer: report.graphics.webgl2.renderer })
          }
          await choose('Close panel')
        }
        if (day === 4) await camera('Follow Monarch')
        if (day === 5 || (golden && day === 8)) await camera('Fit table')
        if (golden && day === 7) {
          await choose('Train orders')
          await choose('The Sovereign')
          await choose('Follow The Sovereign on table')
        }
        const [timing] = await Promise.all([sample(page), (async () => {
          await choose('Dispatch')
          await choose('4×')
        })()])
        assert.deepEqual(await page.locator('.receipt-totals b').allTextContents(),
          ['+$' + format.format(result.net), '+' + format.format(BigInt(result.valuation))])
        assert.ok((await page.locator('.era-account b').textContent())!.startsWith(format.format(BigInt(result.growth)) + ' / '))
        if (day >= 7) {
          const charges = page.locator('.charges')
          assert.equal(await charges.locator('div').filter({ hasText: 'Passenger fares × ' + result.units.passengers }).locator('dd').textContent(),
            '$' + format.format(result.fares))
          assert.equal(await charges.getByText('Fine Millwork × ' + result.units.millwork).count(), 1)
        }
        days.push({ day, hash: result.hash, ...timing, graphics, passengers: result.units.passengers, fares: result.fares, crates: result.units.millwork })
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
      const summary = { browser: engine.name(), version: browser.version(), width, height, dpr, uiScale: phone ? 1.3 : 1, speed: 4,
        build: expected.buildId, content: expected.contentHash, seed: expected.seed, route: expected.route,
        companyId: expected.companyId, difficulty: expected.difficulty,
        days, orbits, hash, result: expected.result, restart: true, errors }
      console.log(engine.name(), 'Victory, restart', hash, orbits)
      await writeFile(out + '/production-d2-' + engine.name() + '-' + expected.route + '.json', JSON.stringify(summary, null, 2) + '\n')
    } finally { await browser.close() }
  }
} finally { await server.close() }
