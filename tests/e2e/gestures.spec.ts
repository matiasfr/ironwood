import { test, expect, type XY } from './table.ts'

test.use({ hasTouch: true, viewport: { width: 844, height: 390 } })

test('only multi-touch page gestures are cancelled on the game surface', async ({ page, board }) => {
  const gestures = (selector: string) => page.locator(selector).evaluate(el => {
    // WebKit reports GestureEvents in addition to touch and pointer events.
    const prevented = (type: string, fingers = 0) => {
      const e = new Event(type, { cancelable: true, bubbles: true })
      if (fingers) Object.defineProperty(e, 'touches', { value: Array(fingers) })
      return !el.dispatchEvent(e)
    }
    return [prevented('gesturestart'), prevented('gesturechange'), prevented('touchmove', 2), prevented('touchmove', 1)]
  })
  const guarded = [true, true, true, false]
  const native = [false, false, false, false]
  for (const target of ['main', 'canvas', '.brand', '.menus .find', '.dock']) {
    expect(await gestures(target), target).toEqual(guarded)
  }
  await expect(board.canvas).toHaveCSS('touch-action', 'none')
  await board.button('Find on map').tap()
  await expect(page.locator('.directory-results')).toHaveCSS('touch-action', 'pan-y')
  expect(await gestures('dialog input')).toEqual(native)
  await board.button('Close panel').tap()
  await board.button('Settings').tap()
  await expect(page.locator('.paper')).toHaveCSS('touch-action', 'pan-y')
  expect(await gestures('dialog .paper')).toEqual(native)
  await board.button('Close panel').tap()

  // Safari can restore a tab that's already zoomed. Allow pinching out
  // anywhere, even on the canvas, until the viewport returns to normal.
  const scale = (value: number) => page.evaluate(value => {
    const viewport = window.visualViewport!
    Object.defineProperty(viewport, 'scale', { configurable: true, value })
    viewport.dispatchEvent(new Event('resize'))
  }, value)
  await scale(1.7)
  expect(await gestures('canvas')).toEqual(native)
  await expect(board.canvas).toHaveCSS('touch-action', 'auto')
  await scale(1)
  expect(await gestures('.menus .find')).toEqual(guarded)
  await expect(board.canvas).toHaveCSS('touch-action', 'none')
})

test.describe('mobile viewport', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Browser-level multi-touch injection uses Chromium CDP.')
  test.use({ isMobile: true, deviceScaleFactor: 2 })

  test('HUD pinch, canvas pinch and twist, list scroll and recovery from page zoom', async ({ page, board }) => {
    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: XY[]) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ id, x, y })) })
    const drag = async (from: XY[], to: XY[]) => {
      await touch('touchStart', from)
      for (let i = 1; i <= 10; i++) {
        await touch('touchMove', from.map(([x, y], j) =>
          [x + (to[j]![0] - x) * i / 10, y + (to[j]![1] - y) * i / 10]))
      }
      await touch('touchEnd', [])
    }
    const scale = () => page.evaluate(() => window.visualViewport!.scale)
    const gap = async () => {
      const a = await board.point(0), b = await board.point(1)
      return [b[0] - a[0], b[1] - a[1]] as const
    }
    const before = await gap()
    await drag([[378, 175], [458, 175]], [[348, 146], [493, 210]])
    await expect.poll(async () => (await gap())[0]).toBeGreaterThan(before[0] * 1.3)
    const turned = await gap()
    expect(turned[1] / turned[0]).toBeGreaterThan(before[1] / before[0] + .2)
    expect(await scale()).toBe(1)
    await drag([[700, 30], [754, 30]], [[635, 30], [825, 30]])
    expect(await scale()).toBe(1)
    expect(await gap()).toEqual(turned)
    await board.button('Find on map').tap()
    await drag([[400, 310]], [[400, 130]])
    await expect.poll(() => page.locator('.directory-results').evaluate(el => el.scrollTop)).toBeGreaterThan(60)
    await board.button('Close panel').tap()

    await client.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.7 })
    await expect(board.canvas).toHaveCSS('touch-action', 'auto')
    expect(await scale()).toBeCloseTo(1.7)
    await drag([[98, 110], [375, 110]], [[210, 110], [260, 110]])
    await expect.poll(scale).toBeCloseTo(1)
    await expect(board.canvas).toHaveCSS('touch-action', 'none')
    expect(await gap()).toEqual(turned)

    // A pinch over the board inspects the proposal even when the
    // first finger lands away from it.
    await board.press('KeyH')
    await drag([await board.point(0)], [await board.point(1)])
    await expect(board.button('Confirm track')).toBeEnabled()
    const path = page.locator('.preview-path')
    const beforePinch = await path.getAttribute('d')
    await drag([[352, 160], [484, 160]], [[311, 142], [525, 177]])
    await expect(path).not.toHaveAttribute('d', beforePinch!)
    await expect(board.button('Confirm track')).toBeEnabled()
    await expect(page.locator('.knob')).toHaveCount(3)
  })
})
