import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { Session } from '../../src/session/session.ts'
import { hashRun } from '../../src/sim/replay.ts'
import { importJSON } from '../../src/persistence/schema.ts'
import { controls, expect, openEasternLeaf, test } from './table.ts'

const inspect = (page: Page) => page.evaluate(() => window.__inspectTable())

async function settled(page: Page) {
  await page.waitForFunction(() => window.__inspectTable && window.__inspectTable().storage.pending === 0)
  const data = await inspect(page)
  expect(data.storage.error).toBe('')
  return data
}

async function roundTrip(page: Page) {
  const before = await settled(page)
  await page.reload()
  const after = await settled(page)
  expect(after.storage.fallback).toBe(false)
  expect(after.storage.generation).toBe(before.storage.generation)
  expect(after.simulation).toEqual(before.simulation)
  return after
}

async function downloadBackup(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), controls(page).choose('Export JSON')])
  expect(file.suggestedFilename()).toMatch(/^ironwood-.*\.json$/)
  return readFile(await file.path(), 'utf8')
}

test('fresh Hobbyist saves confirmed planning, undo and redo, never the proposal', async ({ page }) => {
  const b = controls(page)
  await page.goto('/')
  await expect(page.locator('.decision')).toContainText('Hobbyist')
  await expect(page.locator('.decision')).toContainText('5,920')
  await b.choose('Choose Pioneer fair')
  const start = await settled(page)
  expect(start.simulation.state).toMatchObject({ difficulty: 'hobbyist', companyId: 'ironwood', cash: 800 })
  await page.mouse.click(...await b.point(0))
  await page.mouse.click(...await b.point(1))
  await b.choose('Nudge left')
  await expect(b.button('Confirm track')).toBeVisible()
  expect((await settled(page)).storage.generation).toBe(start.storage.generation)
  await roundTrip(page)
  await expect(b.button('Confirm track')).toHaveCount(0)
  await b.build()
  await b.choose('Train orders')
  await b.choose('Buy wagon $175')
  await b.choose('Done')
  const equipped = (await settled(page)).simulation
  expect(equipped.journal.edits).toContainEqual({ kind: 'industry', industry: 'mill', site: 'meadow' })
  await b.choose('Undo')
  const restored = await roundTrip(page)
  expect(restored.simulation.state.cash).toBe(equipped.state.cash + 175)
  await expect(b.button('Undo')).toBeEnabled()
  await b.choose('Redo')
  expect((await roundTrip(page)).simulation.state).toEqual(equipped.state)
  await expect(b.button('Dispatch')).toBeEnabled()
})

test('IndexedDB resumes a moving train at its durable tick, keeps sunset pending and applies each decision once', async ({ page }) => {
  const b = controls(page)
  await page.goto('/')
  await b.choose('Choose Pioneer fair')
  await b.build()
  const departure = (await settled(page)).simulation
  await b.hold(230, 4)
  await b.choose('Dispatch')
  await b.choose('4×')
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '230')
  const moving = await settled(page)
  expect(moving.storage.tick).toBeGreaterThanOrEqual(160)
  expect(moving.storage.tick).toBeLessThanOrEqual(230)
  expect(moving.simulation.journal.phase).toBe('running')
  await page.reload()
  await expect(b.button('Resume')).toBeVisible()
  const resumed = await settled(page)
  const { tick } = resumed.storage
  // Some browsers also deliver visibilitychange while reloading.
  expect(tick).toBeGreaterThanOrEqual(moving.storage.tick)
  expect(tick).toBeLessThanOrEqual(230)
  expect(resumed.simulation.journal).toMatchObject({ tick, speed: 4, phase: 'paused' })
  const reference = Session.recover({ ...moving.simulation.journal, tick })
  expect(resumed.simulation.runHash).toEqual(hashRun(reference.run!))
  expect(resumed.simulation.state).toEqual(reference.state)
  await b.hold(285)
  await b.choose('Resume')
  await b.until(285)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(b.button('Resume')).toBeVisible()
  expect((await roundTrip(page)).storage.tick).toBe(285)
  await b.hold(880)
  await b.choose('Resume')
  await b.sunset()
  const frozen = await roundTrip(page)
  await expect(b.button('Rewind day')).toContainText('2')
  await b.choose('Rewind day')
  const restored = await roundTrip(page)
  expect(restored.simulation.state).toEqual(departure.state)
  await expect(b.button('Undo')).toBeEnabled()
  await b.hold(880)
  await b.choose('Dispatch')
  await b.sunset()
  await expect(b.button('Rewind day')).toContainText('1')
  expect((await settled(page)).simulation.lastHash).toEqual(frozen.simulation.lastHash)
  await b.choose('Plan day 2')
  const draft = await roundTrip(page)
  expect(draft.simulation.state.cash).toEqual(frozen.simulation.state.cash + 55)
  await b.choose('Skip draft · +$120')
  const tomorrow = await roundTrip(page)
  expect(tomorrow.simulation.state.cash).toEqual(draft.simulation.state.cash + 120)
  expect(tomorrow.simulation.journal.edits.filter(e => e.kind === 'accept')).toHaveLength(1)
  await expect(b.button('Undo')).toBeDisabled()
})

test('portable backup previews both books, refuses damage, restores the run and retains the pre-import version', async ({ page, board: b }) => {
  await b.build()
  await b.hold(880)
  await b.choose('Dispatch')
  await b.sunset()
  await b.choose('Plan day 2')
  await b.choose('Take Scenic Route')
  const original = await settled(page)
  await b.choose('Settings')
  await b.choose('Save & export')
  const json = await downloadBackup(page)
  const file = importJSON(json)
  expect(file.session.state).toEqual(original.simulation.state)
  expect(file.profile.cabinet[0]?.history.daysWorked).toBe(1)
  await b.choose('New company')
  await b.choose('Crown Heritage')
  await b.choose('Tycoon')
  const input = page.getByLabel('Company seed')
  await input.fill('12.3')
  await expect(b.button('Start company')).toBeDisabled()
  await input.fill('52')
  await b.choose('Start company')
  await b.choose('Replace active run')
  await expect(page.locator('.decision')).toContainText('Crown Heritage')
  await b.choose('Choose Pioneer fair')
  const replacement = await roundTrip(page)
  expect(replacement.simulation.state).toMatchObject({ companyId: 'crown', difficulty: 'tycoon', cash: 600 })
  expect(replacement.simulation.journal.seed).toBe(52)
  await b.choose('Hobby Room')
  await expect(page.locator('.album-pin')).toHaveCount(16)
  await b.choose('Scenic Route · Bronze')
  await expect(page.locator('.badge-detail')).toContainText('Bronze ✓')
  await b.choose('Cabinet')
  await expect(page.locator('.cabinet-page')).toContainText('Ironwood Railway')
  await b.choose('Backups')
  const importFile = async (text: string) => {
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), b.choose('Import JSON')])
    await dialog.setFiles({ name: 'railway.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  }
  await importFile(json.replace('"seed":1830', '"seed":1831'))
  await expect(page.getByRole('alert')).toContainText('checksum')
  expect((await settled(page)).storage.generation).toBe(replacement.storage.generation)
  await importFile(json)
  await expect(page.locator('.save-contents').first()).toContainText('Crown Heritage')
  await expect(page.locator('.save-contents').last()).toContainText('Ironwood Railway')
  await b.choose('Cancel import')
  await importFile(json)
  await b.choose('Replace with backup')
  await expect(b.button('Dispatch')).toBeEnabled()
  expect((await roundTrip(page)).simulation).toEqual(original.simulation)
  await b.choose('Hobby Room')
  await b.choose('Backups')
  await b.choose('Review pre-import backup')
  await expect(page.locator('.save-contents').last()).toContainText('Crown Heritage')
  await b.choose('Replace with backup')
  await expect(b.pins).toHaveCount(2)
  expect((await roundTrip(page)).simulation).toEqual(replacement.simulation)
})

test('a second tab cannot overwrite a newer generation', async ({ page, board: b, context }) => {
  await settled(page)
  const other = await context.newPage()
  try {
    await other.goto('/')
    const stale = controls(other)
    await expect(stale.pins).toHaveCount(2)
    await b.join()
    const newer = await settled(page)
    await stale.join()
    await expect(other.getByRole('alert')).toContainText('Another tab')
    await stale.choose('Reload saved run')
    await expect(stale.button('Place sawmill')).toBeVisible()
    expect((await settled(other)).simulation).toEqual(newer.simulation)
  } finally { await other.close() }
})

async function damageSave(page: Page, part: 'profile' | 'index') {
  await page.evaluate(part => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('ironwood')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('saves', 'readwrite')
      const store = tx.objectStore('saves')
      if (part === 'index') store.delete('head')
      else {
        const head = store.get('head')
        head.onsuccess = () => store.put({ damaged: true }, 'profile/' + head.result.current.slot)
      }
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onabort = () => reject(tx.error)
    }
  }), part)
}

test('a missing save index recovers the accepted day and collection from the same generation', async ({ page, board: b }) => {
  await b.build()
  await b.hold(880)
  await b.choose('Dispatch')
  await b.sunset()
  await b.choose('Plan day 2')
  const accepted = await settled(page)
  await damageSave(page, 'index')
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('previous good save')
  const repaired = await settled(page)
  expect(repaired.storage.generation).toBeGreaterThan(accepted.storage.generation)
  expect(repaired.simulation).toEqual(accepted.simulation)
  await b.choose('Dismiss notice')
  await b.choose('Take Scenic Route')
  await roundTrip(page)
  await b.choose('Hobby Room')
  await b.choose('Cabinet')
  await expect(page.locator('.cabinet-drawers button')).toHaveCount(1)
  await expect(page.locator('.service-book')).toContainText('Days worked1')
})

test('a torn profile falls back to the paired previous generation and the next edit repairs it', async ({ page, board: b }) => {
  await b.join()
  const good = await settled(page)
  await b.mill()
  await settled(page)
  await damageSave(page, 'profile')
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('previous good save')
  expect((await settled(page)).simulation).toEqual(good.simulation)
  await b.choose('Dismiss notice')
  await b.mill()
  await roundTrip(page)
  await expect(b.button('Dispatch')).toBeEnabled()
})

async function failNextSave(page: Page) {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'head') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
}

test('quota failure at the head write blocks tick one, offers export and permits a clean retry', async ({ page, board: b }) => {
  await b.build()
  const before = await settled(page)
  await failNextSave(page)
  await b.hold(50)
  await b.choose('Dispatch')
  await expect(page.getByRole('alert')).toContainText('Storage full')
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '0')
  expect((await inspect(page)).storage).toMatchObject({ awaitingDeparture: true, generation: before.storage.generation })
  expect(importJSON(await downloadBackup(page)).session.phase).toBe('paused')
  await b.choose('Retry save')
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '50')
  await b.choose('Pause')
  await roundTrip(page)
  await expect(b.button('Resume')).toBeVisible()
})

test('Blackstone Sandbox can repeat a day, miss all three targets and continue into a tenth working day', async ({ page }) => {
  const b = controls(page)
  await page.goto('/')
  await b.choose('New company')
  await b.choose('Blackstone & Co.')
  await b.choose('Sandbox')
  await b.choose('Start company')
  await expect(page.locator('.decision')).toContainText('No charter defeat')
  await b.choose('Choose Pioneer fair')
  await b.build()
  expect((await settled(page)).simulation.state.cash).toBe(1000160 - (800 - 473))
  const run = async () => {
    await b.hold(880)
    await b.choose('Dispatch')
    await b.sunset()
    await expect(page.locator('.slip')).toContainText('Free play')
    await expect(b.button('Rewind day')).toContainText('∞')
  }
  await run()
  await b.choose('Rewind day')
  for (let day = 1; day <= 9; day++) {
    await run()
    await b.choose(day % 3 ? 'Plan day ' + (day + 1) : 'Accept day')
    if (day === 3) {
      await b.choose('Open the eastern leaf')
      await b.choose('Choose Great station roof')
    } else if (day === 6) {
      await b.choose('Open the western terrace')
      await b.choose('Choose Arts & Crafts exhibition')
    }
    for (let pick = 0; pick < (day < 3 ? 1 : 2); pick++) await b.choose('Skip draft · +$120')
  }
  await expect(page.locator('.strip .well')).toHaveCount(5)
  await expect(page.locator('.day-no b')).toHaveText('10')
  const { simulation } = await roundTrip(page)
  expect(simulation.journal).toMatchObject({ difficulty: 'sandbox', companyId: 'blackstone', phase: 'planning' })
  expect(simulation.state).toMatchObject({ day: 10, company: { day: 4, era: 2 } })
  expect(BigInt(simulation.state.valuation)).toBeLessThan(1250000n)
  await run()
  await b.choose('Plan day 11')
  await expect(b.button('Skip draft · +$120')).toBeEnabled()
})

// Exercise the rendered hit targets, including buttons that can be reached
// only by scrolling an Orders sheet. No synthetic press or DOM state change.
async function hitTargets(page: Page, selector: string) {
  const issues = await page.locator(selector).evaluateAll(els => {
    const issues: string[] = []
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (!r.width && !r.height) continue
      const name = el.getAttribute('aria-label') || el.textContent?.slice(0, 40)
      const front = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      const sheet = el.closest('.room-paper')?.getBoundingClientRect()
      const clipped = sheet && (r.left < sheet.left || r.right > sheet.right || r.top < sheet.top || r.bottom > sheet.bottom)
      if (clipped || r.width < 44 || r.height < 44 || !el.contains(front) || r.left < 0 ||
        r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || el.scrollWidth > el.clientWidth + 2) {
        issues.push(name + ' ' + [r.left, r.top, r.width, r.height].map(Math.round).join(',') +
          ' overflow=' + (el.scrollWidth - el.clientWidth) + ' hit=' + front?.tagName)
      }
    }
    return issues
  })
  expect(issues, selector).toEqual([])
}

test.describe('Phone with a storage warning', () => {
  test.use({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce' })
  test('keeps retry and export reachable alongside the collection and backup controls at 130%', async ({ page, board: b }) => {
    const tap = (name: string) => b.choose(name, true)
    await tap('Mute')
    await tap('Settings')
    await page.getByLabel('Interface size').selectOption('1.3')
    await tap('Close panel')
    await b.build(true)
    await settled(page)
    await failNextSave(page)
    await tap('Dispatch')
    await expect(page.getByRole('alert')).toContainText('Storage full')
    await hitTargets(page, '.save-banner button')
    await tap('Hobby Room')
    await hitTargets(page, '.hobby-room button')
    await tap('Backups')
    await hitTargets(page, '.hobby-room button')
    await expect(b.button('Import JSON')).toBeDisabled()
    await tap('New company')
    await hitTargets(page, '.hobby-room button, .hobby-room input')
    await tap('Retry save')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await tap('Continue saved run')
    await expect(b.button('Resume')).toBeVisible()
    expect((await roundTrip(page)).simulation.journal.tick).toBe(0)
  })
})

for (const [width, height] of [[1366, 768], [1210, 748], [640, 360]] as const) {
  test.describe('Hobby Room · ' + width + ' × ' + height, () => {
    const touch = width !== 1366
    test.use({ viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, reducedMotion: 'reduce' })
    test('muted at 130% all sections, badge details and real service history are reachable', async ({ page, board }) => {
      const tap = (name: string) => board.choose(name, touch)
      await tap('Mute')
      await tap('Settings')
      await page.getByLabel('Interface size').selectOption('1.3')
      await tap('Close panel')
      await openEasternLeaf(page, { touch })
      const value = await settled(page)
      await hitTargets(page, 'button.accounts')
      await tap('Train orders')
      const summary = page.locator('.service-history summary')
      await expect(summary).toBeVisible()
      if (touch) await summary.tap()
      else await summary.press('Enter')
      await page.locator('.service-history').evaluate(el => el.scrollIntoView({ block: 'center' }))
      await hitTargets(page, '.service-history summary')
      const traits = page.locator('.service-book .trait-list')
      await expect(traits).toContainText('Worked in a previous era')
      await expect(traits).toContainText('Made 15 deliveries')
      await tap('Done')
      await tap('Hobby Room')
      const room = page.getByRole('dialog', { name: 'Hobby Room' })
      await expect(room).toBeVisible()
      const check = async () => {
        await hitTargets(page, '.hobby-room button, .hobby-room input')
        expect(await room.locator('.room-paper').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      }
      await check()
      await expect(page.locator('.album-pin')).toHaveCount(16)
      await tap('Scenic Route · Bronze')
      await expect(page.locator('#badge-detail')).toContainText('Silver')
      await tap('Cabinet')
      await expect(page.locator('.cabinet-page .service-book')).toContainText('Veteran')
      await check()
      await tap('Ledger')
      await check()
      await tap('Backups')
      await check()
      const copy = await downloadBackup(page)
      const [importer] = await Promise.all([page.waitForEvent('filechooser'), tap('Import JSON')])
      await importer.setFiles({ name: 'company.json', mimeType: 'application/json', buffer: Buffer.from(copy) })
      await expect(board.button('Replace with backup')).toBeEnabled()
      await check()
      await tap('Cancel import')
      await tap('New company')
      await tap('Blackstone & Co.')
      await tap('Tycoon')
      await check()
      await tap('Start company')
      await expect(room.getByRole('alert')).toContainText('Your collection stays')
      await expect(room.getByRole('alert')).toBeInViewport({ ratio: 1 })
      await expect(board.button('Cancel')).toBeFocused()
      await check()
      await tap('Cancel')
      await tap('Continue saved run')
      await expect(board.button('Unmute')).toBeVisible()
      expect((await settled(page)).simulation).toEqual(value.simulation)
      await board.button('Hobby Room').press('Enter')
      await expect(board.button('Badge album')).toBeFocused()
      await board.press('Escape')
      await expect(room).toHaveCount(0)
      await expect(board.canvas).toBeFocused()
      await roundTrip(page)
      await expect(board.button('Connect quay')).toBeVisible()
      await tap('Hobby Room')
      await tap('Backups')
      const [sameSetup] = await Promise.all([page.waitForEvent('filechooser'), tap('Import JSON')])
      await sameSetup.setFiles({ name: 'company.json', mimeType: 'application/json', buffer: Buffer.from(copy) })
      await tap('Replace with backup')
      await tap('Hobby Room')
      await tap('Backups')
      await expect(board.button('Review pre-import backup')).toBeEnabled()
      await check()
      await tap('Continue saved run')
      expect((await settled(page)).simulation).toEqual(value.simulation)
    })
  })
}
