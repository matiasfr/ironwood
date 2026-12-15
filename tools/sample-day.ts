import type { Page } from '@playwright/test'

export function sample(page: Page) {
  return page.evaluate(async () => {
    const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
    const started = performance.now(), times: number[] = [], states = new Set<string>()
    while (performance.now() - started < 80000) {
      const now = await frame()
      if (document.querySelector('.train-lines')) {
        times.push(now)
        for (const el of document.querySelectorAll('.train-line')) states.add(el.classList[1]!)
      }
      if (times.length > 1 && document.querySelector('.slip')) {
        const intervals = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b)
        const duration = now - times[0]!
        return {
          seconds: Number((duration / 1000).toFixed(3)), frames: times.length,
          fps: Number((1000 * times.length / duration).toFixed(1)),
          p95Ms: Number(intervals[Math.ceil(.95 * intervals.length) - 1]!.toFixed(2)),
          maxMs: Number(intervals.at(-1)!.toFixed(2)), over50: intervals.filter(i => i > 50).length,
          states: [...states],
        }
      }
    }
    throw new Error('No sunset receipt after 80 s')
  })
}
