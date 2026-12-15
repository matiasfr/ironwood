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
      // Distinguish the three Milestone C chime buffers by their exact baked durations (0.32s, 0.36s, 0.48s).
      const ms = this.buffer ? Math.round(this.buffer.duration * 1000) : 0
      if (ms === 320 || ms === 360 || ms === 480) probe.strikes.push([ms, when ?? this.context.currentTime, this.playbackRate.value])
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
  expect(chord.map(([ms, , rate]) => [ms, rate])).toEqual([[320, 1], [360, 1], [480, 1], [320, 2]])
  chord.forEach((note, i) => expect(note[1] - chord[0]![1]).toBeCloseTo(i * .09, 1))
})

test('PWA manifest and iPad home-screen icons are served cleanly', async ({ page }) => {
  await page.goto('/')
  for (const path of ['./manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png']) {
    const res = await page.request.get(path)
    expect(res.status(), path).toBe(200)
  }
})
