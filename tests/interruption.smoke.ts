// Use the built site with its ordinary clock. Close a moving railway's page
// without pausing it, then use only the HUD and public backup UI for proof.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium, expect, webkit, type Page } from '@playwright/test'
import { preview } from 'vite'
import { importJSON } from '../src/persistence/schema.ts'
import { hashRun } from '../src/sim/replay.ts'
import { hz } from '../src/sim/motion.ts'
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
      const backup = async () => {
        await tap('Hobby Room')
        await tap('Backups')
        await expect(page.locator('.backups-page')).toContainText('Saved on this device')
        const [file] = await Promise.all([page.waitForEvent('download'), tap('Export JSON')])
        const result = importJSON(await readFile(await file.path(), 'utf8'))
        await tap('Continue saved run')
        return result
      }
      await expect(board.button('Resume')).toBeVisible()
      const restored = await tick(page)
      // Allow a quarter-second HUD refresh plus a small scheduling margin.
      assert.ok(restored > 0 && restored >= before - 2 * hz - 7 && restored <= before + 9,
        'The recovered cursor was outside the last autosave interval')
      const { session } = await backup()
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
      const after = await backup()
      assert.equal(after.session.records.length, 1)
      assert.equal(after.profile.cabinet[0]!.history.daysWorked, 1)
      assert.deepEqual(after.profile.album, [{ id: 'scenic', rank: 1 }])
      assert.equal(after.session.state.day, 2)
      assert.equal(after.session.rewinds, 2)
      assert.deepEqual(errors, [])
      const report = { browser: engine.name(), version: browser.version(), width, height, dpr: 2,
        before, restored, runHash: hashRun(session.run!), watches: session.rewinds, totals,
        dayHash: after.session.lastHash, accepted: after.session.records.length, badges: after.profile.album, errors }
      reports.push(report)
      console.log(report)
      await context.close()
    } finally { await browser.close() }
  }
  assert.equal(reports[0]!.dayHash, reports[1]!.dayHash)
  await mkdir('.local/measurements', { recursive: true })
  await writeFile('.local/measurements/interruption-d1.json', JSON.stringify(reports, null, 2) + '\n')
} finally { await server.close() }
