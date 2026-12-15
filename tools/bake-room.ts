import { chromium } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Rasterize the authored scene once. Repainting its filtered SVG behind
// a changing canvas is unusually expensive in Windows WebKit.
const svg = await readFile(new URL('../assets/workshop.svg', import.meta.url))
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 1 })
  await page.setContent(`<!doctype html><style>
    body { margin: 0; height: 100vh; background: radial-gradient(ellipse at center, transparent 44%, #23120d55 81%, #140d0b99),
      url("data:image/svg+xml;base64,${svg.toString('base64')}") center / cover no-repeat, #33251b }
  </style>`)
  await page.screenshot({ path: fileURLToPath(new URL('../assets/workshop.png', import.meta.url)) })

  // Paint just the static faces once, including the original rims, rivets
  // and soft shadows. The corners keep their CSS dimensions in enamel.css.
  const path = new URL('../assets/enamel/', import.meta.url)
  await mkdir(path, { recursive: true })
  const css = await readFile(new URL('../src/ui/table.css', import.meta.url), 'utf8')
  const plates = await browser.newPage({ deviceScaleFactor: 2 })
  for (const [name, kind, width, height] of [
    ['plaque', '', 192, 70], ['compact', '', 144, 54],
    ['camera', 'camera', 62, 140], ['rotation', 'rotation', 114, 62],
  ] as const) {
    await plates.setViewportSize(name === 'compact' ? { width: 700, height: 390 } : { width: 1280, height: 720 })
    await plates.setContent(`<!doctype html><style>
        ${css}
        :root, body { background: transparent }
        .plaque { top: 40px; left: 40px; transform: none; width: ${width}px; height: ${height}px }
      </style><div class="plaque ${kind}"></div>`)
    const png = await plates.screenshot({
      omitBackground: true, clip: { x: 0, y: 0, width: width + 80, height: height + 80 },
      path: fileURLToPath(new URL(name + '.png', path)),
    })
    if (png[25] !== 6) throw new Error('Expected a transparent RGBA face for ' + name)
  }
} finally { await browser.close() }
