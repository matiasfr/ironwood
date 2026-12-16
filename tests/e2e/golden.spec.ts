import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { campaign } from '../../tools/campaign.ts'
import { Session } from '../../src/session/session.ts'
import { importJSON } from '../../src/persistence/schema.ts'
import { visitInfo } from '../../src/content/table.ts'
import { View } from '../../src/render/camera.ts'
import { stopNames } from '../../src/content/freight.ts'
import { goldenMorning } from '../golden.ts'
import { auditDrawing } from '../visual/drawing.ts'
import { auditNameplates } from '../visual/nameplates.ts'
import { commissionExpress, goldenGazette, goldenPicks, importMorning, openTerrace } from './golden.ts'
import { controls, expect, test } from './table.ts'

async function snapshot(page: Page) {
  await page.waitForFunction(() => window.__inspectTable && window.__inspectTable().storage.pending === 0)
  const state = await page.evaluate(() => window.__inspectTable())
  expect(state.storage.error).toBe('')
  expect(state.storage.fallback).toBe(false)
  return state.simulation
}

async function largeType(page: Page) {
  const { choose } = controls(page)
  await choose('Settings')
  await page.getByLabel('Interface size').selectOption('1.3')
  await choose('Close panel')
}

async function checkTray(page: Page) {
  const wells = page.locator('.strip .well')
  await expect(wells).toHaveCount(5)
  const problems = await page.evaluate(() => {
    const tray = document.querySelector('.badge-tray')!
    const t = tray.getBoundingClientRect()
    const buttons = [...tray.querySelectorAll('button')]
    const faults: string[] = []
    if (t.left < 0 || t.right > innerWidth || t.top < 0 || t.bottom > innerHeight) faults.push('off screen')
    const trophy = document.querySelector('.accounts .room-key')!.getBoundingClientRect()
    for (const el of document.querySelectorAll('.worth small, .worth b')) {
      const b = el.getBoundingClientRect()
      if (b.right > trophy.left || el.scrollWidth > el.clientWidth + 1) faults.push('account spills into room key')
    }
    const boxes = tray.querySelectorAll('.well, .shop-key')
    let last = t.left
    for (const box of boxes) {
      const b = box.getBoundingClientRect()
      if (b.left < last || b.right > t.right) faults.push('overlap')
      last = b.right
      if (!box.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) faults.push('covered')
    }
    for (const button of buttons) if (button.offsetWidth < 44 || button.offsetHeight < 44) faults.push('small target')
    for (const el of document.querySelectorAll('main > .plaque, main > .objective')) {
      const b = el.getBoundingClientRect()
      if (b.width && b.height && t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top) faults.push(el.className)
    }
    return faults
  })
  expect(problems).toEqual([])
  expect((await page.evaluate(auditNameplates, stopNames)).errors).toEqual([])
}

test.use({ hasTouch: true, reducedMotion: 'reduce' })
test.describe('1910 terrace', () => {
  test.use({ viewport: { width: 1210, height: 748 }, deviceScaleFactor: 2 })

  test('from 1830 to 1910 by touch, build both branches, carry passengers, recover a live Joinery transfer and close the ledger', async ({ page, board }) => {
    test.setTimeout(110_000)
    const expected = campaign(1830, 'golden')
    // The plan hash preserves the direction in which a section was built.
    // Independently replay the reverse approach, then check all nine days
    // against the forward reference too.
    const edits = expected.snapshot.edits.map(cmd => cmd.kind === 'build' && cmd.from === 'hill'
      ? { ...cmd, from: cmd.to, to: cmd.from } : cmd)
    const reversed = Session.recover({ ...expected.snapshot, edits })
    expect(reversed.records.map(d => d.hash)).toEqual(expected.days.map(d => d.hash))
    await largeType(page)
    await expect(board.button('Place sawmill')).toBeVisible()
    await expect(board.button('Works')).toHaveCount(0)
    await goldenGazette(page)
    await expect(page.locator('.newsprint')).toContainText('Willowmere · 1910')
    await expect(page.locator('.newsprint')).toContainText('1,250,000')
    await expect(page.locator('.newsprint')).toContainText('Slot V unlocked')
    const { choose } = await openTerrace(page, true)
    await expect(page.locator('.day-no b')).toHaveText('7/9')
    await checkTray(page)
    await choose('Visit Grand Pavilion')
    const pavilion = page.getByRole('region', { name: 'Grand Pavilion station' })
    await expect(pavilion).toContainText('passengers waiting')
    await expect(pavilion).toContainText('to Pine Ridge')
    await expect(pavilion).toContainText('to Alderbrook')
    await choose('Show connection')
    await expect(board.button('Auto-route')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-pin="terrace"]')).toBeVisible()
    await page.touchscreen.tap(...await board.point(1))
    await page.touchscreen.tap(...await board.point(0))
    await choose('Confirm track')
    await expect(page.locator('[data-pin="wood"]')).toBeVisible()
    await board.join(true)
    await choose('Serve Pavilion')
    // The east apron was an approach pin. Once built it belongs to the
    // Pavilion again, even beyond the wall of the ticket office.
    await choose('Fit table')
    const fitted = new View()
    fitted.terrace = fitted.expanded = true
    fitted.resize(1210, 748, 76, 96)
    fitted.home()
    const apron = visitInfo.pavilion.platform
    const target = fitted.project(apron.x / 1000 + 2.36, (apron.y - apron.h / 2 + 192) / 1000, .135)
    await page.touchscreen.tap(target.x, target.y)
    await expect(pavilion).toBeVisible()
    await choose('Close Grand Pavilion plaque')
    await choose('Works')
    await expect(page.locator('.works-card')).toHaveCount(2)
    await choose('Place joinery')
    await expect(page.locator('.plot-choice')).toContainText('Hollow Hill')
    await choose('Preview Brook Meadow')
    await expect(board.button('Confirm joinery')).toBeDisabled()
    await expect(board.status).toContainText('occupies')
    await choose('Preview Orchard Bank')
    await expect(board.button('Confirm joinery')).toBeDisabled()
    await expect(board.status).toContainText('overlap')
    await choose('Preview Hollow Hill')
    await choose('Confirm joinery')
    await choose('Works')
    await choose('Sell joinery')
    await choose('Close panel')
    await expect(page.locator('[data-place=joinery]')).toHaveCount(0)
    await choose('Undo')
    await expect(page.locator('[data-place=joinery]')).toHaveCount(1)
    await choose('Redo')
    await expect(page.locator('[data-place=joinery]')).toHaveCount(0)
    await choose('Undo')
    await commissionExpress(page, true)
    await choose('Fit table')
    await checkTray(page)
    const departure = await snapshot(page)
    expect(departure.state).toEqual(goldenMorning().state)
    await choose('Train orders')
    await expect(page.locator('.fleet button:not(.follow-engine)')).toHaveText(['Monarch', 'Kestrel', 'The Sovereign'])
    await choose('The Sovereign')
    await expect(page.locator('.ticket-board')).toContainText('2 Clerestory Coaches')
    await expect(page.locator('.stops')).toContainText('Grand Pavilion')
    await choose('Monarch')
    await expect(page.locator('.stops')).toContainText('Load Fine Millwork')
    await choose('Done')
    await board.hold(741, 36)
    await choose('Dispatch')
    await choose('4×')
    await board.until(741)
    await choose('Inspect train orders')
    await choose('The Sovereign')
    await expect(page.locator('.ticket-board')).toContainText('from Grand Pavilion')
    await expect(page.locator('.consist')).toContainText('12 / 12 seats')
    await choose('Back to table')
    await board.sunset(true)
    await expect(page.locator('.charges')).toContainText('Passenger fares × 15$870')
    await expect(board.button('Rewind day')).toBeEnabled()
    await page.locator('.consignments summary').tap()
    await expect(page.locator('.consignment').filter({ hasText: 'The Sovereign → Grand Pavilion' })).toHaveCount(2)
    await choose('Plan day 8')
    await goldenPicks(page, 8, true)
    await choose('Find on map')
    await page.getByRole('searchbox').fill('Timber Joinery')
    await page.locator('button[data-visit="joinery"]').tap()
    const works = page.getByRole('region', { name: 'Timber Joinery' })
    await expect(works).toContainText('Lumber $104 / bundle')
    await board.hold(569, 16)
    await choose('Dispatch')
    await choose('4×')
    await board.until(569)
    await expect(works.locator('.station-state')).toHaveText('Crafting · 71% · 2 lumber · 1 crate')
    await choose('Close Timber Joinery plaque')
    await board.until(602)
    await choose('Pause')
    const stopped = await snapshot(page)
    expect(stopped.state.golden!.crafted).toBeGreaterThan(0)
    expect(stopped.state.golden!.arrived).toBeGreaterThan(15)
    await page.reload()
    await expect(board.button('Resume')).toBeVisible()
    expect(await snapshot(page)).toEqual(stopped)
    await board.hold(880)
    await choose('Resume')
    await board.sunset(true)
    await expect(page.locator('.charges')).toContainText('Lumber to joinery × 4$416')
    await expect(page.locator('.honour')).toContainText('First Class')
    await expect(page.locator('.observation p')).toContainText('The Joinery paid for 4 bundles of lumber.')
    await expect(page.locator('.aboard')).toContainText('4 crates of Fine Millwork to Copper Quay')
    await choose('Plan day 9')
    await goldenPicks(page, 9, true)
    await board.hold(277)
    await choose('Dispatch')
    await choose('4×')
    await board.until(277)
    await expect(page.locator('.strip .well').last().locator('.fired')).toBeVisible()
    await board.sunset(true)
    await expect(page.locator('.charges')).toContainText('Fine Millwork × 4$1,972')
    await expect(page.locator('.charges')).toContainText('Passenger fares × 24$1,932')
    await expect(page.locator('.era-account')).toContainText('Willowmere regatta · 8/6 · +$850')
    await page.locator('.consignments summary').tap()
    await expect(page.locator('.consignment').filter({ hasText: 'Logs → Lumber → Fine Millwork' })).toHaveCount(4)
    await choose('Accept day')
    await expect(page.locator('.decision code')).toHaveText(reversed.resultHash)
    await choose('Hobby Room')
    await expect(page.locator('.record')).toContainText('Victory · 9 days')
    await expect(page.locator('.record')).toContainText('Golden Age')
    await choose('Cabinet')
    await expect(page.locator('.display-case')).toContainText('The Sovereign')
    await expect(page.locator('.service-book')).toContainText('Passengers54')
    await expect(page.locator('.service-book')).toContainText('First ClassDay 8')
    await expect(page.locator('.service-book')).not.toContainText('Logs hauled')
    await page.getByRole('button', { name: /^Monarch ·/ }).tap()
    await expect(page.locator('.service-book')).toContainText('Fine Millwork4 crates')
    await choose('Badge album')
    await expect(page.locator('.album-pin')).toHaveCount(16)
    await choose('Master Joiner · Gold')
    await expect(page.locator('.badge-detail')).toContainText('Gold ✓')
    await choose('Backups')
    const [download] = await Promise.all([page.waitForEvent('download'), choose('Export JSON')])
    const file = importJSON(await readFile(await download.path(), 'utf8'))
    expect(file.session.resultHash).toBe(reversed.resultHash)
    expect(file.profile.campaigns[0]).toMatchObject({ days: 9, era: 2, outcome: 'victory' })
    expect(file.profile.cabinet.find(e => e.id === 'sovereign')!.history.passengers).toBe(54)
    expect(file.profile.album).toContainEqual({ id: 'joiner', rank: 3 })
  })
})

for (const [name, width, height, deviceScaleFactor] of [
  ['desktop', 1366, 768, 1], ['iPad', 1210, 748, 2], ['phone', 640, 360, 2],
] as const) test.describe(name + ' at 130%', () => {
  test.use({ viewport: { width, height }, deviceScaleFactor })
  test('express purchases, three-engine draw calls and closing actions stay readable', async ({ page, board }) => {
    const tap = (name: string) => board.choose(name, true)
    await importMorning(page, goldenMorning('planning'))
    await largeType(page)
    await tap('Equipment catalogue')
    for (const label of ['Commission The Sovereign $1,450', 'Attach Clerestory Coach $320']) {
      const key = board.button(label)
      await expect(key).toBeEnabled()
      // These two keys have crimson enamel. The brass .choice rule must
      // never force dark ink and a pale text shadow onto them.
      expect.soft(await key.evaluate(el => getComputedStyle(el).color)).toBe('rgb(255, 242, 205)')
      await key.tap()
    }
    await tap('Close panel')
    await importMorning(page, goldenMorning('dispatch', 8))
    if (width === 640) await tap('Camera tools')
    await tap('Fit table')
    if (width === 640) await tap('Camera tools')
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await tap('Settings')
    await tap('Copy diagnostics')
    const report = JSON.parse(await page.getByLabel('Diagnostics JSON').inputValue())
    expect(report.device.uiScale).toBe(1.3)
    expect(report.graphics.metrics.bytes).toBe(49234400)
    expect.soft(report.graphics.metrics.draws).toBeLessThan(40)
    await tap('Close panel')
    for (const day of [8, 9]) {
      await board.hold(880)
      await tap('Dispatch')
      await tap('4×')
      await page.locator('.slip').waitFor()
      const bottom = await page.locator('.receipt-actions').evaluate(row =>
        Math.ceil(row.getBoundingClientRect().bottom - row.closest('dialog')!.getBoundingClientRect().bottom))
      expect.soft(bottom, 'day ' + day + ' buttons below receipt edge').toBeLessThanOrEqual(0)
      await tap(day === 8 ? 'Plan day 9' : 'Accept day')
      if (day === 8) await goldenPicks(page, 9, true)
    }
    await expect(page.locator('.decision h2')).toHaveText('Victory')
    await expect(page.locator('.decision h2')).toBeInViewport({ ratio: 1 })
    await expect(board.button('Restart')).toBeInViewport({ ratio: 1 })
  })

  test('Slot V, both works and sixteen badge details fit their cases', async ({ page, board }) => {
    await importMorning(page, goldenMorning('dispatch', 9))
    await largeType(page)
    await checkTray(page)
    await board.choose('Works', true)
    await expect(page.getByRole('dialog', { name: 'Works' })).toBeVisible()
    await expect(page.locator('.works-card')).toHaveCount(2)
    await board.choose('Move joinery', true)
    const plots = page.locator('.plot-pin:visible')
    await expect(plots).toHaveCount(3)
    expect(await page.evaluate(auditDrawing)).toEqual([])
    await board.choose('Preview Brook Meadow', true)
    await expect(board.status).toContainText('occupies')
    await expect(board.button('Confirm joinery')).toBeDisabled()
    expect(await page.evaluate(auditDrawing)).toEqual([])
    await board.choose('Preview Orchard Bank', true)
    await expect(board.status).toContainText('overlap')
    await expect(page.locator('.plot-choice')).toContainText('Unavailable')
    if (width === 640) await board.choose('Camera tools', true)
    await board.choose('Fit table', true)
    if (width === 640) await board.choose('Camera tools', true)
    await expect(plots).toHaveCount(3)
    // Chromium retains the depress animation for a moment after a tap.
    await expect.poll(() => page.evaluate(auditDrawing)).toEqual([])
    await board.choose('Preview Hollow Hill', true)
    await expect(board.button('Preview Hollow Hill')).toHaveAttribute('aria-pressed', 'true')
    if (width === 1210) {
      await page.setViewportSize({ width: 640, height: 360 })
      await expect.poll(() => page.evaluate(auditDrawing)).toEqual([])
      await expect(plots).toHaveCount(3)
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(auditDrawing)).toEqual([])
    }
    await board.choose('Cancel placement', true)
    await board.choose('Hobby Room', true)
    const pins = page.locator('.album-pin')
    await expect(pins).toHaveCount(16)
    const hidden = await pins.evaluateAll(pins => {
      const frame = document.querySelector('.room-paper')!.getBoundingClientRect()
      const board = document.querySelector('.pin-board')!.getBoundingClientRect()
      return pins.flatMap(pin => {
        const r = pin.getBoundingClientRect()
        return r.top < Math.max(frame.top, board.top) || r.bottom > Math.min(frame.bottom, board.bottom) ||
          r.width < 44 || r.height < 44 ? [pin.getAttribute('aria-label')] : []
      })
    })
    expect(hidden).toEqual([])
    for (const i of [12, 13, 14, 15]) {
      const pin = pins.nth(i)
      await pin.tap()
      await expect(pin).toBeInViewport({ ratio: .97 })
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.badge-detail li')).toHaveCount(3)
      await expect(page.locator('.badge-detail h3')).toHaveText((await pin.getAttribute('aria-label'))!.split(' · ')[0]!)
    }
    expect(await page.locator('.album-page, .album-pin, .badge-detail').evaluateAll(els =>
      els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className))).toEqual([])
    await board.choose('Continue saved run', true)
    await board.hold(277)
    await board.choose('Dispatch', true)
    await board.choose('4×', true)
    await board.until(277)
    await checkTray(page)
    await board.choose('Pause', true)
    await checkTray(page)
  })
})
