import { freight, rulesHash, type EngineId } from '../content/freight.ts'
import { type Edit, dock, propose } from '../sim/network.ts'
import { type Train, type Run, tick, nextDay, startDay } from '../sim/day.ts'
import { tickMs } from '../sim/motion.ts'
import { hashRun } from '../sim/replay.ts'
import { type Revision, type Command, beginPlan, changePlan, routeIssue, quoteTrack } from '../sim/planning.ts'
import { receipt, type Receipt } from '../sim/receipt.ts'

export type Speed = 1 | 2 | 4
export type Phase = 'planning' | 'running' | 'paused' | 'receipt'
export type Cue = 'lever' | 'track' | 'stop' | 'finish' | 'pause' | 'resume' | 'reset' | 'switch' | 'delivery' | 'load'
type Action = { command: Command; previous?: Action }
type PlanStep = Revision & { latest?: Action }
export type Snapshot = { seed: number; content: string; days: Command[][]; edits: Command[]; tick: number }

function commands(step: PlanStep) {
  const edits: Command[] = []
  for (let action = step.latest; action; action = action.previous) edits.push(structuredClone(action.command))
  return edits.reverse()
}

export class Session {
  readonly seed: number
  initial: PlanStep
  private active: PlanStep
  private undoStack: PlanStep[] = []
  private redoStack: PlanStep[] = []
  private departure?: PlanStep
  private days: Command[][] = []
  private accumulator = 0
  private previous = new Map<EngineId, number>()
  private resting = dock(beginPlan(0).plan)
  run?: Run
  paper?: Receipt
  phase: Phase = 'planning'
  speed: Speed = 1
  lastHash = ''
  onChange: (cue?: Cue) => void = () => {}

  constructor(seed = 1830) {
    this.seed = seed
    this.active = this.initial = beginPlan(seed)
  }

  get revision() { return this.active }
  get plan() { return this.active.plan }
  get choice() { return this.active.choice }
  get routes() { return this.active.routes }
  get issue() { return routeIssue(this.active) }
  get planning() { return this.phase === 'planning' }
  get canUndo() { return this.planning && !!this.undoStack.length }
  get canRedo() { return this.planning && !!this.redoStack.length }
  get state() { return this.run?.state ?? this.active.state }
  get service() { return this.active.service }
  get trains() { return this.state.trains }
  get ticks() { return this.run?.ticks ?? 0 }
  get completed() { return this.phase === 'receipt' }
  get path() { return this.service?.roads.chestnut ?? this.resting }
  get travelled() { return this.mileage(this.trains[0]!) }
  get distance() { return this.position(this.trains[0]!) }
  get alpha() { return this.run && !this.completed ? this.accumulator / tickMs : 1 }

  mileage(train: Train) {
    const now = train.travelled, before = this.previous.get(train.id) ?? now
    return before + (now - before) * this.alpha
  }

  position(train: Train) {
    if (!this.service) return this.resting.length - 3500 + 233
    return train.distance - (train.travelled - this.mileage(train))
  }

  quote(edit: Edit) {
    const result = propose(this.plan, edit)
    if (!result.ok) return result
    const quote = quoteTrack(this.active, edit, result)
    if (quote.price > 0 && quote.price > this.state.cash) {
      return { ok: false as const, reason: 'Not enough cash to lay this track.', edge: result.edge }
    }
    const trial = changePlan(this.active, edit, result)
    if (!trial.ok) return { ...trial, edge: result.edge }
    return { ...result, ...quote }
  }

  private switchTo(revision: PlanStep, cue: Cue) {
    this.active = revision
    this.onChange(cue)
  }

  commit(command: Command): string | undefined {
    if (!this.planning) return 'Finish the working day before changing the railway.'
    if (command.kind === 'route' && command.choice === this.choice) { this.onChange(); return }
    const result = changePlan(this.active, command)
    if (!result.ok) return result.reason
    this.undoStack.push(this.active)
    this.redoStack = []
    const latest = { command: structuredClone(command), previous: this.active.latest }
    this.switchTo({ ...result.revision, latest }, command.kind === 'route' ? 'switch' : 'track')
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
    if (!this.planning || this.active === this.initial) return
    this.undoStack.push(this.active)
    this.redoStack = []
    this.switchTo(this.initial, 'reset')
  }

  choose(choice: number) {
    return this.commit({ kind: 'route', choice })
  }

  dispatch() {
    if (!this.planning || this.issue || !this.active.service) return false
    this.departure = this.active
    this.run = startDay(this.state, this.active.service)
    this.accumulator = 0
    this.previous.clear()
    this.phase = 'running'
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

  accept() {
    if (!this.completed || !this.run?.done || !this.departure) return false
    this.days.push(commands(this.departure))
    this.initial = this.active = beginPlan(this.seed, this.departure, nextDay(this.run))
    this.undoStack = []
    this.redoStack = []
    this.previous.clear()
    this.departure = this.run = undefined
    this.phase = 'planning'
    this.speed = 1
    this.onChange('reset')
    return true
  }

  advance(elapsedMs: number) {
    if (!this.run || this.phase !== 'running') return
    let factor: number = this.speed
    let until = freight.dayTicks
    if (import.meta.env?.MODE === 'verification') {
      // The screenshot harness can stop a frame at a specific transfer. All
      // intervening ticks still execute. Vite erases this block in production.
      const { __fastSim: boost, __holdAtTick: hold } = globalThis as { __fastSim?: number; __holdAtTick?: number }
      if (this.speed === 4 && typeof boost === 'number' && boost > 1) factor *= boost
      if (hold !== undefined && Number.isSafeInteger(hold)) until = hold
      if (this.ticks >= until) return
    }
    this.accumulator = Math.min(this.accumulator + Math.min(250, Math.max(0, elapsedMs)) * factor, (until - this.ticks) * tickMs)
    const run = this.run
    let cue: Cue | undefined, refresh = false
    while (this.accumulator >= tickMs) {
      this.accumulator -= tickMs
      for (const t of this.trains) this.previous.set(t.id, t.travelled)
      const calls = run.calls.length, entries = run.ledger.entries.length
      const loaded = run.stats.chestnut.loaded + run.stats.kestrel.loaded
      tick(run)
      if (run.done) {
        this.phase = 'receipt'
        this.accumulator = 0
        this.lastHash = hashRun(run)
        this.paper = receipt(run, this.paper)
        this.onChange('finish')
        return
      }
      if (run.calls.length > calls) cue = 'stop'
      else if (run.ledger.entries.length > entries && run.ledger.entries.at(-1)!.kind === 'freight') cue = 'delivery'
      else if (run.stats.chestnut.loaded + run.stats.kestrel.loaded > loaded) cue ??= 'load'
      if (run.ticks % 5 === 0 || this.trains.some(t => t.since === this.state.elapsed)) refresh = true
    }
    if (cue || refresh || run.ticks === until) this.onChange(cue)
  }

  snapshot(): Snapshot {
    return { seed: this.seed, content: rulesHash, days: structuredClone(this.days),
      edits: commands(this.departure ?? this.active), tick: this.ticks }
  }

  static recover(snapshot: Snapshot) {
    if (snapshot.content !== rulesHash || !Number.isSafeInteger(snapshot.tick) || snapshot.tick < 0 ||
      snapshot.tick > freight.dayTicks) throw new Error('Invalid departure')
    const session = new Session(snapshot.seed)
    for (const edits of [...snapshot.days, snapshot.edits]) {
      for (const edit of edits) {
        const issue = session.commit(edit)
        if (issue) throw new Error(issue)
      }
      if (!session.dispatch()) throw new Error('Invalid departure')
      const last = edits === snapshot.edits
      for (let i = 0; i < (last ? snapshot.tick : freight.dayTicks); i++) session.advance(tickMs)
      if (!last) session.accept()
    }
    session.pause()
    return session
  }
}
