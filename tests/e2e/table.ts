import { test as base, expect, type Page, type Locator } from '@playwright/test'

export type XY = [number, number]

export async function centre(locator: Locator): Promise<XY> {
  await expect(locator).toBeVisible()
  const r = (await locator.boundingBox())!
  return [r.x + r.width / 2, r.y + r.height / 2]
}

export function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const pins = page.locator('.end-pin')
  const point = (i: number) => centre(pins.nth(i))
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key)
  }
  const choose = (name: string, touch = false) => touch ? button(name).tap() : button(name).click()
  const join = async (touch = false) => {
    const pointer = touch ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse)
    await pointer(...await point(0))
    await pointer(...await point(1))
    await choose('Confirm track', touch)
  }
  const mill = async (touch = false) => {
    await choose('Place sawmill', touch)
    await choose('Confirm sawmill', touch)
  }
  const build = async (touch = false) => { await join(touch); await mill(touch) }
  // Only the verification build reads these values. Never change the state or skip a tick.
  const hold = (tick: number, boost = 36) => page.evaluate(({ tick, boost }) => {
    Object.assign(window, { __holdAtTick: tick, __fastSim: boost })
  }, { tick, boost })
  const until = async (tick: number) => {
    await hold(tick)
    await expect(page.getByRole('progressbar')).toHaveAttribute('value', String(tick))
  }
  const sunset = async (touch = false) => {
    if (await button('4×').getAttribute('aria-pressed') !== 'true') await choose('4×', touch)
    await hold(880)
    await expect(page.getByRole('dialog', { name: /Day \d+ receipt/ })).toBeVisible()
  }
  const tomorrow = async (touch = false) => {
    await sunset(touch)
    const next = page.getByRole('button', { name: /^Plan day / })
    await (touch ? next.tap() : next.click())
    await choose('Skip draft', touch)
  }
  const drag = async (a: XY, b: XY) => {
    await page.mouse.move(...a)
    await page.mouse.down()
    await page.mouse.move(...b, { steps: 6 })
    await page.mouse.up()
  }
  return { button, pins, point, press, choose, join, mill, build, hold, until, sunset, tomorrow, drag, status: page.getByRole('status'), canvas: page.locator('canvas') }
}

// Screen position of a point on the table, in metres, from the two open ends.
// They mark (-2.05, -5.25) and (4.65, -5.25) on the rails at any camera angle.
export async function spot(board: ReturnType<typeof controls>, x: number, y: number, z: number): Promise<XY> {
  const a = await board.point(0), b = await board.point(1)
  const c = (b[0] - a[0]) / 6.7, s = (b[1] - a[1]) / (6.7 * .5592)
  const dx = x + 2.05, dy = y + 5.25
  return [a[0] + dx * c + dy * s, a[1] + (dx * s - dy * c) * .5592 - (z - .19) * .829 * Math.hypot(c, s)]
}

export const test = base.extend<{ board: ReturnType<typeof controls> }>({
  board: async ({ page, baseURL }, use) => {
    const origin = baseURL ?? 'http://127.0.0.1:4173/'
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) errors.push(request.url())
    })
    await page.goto('/')
    const board = controls(page)
    await board.choose('Choose Pioneer fair')
    await expect(board.pins).toHaveCount(2)
    await expect(board.status).toHaveText('Connect the two track ends')
    await use(board)
    expect(errors, 'uncaught errors, console errors or non-local requests').toEqual([])
  },
})

export { expect }
