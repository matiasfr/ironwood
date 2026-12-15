// Fast single-browser visual QA snapshot + layout telemetry harness.
// Designed for quick human review and native multimodal review (e.g. Astra 6.3 view_image).
//
//   npm run snap -- [--browser webkit|chromium|firefox] [--views csv]
//                   [--out .local/snap/latest] [--baseline .local/snap/baseline]
//                   [--save-baseline] [--no-build]
import { chromium, firefox, webkit, type Page } from '@playwright/test'
import { build, preview } from 'vite'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { platform } from 'node:os'
import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'

type ViewAudit = {
  view: string
  file: string
  viewport: { width: number; height: number; dpr: number; touch: boolean }
  status: string
  errors: string[]
  clipped: { label: string; rect: number[] }[]
  tinyTouchTargets: { label: string; w: number; h: number }[]
  pixelDiffPct?: number
}

type ViewSpec = {
  name: string
  width: number
  height: number
  dpr: number
  touch: boolean
  run: (page: Page, baseUrl: string) => Promise<void>
}

const { values } = parseArgs({ options: {
  browser: { type: 'string', default: 'webkit' },
  views: { type: 'string', default: '' },
  out: { type: 'string', default: '.local/snap/latest' },
  baseline: { type: 'string', default: '.local/snap/baseline' },
  'save-baseline': { type: 'boolean', default: false },
  'no-build': { type: 'boolean', default: false },
} })

const engines = { webkit, chromium, firefox }
if (!(values.browser in engines)) {
  throw new Error('Choose --browser webkit, chromium, or firefox.')
}
const engine = engines[values.browser as keyof typeof engines]

async function waitReady(page: Page) {
  await page.locator('.end-pin').nth(1).waitFor({ state: 'visible', timeout: 15_000 })
  await page.waitForTimeout(120)
}

async function tapOrClick(locator: ReturnType<Page['locator']>, touch: boolean) {
  if (touch) await locator.tap()
  else await locator.click()
}

async function joinGap(page: Page, touch: boolean) {
  for (const i of [0, 1]) {
    const box = (await page.locator('.end-pin').nth(i).boundingBox())!
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2
    if (touch) await page.touchscreen.tap(cx, cy)
    else await page.mouse.click(cx, cy)
  }
  await tapOrClick(page.getByRole('button', { name: 'Confirm track', exact: true }), touch)
  await page.waitForTimeout(120)
}

async function findStation(page: Page, name: string, touch: boolean) {
  await tapOrClick(page.getByRole('button', { name: 'Find on map', exact: true }), touch)
  const dialog = page.getByRole('dialog', { name: 'Find on map' })
  await dialog.waitFor({ state: 'visible' })
  await tapOrClick(dialog.getByRole('button', { name: new RegExp(`^${name}`) }), touch)
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForTimeout(180)
}

const ALL_VIEWS: ViewSpec[] = [
  {
    name: 'desktop-plan',
    width: 1366, height: 768, dpr: 1, touch: false,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
    },
  },
  {
    name: 'ipad-plan',
    width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
    },
  },
  {
    name: 'ipad-find',
    width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
      await tapOrClick(page.getByRole('button', { name: 'Find on map', exact: true }), true)
      await page.getByRole('dialog', { name: 'Find on map' }).waitFor({ state: 'visible' })
      await page.waitForTimeout(100)
    },
  },
  {
    name: 'phone-find-130',
    width: 640, height: 360, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
      await tapOrClick(page.getByRole('button', { name: 'Settings', exact: true }), true)
      await page.getByLabel('Interface size').selectOption('1.3')
      await tapOrClick(page.getByRole('button', { name: 'Close panel', exact: true }), true)
      await tapOrClick(page.getByRole('button', { name: 'Find on map', exact: true }), true)
      await page.getByRole('dialog', { name: 'Find on map' }).waitFor({ state: 'visible' })
      await page.waitForTimeout(100)
    },
  },
  {
    name: 'ipad-junctions',
    width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
      await joinGap(page, true)
      await tapOrClick(page.getByRole('button', { name: 'Add junction', exact: true }), true)
      await tapOrClick(page.getByRole('button', { name: 'Confirm track', exact: true }), true)
      await page.locator('.switch').first().waitFor({ state: 'visible' })
      await page.waitForTimeout(120)
    },
  },
  {
    name: 'station-alderbrook',
    width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
      await findStation(page, 'Alderbrook Station', true)
    },
  },
  {
    name: 'station-pine',
    width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
      await findStation(page, 'Pine Ridge Station', true)
    },
  },
  {
    name: 'tunnel-reveal',
    width: 1210, height: 748, dpr: 1, touch: false,
    async run(page, base) {
      await page.goto(base + 'tests/visual/fixture.html?scene')
      await page.waitForFunction(() => !!(window as { tableScene?: unknown }).tableScene)
      await page.evaluate(() => {
        const scene = (window as unknown as {
          tableScene: { render: (mode: string, yaw: number, pitch: number, d: number, zoom: number) => void }
        }).tableScene
        scene.render('follow', .25, 0, 42000, 1.16)
      })
      await page.waitForTimeout(80)
    },
  },
]

const wanted = values.views
  ? new Set(values.views.split(',').map(s => s.trim()).filter(Boolean))
  : null
const specs = wanted ? ALL_VIEWS.filter(v => wanted.has(v.name)) : ALL_VIEWS
if (!specs.length) {
  throw new Error(`No matching views. Available: ${ALL_VIEWS.map(v => v.name).join(', ')}`)
}

const t0 = performance.now()
const dist = '.local/verification'
const outDir = resolve(values.out)
const baselineDir = resolve(values.baseline)
await mkdir(outDir, { recursive: true })

if (!values['no-build'] || !existsSync(join(dist, 'tests/visual/fixture.html'))) {
  await build({ mode: 'verification', build: { outDir: dist }, logLevel: 'warn' })
}

const server = await preview({ build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
const baseUrl = server.resolvedUrls!.local[0]!
const args = values.browser === 'chromium' && platform() === 'win32'
  ? ['--enable-gpu', '--use-angle=d3d11']
  : []
const browser = await engine.launch({ args })

try {
  const audits: ViewAudit[] = []
  const captured: { name: string; buf: Buffer; audit: ViewAudit }[] = []

  for (const spec of specs) {
    const context = await browser.newContext({
      viewport: { width: spec.width, height: spec.height },
      deviceScaleFactor: spec.dpr,
      hasTouch: spec.touch,
    })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })

    await spec.run(page, baseUrl)

    const dom = await page.evaluate(isTouch => {
      const vw = window.innerWidth, vh = window.innerHeight
      const clipped: { label: string; rect: number[] }[] = []
      const tinyTouchTargets: { label: string; w: number; h: number }[] = []
      for (const el of document.querySelectorAll('button, input, select')) {
        const style = getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40)
        // Skip projected world pins/markers when checking viewport clip (they intentionally project near edges)
        const isWorldMarker = el.classList.contains('end-pin') || el.classList.contains('switch') ||
          el.classList.contains('station-name') || el.classList.contains('train-marker')
        let inScrollY = false
        for (let p = el.parentElement; p; p = p.parentElement) {
          const ps = getComputedStyle(p)
          if ((ps.overflowY === 'auto' || ps.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 1) {
            inScrollY = true
            break
          }
        }
        const horizClip = r.left < -1 || r.right > vw + 1
        const vertClip = !inScrollY && (r.top < -1 || r.bottom > vh + 1)
        if (!isWorldMarker && (horizClip || vertClip)) {
          clipped.push({ label, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] })
        }
        if (isTouch && !isWorldMarker && (r.width < 34 || r.height < 34)) {
          tinyTouchTargets.push({ label, w: Math.round(r.width), h: Math.round(r.height) })
        }
      }
      const status = (document.querySelector('[role="status"]')?.textContent ?? '').trim()
      return { clipped, tinyTouchTargets, status }
    }, spec.touch)

    const file = join(outDir, `${spec.name}.png`)
    const buf = await page.screenshot({ path: file })
    const audit: ViewAudit = {
      view: spec.name,
      file,
      viewport: { width: spec.width, height: spec.height, dpr: spec.dpr, touch: spec.touch },
      status: dom.status,
      errors,
      clipped: dom.clipped,
      tinyTouchTargets: dom.tinyTouchTargets,
    }
    audits.push(audit)
    captured.push({ name: spec.name, buf, audit })
    await context.close()
  }

  // Render a labeled 2-column contact sheet (+ optional baseline pixel diffs) in one page.
  const sheetPage = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const tiles = await Promise.all(captured.map(async ({ name, buf, audit }) => {
    const baseFile = join(baselineDir, `${name}.png`)
    const baseB64 = existsSync(baseFile) ? (await readFile(baseFile)).toString('base64') : null
    return {
      name,
      src: 'data:image/png;base64,' + buf.toString('base64'),
      baseSrc: baseB64 ? 'data:image/png;base64,' + baseB64 : null,
      meta: `${audit.viewport.width}×${audit.viewport.height}${audit.viewport.dpr > 1 ? ` @${audit.viewport.dpr}x` : ''}` +
        (audit.errors.length ? ` · ${audit.errors.length} ERR` : '') +
        (audit.clipped.length ? ` · ${audit.clipped.length} CLIP` : ''),
    }
  }))

  const { sheetB64, diffs } = await sheetPage.evaluate(async items => {
    const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image()
      img.onload = () => res(img)
      img.onerror = rej
      img.src = src
    })
    const cols = items.length === 1 ? 1 : 2
    const rows = Math.ceil(items.length / cols)
    const tileW = 680, tileH = 420, headerH = 34, pad = 12
    const canvas = document.createElement('canvas')
    canvas.width = cols * tileW + (cols + 1) * pad
    canvas.height = rows * (tileH + headerH) + (rows + 1) * pad
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#1b1410'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const diffPcts: Record<string, number> = {}
    const tmp = document.createElement('canvas')
    const tctx = tmp.getContext('2d', { willReadFrequently: true })!

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!
      const img = await load(item.src)
      let diffLabel = ''
      if (item.baseSrc) {
        const base = await load(item.baseSrc)
        if (base.width === img.width && base.height === img.height) {
          tmp.width = img.width
          tmp.height = img.height
          tctx.drawImage(img, 0, 0)
          const a = tctx.getImageData(0, 0, img.width, img.height).data
          tctx.clearRect(0, 0, img.width, img.height)
          tctx.drawImage(base, 0, 0)
          const b = tctx.getImageData(0, 0, img.width, img.height).data
          let changed = 0
          for (let p = 0; p < a.length; p += 4) {
            if (Math.abs(a[p]! - b[p]!) + Math.abs(a[p + 1]! - b[p + 1]!) + Math.abs(a[p + 2]! - b[p + 2]!) > 18) {
              changed++
            }
          }
          const pct = Math.round((changed / (img.width * img.height)) * 10000) / 100
          diffPcts[item.name] = pct
          diffLabel = ` · Δ${pct}%`
        }
      }
      const col = i % cols, row = Math.floor(i / cols)
      const x = pad + col * (tileW + pad)
      const y = pad + row * (tileH + headerH + pad)
      ctx.fillStyle = '#2c221b'
      ctx.fillRect(x, y, tileW, headerH)
      ctx.fillStyle = '#f8edcf'
      ctx.font = 'bold 15px system-ui, sans-serif'
      ctx.fillText(item.name, x + 10, y + 22)
      ctx.fillStyle = '#c8b48a'
      ctx.font = '13px system-ui, sans-serif'
      const rightText = item.meta + diffLabel
      ctx.fillText(rightText, x + tileW - ctx.measureText(rightText).width - 10, y + 22)

      ctx.fillStyle = '#111'
      ctx.fillRect(x, y + headerH, tileW, tileH)
      const scale = Math.min(tileW / img.width, tileH / img.height)
      const dw = img.width * scale, dh = img.height * scale
      ctx.drawImage(img, x + (tileW - dw) / 2, y + headerH + (tileH - dh) / 2, dw, dh)
    }
    return { sheetB64: canvas.toDataURL('image/png').split(',')[1]!, diffs: diffPcts }
  }, tiles)

  for (const audit of audits) {
    if (audit.view in diffs) audit.pixelDiffPct = diffs[audit.view]
  }
  const sheetPath = join(outDir, 'sheet.png')
  await writeFile(sheetPath, Buffer.from(sheetB64, 'base64'))

  const report = {
    browser: values.browser,
    durationSec: Math.round((performance.now() - t0) / 10) / 100,
    sheet: sheetPath,
    views: audits,
  }
  const reportPath = join(outDir, 'report.json')
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')

  if (values['save-baseline']) {
    await mkdir(baselineDir, { recursive: true })
    for (const a of audits) await cp(a.file, join(baselineDir, `${a.view}.png`))
    console.log(`Saved ${audits.length} baseline PNGs -> ${baselineDir}`)
  }

  for (const a of audits) {
    const flags = [
      a.errors.length ? `ERR:${a.errors.length}` : '',
      a.clipped.length ? `CLIP:${a.clipped.length}` : '',
      a.tinyTouchTargets.length ? `TINY:${a.tinyTouchTargets.length}` : '',
      a.pixelDiffPct !== undefined ? `Δ${a.pixelDiffPct}%` : '',
    ].filter(Boolean).join(' ') || 'ok'
    console.log(`  ${a.view.padEnd(20)} ${flags}`)
  }
  console.log(`snap (${values.browser}): ${audits.length} views in ${report.durationSec}s -> ${sheetPath}`)
} finally {
  await browser.close()
  await server.close()
}
