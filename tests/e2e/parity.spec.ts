import type { Locator, Page } from '@playwright/test'
import { company } from '../../src/content/company.ts'
import { freight, order, stopNames, type Stop } from '../../src/content/freight.ts'
import { stationInfo, table, visitInfo } from '../../src/content/table.ts'
import { View } from '../../src/render/camera.ts'
import type { inspectTable } from '../../src/ui/diagnostics.ts'
import { auditNameplates } from '../visual/nameplates.ts'
import { controls, expect, openEasternLeaf, test } from './table.ts'

declare global {
  interface Window { __inspectTable: () => ReturnType<typeof inspectTable> }
}

const inspect = (page: Page) => page.evaluate(() => window.__inspectTable())
const size = { width: 1210, height: 748 }
test.use({ viewport: size, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce' })

// Independent of the presentation catalogue. A new freight stop must declare
// the expected plaque and a point on its actual building here too.
const platform = ['Watch platform', 'Peek inside', 'Ring bell', 'Follow Chestnut']
const visits = {
  alder: { at: stationInfo.alderbrook.building, actions: platform },
  pine: { at: stationInfo.pineridge.building, actions: platform },
  mill: { at: freight.sites.meadow, actions: ['Move sawmill', 'Train orders', 'Follow Chestnut'] },
  quay: { at: visitInfo.quay.building, actions: ['Show connection', 'Orders at Copper Quay', 'Ring bell'] },
} satisfies Record<Stop, { at: { x: number; y: number }; actions: string[] }>

async function available(page: Page, ids: readonly string[]) {
  const board = controls(page)
  await board.press('KeyL')
  const directory = page.getByRole('dialog', { name: 'Find on map' })
  await expect(directory).toBeVisible()
  const rows = directory.locator('button[data-visit]')
  expect(await rows.evaluateAll(els => els.map(el => el.getAttribute('data-visit')).sort())).toEqual([...ids].sort())
  await board.press('Escape')
  await expect(directory).toHaveCount(0)
}

// Compare an actual WebGL crop at the warehouse, independent of the
// button's own feedback. The read runs after the game's draw in the frame.
async function windowLight(page: Page) {
  return page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    const canvas = document.querySelector('canvas')!
    const gl = canvas.getContext('webgl2')!
    const w = 160, h = 145, pixels = new Uint8Array(w * h * 4)
    gl.readPixels((canvas.width - w) / 2, canvas.height / 2, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let red = 0
    for (let i = 0; i < pixels.length; i += 4) red += pixels[i]!
    return red / (w * h)
  })
}

async function activate(button: Locator, input: 'touch' | 'pointer' | 'keyboard') {
  if (input === 'keyboard') return button.press('Enter')
  if (input === 'touch') return button.tap()
  await button.click()
}

for (const industrial of [false, true]) {
  test((industrial ? 'Industrial' : 'Pioneer') + ' nameplates, models and Find open identical plaques without playing a tick', async ({ page, board }) => {
    await available(page, table.stops.map(stop => stop.id))
    await expect(page.locator('[data-place=mill], [data-place=quay]')).toHaveCount(0)
    await board.choose('Mute', true)
    if (industrial) await openEasternLeaf(page)
    else await board.build(true)
    await expect(board.button('Unmute')).toBeVisible()
    const ids = industrial ? Object.keys(stopNames) as Stop[] : order
    const { simulation } = await inspect(page)
    expect(simulation.state.company.era).toBe(industrial ? 1 : 0)
    expect(simulation.state.mill).toBe('meadow')
    expect(simulation.resultHash).toMatch(/^[0-9a-f]{8}$/)
    // Find remains complete even while the camera suppresses all signs.
    await board.press('KeyF')
    await expect(page.locator('.place-nameplate:visible')).toHaveCount(0)
    await available(page, ids)
    await board.press('KeyV', 'KeyH')
    const view = new View()
    view.expanded = industrial
    view.resize(size.width, size.height, 76, 96)
    view.home()
    for (const id of ids) {
      const name = stopNames[id], { at, actions } = visits[id]
      const region = page.getByRole('region', { name: name + (id === 'mill' ? '' : ' station'), exact: true })
      const plate = board.button('Visit ' + name)
      let body: string | undefined
      for (const source of ['nameplate', 'model', 'find'] as const) {
        for (const input of ['touch', 'pointer', 'keyboard'] as const) {
          if (source === 'model' && input === 'keyboard') continue
          await test.step(name + ' · ' + source + ' · ' + input, async () => {
            await board.press('KeyH')
            await expect(page.locator('.station-plaque')).toHaveCount(0)
            const { camera } = await inspect(page)
            expect(camera).toEqual({ x: view.x, y: view.y, zoom: view.zoom, yaw: view.yaw, follow: false })
            if (source === 'nameplate') {
              await expect(plate).toBeVisible()
              await expect(plate).toHaveAttribute('data-place', id)
              const audit = await page.evaluate(auditNameplates, stopNames)
              expect(audit.errors).toEqual([])
              expect(audit.visible).toContain(id)
              await activate(plate, input)
            } else if (source === 'model') {
              // Aim for the mill wall away from the surveyed turnout. Never
              // derive a tap from the DOM label or invoke the picker directly.
              const p = view.project(at.x / 1000 - (id === 'mill' ? .85 : 0), at.y / 1000, 1.35)
              expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, p)).toBe('CANVAS')
              if (input === 'touch') await page.touchscreen.tap(p.x, p.y)
              else await page.mouse.click(p.x, p.y)
            } else {
              if (input === 'keyboard') await board.press('KeyL')
              else await activate(board.button('Find on map'), input)
              const field = page.getByRole('searchbox')
              await field.fill(name)
              if (input === 'keyboard') await field.press('Enter')
              else await activate(page.getByRole('dialog').getByRole('button', { name: new RegExp('^' + name) })
                .and(page.locator('[data-visit="' + id + '"]')), input)
            }
            await expect(page.locator('.station-plaque')).toHaveCount(1)
            await expect(region).toBeVisible()
            await expect(region.getByRole('heading')).toHaveText(name)
            expect(await region.getByRole('button').evaluateAll(els => els.map(el => el.getAttribute('aria-label'))))
              .toEqual(['Close ' + name + ' plaque', ...actions])
            body ??= await region.innerText()
            expect(await region.innerText()).toBe(body)
            const after = await inspect(page)
            expect(after.camera).toEqual(source === 'model' ? camera : {
              x: at.x / 1000, y: (at.y + (id === 'mill' ? 1090 : 0)) / 1000,
              zoom: id === 'mill' ? 2.15 : 1.8, yaw: camera.yaw, follow: false,
            })
            expect(after.simulation).toEqual(simulation)
            if (id === 'quay' && source === 'find' && input === 'keyboard') {
              const bell = region.getByRole('button', { name: 'Ring bell' })
              const dim = await windowLight(page)
              expect(dim).toBeGreaterThan(0)
              await bell.tap()
              await expect(bell.getByText('Bell rung')).toBeVisible()
              await expect(bell).toHaveCSS('animation-name', 'none')
              expect(await windowLight(page)).toBeGreaterThan(dim + 1)
              await expect(bell).toHaveText('Bell')
              expect(await windowLight(page)).toBeCloseTo(dim, 0)
            }
            await board.press('Escape')
            await expect(page.locator('.station-plaque')).toHaveCount(0)
            expect((await inspect(page)).simulation).toEqual(simulation)
          })
        }
      }
    }
  })
}

test('a payment and an edit may hide signs while Find keeps the same destinations', async ({ page, board }) => {
  await board.build(true)
  await board.hold(159)
  await board.choose('Dispatch', true)
  await board.choose('4×', true)
  await board.until(159)
  await expect(page.locator('.payment')).toBeVisible()
  await expect(board.button('Visit Sawmill')).toBeHidden()
  const { simulation } = await inspect(page)
  expect(simulation.runHash).toMatch(/^[0-9a-f]{8}$/)
  await available(page, order)
  await board.press('KeyL')
  await page.getByRole('searchbox').fill('Sawmill')
  await board.press('Enter')
  const mill = page.getByRole('region', { name: 'Sawmill' })
  await expect(mill.getByRole('button', { name: 'Manifest' })).toBeVisible()
  await expect(mill.getByRole('button', { name: 'Move sawmill' })).toHaveCount(0)
  await board.press('Escape')
  await expect(mill).toHaveCount(0)
  expect((await inspect(page)).simulation).toEqual(simulation)

  await board.sunset(true)
  await board.choose('Plan day 2', true)
  await board.choose('Take Scenic Route', true)
  await board.choose('Scenic curve', true)
  await available(page, order)
  const captions = page.locator('.scenic-caption:visible')
  await expect(captions).toHaveText(company.vistas.map(v => v.name))
  for (const caption of await captions.all()) {
    await expect(caption).toHaveCSS('pointer-events', 'none')
    expect(await caption.evaluate(el => !el.closest('button, [role=button], .place-nameplate, [data-place]'))).toBe(true)
  }
})

test('rotating a phone overview keeps the full targets clear of train markers and payments', async ({ page, board }) => {
  await page.setViewportSize({ width: 640, height: 360 })
  await board.build(true)
  await board.press('Minus', 'Minus')
  const marker = board.button('Follow Chestnut on the map')
  await expect(marker).toBeVisible()
  const seen = new Set<string>()
  for (const payment of [false, true]) {
    if (payment) {
      await board.hold(399)
      await board.press('Space', 'Digit3')
      await board.until(399)
      await expect(page.locator('.payment')).toBeVisible()
    }
    for (let i = 0; i < 8; ++i) {
      await board.press('KeyE')
      await page.evaluate(async () => { await new Promise(requestAnimationFrame) })
      const audit = await page.evaluate(auditNameplates, stopNames)
      expect(audit.errors).toEqual([])
      for (const id of audit.visible) seen.add(id)
    }
    await available(page, order)
  }
  expect(seen.size).toBeGreaterThan(0)
})

test('Find during a move restores the committed mill and undo cannot revive an old selection', async ({ page, board }) => {
  await board.join()
  await board.press('KeyM')
  await available(page, table.stops.map(stop => stop.id))
  await board.press('Enter')
  const { simulation } = await inspect(page)
  await board.press('KeyM', 'ArrowRight')
  await expect(page.locator('.plot-choice')).toContainText('Orchard Bank')
  await expect(board.button('Visit Sawmill')).toHaveCount(0)
  await board.press('KeyL')
  await page.getByRole('button', { name: /^Sawmill · Brook Meadow/ }).tap()
  await expect(page.getByRole('region', { name: 'Sawmill' })).toContainText('Brook Meadow')
  await expect(page.locator('.plot-choice')).toHaveCount(0)
  const after = await inspect(page)
  expect(after.simulation).toEqual(simulation)
  expect(after.camera.x).toBe(freight.sites.meadow.x / 1000)
  await board.press('Control+z', 'Control+y')
  await expect(page.locator('.station-plaque')).toHaveCount(0)
  await expect(board.button('Visit Sawmill')).toBeVisible()
})

test('the snapshot audit rejects false, unnamed, duplicate, clipped, blocked and undersized nameplates', async ({ page }) => {
  await page.setContent(`<style>button { display:block; width:160px; height:44px }</style>
    <span class="place-nameplate">Painted sign</span>
    <button type="button" class="place-nameplate" aria-label="Unknown"></button>
    <button type="button" class="place-nameplate" data-place="alder" aria-label="Visit Alderbrook"></button>
    <div class="map-layer"><span class="payment" style="position:absolute;top:55px;pointer-events:none">+$61</span></div>
    <button type="button" class="place-nameplate" data-place="alder" aria-label="Visit Alderbrook"></button>
    <button type="button" class="place-nameplate" data-place="pine" style="height:30px"></button>
    <button type="button" class="place-nameplate" data-place="quay" aria-label="Visit Copper Quay" style="margin-left:-20px"></button>
    <button type="button" class="place-nameplate" data-place="mill" aria-label="Visit Sawmill" style="pointer-events:none"></button>`)
  const { errors } = await page.evaluate(auditNameplates, stopNames)
  expect(errors).toEqual(expect.arrayContaining([
    expect.stringMatching(/Painted sign.*native/), expect.stringMatching(/valid destination ID/),
    expect.stringMatching(/alder.*duplicates/), expect.stringMatching(/pine.*accessible/),
    expect.stringMatching(/alder.*overlaps/),
    expect.stringMatching(/pine.*44/), expect.stringMatching(/quay.*viewport/), expect.stringMatching(/mill.*covered/),
  ]))
})
