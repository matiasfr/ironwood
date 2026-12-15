import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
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
} finally { await browser.close() }
