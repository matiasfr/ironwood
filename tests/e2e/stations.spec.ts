import { readFileSync } from 'node:fs'
import { type Locator, type Page } from '@playwright/test'
import { masterPlacement, staging } from '../../src/render/stationLife.ts'
import { stationIds, stationInfo } from '../../src/content/table.ts'
import { anchor, startingPlan } from '../../src/sim/network.ts'
import life from '../../assets/baked/station-life.json' with { type: 'json' }
import stock from '../../art/rolling-stock.json' with { type: 'json' }
import { expect, test, centre, controls, spot } from './table.ts'

declare global {
  interface Window { cues: string[] }
}

const alderRoof = [-5.55, -3.08, 2] as const, pineRoof = [4.6, 7.26, 2] as const
const chestnut = [-5.55, -5.25, .85] as const, meadow = [0, 1.5, 0] as const

const plaque = (page: Page, name: string | RegExp = /station$/) => page.getByRole('region', { name })
async function apart(a: Locator, b: Locator) {
  const p = (await a.boundingBox())!, q = (await b.boundingBox())!
  return p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y
}

// Log every cue that is asked to play, through the PCM path every browser has.
async function listen(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    window.cues = []
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      window.cues.push(this.src.split('/').at(-1)!.split('-')[0]!.split('.')[0]!)
      return play.call(this).catch(() => {})
    }
  })
  await page.goto('/')
  await controls(page).choose('Choose Pioneer fair')
  await page.evaluate(() => window.cues.splice(0))
  return () => page.evaluate(() => window.cues.splice(0))
}

test('a station tap opens its plaque under Lay track and leaves pins, drags and started lines alone', async ({ page, board }) => {
  const { button, pins, status, drag } = board
  await expect(button('Lay track')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(...await spot(board, ...alderRoof))
  const alder = plaque(page, 'Alderbrook station')
  await expect(alder).toBeVisible()
  await expect(alder).toContainText('Forest · 8 logs')
  await expect(alder.locator('.station-state')).toHaveText('Circuit incomplete')
  await expect(alder.getByRole('button')).toHaveText(['', 'Watch', 'Peek', 'Bell', 'Show gap'])
  await expect(page.locator('button.place-nameplate[data-kind=station].selected')).toHaveText('Alderbrook')
  // No line was started by the tap.
  await expect(status).toHaveText('Connect the two track ends')
  await expect(page.locator('.end-pin.selected')).toHaveCount(0)
  await page.mouse.click(...await spot(board, ...pineRoof))
  await expect(plaque(page, 'Pine Ridge station')).toContainText('Town · 10 lumber wanted')
  await expect(alder).toHaveCount(0)
  // Escape closes the plaque and keeps the tool. The close button does the same.
  await board.press('Escape')
  await expect(plaque(page)).toHaveCount(0)
  await expect(button('Lay track')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(...await spot(board, 4.6, 6.2, .14))
  await button('Close Pine Ridge plaque').click()
  await expect(plaque(page)).toHaveCount(0)
  await expect(board.canvas).toBeFocused()
  // An open end still starts a line with a plaque open, and a started line owns the next tap.
  await page.mouse.click(...await spot(board, ...alderRoof))
  await page.mouse.click(...await board.point(0))
  await expect(page.locator('.end-pin.selected')).toHaveCount(1)
  await expect(status).toHaveText('Choose the other track end')
  await page.mouse.click(...await spot(board, ...pineRoof))
  await expect(button('Cancel edit')).toBeVisible()
  await expect(alder).toBeVisible()
  await button('Cancel edit').click()
  // Open ground starts a line as before, and puts the plaque away.
  await page.mouse.click(...await spot(board, ...meadow))
  await expect(status).toHaveText('Choose the end of your track')
  await expect(plaque(page)).toHaveCount(0)
  await board.press('Escape')
  // A drag across a station is a track drag, never a selection.
  await drag(await spot(board, ...alderRoof), await spot(board, ...meadow))
  await expect(button('Cancel edit')).toBeVisible()
  await expect(plaque(page)).toHaveCount(0)
  await board.press('Escape')
  // In Pan mode open ground dismisses, and Adjust still prefers a rail to a station.
  await button('Pan').click()
  await page.mouse.click(...await spot(board, ...pineRoof))
  await expect(plaque(page, 'Pine Ridge station')).toBeVisible()
  await page.mouse.click(...await spot(board, ...meadow))
  await expect(plaque(page)).toHaveCount(0)
  const roof = await spot(board, ...alderRoof), rail = await spot(board, 1.3, -5.25, .19)
  await board.join()
  await button('Adjust').click()
  await page.mouse.click(...roof)
  await expect(alder.locator('.station-state')).toHaveText('Chestnut at platform')
  await expect(alder.getByRole('button', { name: 'Follow Chestnut' })).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.click(...rail)
  await expect(button('Confirm track')).toBeVisible()
  await expect(pins).toHaveCount(0)
})

test('Watch platform, Peek inside, Show gap and Find keep the camera close and the plaque clear of the controls', async ({ page, board }) => {
  const { button, pins } = board
  const span = async () => (await board.point(1))[0] - (await board.point(0))[0]
  const home = await span()
  await button('Find on map').click()
  await page.getByRole('dialog').getByRole('button', { name: /^Pine Ridge Station/ }).click()
  const pine = plaque(page, 'Pine Ridge station')
  await expect(pine).toBeVisible()
  expect(await span() / home).toBeCloseTo(1.8, 1)
  for (const control of ['.brand', '.menus', '.objective', '.camera', '.rotation', '.dock', '.lever']) {
    expect(await apart(pine, page.locator(control)), control).toBe(true)
  }
  // A closer look is never undone by finding a station.
  for (let i = 0; i < 3; i++) await button('Zoom in').click()
  const close = await span()
  expect(close / home).toBeGreaterThan(3.5)
  await board.press('KeyL')
  await page.getByRole('searchbox').fill('alder')
  await board.press('Enter')
  const alder = plaque(page, 'Alderbrook station')
  await expect(alder).toBeVisible()
  expect(await span()).toBeCloseTo(close, 0)
  await expect(page.locator('button.place-nameplate[data-kind=station].selected.located')).toHaveText('Alderbrook')
  // The platform view is composed, stationary and reversible.
  await alder.getByRole('button', { name: 'Watch platform' }).click()
  const back = alder.getByRole('button', { name: 'Previous view' })
  await expect(back).toBeVisible()
  await expect.poll(span).toBeLessThan(close * .8)
  const watching = await expect.poll(async () => {
    const first = await span()
    await page.waitForTimeout(150)
    return Math.abs(await span() - first)
  }).toBeLessThan(.01).then(span)
  expect(watching / home).toBeGreaterThan(1.7)
  await expect(button('Follow Chestnut')).toHaveAttribute('aria-pressed', 'false')
  // Orbit and zoom stay free while watching.
  await button('Zoom in').click()
  expect(await span()).toBeGreaterThan(watching * 1.2)
  await button('Rotate right').click()
  await expect(back).toBeVisible()
  await alder.getByRole('button', { name: 'Peek inside' }).click()
  await expect(alder.getByRole('button', { name: 'Peek inside' })).toHaveAttribute('aria-pressed', 'true')
  await back.click()
  await expect(alder.getByRole('button', { name: 'Watch platform' })).toBeVisible()
  await expect.poll(span).toBeCloseTo(close, 0)
  // Peeking belongs to one station.
  await button('Fit table').click()
  await page.locator('button.place-nameplate[data-kind=station]', { hasText: 'Pine Ridge' }).click()
  await expect(pine.getByRole('button', { name: 'Peek inside' })).toHaveAttribute('aria-pressed', 'false')
  await button('Pan').click()
  await pine.getByRole('button', { name: 'Show gap' }).click()
  await expect(button('Lay track')).toHaveAttribute('aria-pressed', 'true')
  for (const i of [0, 1]) await expect(pins.nth(i)).toBeInViewport({ ratio: 1 })
  const centre = ((await board.point(0))[0] + (await board.point(1))[0]) / 2
  expect(Math.abs(centre - 683)).toBeLessThan(60)
})

test('the routing key clicks once, only confirmed construction sounds when drawing or extending track', async ({ page }) => {
  const heard = await listen(page), board = controls(page)
  const before = await page.evaluate(() => window.__inspectTable().simulation)
  await board.button('Auto-route').focus()
  await board.press('Enter')
  await expect(board.button('Auto-route')).toHaveText('Manual')
  expect(await heard()).toEqual(['switch'])
  await board.press('KeyD')
  await expect(board.button('Auto-route')).toHaveAttribute('aria-pressed', 'true')
  expect(await heard()).toEqual(['switch'])
  expect(await page.evaluate(() => window.__inspectTable().simulation)).toEqual(before)
  const west = await board.point(0), end = await spot(board, 1.2, -5.2, .19)
  await board.drag(west, end)
  await page.mouse.click(600, 300)
  await expect(board.button('Confirm track')).toHaveCount(0)
  expect(await heard()).toEqual([])
  await board.drag(west, end)
  await board.choose('Confirm track')
  expect(await heard()).toEqual(['track'])
  await page.mouse.click(...await centre(page.locator('.end-pin.extend')))
  await expect(board.button('Cancel start')).toBeVisible()
  expect(await heard()).toEqual([])
})

test('the bell, a route switch and a tap on Chestnut are all heard, and a second tap follows', async ({ page }) => {
  const heard = await listen(page)
  const board = controls(page)
  const { button } = board
  await expect(board.pins).toHaveCount(2)
  const whistle = await spot(board, ...chestnut)
  await page.locator('button.place-nameplate[data-kind=station]', { hasText: 'Alderbrook' }).click()
  await heard()
  await button('Ring bell').click()
  expect(await heard()).toEqual(['bell'])
  await button('Fit table').click()
  // Chestnut answers a tap in front of the station with a toot, even under Lay track.
  await page.mouse.click(...whistle)
  expect(await heard()).toEqual(['whistle'])
  await expect(board.status).toHaveText('Connect the two track ends')
  await expect(button('Follow Chestnut')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.click(...whistle)
  await expect(button('Follow Chestnut')).toHaveAttribute('aria-pressed', 'true')
  expect(await heard()).toEqual([])
  await button('Fit table').click()
  await board.join()
  await button('Add junction').click()
  await button('Confirm track').click()
  await heard()
  const route = page.locator('.route')
  await button('Route 2/2').click()
  expect(await heard()).toEqual(['switch'])
  await expect(page.locator('.route.thrown')).toHaveCount(1)
  expect(await route.getAttribute('d')).toMatch(/^M/)
  await button('Route 1/2').click()
  expect(await heard()).toEqual(['switch'])
  await expect(page.locator('.route.thrown')).toHaveCount(0, { timeout: 4000 })
  // The same click from the directory, and silence when the route does not change.
  await button('Find on map').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: /^Route 2 ·/ })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: /^Route 1 ·/ }).click()
  expect(await heard()).toEqual(['switch'])
  await dialog.getByRole('button', { name: /^Route 1 ·/ }).click()
  expect(await heard()).toEqual([])
})

test('a completed line traces, shows calls on its paused ticket and offers work after sunset', async ({ page, board }) => {
  const { button, status } = board
  await expect(page.locator('.trace')).toHaveCount(0)
  await board.join()
  await expect(page.locator('.trace path')).toHaveCount(3)
  const drawn = await page.locator('.trace-spark').getAttribute('d')
  expect(drawn!.split('L').length).toBeGreaterThan(200)
  await expect(page.locator('.trace-spark')).toHaveCSS('animation-name', 'trace-spark')
  await expect(page.locator('button.place-nameplate[data-kind=station].hail')).toHaveCount(2)
  await expect(button('Dispatch')).toBeDisabled()
  await expect(page.locator('.trace')).toHaveCount(0, { timeout: 6000 })
  await expect(page.locator('button.place-nameplate[data-kind=station].hail')).toHaveCount(0)
  // Undo and redo replay the moment. Nothing is traced while the gap is open.
  await button('Undo').click()
  await expect(page.locator('.trace')).toHaveCount(0)
  await button('Redo').click()
  await expect(page.locator('.trace path')).toHaveCount(3)
  await board.mill()
  await expect(button('Dispatch')).toHaveClass(/unlocked/)
  await page.locator('button.place-nameplate[data-kind=station]', { hasText: 'Pine Ridge' }).click()
  const pine = plaque(page, 'Pine Ridge station')
  const state = pine.locator('.station-state')
  await expect(state).toHaveText('Chestnut calls here')
  await board.hold(8)
  await button('Dispatch').click()
  await button('2×').click()
  await board.until(8)
  await expect(status).toContainText('Loading logs')
  await button('Pause').click()
  await expect(status).toHaveText(/Paused.*Chestnut.*Loading logs/)
  await expect(pine.getByRole('button', { name: 'Follow Chestnut' })).toBeVisible()
  await button('4×').click()
  await button('Resume').click()
  await board.until(357)
  await expect(state).toHaveText('Chestnut approaching')
  await expect(state.locator('i')).toHaveClass('clear')
  await board.until(387)
  await expect(state).toHaveText('Chestnut · Unloading lumber')
  // The selected station keeps its plate with the train standing right in front of it.
  await button('Pause').click()
  await expect(status).toHaveText(/Paused.*Chestnut.*Unloading lumber/)
  await expect(page.locator('button.place-nameplate[data-kind=station].selected')).toBeVisible()
  await expect(page.locator('button.place-nameplate[data-kind=station].selected')).toHaveText('Pine Ridge')
  await button('Resume').click()
  await board.until(417)
  await expect(state).toHaveText('Departed for Alderbrook')
  await button('Pause').click()
  await expect(status).toHaveText(/Paused.*Chestnut.*To Alderbrook/)
  await button('Resume').click()
  await board.tomorrow()
  await expect(button('Lay track')).toBeEnabled()
  await expect(button('Undo')).toBeDisabled()
  await button('Try another line').click()
  await expect(button('Confirm track')).toBeEnabled()
  await expect(button('Try another line')).toHaveCount(0)
  await button('Confirm track').click()
  await expect(button('Route 1/2')).toBeVisible()
})

test('the offer can be dismissed, and with a loop already built it hands over the bend', async ({ page, board }) => {
  const { button } = board
  await board.join()
  await button('Add junction').click()
  await button('Confirm track').click()
  await board.mill()
  for (const answer of ['Dismiss suggestion', 'Try another line']) {
    await button('Dispatch').click()
    await board.tomorrow()
    await expect(button('Try another line')).toBeVisible()
    await button(answer).click()
    await expect(button('Try another line')).toHaveCount(0)
  }
  await expect(button('Adjust')).toHaveCount(0)
  await expect(button('Reset bend')).toBeVisible()
  await expect(page.locator('.knob.selected')).toBeInViewport({ ratio: 1 })
})

test('station pins stay on the whole table, and dusk lamps can be lit from the camera pod or Settings', async ({ page, board }) => {
  const { button } = board
  await expect(page.locator('button.place-nameplate[data-kind=station].pin')).toHaveCount(0)
  const plate = (await page.locator('button.place-nameplate[data-kind=station]').first().boundingBox())!.width
  await button('Zoom out').click()
  await button('Zoom out').click()
  const pinned = page.locator('button.place-nameplate[data-kind=station].pin')
  await expect(pinned).toHaveText(['Alderbrook', 'Pine Ridge'])
  for (const i of [0, 1]) await expect(pinned.nth(i)).toBeInViewport({ ratio: 1 })
  const marker = button('Follow Chestnut on the map')
  await expect(marker).toBeVisible()
  // The home pin stands by the waiting train without hiding its marker.
  const [a, m] = [(await pinned.first().boundingBox())!, (await marker.boundingBox())!]
  expect(Math.hypot(a.x + a.width / 2 - m.x - m.width / 2, a.y + a.height / 2 - m.y - m.height / 2)).toBeLessThan(90)
  expect(a.y + a.height).toBeLessThanOrEqual(m.y + 4)
  expect(a.width).toBeLessThan(plate * .85)
  const lamps = button('Dusk lamps')
  await expect(lamps).toHaveAttribute('aria-pressed', 'false')
  await lamps.click()
  await expect(lamps).toHaveAttribute('aria-pressed', 'true')
  await button('Settings').click()
  const setting = page.getByRole('checkbox', { name: 'Dusk lamps' })
  await expect(setting).toBeChecked()
  await setting.uncheck()
  await button('Close panel').click()
  await expect(lamps).toHaveAttribute('aria-pressed', 'false')
  // A pin opens its station and brings the full nameplate back.
  await pinned.nth(1).click()
  await expect(plaque(page, 'Pine Ridge station')).toBeVisible()
  await expect(page.locator('button.place-nameplate[data-kind=station].pin')).toHaveCount(0)
  await expect(page.locator('button.place-nameplate[data-kind=station].selected.located')).toHaveText('Pine Ridge')
})

test.describe('landscape phone', () => {
  test.use({ viewport: { width: 640, height: 360 }, hasTouch: true, reducedMotion: 'reduce' })
  test('the plaque fits beside every control at 130% and reduced motion skips the trace', async ({ page, board }) => {
    const { button } = board
    await button('Settings').tap()
    await page.getByLabel('Interface size').selectOption('1.3')
    await button('Close panel').tap()
    await page.touchscreen.tap(...await spot(board, ...alderRoof))
    const alder = plaque(page, 'Alderbrook station')
    await expect(alder).toBeVisible()
    await expect(alder).toBeInViewport({ ratio: 1 })
    await button('Camera tools').tap()
    await expect(alder).toBeVisible()
    for (const control of ['.menus', '.objective', '.camera', '.rotation', '.camera-toggle', '.dock', '.lever']) {
      expect(await apart(alder, page.locator(control)), control).toBe(true)
    }
    for (const key of await alder.getByRole('button').all()) {
      const box = (await key.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    await button('Dusk lamps').tap()
    await button('Camera tools').tap()
    // With reduced motion the view cuts straight to the platform and back.
    const at = await board.point(0)
    await button('Watch platform').tap()
    const moved = await board.point(0)
    expect(Math.hypot(moved[0] - at[0], moved[1] - at[1])).toBeGreaterThan(40)
    await button('Previous view').tap()
    const restored = await board.point(0)
    expect(Math.hypot(restored[0] - at[0], restored[1] - at[1])).toBeLessThan(1)
    await button('Peek inside').tap()
    await button('Ring bell').tap()
    await button('Show gap').tap()
    await board.join()
    await expect(button('Dispatch')).toBeDisabled()
    await expect(page.locator('.trace')).toHaveCount(0)
    await expect(alder.locator('.station-state')).toHaveText('Chestnut at platform')
    await button('Close Alderbrook plaque').tap()
    await expect(alder).toHaveCount(0)
  })
})

test('peeking lifts one roof, the lamps warm the light and a homecoming fades instead of snapping', async ({ page }) => {
  await page.goto('/tests/visual/fixture.html?scene')
  await page.waitForFunction(() => !!window.tableScene)
  const result = await page.evaluate(() => {
    const { world, render, rest } = window.tableScene
    const gl = world.renderer.getContext()
    const side = 160
    const crop = (x: number, y: number, z: number) => {
      const at = world.view.project(x, y, z)
      const ratio = gl.drawingBufferWidth / world.view.width
      const pixels = new Uint8Array(side * side * 4)
      gl.readPixels(Math.round(at.x * ratio - side / 2), Math.round(gl.drawingBufferHeight - at.y * ratio - side / 2),
        side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const changed = (a: Uint8Array, b: Uint8Array) => {
      let n = 0
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 48) n++
      }
      return n / (side * side)
    }
    // A still table at noon, with the train far from both stations.
    const still = () => { render('orbit', .5, .36, 26000, 1.3); return [crop(4.6, 7.26, 1.9), crop(-5.55, -3.08, 1.9)] }
    const frames = (n: number) => { for (let i = 0; i < n; i++) still() }
    const against = (base: Uint8Array[]) => still().map((pixels, i) => changed(pixels, base[i]!))
    const closed = still()
    const steady = against(closed)
    world.peek.pineridge = true
    frames(40)
    const open = against(closed)
    world.peek.pineridge = false
    frames(40)
    const shut = against(closed)
    world.ring('alderbrook')
    const rung = against(closed)
    frames(120)
    const noon = world.daylight.toArray()
    world.dusk = true
    frames(80)
    const lamplit = world.daylight.toArray()
    world.dusk = false
    frames(80)
    const draws = world.metrics.draws, layers = world.metrics.layers
    // Arrive at the end of the circuit in amber light, then stand at the platform.
    render('orbit', .9995, .36, undefined, 1.3)
    const evening = world.daylight.toArray()
    const arrived = rest(true, 16)
    const fading = rest(true, 1200)
    const morning = rest(true, 1500)
    // An abandoned run jumps to the depot, so its light does too.
    render('orbit', .9995, .36, undefined, 1.3)
    const abandoned = rest(false, 16)
    return { steady, open, shut, rung, noon, lamplit, evening, arrived, fading, morning, abandoned, draws, layers }
  })
  expect(Math.max(...result.steady)).toBeLessThan(.002)
  expect(result.open[0]).toBeGreaterThan(.12)
  expect(result.open[1]).toBeLessThan(.002)
  expect(Math.max(...result.shut)).toBeLessThan(.002)
  expect(result.rung[1]).toBeGreaterThan(.004)
  expect(result.rung[0]).toBeLessThan(.002)
  expect(result.lamplit[0]).toBeGreaterThan(result.noon[0]!)
  expect(result.lamplit[2]).toBeLessThan(result.noon[2]! - .15)
  const blue = (tint: number[]) => tint[2]!
  expect(blue(result.evening)).toBeLessThan(.75)
  expect(blue(result.arrived)).toBeLessThan(blue(result.evening) + .01)
  expect(blue(result.fading)).toBeGreaterThan(blue(result.arrived) + .03)
  expect(blue(result.fading)).toBeLessThan(blue(result.morning) - .03)
  expect(blue(result.morning)).toBeCloseTo(blue(result.abandoned), 5)
  expect(blue(result.abandoned)).toBeGreaterThan(.95)
  expect(result.draws).toBeLessThan(40)
})

test('every occupied flag texel stays outside the loading gauge at both platforms', async ({ page }) => {
  // The baked hands and flags extend farther than the block fallback.
  // Measure their opaque edges, including the outside corners of each texel.
  const png = readFileSync('assets/baked/station-life.png').toString('base64')
  const poses = stationIds.flatMap(id => (['idle', 'approach', 'greet', 'depart'] as const).map(pose => {
    const name = `master_${staging[id].key}_${pose}` as const
    return { name, at: masterPlacement(id, pose), model: life.models[name],
      rail: anchor(startingPlan(), stationInfo[id].stop).y / 1000 }
  }))
  const halfWidth = Math.max(...[stock.chestnut, stock.kestrel, stock.monarch, stock.open, stock.van]
    .map(model => model.bounds[1]![1]!))
  const measured = await page.evaluate(async ({ png, poses, halfWidth }) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + png
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width; canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, img.width, img.height).data
    return poses.map(({ name, at, model, rail }) => {
      let margin = Infinity
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw)
      for (const cell of model.layers) {
        for (let y = 0; y < cell[3]!; y++) for (let x = 0; x < cell[2]!; x++) {
          const alpha = pixels[((cell[1]! + y) * img.width + cell[0]! + x) * 4 + 3]
          if (!alpha) continue
          const u = x + .5 - model.pivot[0]!, v = model.pivot[1]! - y - .5
          const edge = at.y + (s * u + c * v - .5 * (Math.abs(s) + Math.abs(c))) * model.pitch
          margin = Math.min(margin, edge - rail - halfWidth)
        }
      }
      return { name, margin }
    })
  }, { png, poses, halfWidth })
  for (const { name, margin } of measured) {
    expect(Number.isFinite(margin), name).toBe(true)
    expect(margin, name).toBeGreaterThan(0)
  }
})
