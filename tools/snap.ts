// Fast single-browser visual QA snapshot + layout telemetry harness.
// Designed for quick human review and native multimodal review (e.g. Astra 6.3 view_image).
//
//   npm run snap -- [--browser webkit|chromium|firefox] [--views csv]
//                   [--out .local/snap/latest] [--baseline .local/snap/baseline]
//                   [--save-baseline] [--no-build] [--jobs 1..4]
import { chromium, firefox, webkit, type Browser, type Page } from '@playwright/test'
import { build, preview } from 'vite'
import { centre, chooseClassic, controls, openEasternLeaf, pairedHarbor } from '../tests/e2e/table.ts'
import { commissionExpress, goldenPicks } from '../tests/e2e/golden.ts'
import { eastReturn, enlarge, lakeEnds, projection } from '../tests/e2e/drawing.ts'
import { auditNameplates } from '../tests/visual/nameplates.ts'
import { auditDrawing } from '../tests/visual/drawing.ts'
import { stopNames } from '../src/content/freight.ts'
import { cp, mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { availableParallelism, platform } from 'node:os'
import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'

type ViewAudit = {
  view: string
  file: string
  viewport: { width: number; height: number; dpr: number; touch: boolean }
  status: string
  nameplates: string[]
  errors: string[]
  clipped: { label: string; rect: number[] }[]
  covered: string[]
  tinyTouchTargets: { label: string; w: number; h: number }[]
  pixelDiffPct?: number
}

type ViewSpec = {
  name: string
  width: number
  height: number
  dpr: number
  touch: boolean
  run: (page: Page, baseUrl: string, save: (name: string) => Promise<boolean>) => Promise<void>
}

const { values } = parseArgs({ options: {
  browser: { type: 'string', default: 'webkit' },
  views: { type: 'string', default: '' },
  jobs: { type: 'string' },
  out: { type: 'string', default: '.local/snap/latest' },
  baseline: { type: 'string', default: '.local/snap/baseline' },
  'save-baseline': { type: 'boolean', default: false },
  'no-build': { type: 'boolean', default: false },
} })

const maxDefaultJobs = platform() === 'darwin' ? 2 : 4
const jobs = Number(values.jobs ?? Math.max(1, Math.min(maxDefaultJobs, Math.floor(availableParallelism() / 2))))
if (!Number.isInteger(jobs) || jobs < 1 || jobs > 4) throw new Error('Choose one to four snapshot workers.')
const engines = { webkit, chromium, firefox }
if (!(values.browser in engines)) {
  throw new Error('Choose --browser webkit, chromium, or firefox.')
}
const engine = engines[values.browser as keyof typeof engines]

async function waitReady(page: Page) {
  await chooseClassic(page)
  await page.getByRole('button', { name: 'Choose Pioneer fair' }).click()
  await page.locator('.end-pin').nth(1).waitFor({ state: 'visible', timeout: 15_000 })
  await page.waitForTimeout(120)
}

async function tapOrClick(locator: ReturnType<Page['locator']>, touch: boolean) {
  if (touch) await locator.tap()
  else await locator.click()
}

async function joinGap(page: Page, touch: boolean, bend = false) {
  for (const i of [0, 1]) {
    const box = (await page.locator('.end-pin').nth(i).boundingBox())!
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2
    if (touch) await page.touchscreen.tap(cx, cy)
    else await page.mouse.click(cx, cy)
  }
  if (bend) await tapOrClick(page.getByRole('button', { name: 'Nudge left', exact: true }), touch)
  await tapOrClick(page.getByRole('button', { name: 'Confirm track', exact: true }), touch)
  await page.waitForTimeout(120)
}

async function findPlace(page: Page, name: string, touch: boolean) {
  await tapOrClick(page.getByRole('button', { name: 'Find on map', exact: true }), touch)
  const dialog = page.getByRole('dialog', { name: 'Find on map' })
  await dialog.waitFor({ state: 'visible' })
  const matches = dialog.getByRole('button', { name: new RegExp('^' + name) })
  const visit = Object.entries(stopNames).find(([, label]) => label === name)
  await tapOrClick(visit ? matches.and(dialog.locator('[data-visit="' + visit[0] + '"]')) : matches, touch)
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForTimeout(180)
}

// Use the same UI as a player. The verification build can hold a tick so
// the grapple, load and visible stock count are comparable between captures.
type FreightView = 'plots' | 'built' | 'mill-open' | 'orders' | 'loading' | 'unloading' | 'lumber' | 'supply' | 'traffic' | 'map' | 'kestrel' | 'receipt' | 'morning' | 'hollow'
function freightView(screen: 'desktop' | 'ipad' | 'phone', shot: FreightView): ViewSpec {
  const touch = screen !== 'desktop'
  const [width, height] = screen === 'phone' ? [640, 360] as const :
    screen === 'ipad' ? [1210, 748] as const : [1366, 768] as const
  return {
    name: screen + '-' + shot, width, height, dpr: touch ? 2 : 1, touch,
    async run(page, base) {
      page.setDefaultTimeout(12000)
      await page.goto(base)
      await waitReady(page)
      const choose = (name: string) => tapOrClick(page.getByRole('button', { name, exact: true }), touch)
      if (screen === 'phone') {
        await choose('Settings')
        await page.getByLabel('Interface size').selectOption('1.3')
        await choose('Close panel')
      }
      await joinGap(page, touch)
      await choose('Place sawmill')
      if (shot !== 'plots') {
        if (shot === 'hollow') await choose('Preview Hollow Hill')
        await choose('Confirm sawmill')
        if (shot === 'mill-open') {
          await findPlace(page, 'Sawmill', touch)
          // Let the circuit celebration finish crossing the new roof.
          await page.locator('.trace').waitFor({ state: 'detached' })
          return
        }
        const closeUp = ['loading', 'unloading', 'lumber', 'supply'].includes(shot)
        if (!closeUp) {
          // Hollow Hill uses two open wagons and a different loading apron.
          await choose('Train orders')
          if (!['receipt', 'morning', 'hollow'].includes(shot)) await choose('Commission Kestrel $440')
          if (['receipt', 'morning', 'hollow'].includes(shot)) await choose('Buy wagon $175')
          if (shot !== 'orders') await choose('Done')
        }
        if (shot !== 'built' && shot !== 'orders') {
          const ticks = { hollow: 421, loading: 25, unloading: 159, lumber: 385, supply: 178, traffic: 300, map: 300, kestrel: 300, receipt: 880, morning: 880 }[shot]
          await page.evaluate(hold => {
            Object.assign(window, { __fastSim: 40, __holdAtTick: hold })
          }, ticks)
          if (closeUp || shot === 'hollow') await choose('Follow Chestnut')
          await choose('Dispatch')
          await choose('4×')
          if (ticks === 880) {
            await page.getByRole('dialog', { name: 'Day 1 receipt' }).waitFor()
            if (shot === 'morning') { await choose('Plan day 2'); await choose('Skip draft · +$120') }
          } else {
            await page.locator('progress[value="' + ticks + '"]').waitFor()
            if (shot === 'map') {
              await choose('Zoom out')
              await choose('Zoom out')
            }
            if (shot === 'kestrel') {
              await choose('Follow Kestrel instead')
              await choose('Pause')
            }
          }
        }
      }
      await page.waitForTimeout(160)
    },
  }
}

// Keep the whole walk on one page. The only verification controls are a
// tick hold and extra ticks per frame. All planning goes through real buttons.
const story = ['event', 'rewind', 'draft', 'scenic', 'rank-up', 'badges', 'missed', 'triggers', 'tallies', 'newspaper', 'industrial-event',
  'unfolding', 'expanded', 'engine-traits-130', 'quay-open', 'quay-bell', 'quay-pins', 'quay-return', 'quay-connected', 'catalogue', 'hires', 'routing',
  'quay', 'replacement', 'carried', 'masterwork', 'ranked', 'gold-strike',
  'gazette-130', 'golden-event-130', 'terrace-130', 'pavilion-130', 'pavilion-bell-130', 'pavilion-pins-130', 'pavilion-return-130',
  'works-130', 'joinery-plot-130', 'express-shop-130', 'five-slots-130', 'express-orders-130',
  'express-130', 'boarding-130', 'manifest-130', 'fares-130', 'joinery-130', 'millwork-130', 'crates-130',
  'fifth-strike-130', 'golden-receipt-130', 'victory',
  'ledger-130', 'hobby-room-130', 'cabinet-130', 'save-export-130', 'company-select-130', 'restart', 'rescue', 'defeat']
function companyViews(screen: 'desktop' | 'ipad' | 'phone'): ViewSpec[] {
  const touch = screen !== 'desktop'
  const [width, height] = screen === 'phone' ? [640, 360] as const :
    screen === 'ipad' ? [1210, 748] as const : [1366, 768] as const
  const run: ViewSpec['run'] = async (page, base, save) => {
    page.setDefaultTimeout(12_000)
    const snap = (shot: string) => save(screen + '-' + shot)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const choose = (name: string) => tapOrClick(button(name), touch)
    const hold = (tick: number) => page.evaluate(hold => {
      Object.assign(window, { __fastSim: 64, __holdAtTick: hold })
    }, tick)
    const dispatch = async (tick = 880) => {
      await hold(tick)
      await choose('Dispatch')
      await choose('4×')
      if (tick !== 880) await page.locator('progress[value="' + tick + '"]').waitFor()
      else await page.locator('.slip').waitFor()
    }
    const prepare = async () => {
      await joinGap(page, touch)
      await choose('Place sawmill')
      await choose('Confirm sawmill')
    }
    await page.goto(base)
    await chooseClassic(page, touch)
    if (await snap('event')) return
    await choose('Choose Pioneer fair')
    await choose('Settings')
    await page.getByLabel('Interface size').selectOption('1.3')
    await choose('Close panel')
    await prepare()
    await dispatch()
    if (await snap('rewind')) return
    await choose('Plan day 2')
    if (await snap('draft')) return
    await choose('Take Scenic Route')
    await choose('Equipment catalogue')
    if (width === 640) await choose('Routes')
    await choose('Preview scenic curve')
    if (await snap('scenic')) return
    if (screen === 'phone') {
      // At Fit table the phone deliberately suppresses small map text.
      for (let i = 0; i < 3; ++i) await page.keyboard.press('Equal')
      await page.locator('.scenic-caption').nth(1).waitFor()
      if (await snap('scenic-close')) return
      await page.keyboard.press('KeyH')
    }
    await choose('Confirm track')
    await choose('Train orders')
    await choose('Buy wagon $175')
    await choose('Done')
    await dispatch()
    await choose('Plan day 3')
    if (await snap('rank-up')) return
    await choose('Take Station Master')
    await choose('Company badges')
    if (await snap('badges')) return
    await choose('Move Station Master left')
    await choose('Close panel')
    await dispatch()
    await tapOrClick(page.locator('.consignments summary'), touch)
    await page.locator('.pin-report').first().evaluate(el => el.scrollIntoView({ block: 'center' }))
    if (await snap('missed')) return
    await choose('Rewind day')
    await choose('Company badges')
    await choose('Move Station Master right')
    await choose('Close panel')
    await dispatch(398)
    if (await snap('triggers')) return
    await hold(880)
    await tapOrClick(page.locator('.consignments summary'), touch)
    await page.locator('.pin-report').first().evaluate(el => el.scrollIntoView({ block: 'center' }))
    if (await snap('tallies')) return
    await choose('Accept day')
    if (await snap('newspaper')) return
    await choose('Open the eastern leaf')
    if (await snap('industrial-event')) return
    await choose('Choose Steamship launch')
    await choose('Take Heavy Hauler')
    await choose('Take Night Express')
    // Show the timber hinge and the top of the leaf together midway through its turn.
    await page.waitForTimeout(240)
    if (await snap('unfolding')) return
    await page.waitForTimeout(1220)
    await button('Visit Copper Quay').waitFor()
    if (await snap('expanded')) return
    await choose('Train orders')
    await tapOrClick(page.locator('.service-history summary'), touch)
    await page.locator('.service-history').evaluate(el => el.scrollIntoView({ block: 'center' }))
    if (await snap('engine-traits-130')) return
    await choose('Done')
    await choose('Visit Copper Quay')
    if (await snap('quay-open')) return
    await choose('Mute')
    await choose('Ring bell')
    await button('Ring bell').getByText('Bell rung').waitFor()
    if (await snap('quay-bell')) return
    await choose('Unmute')
    await choose('Show connection')
    if (await snap('quay-pins')) return
    await joinGap(page, touch)
    if (await snap('quay-return')) return
    await joinGap(page, touch, true)
    await choose('Visit Copper Quay')
    if (await snap('quay-connected')) return
    await choose('Close Copper Quay plaque')
    await choose('Equipment catalogue')
    if (await snap('catalogue')) return
    if (width === 640) await choose('Hires')
    else await tapOrClick(page.locator('.hire-stock button').first(), touch)
    if (await snap('hires')) return
    if (width === 640) await choose('Stock')
    else {
      await choose('Close panel')
      await choose('Undo')
      await choose('Equipment catalogue')
    }
    await choose('Rebuild Chestnut · $2,100')
    if (width === 640) await choose('Routes')
    if (await snap('routing')) return
    await choose('Close panel')
    await choose('Visit Copper Quay')
    await choose('Serve Copper Quay')
    await choose('Watch wharf')
    await page.waitForTimeout(550)
    await dispatch(446)
    if (await snap('quay')) return
    await hold(880)
    await choose('Plan day 5')
    await choose('Take Living History')
    if (await snap('replacement')) return
    await choose('Back to offers')
    await choose('Rank up Station Master to II')
    await choose('Rank up Heavy Hauler to II')
    await dispatch()
    if (await snap('carried')) return
    await choose('Plan day 6')
    if (await snap('masterwork')) return
    await choose('Rank up Station Master to III')
    await choose('Rank up Scenic Route to II')
    if (width === 640) await choose('Camera tools')
    await choose('Fit table')
    if (width === 640) await choose('Camera tools')
    if (await snap('ranked')) return
    await dispatch(632)
    if (await snap('gold-strike')) return
    await hold(880)
    await choose('Accept day')
    if (await snap('gazette-130')) return
    await choose('Open the western terrace')
    if (await snap('golden-event-130')) return
    await choose('Choose Willowmere regatta')
    await choose('Take Master Joiner')
    await choose('Rank up Master Joiner to II')
    await button('Works').waitFor()
    const board = controls(page)
    await board.press('KeyH')
    await page.waitForTimeout(1250)
    if (await snap('terrace-130')) return
    await findPlace(page, 'Grand Pavilion', touch)
    if (await snap('pavilion-130')) return
    await choose('Mute')
    await choose('Ring bell')
    if (await snap('pavilion-bell-130')) return
    await choose('Unmute')
    await choose('Show connection')
    if (await snap('pavilion-pins-130')) return
    await board.join(touch)
    if (await snap('pavilion-return-130')) return
    await board.join(touch)
    await choose('Serve Pavilion')
    await choose('Works')
    if (await snap('works-130')) return
    await choose('Place joinery')
    if (await snap('joinery-plot-130')) return
    await choose('Confirm joinery')
    await choose('Equipment catalogue')
    if (await snap('express-shop-130')) return
    await choose('Close panel')
    await commissionExpress(page, touch)
    await board.press('KeyH')
    if (await snap('five-slots-130')) return
    await choose('Train orders')
    await choose('The Sovereign')
    if (await snap('express-orders-130')) return
    await choose('Done')
    await findPlace(page, 'Grand Pavilion', touch)
    await choose('Watch platform')
    await page.waitForTimeout(600)
    await dispatch(718)
    if (await snap('express-130')) return
    await board.until(732)
    if (await snap('boarding-130')) return
    await board.until(741)
    await choose('Orders at Grand Pavilion')
    if (await snap('manifest-130')) return
    await choose('Back to table')
    await board.sunset(touch)
    if (await snap('fares-130')) return
    await choose('Plan day 8')
    await goldenPicks(page, 8, touch)
    await board.press('KeyH')
    await findPlace(page, 'Timber Joinery', touch)
    await dispatch(569)
    if (await snap('joinery-130')) return
    await choose('Close Timber Joinery plaque')
    await choose('1×')
    await board.until(632)
    if (await snap('millwork-130')) return
    await board.sunset(touch)
    if (await snap('crates-130')) return
    await choose('Plan day 9')
    await goldenPicks(page, 9, touch)
    await board.press('KeyH')
    await findPlace(page, 'Copper Quay', touch)
    await choose('Watch wharf')
    await page.waitForTimeout(600)
    await dispatch(277)
    // Wait for the fifth enamel's 360 ms stagger before photographing it.
    await page.waitForFunction(() => {
      const fifth = document.querySelector('.strip .well:last-child .fired')
      return fifth && Number(getComputedStyle(fifth).opacity) > .95
    })
    if (await snap('fifth-strike-130')) return
    await board.sunset(touch)
    if (await snap('golden-receipt-130')) return
    await choose('Accept day')
    await page.getByRole('dialog', { name: 'Victory' }).waitFor()
    if (await snap('victory')) return
    await choose('Hobby Room')
    if (await snap('ledger-130')) return
    await choose('Badge album')
    await choose('Master Joiner · Gold')
    if (await snap('hobby-room-130')) return
    await choose('Cabinet')
    if (await snap('cabinet-130')) return
    await choose('Backups')
    if (await snap('save-export-130')) return
    await choose('New company')
    await choose('Blackstone & Co.')
    await choose('Tycoon')
    if (await snap('company-select-130')) return
    await choose('Continue saved run')
    await choose('Restart')
    if (await snap('restart')) return
    await choose('Choose Canal timber tender')
    await prepare()
    await dispatch()
    await choose('Plan day 2')
    await choose('Skip draft · +$120')
    await dispatch()
    await choose('Plan day 3')
    await choose('Take Improved Boiler')
    await dispatch()
    await choose('Accept day')
    if (await snap('rescue')) return
    await tapOrClick(page.getByRole('button', { name: /Mortgage the railway/ }), touch)
    await dispatch()
    await choose('Accept day')
    await page.getByRole('dialog', { name: 'Defeat' }).waitFor()
    await snap('defeat')
  }
  const shots = screen === 'phone' ? story.flatMap(shot => shot === 'scenic' ? [shot, 'scenic-close'] : shot) : story
  return shots.map(shot => ({ name: screen + '-' + shot, width, height, dpr: touch ? 2 : 1, touch, run }))
}

function drawingViews(screen: 'desktop' | 'ipad' | 'phone'): ViewSpec[] {
  const touch = screen !== 'desktop'
  const [width, height] = screen === 'phone' ? [640, 360] as const :
    screen === 'ipad' ? [1210, 748] as const : [1366, 768] as const
  const name = (shot: string) => screen + '-' + shot + '-130'
  const run: ViewSpec['run'] = async (page, base, save) => {
    page.setDefaultTimeout(12000)
    await page.goto(base)
    await waitReady(page)
    await enlarge(page, touch)
    if (await save(name('routing'))) return
    const board = controls(page)
    const tap = (label: string) => board.choose(label, touch)
    const select = touch ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse)
    await board.press('Equal')
    await select(...await board.point(0))
    await select(...(await projection(page))({ x: 1200, y: -5200 }))
    await tap('Confirm track')
    const end = page.locator('.end-pin.extend')
    await end.waitFor()
    if (await save(name('extend'))) return
    await select(...await centre(end))
    await board.button('Cancel start').waitFor()
    if (await save(name('continue'))) return
    await tap('Cancel start')
    await tap('Undo')
    await board.press('KeyH')
    const [a, b] = await lakeEnds(page)
    if (touch) {
      await page.touchscreen.tap(...a)
      await page.touchscreen.tap(...b)
    } else await board.drag(a, b)
    if (await save(name('auto-route'))) return
    await tap('Auto-route')
    if (await save(name('manual'))) return
    await tap('Auto-route')
    await tap('Cancel edit')
    await board.press('KeyH')
    await openEasternLeaf(page, { bridge: true, touch })
    await tap('Connect quay')
    await board.join(touch)
    await eastReturn(page, touch, 'bridge')
    if (await save(name('bridge-end'))) return
    await tap('Cancel edit')
    await eastReturn(page, touch)
    if (await save(name('occupied-track'))) return
    await select(width / 2, height * .55)
    await board.button('Lay track').waitFor()
    if (await save(name('cleared'))) return
    await board.join(touch)
    await tap('Serve quay')
    await board.button('Confirm route').waitFor()
    await save(name('occupied-route'))
  }
  return ['routing', 'extend', 'continue', 'auto-route', 'manual', 'bridge-end', 'occupied-track', 'cleared', 'occupied-route'].map(shot => ({
    name: name(shot), width, height, dpr: touch ? 2 : 1, touch, run,
  }))
}

const ALL_VIEWS: ViewSpec[] = [
  ...drawingViews('desktop'), ...drawingViews('ipad'), ...drawingViews('phone'),
  {
    name: 'ipad-kestrel-wharf', width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await tapOrClick(page.getByRole('button', { name: 'Choose Pioneer fair' }), true)
      await pairedHarbor(page)
      await page.waitForTimeout(550)
    },
  },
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
      await findPlace(page, 'Alderbrook Station', true)
    },
  },
  {
    name: 'station-pine',
    width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base)
      await waitReady(page)
      await findPlace(page, 'Pine Ridge Station', true)
    },
  },
  {
    name: 'tunnel-reveal',
    // Retain the independent camera fixture after adding the live freight views.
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
  {
    name: 'pine-passing', width: 1050, height: 635, dpr: 1, touch: false,
    async run(page, base) {
      await page.goto(base + 'tests/visual/fixture.html?scene')
      await page.waitForFunction(() => !!window.tableScene)
      await page.evaluate(() => window.tableScene.freight(385, 0))
    },
  },
  ...([['alder-flag', 55], ['pine-flag', 424]] as const).map(([name, tick]): ViewSpec => ({
    name, width: 1210, height: 748, dpr: 2, touch: true,
    async run(page, base) {
      await page.goto(base + 'tests/visual/fixture.html?scene')
      await page.waitForFunction(() => !!window.tableScene)
      await page.evaluate(tick => window.tableScene.freight(tick, tick === 55 ? -1.57 : -1.4, 'chestnut', false, false), tick)
    },
  })),
  freightView('desktop', 'mill-open'), freightView('ipad', 'mill-open'), freightView('phone', 'mill-open'),
  freightView('desktop', 'plots'), freightView('desktop', 'built'),
  freightView('desktop', 'orders'), freightView('desktop', 'loading'),
  freightView('desktop', 'unloading'), freightView('desktop', 'lumber'),
  freightView('desktop', 'supply'), freightView('desktop', 'hollow'),
  freightView('desktop', 'traffic'), freightView('desktop', 'map'),
  freightView('desktop', 'kestrel'), freightView('desktop', 'receipt'),
  freightView('ipad', 'built'), freightView('ipad', 'receipt'),
  freightView('phone', 'plots'), freightView('phone', 'orders'),
  freightView('phone', 'traffic'), freightView('phone', 'receipt'),
  freightView('phone', 'morning'),
  ...companyViews('desktop'), ...companyViews('ipad'), ...companyViews('phone'),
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
const args = values.browser === 'chromium'
  ? platform() === 'win32'
    ? ['--enable-gpu', '--use-angle=d3d11']
    : platform() === 'darwin'
      ? ['--use-gl=angle', '--use-angle=metal']
      : []
  : []
// On macOS, recycle browser instances between session batches so WebKit.GPU /
// Chromium Metal processes exit and return IOSurface allocations to WindowServer.
const batchSize = platform() === 'darwin' ? 16 : Infinity

try {
  const audits: ViewAudit[] = []
  const captured: { name: string; audit: ViewAudit }[] = []

  // Isolate each table in its own browser context. Preserve sheet order
  // regardless of how long a given dispatch or screenshot takes.
  const sessions = [...new Set(specs.map(spec => spec.run))]
  async function capture(browser: Browser, run: ViewSpec['run']) {
    const queue = new Set(specs.filter(spec => spec.run === run).map(spec => spec.name))
    const index = specs.findIndex(spec => spec.run === run)
    const spec = specs[index]!
    const context = await browser.newContext({
      viewport: { width: spec.width, height: spec.height },
      deviceScaleFactor: spec.dpr,
      hasTouch: spec.touch,
    })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })

    async function save(name: string) {
      if (!queue.delete(name)) return false
      const position = specs.findIndex(item => item.name === name)
      await page.waitForTimeout(220)
      await photograph(page, position, errors.splice(0))
      return !queue.size
    }
    try {
      await run(page, baseUrl, save)
      if (queue.size === 1 && queue.has(spec.name)) await save(spec.name)
      if (queue.size) throw new Error('Missing screenshots ' + [...queue].join(', '))
      if (errors.length) throw new Error(errors.join(' · '))
    } catch (error) {
      console.error('Capture failed before ' + [...queue][0], errors)
      await page.screenshot({ path: join(outDir, spec.name + '-failed.png') })
      throw error
    } finally { await context.close() }
  }

  async function photograph(page: Page, index: number, errors: string[]) {
    const spec = specs[index]!
    const plates = await page.evaluate(auditNameplates, stopNames)
    errors.push(...plates.errors, ...await page.evaluate(auditDrawing))

    const dom = await page.evaluate(() => {
      const vw = window.innerWidth, vh = window.innerHeight
      const clipped: { label: string; rect: number[] }[] = []
      const tinyTouchTargets: { label: string; w: number; h: number }[] = []
      const covered: string[] = []
      const modal = document.querySelector('dialog[open]')
      for (const el of (modal ?? document).querySelectorAll('button, input, select, summary')) {
        const style = getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40)
        // Skip projected world pins/markers when checking viewport clip (they intentionally project near edges)
        const isWorldMarker = el.classList.contains('end-pin') || el.classList.contains('switch') ||
          el.classList.contains('train-marker')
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
        if (!isWorldMarker && !inScrollY && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
          covered.push(label)
        }
        if (r.width < 44 || r.height < 44) {
          tinyTouchTargets.push({ label, w: Math.round(r.width), h: Math.round(r.height) })
        }
      }
      const status = (document.querySelector('[role="status"]')?.textContent ?? '').trim()
      return { clipped, covered, tinyTouchTargets, status }
    })

    const file = join(outDir, `${spec.name}.png`)
    await page.screenshot({ path: file })
    const audit: ViewAudit = {
      view: spec.name,
      file,
      viewport: { width: spec.width, height: spec.height, dpr: spec.dpr, touch: spec.touch },
      status: dom.status,
      nameplates: plates.visible,
      errors,
      clipped: dom.clipped,
      covered: dom.covered,
      tinyTouchTargets: dom.tinyTouchTargets,
    }
    audits[index] = audit
    captured[index] = { name: spec.name, audit }
  }

  const chunk = Number.isFinite(batchSize) ? batchSize : Math.max(1, sessions.length)
  for (let start = 0; start < sessions.length; start += chunk) {
    const batch = sessions.slice(start, start + chunk)
    const browser = await engine.launch({ args })
    try {
      let next = 0
      await Promise.all(Array.from({ length: Math.min(jobs, batch.length) }, async () => {
        while (next < batch.length) await capture(browser, batch[next++]!)
      }))
    } finally {
      await browser.close()
    }
  }

  // Render a labeled contact sheet (+ optional baseline pixel diffs) in a fresh browser.
  const sheetBrowser = await engine.launch({ args })
  let sheetB64 = ''
  let diffs: Record<string, number> = {}
  try {
    const sheetPage = await sheetBrowser.newPage({ viewport: { width: 1280, height: 900 } })
    // Serve only the files in this capture over intercepted, same-origin
    // requests. A single JSON message of dozens of @2x PNGs can exhaust V8.
    const gallery = baseUrl + '__contact__/'
    const files = new Map<string, string>()
    await sheetPage.route(gallery + '**', async route => {
      const url = route.request().url()
      if (url === gallery) return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
      const path = files.get(url)
      if (!path) return route.abort()
      return route.fulfill({ path, contentType: 'image/png' })
    })
    await sheetPage.goto(gallery)
    const tiles = captured.map(({ name, audit }) => {
      const baseFile = join(baselineDir, `${name}.png`)
      const src = gallery + name + '.png'
      const baseSrc = existsSync(baseFile) ? gallery + 'base-' + name + '.png' : null
      files.set(src, audit.file)
      if (baseSrc) files.set(baseSrc, baseFile)
      return {
        name, src, baseSrc,
        meta: `${audit.viewport.width}×${audit.viewport.height}${audit.viewport.dpr > 1 ? ` @${audit.viewport.dpr}x` : ''}` +
          (audit.errors.length ? ` · ${audit.errors.length} ERR` : '') +
          (audit.clipped.length ? ` · ${audit.clipped.length} CLIP` : ''),
      }
    })

    const rendered = await sheetPage.evaluate(async items => {
      const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
        const img = new Image()
        img.onload = () => res(img)
        img.onerror = rej
        img.src = src
      })
      // Keep the complete table of views small enough to inspect as one
      // image. Targeted reviews and each individual capture stay detailed.
      const compact = items.length > 12
      const cols = compact ? 4 : Math.min(2, items.length)
      const rows = Math.ceil(items.length / cols)
      const tileW = compact ? 396 : 680, tileH = compact ? 232 : 420, headerH = 34, pad = 12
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
    sheetB64 = rendered.sheetB64
    diffs = rendered.diffs
  } finally {
    await sheetBrowser.close()
  }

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
    if (a.errors.length || a.clipped.length || a.covered.length || a.tinyTouchTargets.length) process.exitCode = 1
    const flags = [
      a.errors.length ? `ERR:${a.errors.length}` : '',
      a.clipped.length ? `CLIP:${a.clipped.length}` : '',
      a.covered.length ? `COVER:${a.covered.length}` : '',
      a.tinyTouchTargets.length ? `TINY:${a.tinyTouchTargets.length}` : '',
      a.pixelDiffPct !== undefined ? `Δ${a.pixelDiffPct}%` : '',
    ].filter(Boolean).join(' ') || 'ok'
    console.log(`  ${a.view.padEnd(20)} ${flags}`)
    for (const error of a.errors) console.error('    ' + error)
  }
  console.log(`snap (${values.browser}): ${audits.length} views in ${report.durationSec}s -> ${sheetPath}`)
} finally {
  await server.close()
}
