import { describe, it, expect } from 'vitest'
import { Session, type Speed, type Cue } from '../src/session/session.ts'
import { hashRun, tickMs } from '../src/sim/motion.ts'
import { gap } from '../src/sim/network.ts'
import { replay } from '../src/sim/replay.ts'
import { fingerprint, next, stream } from '../src/sim/seed.ts'

function ready() {
  const game = new Session(1830)
  expect(game.commit({ ...gap, bend: 1000 })).toBeUndefined()
  return game
}

function finish(game: Session) {
  for (let i = 0; i < 200 && game.run; ++i) game.advance(250)
  expect(game.completed).toBe(true)
  return game.lastHash
}

describe('Planning and the committed test trip', () => {
  it('rejects a disconnected departure and invalid edits without changing history', () => {
    const game = new Session()
    expect(game.dispatch()).toBe(false)
    expect(game.commit({ ...gap, bend: 4000 })).toBeTruthy()
    expect(game.canUndo).toBe(false)
    expect(game.plan).toBe(game.initial.plan)
    game.commit(gap)
    game.undo()
    expect(game.commit({ kind: 'remove', id: 'depot' })).toBeTruthy()
    expect(game.canRedo).toBe(true)
    game.redo()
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
    for (let i = 0; i < 152; i++) game.undo()
    expect(game.canUndo).toBe(false)
    expect(game.plan).toBe(game.initial.plan)
    for (let i = 0; i < 152; i++) game.redo()
    expect(game.plan).toBe(before)
    expect(game.choice).toBe(1)
    game.undo()
    game.commit({ kind: 'remove', id: 's1' })
    expect(game.canRedo).toBe(false)
    expect(game.dispatch()).toBe(false)
  })

  it('locks plan and route changes, freezes in place, and abandons to the original plan', () => {
    const game = ready()
    game.commit({ ...gap, bend: -1400 })
    const plan = game.plan
    game.dispatch()
    game.advance(125)
    expect(game.run!.ticks).toBe(2)
    expect(game.distance).toBeGreaterThan(0)
    for (const phase of ['running', 'paused']) {
      expect(game.phase).toBe(phase)
      expect(game.canUndo || game.canRedo).toBe(false)
      game.reset()
      game.undo()
      game.choose(0)
      expect(game.dispatch()).toBe(false)
      expect(game.commit({ kind: 'remove', id: 's1' })).toBeTruthy()
      expect(game.plan).toBe(plan)
      expect(game.choice).toBe(1)
      game.pause()
      const visual = game.distance
      game.advance(2e6)
      expect(game.distance).toBe(visual)
      expect(game.run!.ticks).toBe(2)
    }
    game.resume()
    game.advance(25)
    expect(game.run!.ticks).toBe(3)
    game.end()
    expect(game.plan).toBe(plan)
    expect(game.planning && game.canUndo && !game.completed).toBe(true)
  })

  it('matches the same seeded CLI trace through pause, speed changes, restart and recovery', () => {
    const game = ready()
    const commands: Cue[] = []
    game.onChange = cue => { if (cue) commands.push(cue) }
    const baseline = replay(game.seed)
    for (const speed of [1, 2, 4] as Speed[]) {
      game.setSpeed(speed)
      game.dispatch()
      const hashes = [hashRun(game.run!)]
      for (let step = 0; game.run && step < 1000; ++step) {
        game.advance(tickMs / speed)
        if (game.run && game.run.ticks % 20 === 0) hashes.push(hashRun(game.run))
      }
      expect([...hashes, game.lastHash]).toEqual(baseline.hashes)
      expect(game.completed).toBe(true)
    }
    expect(commands).toEqual(Array(3).fill(['lever', 'stop', 'finish']).flat())
    game.dispatch()
    game.advance(250)
    game.setSpeed(1)
    while (!game.run!.dwell && game.run!.ticks < 500) game.advance(tickMs)
    expect(game.run!.dwell).toBe(30)
    const recovered = Session.recover(JSON.parse(JSON.stringify(game.snapshot())))
    expect(recovered.phase).toBe('paused')
    expect(hashRun(recovered.run!)).toBe(hashRun(game.run!))
    recovered.resume()
    game.setSpeed(2)
    expect(finish(game)).toBe(finish(recovered))
    expect(game.lastHash).toBe(baseline.hashes.at(-1))
  })

  it('keeps the departure independent of mutable edit requests and discarded snapshots', () => {
    const game = new Session()
    const edit = { ...gap, bend: 700 }
    game.commit(edit)
    const before = fingerprint(game.snapshot())
    edit.bend = 3000
    game.snapshot().edits.length = 0
    expect(fingerprint(game.snapshot())).toBe(before)
    expect(() => Session.recover({ ...game.snapshot(), tick: -1 })).toThrow()
    expect(() => Session.recover({ ...game.snapshot(), tick: 9000 })).toThrow()
    expect(() => Session.recover({ ...game.snapshot(), choice: 2 })).toThrow()
    expect(() => Session.recover({ ...game.snapshot(), edits: [edit] })).toThrow()
  })

  it('holds the final wheel phase through planning, a new departure and a pause', () => {
    const game = ready()
    game.dispatch()
    const length = game.run!.route.length
    finish(game)
    game.advance(250)
    expect(game.travelled).toBe(length)
    game.dispatch()
    expect(game.travelled).toBe(length)
    game.advance(200)
    const d = game.travelled
    expect(d).toBeGreaterThan(length)
    game.pause()
    game.advance(200)
    expect(game.travelled).toBe(d)
  })

  it('never includes cosmetic activity or a wall-clock gap in the rules', () => {
    const game = ready()
    game.dispatch()
    game.advance(600000)
    expect(game.run!.ticks).toBe(5)
    const state = hashRun(game.run!)
    let rng = stream(game.seed, 'cosmetics')
    expect(rng).not.toBe(game.run!.rng)
    for (let i = 0; i < 20000; ++i) rng = next(rng)
    expect(hashRun(game.run!)).toBe(state)
    expect(replay(game.seed + 1).hashes.at(-1)).not.toBe(finish(game))
  })
})
