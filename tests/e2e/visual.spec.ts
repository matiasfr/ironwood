import { expect, test } from './table.ts'

test.use({ viewport: { width: 900, height: 540 } })

test('the follow camera reveals both stations and the tunnel but keeps the footbridge above the train', async ({ page }) => {
  await page.goto('/tests/visual/fixture.html?scene')
  await page.waitForFunction(() => !!window.tableScene)
  const distances = [0, 15000, 21600, 32666, 37000, 39500, 41000, 42000, 43000, 45500, 47000, 52600, 55000]
  const samples = await page.evaluate(d => window.checkView(d, Array.from({ length: 8 }, (_, i) => i * Math.PI / 4)), distances)
  expect(samples).toHaveLength(distances.length * 8)
  for (const check of samples) {
    expect(check.fraction, 'visible engine at ' + check.d + ' mm and ' + check.yaw + ' rad').toBeGreaterThan(
      check.d < 52000 ? .7 : .14)
  }
  const under = samples.find(p => p.d === 55000 && p.yaw === Math.PI)!
  expect(under.fraction).toBeLessThan(.45)
  const edit = await page.evaluate(() => window.measurement.edits(12))
  expect(edit.after).toEqual(edit.before)
  expect(edit.maxDirty).toBe(4)
  expect(edit.maxDirtyUndo).toBe(4)
})

test('the tunnel opens progressively with a dithered edge and closes behind the van', async ({ page }) => {
  await page.goto('/tests/visual/fixture.html?scene')
  await page.waitForFunction(() => !!window.tableScene)
  const { steps, reveal } = await page.evaluate(() => {
    const { world, render } = window.tableScene
    const gl = world.renderer.getContext()
    const side = 224
    const crop = ({ x, y }: { x: number; y: number }) => {
      const pixels = new Uint8Array(side * side * 4)
      gl.readPixels(Math.round(x - side / 2), Math.round(gl.drawingBufferHeight - y - side / 2),
        side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const compare = (a: Uint8Array, b: Uint8Array) => {
      let changed = 0, transitions = 0, previous = false
      for (let i = 0; i < a.length; i += 4) {
        const different = Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 48
        if (different) changed++
        if (i % (side * 4) && different !== previous) transitions++
        previous = different
      }
      return { fraction: changed / (side * side), transitions }
    }
    const hill = () => world.view.project(-4.55, 5.1, 1.75)
    // Cross the former binary cut points on the fixture's curved route.
    const steps = [37166, 51074].map(d => {
      render('follow', .25, 0, d - 2, 1.16)
      const centre = hill(), before = crop(centre)
      render('follow', .25, 0, d + 2, 1.16)
      return compare(before, crop(centre)).fraction
    })
    // Hold the camera and train still, comparing the reveal to an intact hill.
    const reveal = [36500, 38200, 42000, 49800, 51000].map(d => {
      render('follow', .25, 0, d, 1.16)
      const centre = hill(), open = crop(centre)
      render('fixed', .25, 0, d, 1.16)
      return compare(open, crop(centre))
    })
    return { steps, reveal }
  })
  for (const fraction of steps) expect(fraction).toBeLessThan(.06)
  expect(reveal[0]!.fraction).toBeLessThan(.01)
  for (const i of [1, 3]) {
    expect(reveal[i]!.fraction).toBeGreaterThan(.01)
    expect(reveal[i]!.fraction).toBeLessThan(.08)
  }
  expect(reveal[2]!.fraction).toBeGreaterThan(.1)
  expect(reveal[2]!.fraction).toBeLessThan(.23)
  // A solid cut has only a couple of horizontal transitions per scanline.
  expect(reveal[2]!.transitions).toBeGreaterThan(700)
  expect(reveal[4]!.fraction).toBeLessThan(.01)
})

test('the packed locomotive matches the reference page at eight angles', async ({ page }) => {
  const engineViews = async (suffix: string) => {
    await page.goto('/tests/visual/fixture.html?scene' + suffix)
    await page.waitForFunction(() => !!window.tableScene)
    return page.evaluate(() => {
      const { world, render } = window.tableScene
      const gl = world.renderer.getContext()
      const size = 240
      const pixels = new Uint8Array(size * size * 4)
      return Array.from({ length: 8 }, (_, i) => {
        render('snap', i / 8)
        const p = world.locomotive
        const centre = world.view.project(p.x, p.y, p.z + .76)
        gl.readPixels(Math.round(centre.x - size / 2), Math.round(gl.drawingBufferHeight - centre.y - size / 2),
          size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        let str = ''
        for (let j = 0; j < pixels.length; j += 8192) str += String.fromCharCode(...pixels.subarray(j, j + 8192))
        return btoa(str)
      })
    })
  }
  const packed = await engineViews('')
  const original = await engineViews('&raw')
  expect(new Set(packed).size).toBe(8)
  for (let i = 0; i < packed.length; i++) {
    const a = Buffer.from(packed[i]!, 'base64'), b = Buffer.from(original[i]!, 'base64')
    let changed = 0
    for (let j = 0; j < a.length; j += 4) if (a.readUInt32LE(j) !== b.readUInt32LE(j)) changed++
    // Normalized texture coordinates can round either way at a texel edge.
    expect(changed / (a.length / 4), 'fraction of changed pixels at ' + i * 45 + ' degrees').toBeLessThan(.001)
  }
})

test('marker hysteresis, direction and train selection survive a change of scale', async ({ page }) => {
  await page.goto('/tests/visual/fixture.html?scene&fleet')
  await page.waitForFunction(() => !!window.fleet)
  const levels = await page.evaluate(() => [.8, .7, .66, .7, .8].map(zoom =>
    window.tableScene.render('overview', .5, 0, 32000, zoom).marker))
  expect(levels).toEqual([false, false, true, true, false])
  const initial = await page.evaluate(() => window.fleet.render(100, true, .1))
  expect(initial.trainCentres).toBeGreaterThanOrEqual(90)
  const train = page.getByRole('button', { name: 'Train 49', exact: true })
  const before = await train.evaluate(e => e.style.transform)
  await train.click()
  const shots = await page.evaluate(() => {
    const selected = window.fleet.render(100, true, .12)
    window.fleet.advance(100, 25)
    const near = window.fleet.render(100, false, .4)
    const far = window.fleet.render(100, true, .7)
    return { selected, near, far }
  })
  expect(shots.near.trainCentres).toBeGreaterThanOrEqual(12)
  expect(shots.near.vehicles).toBeGreaterThan(60)
  expect(shots.near.selected).toBe(shots.selected.selected)
  expect(shots.far.selected).toBe(shots.selected.selected)
  await expect(train).toHaveAttribute('aria-pressed', 'true')
  const after = await train.evaluate(e => e.style.transform)
  expect(after.split('rotate(')[1]).not.toEqual(before.split('rotate(')[1])
})
