import { type TableScene, type Shot } from './table.ts'
import { type fleet } from './fleet.ts'
import { buildId, contentHash } from '../../src/content/table.ts'
import { replay } from '../../src/sim/replay.ts'

type Mode = Shot | '50 trains' | '100 trains' | '100 markers'
const modes: Mode[] = ['orbit', 'follow', 'grade', 'overview', 'snap', 'no effects', 'no scenery',
  '50 trains', '100 trains', '100 markers']
type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
const rounded = (n: number) => Math.round(n * 1000) / 1000

function summary(samples: number[]) {
  const sorted = samples.slice().sort((a, b) => a - b)
  const percentile = (p: number) => rounded(sorted[Math.ceil(sorted.length * p) - 1]!)
  return { n: samples.length, mean: rounded(samples.reduce((sum, v) => sum + v, 0) / samples.length),
    p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), max: percentile(1) }
}

// No synchronous readback. A disjoint invalidates the entire outstanding set.
function gpuTimer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  const pending: WebGLQuery[] = [], durations: number[] = []
  let disjoint = 0
  function poll() {
    if (!ext || !pending.length) return
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const query of pending.splice(0)) gl.deleteQuery(query)
      disjoint++
      return
    }
    while (pending.length && gl.getQueryParameter(pending[0]!, gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift()!
      durations.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(q)
    }
  }
  function start() {
    poll()
    if (!ext || pending.length > 12) return false
    const q = gl.createQuery()
    if (!q) return false
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
    pending.push(q)
    return true
  }
  async function finish() {
    for (let i = 0; pending.length && i < 10; i++) {
      await nextFrame()
      poll()
    }
    const dropped = pending.length
    for (const query of pending) gl.deleteQuery(query)
    return { available: !!ext, disjoint, dropped, ms: durations.length ? summary(durations) : null }
  }
  return { start, end: () => gl.endQuery(ext!.TIME_ELAPSED_EXT), finish }
}

export function measure(table: TableScene, traffic: ReturnType<typeof fleet> | undefined, firstFrame: number) {
  const world = table.world, renderer = world.renderer
  const gl = renderer.getContext() as WebGL2RenderingContext
  const image = world.locomotivePage.image as HTMLImageElement
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const info = {
    buildId, contentHash, seed: 1830, replay: replay(1830).hashes.at(-1),
    userAgent: navigator.userAgent, gpu: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    viewport: [innerWidth, innerHeight], resolution: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    pixelRatio: devicePixelRatio, firstFrameSubmitMs: rounded(firstFrame),
    engineBytes: image.width * image.height * 4,
    tableBytes: world.metrics.bytes, timer: 'requestAnimationFrame timestamps, CPU via performance.now',
  }

  async function run(mode: Mode, frames: number) {
    const isFleet = mode === '50 trains' || mode === '100 trains' || mode === '100 markers'
    const total = mode === '50 trains' ? 50 : 100
    const render = (t: number) => isFleet
      ? traffic!.render(total, mode === '100 markers', t)
      : table.render(mode, t)
    const gpu = gpuTimer(gl)
    traffic?.reset()
    if (!isFleet) traffic?.hide()
    const initStart = performance.now()
    render(0)
    const setup = rounded(performance.now() - initStart)
    const intervals: number[] = [], cpu: number[] = [], tickCosts: number[] = []
    let peakLayers = 0, maxDraws = 0, maxVehicles = 0, minCentres = Infinity, maxBytes = 0, maxSubmitted = 0
    let markerFrames = 0
    // Initial mesh creation and mode changes are measured outside continuous frames.
    const transition = await nextFrame()
    let last = await nextFrame()
    const transitionInterval = rounded(last - transition)
    for (let i = 0; i < frames; ++i) {
      const timing = i % 4 === 0 && gpu.start()
      const start = performance.now()
      if (isFleet && i % 3 === 0) {
        traffic!.advance(total, 1)
        tickCosts.push(performance.now() - start)
      }
      const scene = render((i + 1) / frames)
      cpu.push(performance.now() - start)
      if (timing) gpu.end()
      peakLayers = Math.max(peakLayers, scene.layers)
      maxDraws = Math.max(maxDraws, scene.draws)
      maxBytes = Math.max(maxBytes, scene.bytes)
      maxVehicles = Math.max(maxVehicles, scene.vehicles)
      markerFrames += Number(scene.marker)
      if ('trainCentres' in scene) {
        minCentres = Math.min(minCentres, scene.trainCentres)
        maxSubmitted = Math.max(maxSubmitted, scene.submitted)
      }
      const time = await nextFrame()
      intervals.push(time - last)
      last = time
    }
    const frame = summary(intervals)
    const missed = intervals.reduce((n, v) => n + Math.max(0, Math.round(v / (1000 / 60)) - 1), 0)
    return {
      mode, setup, transitionInterval, fps: rounded(1000 / frame.mean), frame, cpu: summary(cpu), gpu: await gpu.finish(),
      ticks: tickCosts.length ? summary(tickCosts) : null, missed, over50: intervals.filter(t => t > 50).length,
      peakLayers, maxDraws, maxBytes, maxVehicles, markerFrames,
      minTrainCentres: isFleet ? minCentres : undefined, maxSubmitted: isFleet ? maxSubmitted : undefined,
      resources: { ...renderer.info.memory }, samples: intervals.map(rounded),
    }
  }

  function edits(n: number) {
    traffic?.hide()
    table.render('orbit', 0)
    const before = { ...renderer.info.memory }
    const data = Array.from({ length: n }, (_, i) => table.edit(i % 2 ? -300 : 500))
    return {
      before, after: { ...renderer.info.memory }, cpu: summary(data.map(d => d.ms)),
      maxDirty: Math.max(...data.map(d => d.dirty)), maxDirtyUndo: Math.max(...data.map(d => d.undoDirty)),
    }
  }

  return { info, run, modes: traffic ? modes : ['orbit'] as Mode[], edits }
}
