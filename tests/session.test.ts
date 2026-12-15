import { describe, it, expect } from 'vitest'
import { TimberSession, Endurance } from './timber.ts'
import { Session, type Speed, type Cue } from '../src/session/session.ts'
import { hz, tickMs } from '../src/sim/motion.ts'
import { gap } from '../src/sim/network.ts'
import { baseline, improved, opposing, replay, hashRun } from '../src/sim/replay.ts'
import { type Command } from '../src/sim/planning.ts'
import { fingerprint, next, stream } from '../src/sim/seed.ts'
import { company } from '../src/content/company.ts'
import { freight, resale } from '../src/content/freight.ts'
import { expected, orderError, receivingSpace, yardLimit } from '../src/sim/day.ts'
import { quantity } from '../src/sim/ledger.ts'

function ready(edits: Command[] = baseline, long = false) {
  const game = long ? new Endurance(1830, 1000) : new TimberSession(1830)
  for (const edit of edits) expect(game.commit(edit)).toBeUndefined()
  return game
}

function finish(game: Session) {
  for (let i = 0; i < 200 && !game.completed; ++i) game.advance(250)
  expect(game.completed).toBe(true)
  return game.lastHash
}

describe('Planning and the committed working day', () => {
  it('rejects a disconnected departure and invalid edits without changing history', () => {
    const game = new TimberSession()
    expect(game.dispatch()).toBe(false)
    expect(game.commit({ ...gap, bend: 4000 })).toBeTruthy()
    expect(game.canUndo).toBe(false)
    expect(game.plan).toBe(game.initial.plan)
    game.commit(gap)
    expect(game.issue).toMatch(/sawmill/)
    game.undo()
    expect(game.commit({ kind: 'remove', id: 'depot' })).toBeTruthy()
    expect(game.canRedo).toBe(true)
    game.redo()
    expect(game.dispatch()).toBe(false)
    expect(game.commit({ kind: 'mill', site: 'meadow' })).toBeUndefined()
    expect(game.dispatch()).toBe(true)
  })

  it('can undo a reset, redo the exact chosen switch, and fork history after 150 edits', () => {
    const game = ready()
    for (let i = 0; i < 150; ++i) {
      expect(game.commit({ kind: 'reshape', id: 's1', bend: i % 2 ? 500 : 0 })).toBeUndefined()
    }
    game.commit({ ...gap, bend: -1400 })
    expect(game.choice).toBe(1)
    const before = game.plan
    game.reset()
    expect(game.routes).toHaveLength(0)
    game.undo()
    expect(game.plan).toBe(before)
    expect(game.choice).toBe(1)
    for (let i = 0; i < 153; i++) game.undo()
    expect(game.canUndo).toBe(false)
    expect(game.plan).toBe(game.initial.plan)
    for (let i = 0; i < 153; i++) game.redo()
    expect(game.plan).toBe(before)
    expect(game.choice).toBe(1)
    game.undo()
    game.commit({ kind: 'remove', id: 's1' })
    expect(game.canRedo).toBe(false)
    expect(game.dispatch()).toBe(false)
  })

  it('locks plan, purchases and route changes during operation and at sunset', () => {
    const game = ready()
    game.commit({ ...gap, bend: -1400 })
    const plan = game.plan
    game.dispatch()
    game.advance(125)
    expect(game.run!.ticks).toBe(2)
    expect(game.trains[0]!.activity).toBe('loading')
    for (const phase of ['running', 'paused', 'receipt']) {
      expect(game.phase).toBe(phase)
      expect(game.canUndo || game.canRedo).toBe(false)
      game.reset()
      game.undo()
      expect(game.choose(0)).toBeTruthy()
      expect(game.dispatch()).toBe(false)
      expect(game.commit({ kind: 'remove', id: 's1' })).toBeTruthy()
      expect(game.commit({ kind: 'wagon', buy: true })).toBeTruthy()
      expect(game.plan).toBe(plan)
      expect(game.choice).toBe(1)
      game.pause()
      const visual = game.distance, hash = hashRun(game.run!)
      game.advance(2e6)
      expect(game.distance).toBe(visual)
      expect(hashRun(game.run!)).toBe(hash)
      if (phase === 'paused') {
        game.resume()
        game.advance(25)
        expect(game.ticks).toBe(3)
        finish(game)
      }
    }
  })

  it('matches the CLI at every checkpoint across speed, pause, tick recovery and both trains', () => {
    const trace = replay(1830, opposing)
    for (const speed of [1, 2, 4] as Speed[]) {
      const game = ready(opposing)
      const commands: Cue[] = []
      game.onChange = cue => { if (cue) commands.push(cue) }
      game.setSpeed(speed)
      game.dispatch()
      const hashes = [hashRun(game.run!)]
      while (!game.completed) {
        game.advance(tickMs / speed)
        if (game.ticks % hz === 0) hashes.push(hashRun(game.run!))
        if (game.ticks === 300) {
          expect(game.trains[1]!.activity).toBe('traffic')
          const recovered = Session.recover(JSON.parse(JSON.stringify(game.snapshot())))
          expect(recovered.phase).toBe('paused')
          expect(hashRun(recovered.run!)).toBe(hashRun(game.run!))
          recovered.resume()
          expect(finish(recovered)).toBe(trace.hashes.at(-1))
        }
      }
      expect(hashes).toEqual(trace.hashes)
      expect(game.trains).toEqual(trace.trains)
      expect(game.state.cash).toBe(trace.cash)
      expect(game.state.valuation).toBe(trace.valuation)
      expect(commands).toContain('load')
      expect(commands).toContain('delivery')
      expect(commands.at(-1)).toBe('finish')
    }
  })

  it('executes every tick in uneven 4× frames, including requests and transfers across sunset', () => {
    const commands: Command[] = [...opposing, { kind: 'wagon', buy: true }]
    const normal = ready(commands, true), fast = ready(commands, true)
    const durations = [16, 31, 7, 243, 91, 23, 12, 190, 42, 6]
    for (let day = 0; day < 3; ++day) {
      expect(normal.dispatch()).toBe(true)
      expect(fast.dispatch()).toBe(true)
      fast.setSpeed(4)
      let frame = 0
      for (const tick of [25, 159, 178, 300, 385, 572, freight.dayTicks]) {
        for (const game of [normal, fast]) {
          let remaining = (tick - game.ticks) * tickMs / game.speed
          while (remaining > 0) {
            const delta = Math.min(remaining, durations[frame++ % durations.length]!)
            game.advance(delta)
            remaining -= delta
          }
          expect(game.ticks).toBe(tick)
        }
        expect(fast.state).toEqual(normal.state)
        expect(hashRun(fast.run!)).toBe(hashRun(normal.run!))
      }
      expect(fast.paper).toEqual(normal.paper)
      for (const game of [normal, fast]) expect(game.accept()).toBe(true)
    }
  })

  it('keeps the departure independent of mutable edit requests and discarded snapshots', () => {
    const game = new TimberSession()
    const edit = { ...gap, bend: 700 }
    game.commit(edit)
    const before = fingerprint(game.snapshot())
    edit.bend = 3000
    game.snapshot().edits.length = 0
    expect(fingerprint(game.snapshot())).toBe(before)
    expect(() => Session.recover({ ...game.snapshot(), tick: -1 })).toThrow()
    expect(() => Session.recover({ ...game.snapshot(), tick: 9000 })).toThrow()
    expect(() => Session.recover({ ...game.snapshot(), edits: [edit] })).toThrow()
    expect(() => Session.recover({ ...game.snapshot(), content: 'unknown' })).toThrow()
  })

  it('freezes a loaded train, wheels, queue age and production through planning and resumes day two once', () => {
    const game = ready()
    game.dispatch()
    finish(game)
    const { forest, logs, lumber, growth, trains, elapsed, settled, cash, valuation } = structuredClone(game.state)
    const pose = [game.travelled, game.distance]
    expect(trains[0]).toMatchObject({ activity: 'moving', block: 'bridge' })
    expect(quantity(trains[0]!.cargo)).toBe(2)
    expect(game.accept()).toBe(true)
    expect(game.accept()).toBe(false)
    expect(game.canUndo).toBe(false)
    game.advance(8000)
    expect(game.state).toMatchObject({ forest, logs, lumber, growth, trains, elapsed, settled, cash: cash + freight.dailyGrant + company.skipCash, valuation })
    expect([game.travelled, game.distance]).toEqual(pose)
    game.dispatch()
    expect([game.travelled, game.distance]).toEqual(pose)
    game.advance(250)
    expect(game.travelled).toBeGreaterThan(pose[0]!)
    const recovered = Session.recover(JSON.parse(JSON.stringify(game.snapshot())))
    expect(hashRun(recovered.run!)).toBe(hashRun(game.run!))
    recovered.resume()
    expect(finish(recovered)).toBe(finish(game))
    expect(game.paper!.deliveries[0]!.lot.paid).toEqual(['logs-3/1', 'lumber-3/1'])
  })

  it('never includes cosmetic activity or a wall-clock gap in the rules', () => {
    const game = ready()
    game.dispatch()
    game.advance(600000)
    expect(game.ticks).toBe(5)
    const state = hashRun(game.run!)
    let rng = stream(game.seed, 'cosmetics')
    expect(rng).not.toBe(game.state.rng)
    for (let i = 0; i < 20000; ++i) rng = next(rng)
    expect(hashRun(game.run!)).toBe(state)
    expect(replay(game.seed + 1).hashes.at(-1)).not.toBe(finish(game))
  })
})

describe('D12, D13, D15 • investment and routing', () => {
  it('quotes track costs, refunds new equipment and track, relocates for free and preserves reset history', () => {
    const game = ready()
    const grant = freight.startingGrant, cash = grant - 67 - freight.millPrice
    expect(game.state.cash).toBe(cash)
    game.commit({ kind: 'mill', site: 'hollow' })
    expect(game.state.cash).toBe(cash)
    game.undo()
    expect(game.state.mill).toBe('meadow')
    game.redo()
    expect(game.state.mill).toBe('hollow')
    game.commit({ kind: 'wagon', buy: true })
    expect(game.commit({ kind: 'engine', buy: true })).toMatch(/cash/)
    expect(game.state.cash).toBe(cash - freight.wagonPrice)
    expect(game.commit({ kind: 'wagon', buy: true })).toMatch(/points/)
    game.commit({ kind: 'wagon', buy: false })
    expect(game.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(game.commit({ kind: 'wagon', buy: true })).toMatch(/cash/)
    expect(game.commit({ kind: 'engine', buy: true })).toMatch(/already/)
    game.commit({ kind: 'engine', buy: false })
    expect(game.state.cash).toBe(cash)
    game.commit({ kind: 'remove', id: 's1' })
    expect(game.state.cash).toBe(grant - freight.millPrice)
    game.reset()
    expect(game.state.cash).toBe(grant)
    game.undo()
    expect(game.state.mill).toBe('hollow')
  })

  it('keeps valuation separate and only resells committed empty equipment at 75%', () => {
    const game = ready()
    game.dispatch()
    finish(game)
    game.accept()
    const score = game.state.valuation
    game.commit({ kind: 'wagon', buy: true })
    expect(game.state.valuation).toBe(score)
    game.dispatch()
    finish(game)
    expect(game.paper!.observation).toContain('up from 2')
    game.accept()
    const cash = game.state.cash
    expect(game.commit({ kind: 'wagon', buy: false })).toBeUndefined()
    expect(game.state.cash).toBe(cash + resale(freight.wagonPrice))
    game.undo()
    game.reset()
    expect(game.trains[0]!.wagons).toBe(2)
    expect(game.state.cash).toBe(cash)
    expect(game.commit({ kind: 'remove', id: 's1' })).toBeUndefined()
    expect(game.state.cash).toBe(cash + resale(67))
    const loaded = ready(improved)
    loaded.dispatch()
    finish(loaded)
    loaded.accept()
    expect(loaded.commit({ kind: 'wagon', buy: false })).toMatch(/freight/)
  })

  it('keeps a loaded Kestrel, then resells the empty engine and its station roads exactly once', () => {
    const game = ready([...opposing, { kind: 'order', engine: 'kestrel', stops: ['alder', 'mill'] }])
    const sell = { kind: 'engine', buy: false } as const
    expect(game.dispatch()).toBe(true)
    finish(game)
    game.accept()
    const before = game.revision
    expect(game.commit(sell)).toMatch(/consignment/)
    expect(game.revision).toBe(before)
    expect(game.dispatch()).toBe(true)
    finish(game)
    game.accept()
    const { cash, valuation } = game.state
    const [chestnut, kestrel] = game.trains
    expect(kestrel).toMatchObject({ cargo: [], block: 'bridge' })
    expect(game.commit(sell)).toBeUndefined()
    expect(game.trains).toEqual([chestnut])
    expect(game.service!.sidings).toHaveLength(0)
    expect(game.state).toMatchObject({ cash: cash + resale(freight.enginePrice), valuation })
    expect(game.commit({ kind: 'engine', buy: true })).toBeUndefined()
    expect(game.service!.sidings).toHaveLength(2)
    expect(game.commit(sell)).toBeUndefined()
    expect(game.state.cash).toBe(cash + resale(freight.enginePrice))
    game.reset()
    expect(game.trains).toEqual([chestnut, kestrel])
    expect(game.state).toMatchObject({ cash, valuation })
    game.undo()
    expect(game.dispatch()).toBe(true)
    finish(game)
    expect(game.paper!.units.lumber).toBeGreaterThan(0)
  })

  it('previews occupied edits, returns to the last stop loaded, pays nothing, and resumes after repair', () => {
    const game = ready()
    game.dispatch()
    finish(game)
    game.accept()
    const t = game.trains[0]!, { cash, valuation } = game.state
    const edit = { kind: 'remove' as const, id: 'shore' }
    expect(game.quote(edit)).toMatchObject({ ok: true, affected: ['Chestnut returns to Sawmill with cargo intact'] })
    expect(game.trains[0]).toEqual(t)
    expect(game.commit(edit)).toBeUndefined()
    const train = game.trains[0]!
    expect(train.cargo).toEqual(t.cargo)
    expect(train.distance).toBe(game.service!.roads.chestnut.stops.mill)
    expect(train.speed).toBe(0)
    expect(train.block).toBeUndefined()
    expect(game.state.cash).toBe(cash + resale(68))
    expect(game.state.valuation).toBe(valuation)
    expect(game.dispatch()).toBe(false)
    game.undo()
    expect(game.trains[0]).toEqual(t)
    game.redo()
    expect(game.commit({ ...gap, from: 'bend', to: 'foot' })).toBeUndefined()
    expect(game.dispatch()).toBe(true)
    finish(game)
    expect(game.paper!.deliveries[0]!.lot.first).toBe(t.cargo[0]!.first)
  })

  it('protects the tail at a turnout even after the cab has cleared it', () => {
    const game = ready([...baseline, { ...gap, bend: -1400 }, { kind: 'route', choice: 0 }], true)
    for (let day = 0; day < 3; day++) { game.dispatch(); finish(game); game.accept() }
    const road = game.service!.roads.chestnut
    const end = road.spans.find(p => p.id === 's1')!.end
    expect(game.distance - end).toBeGreaterThan(2000)
    expect(game.distance - end).toBeLessThan(4200)
    const original = game.trains[0]
    expect(game.quoteRoute(1)).toMatchObject({ ok: true, affected: ['Chestnut returns to Sawmill with cargo intact'] })
    expect(game.choose(1)).toBeUndefined()
    expect(game.choice).toBe(1)
    expect(game.trains[0]).toMatchObject({ distance: game.service!.roads.chestnut.stops.mill, speed: 0, cargo: original!.cargo, travelled: original!.travelled })
    expect(game.trains[0]!.block).toBeUndefined()
    game.undo()
    expect(game.trains[0]).toBe(original)
    // The player can explicitly remove the occupied section with a preview.
    const edit = { kind: 'remove', id: 's1' } as const
    expect(game.quote(edit)).toMatchObject({ ok: true, affected: [expect.stringContaining('Chestnut returns')] })
    expect(game.commit(edit)).toBeUndefined()
    expect(game.trains[0]!.cargo).toEqual(original!.cargo)
    expect(game.dispatch()).toBe(true)
    finish(game)
  })

  it('retains an occupied block when the old mill is moved after an occupied repair', () => {
    const game = ready()
    game.dispatch()
    finish(game)
    game.accept()
    const cargo = structuredClone(game.trains[0]!.cargo)
    expect(game.commit({ kind: 'remove', id: 'shore' })).toBeUndefined()
    expect(game.commit({ ...gap, from: 'bend', to: 'foot' })).toBeUndefined()
    const position = game.distance
    expect(game.commit({ kind: 'mill', site: 'hollow' })).toBeUndefined()
    expect(game.distance).toBe(position)
    expect(game.trains[0]).toMatchObject({ cargo, block: 'bridge', activity: 'moving' })
    expect(game.dispatch()).toBe(true)
    finish(game)
    expect(game.paper!.deliveries[0]!.lot.first).toBe(cargo[0]!.first)
  })

  it('forecasts loads in calling order and protects a first board already on the hook', () => {
    const game = ready()
    game.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'pine', 'mill'] })
    expect(expected(game.trains[0]!, 'pine')).toBe('Keep logs aboard')
    game.undo()
    game.dispatch()
    while (game.ticks < 190) game.advance(50)
    const t = game.trains[0]!
    expect(t).toMatchObject({ activity: 'loading', at: 'mill', cargo: [] })
    expect(orderError(['alder', 'mill'], t)).toMatch(/Pine Ridge/)
  })

  it('leaves a way to collect lumber when all racks have filled, with one train or two', () => {
    for (const commands of [baseline, opposing]) {
      const game = ready(commands, true)
      for (const { id } of game.trains) {
        expect(game.commit({ kind: 'order', engine: id, stops: ['alder', 'mill'] })).toBeUndefined()
      }
      for (let day = 0; day < 9; ++day) {
        game.dispatch()
        finish(game)
        expect(receivingSpace(game.state)).toBeGreaterThanOrEqual(0)
        game.accept()
      }
      expect(game.paper!.observation).toContain('Send lumber to Pine Ridge')
      expect(quantity(game.state.logs)).toBe(yardLimit)
      expect(quantity(game.state.lumber)).toBe(yardLimit)
      expect(game.trains.every(t => !t.cargo.length)).toBe(true)
      game.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill', 'pine'] })
      game.dispatch()
      finish(game)
      expect(game.paper!.units.lumber).toBeGreaterThan(0)
    }
  })

  it('preserves origin, processing history and orders through edits and rejects broken services', () => {
    const game = ready()
    expect(game.commit({ kind: 'order', engine: 'chestnut', stops: ['pine', 'pine'] })).toMatch(/different/)
    expect(game.commit({ kind: 'order', engine: 'chestnut', stops: ['pine', 'alder'] })).toMatch(/sawmill/)
    game.commit({ kind: 'order', engine: 'chestnut', stops: ['mill', 'pine'] })
    expect(game.issue).toMatch(/forest/)
    expect(game.dispatch()).toBe(false)
    game.undo()
    game.dispatch()
    finish(game)
    game.accept()
    const cargo = structuredClone(game.trains[0]!.cargo)
    game.commit({ kind: 'mill', site: 'hollow' })
    expect(game.trains[0]!.cargo).toEqual(cargo)
    expect(game.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill'] })).toMatch(/Pine Ridge/)
    game.dispatch()
    finish(game)
    expect(game.paper!.deliveries[0]!.lot.processedAt).toEqual(cargo[0]!.processedAt)
    expect(game.paper!.deliveries[0]!.lot.paid).toHaveLength(2)
  })

  it('preserves unfinished station loading when stop order is edited and restored', () => {
    const control = ready(opposing), edited = ready(opposing)
    control.dispatch(); finish(control); control.accept()
    edited.dispatch(); finish(edited); edited.accept()
    // At Day 2 sunrise, Chestnut sits at the sawmill waiting for its second lumber bundle.
    expect(edited.trains[0]!.at).toBe('mill')
    expect(edited.trains[0]!.activity).toBe('supply')
    expect(quantity(edited.trains[0]!.cargo)).toBe(1)
    expect(edited.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'pine', 'mill'] })).toBeUndefined()
    expect(edited.commit({ kind: 'order', engine: 'chestnut', stops: ['alder', 'mill', 'pine'] })).toBeUndefined()
    expect(edited.trains[0]!.activity).toBe('supply')
    expect(edited.trains[0]!.next).toBe('mill')
    control.dispatch(); finish(control)
    edited.dispatch(); finish(edited)
    expect(edited.paper!.units.lumber).toBe(control.paper!.units.lumber)
    expect(edited.paper!.valuation).toBe(control.paper!.valuation)
  })
})
