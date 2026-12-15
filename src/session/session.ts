import { type Edit, type Plan, type Circuit, circuits, dock, propose, section, startingPlan } from '../sim/network.ts'
import { type Run, depart, hashRun, tick, tickMs } from '../sim/motion.ts'

export type Speed = 1 | 2 | 4
export type Phase = 'planning' | 'running' | 'paused'
export type Cue = 'lever' | 'track' | 'stop' | 'finish' | 'pause' | 'resume' | 'reset' | 'switch'
type Command = { edit: Edit; previous?: Command }
type Revision = { plan: Plan; choice: number; latest?: Command }
export type Snapshot = { seed: number; edits: Edit[]; choice: number; tick: number }

export class Session {
  readonly seed: number
  readonly initial: Revision = { plan: startingPlan(), choice: 0 }
  private active = this.initial
  private undoStack: Revision[] = []
  private redoStack: Revision[] = []
  private departure?: Revision
  private accumulator = 0
  private previous = 0
  private odometer = 0
  private resting = dock(this.initial.plan)
  routes: Circuit[] = []
  run?: Run
  phase: Phase = 'planning'
  speed: Speed = 1
  completed = false
  lastHash = ''
  onChange: (cue?: Cue) => void = () => {}

  constructor(seed = 1830) {
    this.seed = seed
  }

  get plan() { return this.active.plan }
  get choice() { return this.active.choice }
  get planning() { return this.phase === 'planning' }
  get canUndo() { return this.planning && !!this.undoStack.length }
  get canRedo() { return this.planning && !!this.redoStack.length }
  get path() { return this.run?.route ?? this.resting }
  // Keep the rods in the same position across arrival, planning and restart.
  get travelled() { return this.odometer + (this.run ? this.distance : 0) }
  get distance() {
    if (!this.run) return this.resting.length - section(this.plan, 'departure').length
    return this.previous + (this.run.distance - this.previous) * this.accumulator / tickMs
  }

  private switchTo(revision: Revision, cue: Cue, routes = circuits(revision.plan)) {
    this.active = revision
    this.routes = routes
    this.completed = false
    this.onChange(cue)
  }

  commit(edit: Edit): string | undefined {
    if (!this.planning) return 'Finish the run before changing the railway.'
    const result = propose(this.plan, edit)
    if (!result.ok) return result.reason
    const routes = circuits(result.plan)
    const chosen = routes.findIndex(r => r.edges.includes(result.edge.id))
    this.undoStack.push(this.active)
    this.redoStack = []
    const latest = { edit: structuredClone(edit), previous: this.active.latest }
    this.switchTo({ plan: result.plan, choice: Math.max(0, chosen), latest }, 'track', routes)
  }

  undo() {
    if (!this.canUndo) return
    this.redoStack.push(this.active)
    this.switchTo(this.undoStack.pop()!, 'track')
  }

  redo() {
    if (!this.canRedo) return
    this.undoStack.push(this.active)
    this.switchTo(this.redoStack.pop()!, 'track')
  }

  reset() {
    if (!this.planning || this.plan === this.initial.plan) return
    this.undoStack.push(this.active)
    this.redoStack = []
    this.switchTo(this.initial, 'reset')
  }

  choose(choice: number) {
    if (!this.planning || !this.routes[choice]) return
    // Throwing the points is a cue for the interface, never for the rules.
    const thrown = choice !== this.choice
    this.active = { ...this.active, choice }
    this.onChange(thrown ? 'switch' : undefined)
  }

  dispatch() {
    if (!this.planning || !this.routes[this.choice]) return false
    this.departure = this.active
    this.run = depart(this.plan, this.seed, this.choice)
    this.previous = this.accumulator = 0
    this.phase = 'running'
    this.completed = false
    this.onChange('lever')
    return true
  }

  pause() {
    if (this.phase !== 'running') return
    this.phase = 'paused'
    this.onChange('pause')
  }

  resume() {
    if (this.phase !== 'paused') return
    this.phase = 'running'
    this.onChange('resume')
  }

  setSpeed(speed: Speed) {
    this.speed = speed
    this.onChange()
  }

  // A is a test circuit. End run abandons the whole preview, with no live edits.
  end() {
    if (!this.departure || !this.run) return
    this.completed = this.run.done
    if (this.completed) this.odometer += this.run.distance
    this.lastHash = hashRun(this.run)
    this.active = this.departure
    this.departure = this.run = undefined
    this.phase = 'planning'
    this.onChange(this.completed ? 'finish' : 'reset')
  }

  advance(elapsedMs: number) {
    if (!this.run || this.phase !== 'running') return
    let factor: number = this.speed
    if (import.meta.env?.MODE === 'verification' && this.speed === 4) {
      const boost = (globalThis as { __fastSim?: number }).__fastSim
      if (typeof boost === 'number' && boost > 1) factor *= boost
    }
    this.accumulator += Math.min(250, Math.max(0, elapsedMs)) * factor
    while (this.accumulator >= tickMs) {
      this.accumulator -= tickMs
      this.previous = this.run.distance
      tick(this.run)
      if (this.run.done) { this.end(); break }
      if (this.run.dwell === 30) this.onChange('stop')
      else if (this.run.ticks % 10 === 0) this.onChange()
    }
  }

  snapshot(): Snapshot {
    const { latest, choice } = this.departure ?? this.active
    const edits: Edit[] = []
    for (let command = latest; command; command = command.previous) edits.push(structuredClone(command.edit))
    return { seed: this.seed, edits: edits.reverse(), choice, tick: this.run?.ticks ?? 0 }
  }

  static recover(snapshot: Snapshot) {
    const session = new Session(snapshot.seed)
    for (const edit of snapshot.edits) {
      const error = session.commit(edit)
      if (error) throw new Error(error)
    }
    if (!Number.isSafeInteger(snapshot.tick) || snapshot.tick < 0 || !session.routes[snapshot.choice]) {
      throw new Error('Invalid departure')
    }
    session.choose(snapshot.choice)
    if (!session.dispatch()) throw new Error('Invalid departure')
    for (let i = 0; i < snapshot.tick; i++) {
      if (!session.run) throw new Error('Tick beyond arrival')
      session.advance(tickMs)
    }
    session.pause()
    return session
  }
}
