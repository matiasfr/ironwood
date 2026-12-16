import { goldenMorning } from '../golden.ts'
import { importMorning } from './golden.ts'
import { expect, test, controls } from './table.ts'

declare global {
  interface Window {
    outputPeak: number
    sounds: { name: string; state: string; volume: number; time: number }[]
  }
}

test('local PCM cues play, respect all three channels, and mute without Web Audio', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    window.sounds = []
    const play = HTMLMediaElement.prototype.play
    const seen = new WeakSet<HTMLMediaElement>()
    HTMLMediaElement.prototype.play = function () {
      const name = this.src.split('/').at(-1)!.split('-')[0]!.split('.')[0]!
      const log = (state: string) => window.sounds.push({ name, state, volume: this.volume, time: this.currentTime })
      log('request')
      if (!seen.has(this)) {
        seen.add(this)
        for (const state of ['playing', 'ended', 'error']) {
          this.addEventListener(state, () => log(state))
        }
      }
      return play.call(this).catch((error: Error) => {
        log(error.name + ' ' + error.message)
        throw error
      })
    }
  })
  await page.goto('/')
  await controls(page).choose('Choose Pioneer fair')
  const { build, button, tomorrow } = controls(page)
  // Windows WebKit can deliver ended without playing for a short PCM
  // sample. Check the actual playhead and require the full lever cue.
  const heard = () => page.evaluate(() => window.sounds
    .filter(s => s.state === 'playing' || (s.state === 'ended' && s.time > .1)).map(s => s.name))
  const finished = (name: string, time: number) => page.evaluate(({ name, time }) =>
    window.sounds.filter(s => s.name === name && s.state === 'ended' && s.time >= time).map(s => s.volume),
  { name, time })
  await build()
  await expect.poll(() => finished('track', .2)).toContain(.72)
  await button('Dispatch').click()
  await expect.poll(heard).toEqual(expect.arrayContaining(['lever', 'whistle', 'release', 'timber', 'chuff', 'wheels']))
  await expect.poll(() => finished('lever', .5)).toEqual([.72])
  await tomorrow()
  await button('Settings').click()
  for (const name of ['Wheels and steam', 'Whistles and bells']) {
    await page.getByRole('slider', { name }).press('Home')
  }
  await button('Close panel').click()
  await page.evaluate(() => { window.sounds.length = 0 })
  await button('Dispatch').click()
  await expect.poll(() => finished('lever', .5)).toEqual([.72])
  const requested = () => page.evaluate(() => window.sounds.filter(s => s.state === 'request').map(s => s.name))
  expect(await requested()).toEqual(['lever'])
  await button('Mute').click()
  await tomorrow()
  await button('Dispatch').click()
  await page.waitForTimeout(650)
  expect(await requested()).toEqual(['lever'])
  expect(await page.evaluate(() => window.sounds.filter(s => s.state === 'error'))).toEqual([])
})

test('lever bus reaches the output with train and whistle turned down, then mutes', async ({ page }) => {
  test.skip(!await page.evaluate(() => typeof AudioContext === 'function'),
    'This browser build has no AudioContext. Measured Web Audio output requires a supported engine.')
  await page.addInitScript(() => {
    window.outputPeak = 0
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, node: AudioNode, args) {
        if (args[0] === node.context.destination) {
          const monitor = node.context.createAnalyser()
          Reflect.apply(connect, node, [monitor])
          const samples = new Float32Array(monitor.fftSize)
          const read = () => {
            monitor.getFloatTimeDomainData(samples)
            for (const value of samples) window.outputPeak = Math.max(window.outputPeak, Math.abs(value))
            requestAnimationFrame(read)
          }
          read()
        }
        return Reflect.apply(connect, node, args)
      },
    })
  })
  await page.goto('/')
  await controls(page).choose('Choose Pioneer fair')
  const { build, button, tomorrow } = controls(page)
  await build()
  await button('Settings').click()
  for (const name of ['Wheels and steam', 'Whistles and bells']) {
    const slider = page.getByRole('slider', { name })
    await slider.press('Home')
    await expect(slider).toHaveValue('0')
  }
  await button('Close panel').click()
  await page.waitForTimeout(350) // allow the track click to decay
  const reset = () => page.evaluate(() => { window.outputPeak = 0 })
  const peak = () => page.evaluate(() => window.outputPeak)
  await reset()
  await button('Dispatch').click()
  await expect.poll(peak, { timeout: 2500 }).toBeGreaterThan(.02)
  await button('Mute').click()
  await tomorrow()
  await page.waitForTimeout(350)
  await reset()
  await button('Dispatch').click()
  await page.waitForTimeout(380)
  expect(await peak()).toBeLessThan(.001)
  await button('Unmute').click()
})

test('no audio output is reported and does not block a trip', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    HTMLMediaElement.prototype.canPlayType = () => ''
  })
  await page.goto('/')
  await controls(page).choose('Choose Pioneer fair')
  const { button, build } = controls(page)
  await expect(button('Sound unavailable')).toBeDisabled()
  await button('Settings').click()
  await expect(page.getByText(/no audio output/)).toBeVisible()
  await button('Close panel').click()
  await build()
  await button('Dispatch').click()
  await expect(button('Pause')).toBeVisible()
})

declare global {
  interface Window {
    soundProbe: {
      forced: string; resumes: string[]; strikes: [number, number, number][]
    }
  }
}

test('Safari interruption and suspension resume on input, then the enamel bells strike in slot order', async ({ page }) => {
  test.skip(!await page.evaluate(() => typeof AudioContext === 'function'), 'No Web Audio in this browser build')
  await page.addInitScript(() => {
    // Only the reported state is forced. Resume, decoded WAV buffers, routing and
    // scheduling still use the browser's real Web Audio graph.
    const probe = window.soundProbe = {
      forced: 'interrupted', resumes: [] as string[], strikes: [] as [number, number, number][],
    }
    const resume = AudioContext.prototype.resume
    Object.defineProperty(AudioContext.prototype, 'state', {
      configurable: true, get() { return probe.forced },
    })
    AudioContext.prototype.resume = function () {
      probe.resumes.push(probe.forced)
      probe.forced = 'running'
      return resume.call(this)
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when?: number, offset?: number, duration?: number) {
      // Distinguish the four native chime buffers by their exact baked durations.
      const ms = this.buffer ? Math.round(this.buffer.duration * 1000) : 0
      if (ms === 320 || ms === 360 || ms === 480 || ms === 560) probe.strikes.push([ms, when ?? this.context.currentTime, this.playbackRate.value])
      return start.call(this, when, offset, duration)
    }
    const set = AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime = function (value, time) {
      if (value === 659 || value === 831 || value === 1319) probe.strikes.push([value, time, 1])
      return set.call(this, value, time)
    }
  })
  await page.goto('/')
  const { build, choose, hold, press, drag, point } = controls(page)
  await choose('Choose Pioneer fair')
  await page.evaluate(() => { window.soundProbe.forced = 'suspended' })
  await press('KeyH')
  await expect.poll(() => page.evaluate(() => window.soundProbe.resumes)).toEqual(['interrupted', 'suspended'])
  await build()
  for (const day of [2, 3]) {
    await hold(880)
    await choose('Dispatch')
    await choose('4×')
    await choose('Plan day ' + day)
    await choose(day === 2 ? 'Take Scenic Route' : 'Take Station Master')
    if (day === 2) {
      await choose('Scenic curve')
      await choose('Confirm track')
      await choose('Train orders')
      await choose('Buy wagon $175')
      await choose('Done')
    }
  }
  await page.evaluate(() => { window.soundProbe.strikes.length = 0 })
  await hold(398)
  await choose('Dispatch')
  await choose('4×')
  await expect(page.locator('.strip .fired')).toHaveText(['×9', '×9'])
  const notes = await page.evaluate(() => window.soundProbe.strikes.slice(0, 3))
  expect(notes.map(n => n[0])).toEqual([320, 360, 480])
  expect(notes[1]![1] - notes[0]![1]).toBeCloseTo(.09, 1)
  expect(notes[2]![1] - notes[0]![1]).toBeCloseTo(.27, 1)

  // Brook Meadow is far enough for Long Haul. This single full log
  // delivery strikes Scenic, Master, Hauler and Long Haul in strip order.
  await hold(880)
  await choose('Accept day')
  await choose('Open the eastern leaf')
  await choose('Choose Great station roof')
  await choose('Take Heavy Hauler')
  await choose('Take Long Haul')
  await choose('Connect quay')
  for (let end = 0; end < 2; ++end) {
    await drag(await point(end), await point(1 - end))
    await choose('Confirm track')
  }
  await choose('Serve quay')
  await page.evaluate(() => { window.soundProbe.strikes.length = 0 })
  await hold(233)
  await choose('Dispatch')
  await choose('4×')
  await expect(page.locator('.strip .fired')).toHaveText(['×9', '×9', '×2', '×3'])
  const chord = await page.evaluate(() => window.soundProbe.strikes)
  expect(chord.map(([ms, , rate]) => [ms, rate])).toEqual([[320, 1], [360, 1], [480, 1], [560, 1]])
  chord.forEach((note, i) => expect(note[1] - chord[0]![1]).toBeCloseTo(i * .09, 1))
})

test('PWA manifest and iPad home-screen icons are served cleanly', async ({ page }) => {
  await page.goto('/')
  for (const path of ['./manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png']) {
    const res = await page.request.get(path)
    expect(res.status(), path).toBe(200)
  }
})

type Heard = { ms: number; gain: number; when: number; rate: number; bus: number; url?: string }
declare global {
  interface Window { goldenCues: Heard[]; goldenPeak: number }
}

// Verify real sample playback, the per-asset trim and the user's bus level.
// The WAV durations uniquely identify these eight native recordings. Do not
// report a successful fetch or a synthesized substitute as a decoded cue.
for (const pcm of [false, true]) test('all eight D recordings and a five-slot chord play through ' +
    (pcm ? 'HTML PCM' : 'Web Audio'), async ({ page }) => {
  await page.addInitScript(forcePCM => {
    window.goldenCues = []
    window.goldenPeak = 0
    if (forcePCM) {
      Object.defineProperty(window, 'AudioContext', { value: undefined })
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        const when = performance.now() / 1000, rate = this.playbackRate, gain = this.volume
        return play.call(this).then(() => {
          window.goldenCues.push({ ms: Math.round(this.duration * 1000), url: this.src, when, rate, gain, bus: 1 })
        })
      }
      return
    }
    const targets = new WeakMap<AudioNode, GainNode>()
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, node: AudioNode, args) {
        if (args[0] instanceof GainNode) targets.set(node, args[0])
        if (args[0] === node.context.destination) {
          const monitor = node.context.createAnalyser()
          monitor.fftSize = 4096
          Reflect.apply(connect, node, [monitor])
          const samples = new Float32Array(monitor.fftSize)
          const read = () => {
            monitor.getFloatTimeDomainData(samples)
            for (const value of samples) window.goldenPeak = Math.max(window.goldenPeak, Math.abs(value))
            requestAnimationFrame(read)
          }
          read()
        }
        return Reflect.apply(connect, node, args)
      },
    })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when?: number, offset?: number, duration?: number) {
      const amp = targets.get(this), bus = amp && targets.get(amp)
      if (this.buffer && amp && bus) window.goldenCues.push({
        ms: Math.round(this.buffer.duration * 1000), gain: amp.gain.value, bus: bus.gain.value,
        when: when ?? this.context.currentTime, rate: this.playbackRate.value,
      })
      return start.call(this, when, offset, duration)
    }
  }, pcm)
  const { choose, hold, until, sunset } = controls(page)
  const heard = () => page.evaluate(() => window.goldenCues)
  const verify = async (name: string, ms: number, gain: number, bus: number, rate = 1) => {
    await expect.poll(async () => (await heard()).some(c => c.ms === ms && Math.abs(c.rate - rate) < .0001), { message: name }).toBe(true)
    const cue = (await heard()).find(c => c.ms === ms && Math.abs(c.rate - rate) < .0001)!
    expect(cue.gain, name).toBeCloseTo(gain * (pcm ? bus : 1), 5)
    expect(cue.bus, name).toBeCloseTo(pcm ? 1 : bus, 5)
    if (pcm) expect(cue.url).toContain(name)
  }
  await page.goto('/')
  await choose('New company')
  await verify('hobby-open', 460, .16, .72)
  await choose('Entrepreneur')
  await choose('Start company')
  await verify('company-seal', 800, .42, .38)
  await choose('Choose Pioneer fair')
  await choose('Hobby Room')
  await choose('Backups')
  await Promise.all([page.waitForEvent('download'), choose('Export JSON')])
  await verify('save-stamp', 200, .30, .72)
  await choose('Continue saved run')
  await importMorning(page, goldenMorning('dispatch', 8))
  await hold(81, 8)
  await choose('Dispatch')
  await choose('4×')
  await until(81)
  await verify('whistle-era3', 1300, .22, .38)
  await verify('passenger-bell', 660, .36, .38)
  await until(554)
  await verify('joinery-craft', 440, .28, .45)
  await sunset()
  await verify('trait-earned', 840, .18, .38)
  await choose('Plan day 9')
  await choose('Rank up Master Joiner to III')
  await choose('Take Freight Contract')
  await choose('Replace Night Express')
  await hold(300)
  await choose('Dispatch')
  await choose('4×')
  await until(300)
  // Let the previous three-slot fare decay before the first crate. At
  // tick 318 a single freight sale strikes all five pins in one update.
  await page.waitForTimeout(950)
  await page.evaluate(() => { window.goldenCues = []; window.goldenPeak = 0 })
  await until(318)
  await expect(page.locator('.strip .fired')).toHaveCount(5)
  await verify('badge-chime-4', 560, .24 * .68, .38)
  await verify('badge-chime-4', 560, .24 * .51, .38, 2 ** (2 / 12))
  const chord = (await heard()).filter(c => [320, 360, 480, 560].includes(c.ms)).sort((a, b) => a.when - b.when)
  expect(chord.map(c => c.ms)).toEqual([320, 360, 480, 560, 560])
  chord.forEach((strike, i) => {
    expect(strike.when - chord[0]!.when).toBeCloseTo(i * .09, 1)
    expect(strike.rate).toBeCloseTo(i < 4 ? 1 : 2 ** (2 / 12), 5)
  })
  if (!pcm) {
    await expect.poll(() => page.evaluate(() => window.goldenPeak)).toBeGreaterThan(.001)
    expect(await page.evaluate(() => window.goldenPeak)).toBeLessThan(1)
  }
})
