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
  const join = async () => {
    await page.mouse.click(...await point(0))
    await page.mouse.click(...await point(1))
    await button('Confirm track').click()
  }
  const drag = async (a: XY, b: XY) => {
    await page.mouse.move(...a)
    await page.mouse.down()
    await page.mouse.move(...b, { steps: 6 })
    await page.mouse.up()
  }
  return { button, pins, point, press, join, drag, status: page.getByRole('status'), canvas: page.locator('canvas') }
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
    await expect(board.pins).toHaveCount(2)
    await expect(board.status).toHaveText('Connect the two track ends')
    await use(board)
    expect(errors, 'uncaught errors, console errors or non-local requests').toEqual([])
  },
})

export { expect }
