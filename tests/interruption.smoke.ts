// Use the built site with its ordinary clock. Close a moving railway's page
// without pausing it, then use only the HUD and public backup UI for proof.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium, expect, webkit, type Page } from '@playwright/test'
import { preview } from 'vite'
import { importJSON } from '../src/persistence/schema.ts'
import { hashRun } from '../src/sim/replay.ts'
import { hz, tickMs } from '../src/sim/motion.ts'
import { goldenMorning } from './golden.ts'
import { goldenPicks, importMorning } from './e2e/golden.ts'
import { controls } from './e2e/table.ts'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const base = server.resolvedUrls!.local[0]!
const reports = []
try {
  for (const [engine, width, height] of [[webkit, 1210, 748], [chromium, 640, 360]] as const) {
    const browser = await engine.launch({ args: engine === chromium && process.platform === 'darwin'
      ? ['--use-gl=angle', '--use-angle=metal'] : [] })
    try {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2,
        hasTouch: true, reducedMotion: 'reduce' })
      const errors: string[] = []
      async function visit() {
        const page = await context.newPage()
        page.on('pageerror', error => errors.push(error.message))
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
        await page.goto(base)
        assert.equal(await page.evaluate(() => '__inspectTable' in window || '__fastSim' in window), false)
        return page
      }
      const tick = async (page: Page) => Number(await page.getByRole('progressbar').getAttribute('value'))
      const first = await visit(), start = controls(first)
      for (const action of ['Choose Pioneer fair', 'Mute', 'Settings']) await start.choose(action, true)
      await first.getByLabel('Interface size').selectOption('1.3')
      await start.choose('Close panel', true)
      await start.build(true)
      await start.choose('Dispatch', true)
      await expect.poll(() => tick(first), { timeout: 10000, intervals: [120] }).toBeGreaterThanOrEqual(106)
      const before = await tick(first)
      await first.close()

      const page = await visit(), board = controls(page)
      const tap = (action: string) => board.choose(action, true)
      const backup = async (source: Page) => {
        const b = controls(source), choose = (name: string) => b.choose(name, true)
        await choose('Hobby Room')
        await choose('Backups')
        await expect(source.locator('.backups-page')).toContainText('Saved on this device')
        const [file] = await Promise.all([source.waitForEvent('download'), choose('Export JSON')])
        const result = importJSON(await readFile(await file.path(), 'utf8'))
        await choose('Continue saved run')
        return result
      }
      await expect(board.button('Resume')).toBeVisible()
      const restored = await tick(page)
      // Allow a quarter-second HUD refresh plus a small scheduling margin.
      assert.ok(restored > 0 && restored >= before - 2 * hz - 7 && restored <= before + 9,
        'The recovered cursor was outside the last autosave interval')
      const { session } = await backup(page)
      assert.equal(session.ticks, restored)
      assert.equal(session.rewinds, 2)
      assert.equal(session.phase, 'paused')
      assert.equal(session.speed, 1)
      assert.equal(session.state.difficulty, 'hobbyist')
      assert.equal(await tick(page), restored)
      await tap('Resume')
      await tap('4×')
      const receipt = page.getByRole('dialog', { name: 'Day 1 receipt' })
      await expect(receipt).toBeVisible({ timeout: 18000 })
      const totals = await page.locator('.receipt-totals b').allTextContents()
      await page.reload()
      await expect(receipt).toBeVisible()
      await expect(board.button('Rewind day')).toContainText('2')
      assert.deepEqual(await page.locator('.receipt-totals b').allTextContents(), totals)
      await tap('Plan day 2')
      await tap('Take Scenic Route')
      const after = await backup(page)
      assert.equal(after.session.records.length, 1)
      assert.equal(after.profile.cabinet[0]!.history.daysWorked, 1)
      assert.deepEqual(after.profile.album, [{ id: 'scenic', rank: 1 }])
      assert.equal(after.session.state.day, 2)
      assert.equal(after.session.rewinds, 2)
      // Import a legal dispatch from the same seeded route as the production
      // benchmark. Slow the simulation for the last lifts, then close the
      // tab while the clock is still running. No test hooks or manual pause.
      const reference = goldenMorning('dispatch', 8)
      await importMorning(page, reference)
      assert.ok(reference.dispatch())
      await tap('Dispatch')
      await tap('4×')
      await expect.poll(() => tick(page), { timeout: 16000, intervals: [60] }).toBeGreaterThanOrEqual(572)
      await tap('1×')
      await expect.poll(() => tick(page), { timeout: 6000, intervals: [60] }).toBeGreaterThanOrEqual(614)
      const live = await tick(page)
      await page.close()

      const resumed = await visit(), train = controls(resumed)
      await expect(train.button('Resume')).toBeVisible()
      const saved = await tick(resumed)
      assert.ok(saved >= live - 2 * hz - 7 && saved <= live + 9, 'Stale Golden Age cursor')
      const { session: trip } = await backup(resumed)
      assert.equal(trip.phase, 'paused')
      assert.equal(trip.ticks, saved)
      assert.equal(trip.speed, 1)
      assert.equal(trip.rewinds, 1)
      for (let i = 0; i < saved; i++) reference.advance(tickMs)
      assert.equal(reference.trains[0]!.at, 'joinery')
      assert.ok(['loading', 'unloading'].includes(reference.trains[0]!.activity))
      assert.ok(reference.state.golden!.crafted > 0)
      assert.deepEqual(trip.state, reference.state)
      assert.equal(hashRun(trip.run!), hashRun(reference.run!))
      await train.choose('Resume', true)
      await train.choose('4×', true)
      await expect(resumed.getByRole('dialog', { name: 'Day 8 receipt' })).toBeVisible({ timeout: 12000 })
      while (!reference.completed) reference.advance(200)
      const charges = resumed.locator('.charges')
      await expect(charges).toContainText('Lumber to joinery × 4$416')
      await expect(charges).toContainText('Passenger fares × 15$1,154')
      await resumed.reload()
      await expect(charges).toContainText('Lumber to joinery × 4$416')
      await expect(resumed.locator('.honour')).toContainText('First Class')
      await train.choose('Plan day 9', true)
      await goldenPicks(resumed, 9, true)
      const accepted = await backup(resumed)
      assert.equal(accepted.session.records.length, 8)
      assert.equal(accepted.session.lastHash, reference.lastHash)
      assert.deepEqual(accepted.session.state, goldenMorning('dispatch', 9).state)
      const express = accepted.profile.cabinet.find(e => e.id === 'sovereign')!.history
      assert.equal(express.passengers, 30)
      assert.equal(express.earnedOn.conductor, 8)
      assert.deepEqual(errors, [])
      const golden = { before: live, restored: saved, runHash: hashRun(trip.run!), watches: trip.rewinds,
        crafted: trip.state.golden!.crafted, arrived: trip.state.golden!.arrived, activity: trip.trains[0]!.activity,
        dayHash: accepted.session.lastHash, accepted: accepted.session.records.length, passengers: express.passengers,
        firstClass: express.earnedOn.conductor }
      const report = { browser: engine.name(), version: browser.version(), width, height, dpr: 2,
        before, restored, runHash: hashRun(session.run!), watches: session.rewinds, totals,
        dayHash: after.session.lastHash, accepted: after.session.records.length, badges: after.profile.album, golden, errors }
      reports.push(report)
      console.log(report)
      await context.close()
    } finally { await browser.close() }
  }
  assert.equal(reports[0]!.dayHash, reports[1]!.dayHash)
  assert.equal(reports[0]!.golden.dayHash, reports[1]!.golden.dayHash)
  await mkdir('.local/measurements', { recursive: true })
  await writeFile('.local/measurements/interruption-d2.json', JSON.stringify(reports, null, 2) + '\n')
} finally { await server.close() }
