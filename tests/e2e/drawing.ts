import { expect, type Page } from '@playwright/test'
import { View } from '../../src/render/camera.ts'
import { marker } from '../../src/input/editor.ts'
import { type Point, point } from '../../src/sim/geometry.ts'
import { section, startingPlan } from '../../src/sim/network.ts'
import { centre, controls, type XY } from './table.ts'

// The verification probe is read-only. Drive every choice on the actual
// table, using its camera to target world coordinates on any viewport.
export async function projection(page: Page) {
  const { width, height } = page.viewportSize()!
  const { camera, simulation } = await page.evaluate(() => window.__inspectTable())
  const v = new View(), compact = height < 551 || width < 1000
  v.expanded = !!simulation.state.company.era
  v.resize(width, height, compact ? 48 : 76, compact ? 60 : 96)
  v.yaw = camera.yaw
  v.zoom = camera.zoom
  v.focus(camera.x, camera.y)
  return (p: Point): XY => {
    const m = marker(v, p)
    return [Math.round(m.x), Math.round(m.y)]
  }
}

export async function enlarge(page: Page, touch: boolean) {
  const { choose } = controls(page)
  await choose('Settings', touch)
  await page.getByLabel('Interface size').selectOption('1.3')
  await choose('Close panel', touch)
}

export async function lakeEnds(page: Page) {
  // Give both free endpoints room outside the open pins' touch magnets.
  await controls(page).press('Equal', 'Equal')
  const project = await projection(page)
  return [project(point(0, -4500)), project(point(9700, 1700))] as const
}

export async function eastReturn(page: Page, touch: boolean, end: 'bridge' | 'curve' = 'curve') {
  const { button, status } = controls(page)
  const select = touch ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse)
  const project = await projection(page)
  await select(...await centre(page.locator('[data-pin="quay"]')))
  const curve = section(startingPlan(), 'upper')
  await select(...project(curve.samples[end === 'bridge' ? 0 : 32]!))
  if (end === 'bridge') {
    await expect(status).toHaveText('Try East curve farther toward Pine Ridge.')
    await expect(button('Confirm track')).toBeDisabled()
    return
  }
  await expect(status).toHaveText('Kestrel returns to Pine Ridge with cargo intact')
  await expect(button('Confirm track')).toBeEnabled()
}
