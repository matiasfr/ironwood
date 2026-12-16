import { expect, test, controls } from './table.ts'

test('backgrounding a trip pauses it and requires an explicit resume', async ({ page, board }) => {
  await board.build()
  await board.button('Dispatch').click()
  const progress = page.getByRole('progressbar')
  await expect.poll(() => progress.evaluate(el => (el as HTMLProgressElement).value)).toBeGreaterThan(0)
  // Headless test tabs do not report the actual OS's visibility transitions.
  const visibility = (hidden: boolean) => page.evaluate(flag => {
    Object.defineProperty(document, 'hidden', { value: flag, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await visibility(true)
  await expect(board.button('Resume')).toBeVisible()
  const d = await progress.getAttribute('value')
  await visibility(false)
  await board.button('Fit table').click()
  await expect(progress).toHaveAttribute('value', d!)
  await board.button('Resume').click()
  await expect.poll(() => progress.evaluate(el => (el as HTMLProgressElement).value)).toBeGreaterThan(Number(d))
})

test('WebGL context restoration resumes from the same track position', async ({ page, board }) => {
  const supported = await board.canvas.evaluate(c => !!(c as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context'))
  test.skip(!supported, 'No WEBGL_lose_context test extension')
  await board.build()
  await board.button('Dispatch').click()
  const progress = page.getByRole('progressbar')
  await expect.poll(() => progress.evaluate(el => (el as HTMLProgressElement).value)).toBeGreaterThan(0)
  const loss = await board.canvas.evaluateHandle(c => (c as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!)
  await loss.evaluate(extension => extension.loseContext())
  await expect(page.getByRole('alert')).toContainText('Restoring')
  const d = await progress.getAttribute('value')
  await loss.evaluate(extension => extension.restoreContext())
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(board.button('Resume')).toBeVisible()
  await expect(progress).toHaveAttribute('value', d!)
  await board.button('Resume').click()
  await expect.poll(() => progress.evaluate(el => (el as HTMLProgressElement).value)).toBeGreaterThan(Number(d))
  await board.tomorrow()
  await expect(board.button('Undo')).toBeDisabled()
  await expect(board.button('Dispatch')).toBeEnabled()
})

test('a lost context during the atlas limit query starts again with a fresh canvas', async ({ page }) => {
  await page.addInitScript(() => {
    const query = WebGL2RenderingContext.prototype.getParameter
    let first = true
    WebGL2RenderingContext.prototype.getParameter = function (id) {
      if (first && id === this.MAX_TEXTURE_SIZE) {
        first = false
        this.canvas.addEventListener('webglcontextlost', () => document.body.dataset.lost = 'yes')
        this.getExtension('WEBGL_lose_context')!.loseContext()
      }
      return query.call(this, id)
    }
  })
  await page.goto('/')
  await expect(page.locator('body')).toHaveAttribute('data-lost', 'yes')
  const board = controls(page)
  await expect(board.button('Choose Pioneer fair')).toBeVisible()
  expect((await page.evaluate(() => window.__inspectTable())).storage.generation).toBe(1)
  await board.choose('Choose Pioneer fair')
  await expect(board.pins).toHaveCount(2)
})

test('a real texture limit below 4096 still stops the launch and offers the save', async ({ page }) => {
  await page.addInitScript(() => {
    const query = WebGL2RenderingContext.prototype.getParameter
    WebGL2RenderingContext.prototype.getParameter = function (id) {
      return id === this.MAX_TEXTURE_SIZE ? 2048 : query.call(this, id)
    }
  })
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('4096-pixel textures')
  await expect(controls(page).button('Export JSON')).toBeVisible()
})

test('explains a missing WebGL 2 capability', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, args) { return args[0] === 'webgl2' ? null : Reflect.apply(target, canvas, args) },
    })
  })
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('needs WebGL 2')
})

test('a missing baked page can be retried without a blank table', async ({ page }) => {
  await page.route('**/engine-*.png', route => route.abort(), { times: 1 })
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('could not load')
  await page.getByRole('button', { name: 'Try again' }).click()
  await controls(page).choose('Choose Pioneer fair')
  await expect(controls(page).pins).toHaveCount(2)
})
