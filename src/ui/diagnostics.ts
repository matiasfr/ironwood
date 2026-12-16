import { type Controls } from '../input/controls.ts'
import { delay } from '../sim/day.ts'
import { rulesVersion } from '../content/freight.ts'
import { slotCount } from '../content/company.ts'
import { eraValue } from '../sim/company.ts'
import { quantity } from '../sim/ledger.ts'
import { hashRun, replay } from '../sim/replay.ts'

// Read-only verification probe. Keep live controls and mutable state out
// of the test page's hands. The production build drops this export.
export function inspectTable({ session, view, saves }: Controls) {
  const { x, y, zoom, yaw, follow } = view
  return {
    camera: { x, y, zoom, yaw, follow },
    storage: { generation: saves.version.generation, pending: saves.pending, tick: saves.durableTick, error: saves.error,
      fallback: saves.fallback, awaitingDeparture: session.awaitingDeparture },
    simulation: {
      state: structuredClone(session.state), journal: session.snapshot(),
      resultHash: session.resultHash, lastHash: session.lastHash, runHash: session.run && hashRun(session.run),
    },
  }
}

export type FrameSummary = {
  samples: number
  fps: number
  p50Ms: number
  p95Ms: number
  maxMs: number
  over33Ms: number
  over50Ms: number
  cpuP50Ms: number
  cpuP95Ms: number
}

const CAP = 300

export class FrameProbe {
  private dt = new Float32Array(CAP)
  private cpu = new Float32Array(CAP)
  private head = 0
  private count = 0
  readonly errors: string[] = []

  record(frameMs: number, cpuMs: number) {
    if (frameMs <= 0 || frameMs >= 250) return
    this.dt[this.head] = frameMs
    this.cpu[this.head] = cpuMs
    this.head = (this.head + 1) % CAP
    if (this.count < CAP) this.count++
  }

  noteError(message: string) {
    if (this.errors.length >= 20) this.errors.shift()
    this.errors.push(message.slice(0, 240))
  }

  clear() {
    this.head = 0
    this.count = 0
  }

  summarize(): FrameSummary {
    const n = this.count
    if (!n) {
      return { samples: 0, fps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, over33Ms: 0, over50Ms: 0, cpuP50Ms: 0, cpuP95Ms: 0 }
    }
    const dts = Array.from(this.dt.subarray(0, n)).sort((a, b) => a - b)
    const cpus = Array.from(this.cpu.subarray(0, n)).sort((a, b) => a - b)
    let sum = 0, over33 = 0, over50 = 0
    for (let i = 0; i < n; i++) {
      const v = dts[i]!
      sum += v
      if (v > 33.4) over33++
      if (v > 50) over50++
    }
    const pct = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.floor((arr.length - 1) * p))]!
    const round = (v: number) => Math.round(v * 100) / 100
    return {
      samples: n,
      fps: round(1000 / (sum / n)),
      p50Ms: round(pct(dts, 0.5)),
      p95Ms: round(pct(dts, 0.95)),
      maxMs: round(dts[n - 1]!),
      over33Ms: over33,
      over50Ms: over50,
      cpuP50Ms: round(pct(cpus, 0.5)),
      cpuP95Ms: round(pct(cpus, 0.95)),
    }
  }
}

type GpuNavigator = Navigator & {
  gpu?: {
    requestAdapter?: () => Promise<{
      info?: { vendor?: string; architecture?: string; device?: string; description?: string }
      limits?: { maxTextureDimension2D?: number; maxBufferSize?: number }
      features?: Iterable<string>
    } | null>
  }
}

async function probeWebGPU() {
  const nav = navigator as GpuNavigator
  if (!nav.gpu?.requestAdapter) return { supported: false, secureContext: window.isSecureContext }
  try {
    const adapter = await nav.gpu.requestAdapter()
    if (!adapter) return { supported: true, adapter: false, secureContext: window.isSecureContext }
    return {
      supported: true,
      adapter: true,
      secureContext: window.isSecureContext,
      info: adapter.info ? {
        vendor: adapter.info.vendor ?? '',
        architecture: adapter.info.architecture ?? '',
        device: adapter.info.device ?? '',
        description: adapter.info.description ?? '',
      } : undefined,
      limits: adapter.limits ? {
        maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
        maxBufferSize: adapter.limits.maxBufferSize,
      } : undefined,
      featureCount: adapter.features ? Array.from(adapter.features).length : 0,
    }
  } catch (err) {
    return { supported: true, error: err instanceof Error ? err.message : String(err), secureContext: window.isSecureContext }
  }
}

export async function buildDiagnostics(game: Controls, spinResult?: FrameSummary) {
  const gl = game.world.renderer.getContext()
  const dbg = gl.getExtension('WEBGL_debug_renderer_info')
  const webgpu = await probeWebGPU()
  const check = replay(1830)
  const { session } = game, { company, era, state } = session
  return {
    app: 'ironwood',
    milestone: 'D2',
    build: check.buildId, contentHash: check.contentHash, rules: rulesVersion,
    storage: { generation: game.saves.version.generation, pending: game.saves.pending, tick: game.saves.durableTick,
      fallback: game.saves.fallback, failed: !!game.saves.error },
    timestamp: new Date().toISOString(),
    url: location.origin + location.pathname,
    device: {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
      devicePixelRatio: window.devicePixelRatio,
      viewport: [window.innerWidth, window.innerHeight],
      canvasCss: [game.canvas.clientWidth, game.canvas.clientHeight],
      canvasBacking: [game.canvas.width, game.canvas.height],
      uiScale: game.scale,
      reducedMotion: game.reduced,
    },
    graphics: {
      webgl2: {
        version: gl.getParameter(gl.VERSION),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      },
      webgpu,
      metrics: { ...game.world.metrics },
      overview: game.world.overview,
      follow: game.view.follow,
      zoom: Math.round(game.view.zoom * 1000) / 1000,
    },
    frameTiming: {
      recent: game.probe.summarize(),
      ...(spinResult ? { spin5s: spinResult } : {}),
    },
    audio: {
      available: game.sound.available,
      muted: game.sound.muted,
      levels: { ...game.sound.levels },
    },
    simulation: {
      phase: game.session.phase, seed: game.session.seed,
      planning: game.session.planning,
      workingDay: state.day,
      company: {
        ...session.charter, name: session.operator.name, grant: session.grant, unlimited: session.sandbox,
        rewinds: session.rewinds, rescues: session.rescues,
        era: era.name, year: era.year, day: company.day, event: company.event,
        growth: eraValue(state).toString(), target: era.target, stretch: company.stretch,
        rewindAvailable: session.watch, rescueAvailable: session.rescueAvailable, rescue: company.rescue,
        slots: slotCount(company.era), skipCash: company.skipCash,
        quayConnected: game.quayRoute >= 0, servingQuay: game.servingQuay,
        terrace: !!session.plan.terrace, pavilionConnected: game.pavilionRoute >= 0, servingPavilion: game.servingPavilion,
        badges: [...company.badges], offers: [...company.offers], hire: company.hire,
        rebuilt: company.rebuilt, expanded: !!session.plan.expanded, acceptedDays: session.records.length,
        route: session.choice, routeLengthMm: session.routes[session.choice]?.length,
      },
      tick: game.session.ticks,
      sawmill: state.mill, joinery: state.joinery,
      stock: { logsAtForest: quantity(game.session.state.forest), logsAtMill: quantity(game.session.state.logs),
        lumberAtMill: quantity(game.session.state.lumber), lumberInTown: game.session.state.town,
        ...(state.golden && { boardsAtJoinery: quantity(state.golden.intake), millwork: quantity(state.golden.millwork),
          crafted: state.golden.crafted, waiting: state.golden.waiting, arrivals: state.golden.arrived }),
        demand: state.demand, quayOrders: state.quayOrders, quayStock: state.quayStock },
      cash: game.session.state.cash, valuation: game.session.state.valuation,
      trains: game.session.trains.map(t => ({
        id: t.id, history: structuredClone(t.history), wagons: t.wagons, next: t.next, activity: t.activity, order: [...t.order],
        distanceMm: t.distance, reserved: t.block, wait: delay(t, game.session.state),
        cargo: t.cargo[0]?.stage, bundles: quantity(t.cargo),
      })),
      currentHash: game.session.run ? hashRun(game.session.run) : undefined,
      lastDayHash: game.session.lastHash,
      routes: game.session.routes.length,
      edges: game.session.plan.edges.length,
      replay1830: {
        buildId: check.buildId,
        contentHash: check.contentHash,
        ticks: check.ticks,
        finalHash: check.hashes[check.hashes.length - 1],
      },
    },
    errors: [...game.probe.errors],
  }
}

export function runSpinBenchmark(game: Controls, durationMs = 5000): Promise<FrameSummary> {
  return new Promise(resolve => {
    const startYaw = game.view.yaw
    const wasFollow = game.view.follow
    game.view.follow = false
    game.probe.clear()
    const start = performance.now()
    const step = (now: number) => {
      const elapsed = now - start
      if (elapsed >= durationMs) {
        game.view.yaw = startYaw
        game.view.follow = wasFollow
        resolve(game.probe.summarize())
        return
      }
      game.view.yaw = startYaw + (elapsed / durationMs) * Math.PI * 2
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
}
