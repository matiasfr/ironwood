import { describe, it, expect } from 'vitest'
import { grants, tailClear, tailLength, type Claim, type Request } from '../src/sim/traffic.ts'
import { nextDay, startDay, tick } from '../src/sim/day.ts'
import { gap } from '../src/sim/network.ts'
import { freight, millSites } from '../src/content/freight.ts'
import { TimberSession as Session } from './timber.ts'
import { trainStatus } from '../src/session/journey.ts'
import { bodies, separation } from './clearance.ts'
import { replay, opposing } from '../src/sim/replay.ts'

describe('D14, D46 • protected passages', () => {
  it('rejects dual running when the approach no longer clears the station road', () => {
    const game = new Session()
    opposing.forEach(c => expect(game.commit(c)).toBeUndefined())
    expect(game.commit({ kind: 'reshape', id: 'upper', bend: 100 })).toBeUndefined()
    expect(game.issue).toBeUndefined()
    expect(game.commit({ kind: 'reshape', id: 'upper', bend: 400 })).toBeUndefined()
    expect(game.issue).toMatch(/East curve/)
    expect(game.dispatch()).toBe(false)
    game.undo()
    expect(game.dispatch()).toBe(true)
  })

  it('recognizes safely rebuilt approaches by their geometry in either drawing direction', () => {
    for (const id of ['upper', 'ridge']) for (const reverse of [false, true]) {
      const game = new Session()
      opposing.forEach(c => game.commit(c))
      const e = game.plan.edges.find(e => e.id === id)!
      expect(game.commit({ kind: 'remove', id })).toBeUndefined()
      expect(game.dispatch()).toBe(false)
      expect(game.commit({ ...gap, from: reverse ? e.b : e.a, to: reverse ? e.a : e.b })).toBeUndefined()
      expect(game.dispatch(), game.issue).toBe(true)
    }
  })

  it('keeps the block until the tail clears and protects the free part of an older request', () => {
    const claim = { id: 'on track', resources: ['bridge'], clearAt: 10300 }
    const tail = tailLength('chestnut', 2)
    expect(tailClear(claim, 10300 + tail - 1, tail)).toBe(false)
    expect(tailClear(claim, 10300 + tail, tail)).toBe(true)
    const requests = [
      { id: 'local', since: 10, resources: ['points'] },
      { id: 'old', since: 5, resources: ['points', 'bridge'] },
      { id: 'unrelated', since: 100, resources: ['tunnel'] },
    ]
    expect(grants(requests, [claim])).toEqual(['unrelated'])
    expect(grants(requests, [])).toEqual(['old', 'unrelated'])
    expect(grants([{ ...requests[0]!, id: 'b' }, { ...requests[0]!, id: 'a' }], [])).toEqual(['a'])
  })

  it('resolves a circular set of conflicting junction requests without partial holds or starvation', () => {
    // Each departure needs its own throat plus the next one in a ring.
    // On every release the train immediately asks again from the safe berth.
    const count = 7
    const requests: Request[] = Array.from({ length: count }, (_, i) =>
      ({ id: String(i), since: 0, resources: ['j' + i, 'j' + (i + 1) % count] }))
    const trips = Array<number>(count).fill(0)
    let claims: Claim[] = []
    let maxAge = 0
    for (let now = 0; now < 500; now++) {
      for (const claim of claims) if (claim.clearAt === now) {
        requests[Number(claim.id)]!.since = now
        trips[Number(claim.id)]!++
      }
      claims = claims.filter(c => c.clearAt > now)
      const waiting = requests.filter(r => !claims.some(c => c.id === r.id))
      for (const r of waiting) maxAge = Math.max(maxAge, now - r.since)
      for (const id of grants(waiting.toReversed(), claims)) {
        const req = requests[Number(id)]!
        if (claims.some(c => c.resources.some(x => req.resources.includes(x)))) throw new Error('Partial hold')
        claims.push({ ...req, clearAt: now + 3 })
      }
    }
    expect(Math.min(...trips)).toBeGreaterThan(20)
    expect(maxAge).toBeLessThanOrEqual(3 * count)
  })

  it('returns two displaced trains to separate roads at the same station during one repair', () => {
    const game = new Session(1830)
    opposing.forEach(c => game.commit(c))
    for (let day = 0; day < 2; day++) {
      expect(game.dispatch()).toBe(true)
      while (!game.completed) game.advance(250)
      game.accept()
    }
    const { valuation, settled } = game.state
    const loads = game.trains.map(t => t.cargo)
    for (const [id, name] of [['shore', 'Kestrel'], ['westbend', 'Chestnut']] as const) {
      const edit = { kind: 'remove', id } as const
      expect(game.quote(edit)).toMatchObject({ ok: true, affected: [name + ' returns to Pine Ridge with cargo intact'] })
      expect(game.commit(edit)).toBeUndefined()
      expect(game.dispatch()).toBe(false)
    }
    expect(game.commit({ ...gap, from: 'bend', to: 'foot' })).toBeUndefined()
    expect(game.commit({ ...gap, from: 'hill', to: 'wood' })).toBeUndefined()
    expect(game.trains.map(t => t.cargo)).toEqual(loads)
    expect(game.state).toMatchObject({ valuation, settled })
    const roads = game.service!.roads
    for (const t of game.trains) {
      expect(t.distance).toBe(roads[t.id].stops.pine)
      expect(t.block).toBeUndefined()
    }
    const left = bodies(roads.chestnut, game.trains[0]!), right = bodies(roads.kestrel, game.trains[1]!)
    for (const a of left) for (const b of right) expect(separation(a, b)).toBeGreaterThan(0)
    expect(game.dispatch()).toBe(true)
    while (!game.completed) game.advance(250)
    for (const engine of game.paper!.engines) expect(engine.trips).toBeGreaterThan(0)
    expect(game.paper!.deliveries.some(d => d.lot.first === loads[1]![0]!.first && d.to === 'mill')).toBe(true)
  })

  it('positions open wagons outside Hollow Hill for transfers in either direction', () => {
    const game = new Session(1830, 1000)
    game.commit(gap)
    game.commit({ kind: 'mill', site: 'hollow' })
    game.commit({ kind: 'engine', buy: true })
    game.commit({ kind: 'wagon', buy: true })
    expect(game.dispatch()).toBe(true)
    const seen = new Set<string>()
    while (!game.completed) {
      game.advance(50)
      for (const t of game.trains) {
        if (seen.has(t.id) || t.at !== 'mill' || t.activity !== 'unloading') continue
        const road = game.service!.roads[t.id]
        const portal = game.plan.anchors.find(p => p.id === freight.sites.hollow.anchor)!
        for (const wagon of bodies(road, t).slice(1, t.wagons + 1)) {
          const edge = wagon.x + Math.abs(Math.cos(wagon.yaw)) * wagon.body + Math.abs(Math.sin(wagon.yaw)) * .51
          expect(edge).toBeLessThan(portal.x / 1000)
        }
        seen.add(t.id)
      }
    }
    expect(seen).toEqual(new Set(['chestnut', 'kestrel']))
  })

  it('runs opposing trains on both routes and all mill sites for multiple sunsets without touching', () => {
    const seen = new Set<string>()
    let minimum = Infinity, age = 0
    for (const site of millSites) for (const bend of [0, 1000]) for (const extra of [false, true]) {
      const game = new Session(1830, 1000)
      expect(game.commit({ ...gap, bend })).toBeUndefined()
      expect(game.commit({ kind: 'mill', site })).toBeUndefined()
      expect(game.commit({ kind: 'engine', buy: true })).toBeUndefined()
      if (extra) expect(game.commit({ kind: 'wagon', buy: true })).toBeUndefined()
      expect(game.dispatch(), game.issue).toBe(true)
      const roads = game.service!.roads
      let run = game.run!
      for (let day = 0; day < 4; ++day) {
        while (!run.done) {
          tick(run)
          const a = run.state.trains[0]!, b = run.state.trains[1]!
          if (a.block && a.block === b.block) throw new Error('Double reservation on ' + a.block)
          for (const t of [a, b]) {
            if (t.block) seen.add(t.id + '-' + t.block)
            if (t.activity === 'traffic') age = Math.max(age, run.state.elapsed - t.since)
            if (t.activity === 'supply' || t.activity === 'traffic') seen.add(trainStatus(t, run.state))
          }
          const stock = [...bodies(roads.chestnut, a), ...bodies(roads.kestrel, b)]
          for (let i = 0; i < stock.length; i++) for (let j = 0; j < i; j++) {
            const m = separation(stock[i]!, stock[j]!)
            if (m < 0) throw new Error(JSON.stringify({ site, extra, bend, day, tick: run.ticks, a, b, i, j, m }))
            minimum = Math.min(minimum, m)
          }
        }
        expect(run.stats.chestnut.trips).toBeGreaterThan(0)
        expect(run.stats.kestrel.trips).toBeGreaterThan(0)
        run = startDay(nextDay(run), run.service)
      }
    }
    expect(minimum).toBeGreaterThan(.03)
    expect(age).toBeGreaterThan(80)
    expect(age).toBeLessThan(freight.dayTicks)
    for (const value of ['chestnut-bridge', 'kestrel-bridge', 'chestnut-tunnel', 'kestrel-tunnel',
      'Waiting for lumber', 'Traffic · Brook bridge', 'Traffic · Hollow Hill tunnel']) expect(seen.has(value), value).toBe(true)
    expect(replay(1830, opposing).observation).toMatch(/Kestrel waited .*Brook bridge/)
  })
})
