import { describe, expect, it } from 'vitest'
import { freight, trackPrice } from '../src/content/freight.ts'
import { obstruction, waterCrossing } from '../src/content/table.ts'
import { Session } from '../src/session/session.ts'
import { Editor } from '../src/input/editor.ts'
import { cross, dot, mmLength, point, sub } from '../src/sim/geometry.ts'
import { type Build, type Target, gap, location, propose, quayLinks, section } from '../src/sim/network.ts'
import { drawTrack } from '../src/sim/routing.ts'
import { survey } from '../src/sim/traffic.ts'
import { atBrookBridge } from './occupied.ts'
import { closeDay } from '../tools/campaign.ts'

function start() {
  const s = new Session()
  s.selectEvent('fair')
  return s
}
function route(s: Session, from: Target, to: Target) {
  const rev = s.revision
  const { edit, preview } = drawTrack(rev, from, to)
  if (!preview.ok) throw new Error(preview.reason)
  const { edge, price } = preview
  expect(s.revision).toBe(rev)
  expect(price).toBe(trackPrice(edge.length))
  expect(edge.fixed).toBe(false)
  expect(drawTrack(rev, from, to).edit).toEqual(edit)
  expect(s.quote(JSON.parse(JSON.stringify(edit)))).toEqual(preview)
  // Independently check the cubic derivatives, including the ends and
  // the short turns between wheelbase samples.
  if (edit.controls) {
    const knots = [location(s.plan, from)!, ...edit.controls, location(s.plan, to)!]
    let minimum = Infinity
    for (let i = 0; i + 3 < knots.length; i += 3) {
      const a = knots[i]!, b = knots[i + 1]!, c = knots[i + 2]!, d = knots[i + 3]!
      for (let k = 0; k <= 200; k++) {
        const t = k / 200, u = 1 - t
        const v = (axis: 'x' | 'y') => 3 * (u * u * (b[axis] - a[axis]) +
          2 * u * t * (c[axis] - b[axis]) + t * t * (d[axis] - c[axis]))
        const w = (axis: 'x' | 'y') => 6 * (u * (c[axis] - 2 * b[axis] + a[axis]) +
          t * (d[axis] - 2 * c[axis] + b[axis]))
        minimum = Math.min(minimum, Math.hypot(v('x'), v('y')) ** 3 / Math.abs(v('x') * w('y') - v('y') * w('x')))
      }
    }
    expect(minimum).toBeGreaterThanOrEqual(1830)
  }
  const samples = edge.samples, n = Math.round(525 * (samples.length - 1) / edge.length)
  for (const [i, p] of samples.entries()) {
    if (obstruction(p.x, p.y, rev.plan.expanded)) throw new Error('Obstruction at ' + JSON.stringify(p))
    if (i < n || i + n >= samples.length) continue
    const a = samples[i - n]!, b = samples[i + n]!
    const radius = mmLength(a, p) * mmLength(p, b) * mmLength(a, b) / (2 * Math.abs(cross(sub(p, a), sub(b, p))))
    if (radius < 1830 || dot(sub(p, a), sub(b, p)) <= 0) throw new Error('Tight bend at ' + JSON.stringify(p))
  }
  return { edit, edge, preview }
}

const from = point(0, -4500), to = point(9700, 1700)
describe('Assisted drawing', () => {
  it.each([true, false])('offers the new end first without starting or spending on the next section (reverse %s)', reverse => {
    const s = start(), ed = new Editor(s, () => {})
    const ground = point(1200, -5200)
    ed.draw(reverse ? ground : 'west', reverse ? 'west' : ground)
    ed.confirm()
    const built = s.revision, rail = s.plan.edges.at(-1)!
    expect(ed.extension).toBe(reverse ? rail.a : rail.b)
    expect(ed.pending).toBe(false)
    ed.snapNext(1)
    expect(ed.hover).toBe(ed.extension)
    ed.begin(ed.hover!)
    expect(ed.reviewing).toBe(false)
    ed.snapNext(1)
    expect(ed.hover).toBe('east')
    ed.begin(ed.hover!)
    expect(ed.preview?.ok).toBe(true)
    expect(s.revision).toBe(built)
    ed.confirm()
    expect(s.routes).toHaveLength(1)
    expect(ed.open).toHaveLength(0)
    expect(ed.extension).toBeUndefined()
    ed.history('undo')
    expect(s.revision).toBe(built)
    expect(ed.pending).toBe(false)
    ed.history('redo')
    expect(ed.open).toHaveLength(0)
  })

  it('discards both handles and the return warning without moving Kestrel or borrowing a second pin', () => {
    const s = atBrookBridge(), ed = new Editor(s, () => {})
    expect(s.commit(quayLinks[0])).toBeUndefined()
    const before = s.revision, journal = s.snapshot()
    ed.draw('quay', { edge: 'upper', index: 32 })
    expect(ed.preview).toMatchObject({ ok: true, affected: ['Kestrel returns to Pine Ridge with cargo intact'] })
    ed.leave()
    expect(ed.pending).toBe(false)
    expect(ed.handles()).toEqual([])
    expect(ed.preview).toBeUndefined()
    expect(ed.mode).toBe('view')
    expect(ed.open.map(n => n.id)).toEqual(['quay'])
    expect(s.revision).toBe(before)
    expect(s.snapshot()).toEqual(journal)
    ed.begin('quay')
    expect(ed.open.map(n => n.id)).toEqual(['quay', 'rise'])
  })

  it('reuses the live quote across jitter, two taps, a mode round trip and handle moves, then invalidates it on edit', () => {
    const s = start()
    let updates = 0
    const editor = new Editor(s, () => updates++)
    editor.begin(from)
    editor.aim(to)
    const hover = editor.hoverDrawing
    expect(hover?.preview.ok).toBe(true)
    editor.aim(point(9703, 1709))
    expect(editor.hoverDrawing).toBe(hover)
    editor.begin(point(9711, 1720))
    expect(editor.preview).toBe(hover!.preview)
    for (let i = -49; i <= 49; i++) editor.draw(from, point(9700 + i, 1700 - i))
    expect(updates).toBe(2)
    editor.toggleRouting()
    expect(editor.edit).toEqual({ ...gap, from, to })
    expect(editor.preview?.ok).toBe(false)
    editor.toggleRouting()
    expect(editor.preview).toBe(hover!.preview)
    editor.nudge(1)
    expect(editor.edit).toEqual({ ...hover!.edit, bend: 200 })
    expect(editor.preview?.ok).toBe(true)
    editor.handle = 'to'
    editor.moveHandle(point(0, -2200), to)
    expect(editor.preview?.ok).toBe(false)
    editor.moveHandle(to, to)
    expect(editor.preview).toBe(hover!.preview)
    editor.confirm()
    expect(s.canUndo).toBe(true)
    editor.select('build')
    editor.draw(from, to)
    expect(editor.preview).not.toBe(hover!.preview)
    expect(editor.preview?.ok).toBe(false)
    editor.history('undo')
    editor.toggleRouting()
    editor.begin(from)
    editor.aim(to)
    expect(editor.hoverDrawing?.preview.ok).toBe(false)
    editor.toggleRouting()
    expect(editor.hoverDrawing?.preview.ok).toBe(true)
    editor.begin(to)
    expect(editor.edit).toEqual(hover!.edit)
  })

  it('leaves a legal direct line alone and uses the first clear ordinary bend for a parallel arm', () => {
    const s = start()
    expect(route(s, 'west', 'east').edit).toEqual(gap)
    s.commit(gap)
    const { edit, edge } = route(s, 'west', 'east')
    expect(edit.controls).toBeUndefined()
    expect(edge.base).toBeUndefined()
    expect(edit.bend).toBe(1300)
    for (let bend = -1200; bend <= 1200; bend += 100) expect(s.quote({ ...gap, bend }).ok).toBe(false)
    s.commit(edit)
    expect(s.routes).toHaveLength(2)
    expect(s.commit({ kind: 'reshape', id: edge.id, bend: 1400 })).toBeUndefined()
  })

  it('skirts Willowmere Lake with a single curve in either direction', () => {
    const s = start(), a = point(-1800, 100), b = point(9800, 2000)
    expect(s.quote({ ...gap, from: a, to: b })).toMatchObject({ ok: false, reason: expect.stringMatching(/water/) })
    expect(route(s, a, b).edit).toEqual({ ...gap, from: a, to: b, bend: 2000 })
    expect(route(s, b, a).edit).toEqual({ ...gap, from: b, to: a, bend: -2000 })
  })

  it('finds clear ground behind the Alderbrook station and stays out of the loading yard', () => {
    const s = start(), a = point(-8000, -4000), b = point(-2500, -3400)
    expect(s.quote({ ...gap, from: a, to: b })).toMatchObject({ ok: false, reason: expect.stringMatching(/station/) })
    const { edit, edge } = route(s, a, b)
    expect(edit.controls).toBeDefined()
    expect(edge.samples.some(p => p.y >= -1480)).toBe(true)
    expect(drawTrack(s.revision, a, point(-5400, -3300)).preview.ok).toBe(false)
  })

  it('clears Copper Folly and the actual sawmill plot, and refuses an endpoint inside either', () => {
    const s = start(), a = point(-500, -4200), b = point(500, -300)
    expect(s.quote({ ...gap, from: a, to: b })).toMatchObject({ ok: false, reason: expect.stringMatching(/Folly/) })
    expect(route(s, a, b).edit.controls).toBeDefined()
    expect(drawTrack(s.revision, a, point(350, -2190)).preview.ok).toBe(false)
    expect(s.commit({ kind: 'mill', site: 'orchard' })).toBeUndefined()
    const west = point(-4000, -7400)
    expect(s.quote({ ...gap, from: west })).toMatchObject({ ok: false, reason: expect.stringMatching(/Orchard Bank/) })
    const { edge } = route(s, west, 'east')
    const plot = freight.sites.orchard
    expect(edge.samples.every(p => Math.abs(p.x - plot.x) >= 3520 || Math.abs(p.y - plot.y) >= 1720)).toBe(true)
    expect(drawTrack(s.revision, west, plot).preview.ok).toBe(false)
  })

  it('routes around both the Folly and lake when every single bend fails, then splits, adjusts, refunds and recovers', () => {
    const s = start(), cash = s.state.cash, before = s.resultHash
    for (let bend = -8000; bend <= 8000; bend += 100) expect(propose(s.plan, { ...gap, from, to, bend }).ok).toBe(false)
    const { edit, edge, preview } = route(s, from, to)
    expect(edit.controls!.length).toBeGreaterThan(2)
    expect(edit.controls!.every(p => Number.isSafeInteger(p.x) && Number.isSafeInteger(p.y))).toBe(true)
    expect(s.commit(edit)).toBeUndefined()
    expect(s.plan.edges).toHaveLength(13)
    expect(s.state.cash).toBe(cash - preview.price)
    const built = s.resultHash
    const adjust = { kind: 'reshape', id: edge.id, bend: 200 } as const
    expect(s.commit(adjust)).toBeUndefined()
    expect(s.resultHash).not.toBe(built)
    expect(s.commit({ ...adjust, bend: 0 })).toBeUndefined()
    expect(s.resultHash).toBe(built)
    const split = route(s, { edge: edge.id, index: 20 }, 'bend')
    expect(s.commit(split.edit)).toBeUndefined()
    const first = section(s.plan, edge.id), second = s.plan.edges.find(e => e.a === first.b && e.b === edge.b)!
    expect([...first.samples, ...second.samples.slice(1).map(p => ({ ...p, d: first.length + p.d }))]).toEqual(edge.samples)
    expect(s.revision.owned.track[first.id]!.value + s.revision.owned.track[second.id]!.value).toBe(preview.price)
    expect(Session.recover(JSON.parse(JSON.stringify(s.snapshot()))).resultHash).toBe(s.resultHash)
    s.undo()
    expect(s.commit({ kind: 'remove', id: edge.id })).toBeUndefined()
    expect(s.state.cash).toBe(cash)
    expect(s.resultHash).toBe(before)
  })

  it('respects the budget, fixed track, table bounds and tangent validation on replay', () => {
    const s = start(), { edit, preview } = route(s, from, to)
    const bad: Build[] = [[], [point(.5, 0), point(1, 1)], [point(40001, 1), point(0, 0)],
      [point(500, 3000), point(1000, 0)], [point(0, 0)]].map(controls => ({ ...gap, controls }))
    for (const cmd of bad) expect(s.commit(cmd)).toBeTruthy()
    expect(drawTrack(s.revision, 'west', { edge: 'trestle', index: 10 }).preview.ok).toBe(false)
    expect(drawTrack(s.revision, 'west', point(15400, 8000)).preview.ok).toBe(false)
    s.state.cash = 20
    expect(drawTrack(s.revision, from, to).preview.ok).toBe(false)
    expect(s.commit(edit)).toMatch(/cash/)
    expect(s.canUndo).toBe(false)
    s.state.cash = preview.price
    expect(s.commit(edit)).toBeUndefined()
    expect(s.state.cash).toBe(0)
  })

  it('skirts the warehouse and finds a new river crossing for arbitrary north bank endpoints', () => {
    const s = atBrookBridge()
    const a = point(15800, -2500), b = point(25000, -3800)
    expect(s.quote({ ...gap, from: a, to: b })).toMatchObject({ ok: false, reason: expect.stringMatching(/Copper Quay/) })
    expect(route(s, a, b).edge.samples.some(p => p.y < -6400)).toBe(true)
    for (const target of [point(15000, 5100), point(17400, 3000), point(20000, 4900), point(25000, 3100)]) {
      const { edit, edge } = route(s, 'quay', target)
      expect(edit.controls).toBeDefined()
      expect(edge.samples.some(p => p.x >= waterCrossing && Math.abs(p.y) < 100)).toBe(true)
      expect(route(s, target, 'quay').edge.samples.map(p => [p.x, p.y]).reverse()).toEqual(edge.samples.map(p => [p.x, p.y]))
    }
  })

  it('sweeps the existing adjustable viaduct when another rail blocks its default landing', () => {
    const s = atBrookBridge()
    expect(s.commit(quayLinks[0])).toBeUndefined()
    expect(s.commit({ ...gap, from: point(24600, 2500), to: point(26200, 2500) })).toBeUndefined()
    expect(s.quote(quayLinks[1]).ok).toBe(false)
    expect(s.quote({ ...quayLinks[1], bend: -200 })).toMatchObject({ ok: true, issue: undefined })
    expect(route(s, 'quay', 'rise').edit).toEqual({ ...quayLinks[1], bend: -200 })
    expect(route(s, 'rise', 'quay').edit).toEqual({ ...gap, from: 'rise', to: 'quay', bend: 200 })
  })

  it('keeps both ends and suggests moving along East curve when the bridge throat leaves no room to turn', () => {
    const s = atBrookBridge()
    expect(s.commit(quayLinks[0])).toBeUndefined()
    for (const end of ['head', { edge: 'upper', index: 16 }]) {
      for (const [from, to] of [['quay', end], [end, 'quay']] as const) {
        const { edit, preview } = drawTrack(s.revision, from, to)
        expect(edit).toEqual({ ...gap, from, to })
        expect(preview).toMatchObject({ ok: false, reason: 'Try East curve farther toward Pine Ridge.' })
        expect(drawTrack(s.revision, from, to, false).preview).toEqual(s.quote(edit))
      }
    }
  })

  it.each([20, 24, 32, 40, 44, 48])('closes a usable two-train return at East curve sample %i', index => {
    const s = atBrookBridge()
    expect(s.commit(quayLinks[0])).toBeUndefined()
    const before = s.revision, target = { edge: 'upper', index }
    const { edit, edge, preview } = route(s, 'quay', target)
    expect(edit.controls).toBeDefined()
    expect(route(s, target, 'quay').edge.length).toBe(edge.length)
    expect(s.commit(edit)).toBeUndefined()
    const port = s.routes.findIndex(r => r.edges.includes('wharf'))
    expect(port).toBeGreaterThanOrEqual(0)
    expect(survey(s.plan, s.routes[port], s.state.mill, true).ok).toBe(true)
    if (index === 32) {
      expect(preview.affected).toEqual(['Kestrel returns to Pine Ridge with cargo intact'])
      expect(s.choice).toBe(port)
      expect(s.trains[1]).toMatchObject({ speed: 0, next: 'mill', cargo: before.state.trains[1]!.cargo })
      expect(s.trains[1]!.block).toBeUndefined()
      expect(s.state.valuation).toBe(before.state.valuation)
      expect(s.state.settled).toEqual(before.state.settled)
    }
    expect(s.choose(port)).toBeUndefined()
    expect(s.issue).toBeUndefined()
    const ready = s.resultHash
    const day = closeDay(s, 4)
    expect(s.paper!.engines.every(e => e.trips > 0)).toBe(true)
    expect(s.rewind()).toBe(true)
    expect(s.resultHash).toBe(ready)
    const restored = Session.recover(JSON.parse(JSON.stringify(s.snapshot())))
    expect(restored.resultHash).toBe(ready)
    expect(closeDay(restored, 1)).toEqual(day)
  })
})
