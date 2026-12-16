import { company, eraAt, hasHarbor, hasTerrace, lastEra, picksPerDay, slotCount, type Pin, type Badge, type EventId } from '../content/company.ts'
import { classic, companies, difficulties, targetFor, type Charter } from '../content/companies.ts'
import { generatePassengers, goldenState } from '../sim/passengers.ts'
import { markVeterans } from '../sim/history.ts'
import { draw, eventResult, rotate, stretch, targetMet } from '../sim/company.ts'
import { fingerprint } from '../sim/seed.ts'
import { dailyGrant, freight, rulesHash, type EngineId } from '../content/freight.ts'
import { type Edit, dock } from '../sim/network.ts'
import { type Train, type Railway, type Run, tick, demandLimit, nextDay, startDay, startingRailway } from '../sim/day.ts'
import { tickMs } from '../sim/motion.ts'
import { hashRun, outcomeContent, outcomeState } from '../sim/replay.ts'
import { type Revision, type Command, beginPlan, changePlan, routeIssue, previewTrack } from '../sim/planning.ts'
import { receipt, type Receipt } from '../sim/receipt.ts'

export type Speed = 1 | 2 | 4
export type DecisionPhase = 'newspaper' | 'event' | 'draft' | 'rescue' | 'victory' | 'defeat'
export type Phase = 'planning' | 'running' | 'paused' | 'receipt' | DecisionPhase
export type Cue = 'lever' | 'track' | 'stop' | 'finish' | 'pause' | 'resume' | 'reset' | 'switch' | 'delivery' | 'load' | 'award' |
  'badge' | 'rewind' | 'newspaper' | 'victory' | 'restructure'
type Decision =
  | { kind: 'event'; id: EventId }
  | { kind: 'draft'; id?: Badge; replace?: number }
  | { kind: 'rescue'; sacrifice: string }
  | { kind: 'dispatch'; speed: Speed }
  | { kind: 'accept' | 'rewind' | 'newspaper' | 'undo' | 'redo' | 'reset' }
export type Snapshot = Charter & { seed: number; content: string; edits: (Decision | Command)[]; tick: number; phase: Phase; speed: Speed }
type RecordDay = Pick<Receipt, 'day' | 'era' | 'eraDay' | 'growth' | 'rescue' | 'event' | 'net' | 'valuation'> &
  { cash: number; skipCash: number; badges: Pin[]; hash: string; grant: number }

export class Session {
  readonly seed: number
  initial: Revision
  private active: Revision
  private undoStack: Revision[] = []
  private redoStack: Revision[] = []
  private departure?: { revision: Revision; paper?: Receipt; hash: string; speed: Speed }
  private actions: Snapshot['edits'] = []
  readonly records: RecordDay[] = []
  rewinds: number
  rescues: number
  // Only a platform with durable storage attaches a departure barrier.
  awaitingDeparture = false
  private accumulator = 0
  private previous = new Map<EngineId, number>()
  private resting = dock(beginPlan(0).plan)
  run?: Run
  paper?: Receipt
  phase: Phase = 'event'
  speed: Speed = 1
  lastHash = ''
  onChange: (cue?: Cue) => void = () => {}

  constructor(seed = 1830, charter: Charter = classic) {
    if (!Number.isSafeInteger(seed)) throw new Error('Invalid seed')
    this.seed = seed
    this.active = this.initial = beginPlan(seed, undefined, startingRailway(seed, charter))
    this.rewinds = this.mode.rewinds
    this.rescues = this.mode.rescues
  }

  get charter(): Charter { return { companyId: this.state.companyId, difficulty: this.state.difficulty } }
  get operator() { return companies[this.state.companyId] }
  get mode() { return difficulties[this.state.difficulty] }
  get sandbox() { return this.state.difficulty === 'sandbox' }
  get watch() { return this.sandbox || this.rewinds > 0 }
  get rescueAvailable() { return this.rescues > 0 }
  get grant() { return dailyGrant(this.state.difficulty) }
  get decisionNumber() { return this.actions.length }
  get lastDecision() { return this.actions.at(-1)?.kind }
  get departureState() { return this.departure?.revision.state }

  get decision(): DecisionPhase | undefined {
    const phase = this.phase
    if (phase !== 'planning' && phase !== 'running' && phase !== 'paused' && phase !== 'receipt') return phase
  }
  get company() { return this.state.company }
  get era() {
    const era = this.company.era
    return { ...eraAt(era), target: targetFor(this.state.difficulty, era) }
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
    return previewTrack(this.active, edit)
  }

  quoteRoute(choice: number) {
    return changePlan(this.active, { kind: 'route', choice })
  }

  private switchTo(revision: Revision, cue: Cue) {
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
    this.actions.push(structuredClone(command))
    this.switchTo(result.revision, command.kind === 'route' ? 'switch' : command.kind === 'swap' ? 'badge' : 'track')
  }

  undo() {
    if (!this.canUndo) return
    this.actions.push({ kind: 'undo' })
    this.redoStack.push(this.active)
    this.switchTo(this.undoStack.pop()!, 'track')
  }

  redo() {
    if (!this.canRedo) return
    this.actions.push({ kind: 'redo' })
    this.undoStack.push(this.active)
    this.switchTo(this.redoStack.pop()!, 'track')
  }

  reset() {
    if (!this.planning || this.active === this.initial) return
    this.actions.push({ kind: 'reset' })
    this.undoStack.push(this.active)
    this.redoStack = []
    this.switchTo(this.initial, 'reset')
  }

  choose(choice: number) {
    return this.commit({ kind: 'route', choice })
  }

  dispatch() {
    if (!this.planning || this.issue || !this.active.service) return false
    this.actions.push({ kind: 'dispatch', speed: this.speed })
    this.departure = { revision: this.active, paper: this.paper, hash: this.lastHash, speed: this.speed }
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

  // The book rolls back, the watch does not. The planning stacks stay
  // untouched while an immutable departure is running.
  rewind() {
    if (!this.completed || !this.departure || !this.watch) return false
    this.actions.push({ kind: 'rewind' })
    if (!this.sandbox) this.rewinds--
    this.active = this.departure.revision
    this.paper = this.departure.paper
    this.lastHash = this.departure.hash
    this.clearRun('planning', this.departure.speed)
    this.onChange('rewind')
    return true
  }

  private clearRun(phase: Phase, speed: Speed = 1) {
    this.run = this.departure = undefined
    this.previous.clear()
    this.accumulator = 0
    this.phase = phase
    this.speed = speed
  }

  protected openDay(state: Railway, phase: Phase, cue: Cue = 'reset') {
    this.initial = this.active = beginPlan(this.seed, this.active, state)
    this.undoStack = []
    this.redoStack = []
    this.clearRun(phase)
    this.onChange(cue)
  }

  accept() {
    const { run, paper } = this
    if (!this.completed || !run?.done || !this.departure || !paper) return false
    const c = run.state.company
    const event = eventResult(c, paper)
    const reward = event?.reward ?? 0
    const due = c.day === this.era.days
    const passed = targetMet(run.state)
    const closing = due && !this.sandbox && (!passed || lastEra(c.era))
    const grant = closing ? 0 : this.grant
    this.actions.push({ kind: 'accept' })
    this.records.push({ day: paper.day, era: c.era, eraDay: c.day, rescue: c.rescue, event,
      net: paper.net, growth: paper.growth, valuation: paper.valuation, skipCash: paper.skipCash, badges: [...c.badges],
      cash: paper.closingCash + reward, hash: this.lastHash, grant })
    if (closing) {
      const state = structuredClone(run.state)
      state.cash += reward
      this.openDay(state, passed ? 'victory' : this.rescueAvailable ? 'rescue' : 'defeat',
        passed ? 'victory' : 'restructure')
      return true
    }

    const state = nextDay(run, grant), next = state.company
    state.cash += reward
    next.stretch = Math.max(c.era > 0 && c.day === 1 ? 0 : c.stretch, stretch(run.state))
    const changingEra = due && !lastEra(c.era)
    if (changingEra) {
      next.era++
      next.base = state.valuation
      next.day = 1
      next.rescue = false
      delete next.event
      if (hasHarbor(next.era)) state.quayOrders = company.quay.orders
      if (hasTerrace(next.era) && !state.golden) {
        state.golden = goldenState()
        generatePassengers(state, true)
      }
      markVeterans(state)
      this.rewinds = this.mode.rewinds
    } else next.day++
    rotate(next)
    next.picks = picksPerDay(next.era)
    draw(state)
    this.openDay(state, changingEra ? 'newspaper' : 'draft', changingEra ? 'newspaper' : 'reset')
    return true
  }

  readNews() {
    if (this.phase !== 'newspaper') return false
    this.actions.push({ kind: 'newspaper' })
    this.phase = 'event'
    this.onChange('award')
    return true
  }

  selectEvent(id: EventId) {
    if (this.phase !== 'event' || !this.era.events.includes(id)) return false
    this.actions.push({ kind: 'event', id })
    this.company.event = id
    this.phase = this.company.draft.length ? 'draft' : 'planning'
    this.onChange('award')
    return true
  }

  draft(id?: Badge, replace?: number) {
    if (this.phase !== 'draft') return false
    const c = this.company
    if (!c.picks) return false
    if (id === undefined) {
      if (replace !== undefined) return false
      // Opening capital, spendable before dispatch. Replaying the day's
      // ledger never applies it again, even after using the pocket watch.
      this.state.cash += company.skipCash
      c.skipCash += company.skipCash
    } else {
      if (!c.draft.includes(id)) return false
      const slot = c.badges.findIndex(p => p.id === id)
      const owned = c.badges[slot]
      if (owned) {
        if (owned.rank === 3 || replace !== undefined) return false
        c.badges[slot] = { id, rank: owned.rank === 1 ? 2 : 3 }
      } else if (c.badges.length === slotCount(c.era)) {
        if (replace === undefined || !Number.isInteger(replace) || !c.badges[replace]) return false
        c.badges[replace] = { id, rank: 1 }
      } else {
        if (replace !== undefined) return false
        c.badges.push({ id, rank: 1 })
      }
    }
    this.actions.push({ kind: 'draft', id, replace })
    if (--c.picks) draw(this.state)
    else {
      c.draft = []
      this.phase = 'planning'
    }
    this.onChange(id !== undefined ? 'badge' : 'award')
    return true
  }

  get sacrifices() {
    if (this.phase !== 'rescue' || !this.rescueAvailable) return []
    const options = this.company.badges.map(({ id }) => ({ id: String(id), kind: 'badge' as const }))
    const engine = { kind: 'engine', buy: false } as const
    const auction = changePlan(this.active, engine)
    const canSell = auction.ok && !routeIssue(auction.revision)
    // The mortgage is an unconditional liability. Negative cash restricts
    // new purchases but never blocks operation of the already valid line.
    return [...options, ...(canSell ? [{ id: 'auction', kind: 'auction' as const }] : []),
      { id: 'mortgage', kind: 'mortgage' as const }]
  }

  restructure(sacrifice: string) {
    const option = this.sacrifices.find(o => o.id === sacrifice)
    if (!option) return false
    const state = structuredClone(this.state), c = state.company
    if (option.kind === 'auction') {
      const sale = changePlan(this.active, { kind: 'engine', buy: false })
      if (!sale.ok || routeIssue(sale.revision)) return false
      this.active = sale.revision
      state.trains = sale.revision.state.trains
    } else if (option.kind === 'badge') {
      if (c.surrendered) (c.earlierSurrenders ??= []).push(c.surrendered)
      c.surrendered = c.badges.find(p => p.id === sacrifice)?.id
      c.badges = c.badges.filter(p => p.id !== sacrifice)
    } else state.cash -= company.rescueCost
    state.day++
    state.demand = demandLimit(state)
    generatePassengers(state, true)
    if (hasHarbor(c.era)) state.quayOrders = company.quay.orders
    c.skipCash = 0
    c.rescue = true
    delete c.hire
    this.rescues--
    this.actions.push({ kind: 'rescue', sacrifice })
    this.openDay(state, 'planning', 'restructure')
    return true
  }

  restart() {
    if (this.phase !== 'victory' && this.phase !== 'defeat') return false
    this.initial = this.active = beginPlan(this.seed, undefined, startingRailway(this.seed, this.charter))
    this.records.length = 0
    this.actions = []
    this.undoStack = []
    this.redoStack = []
    this.paper = undefined
    this.rewinds = this.mode.rewinds
    this.rescues = this.mode.rescues
    this.lastHash = ''
    this.clearRun('event')
    this.onChange('reset')
    return true
  }

  get resultHash() {
    // Include unused construction too. Two same-price curves can leave the
    // active service identical while creating different future railways.
    return fingerprint([outcomeContent(this.state), this.seed, this.phase, this.records, outcomeState(this.state),
      this.plan.anchors, this.plan.edges.map(e => [e.id, e.a, e.b, e.bend, e.samples]),
      this.trains.map(t => this.service?.roads[t.id].key)])
  }

  private sunset(run: Run) {
    this.phase = 'receipt'
    this.accumulator = 0
    this.lastHash = hashRun(run)
    this.paper = receipt(run, this.paper)
    this.onChange('finish')
  }

  advance(elapsedMs: number) {
    if (!this.run || this.phase !== 'running' || this.awaitingDeparture) return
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
      const loaded = this.trains.reduce((n, t) => n + run.stats[t.id].loaded, 0)
      tick(run)
      if (run.done) return this.sunset(run)
      if (run.calls.length > calls) cue = 'stop'
      else if (run.ledger.entries.length > entries && run.ledger.entries.at(-1)!.kind === 'freight') cue = 'delivery'
      else if (this.trains.reduce((n, t) => n + run.stats[t.id].loaded, 0) > loaded) cue ??= 'load'
      if (run.ticks % 5 === 0 || this.trains.some(t => t.since === this.state.elapsed)) refresh = true
    }
    if (cue || refresh || run.ticks === until) this.onChange(cue)
  }

  snapshot(): Snapshot {
    return { ...this.charter, seed: this.seed, content: rulesHash, edits: structuredClone(this.actions), tick: this.ticks, phase: this.phase, speed: this.speed }
  }

  // Replay only confirmed commands. No playback clock, presentation or test speed hook. A rewind
  // and its consumed allowance remain in this journal. No GPU or clock needed.
  static recover(snapshot: Snapshot) {
    if (snapshot.content !== rulesHash || ![1, 2, 4].includes(snapshot.speed) || !Number.isSafeInteger(snapshot.tick) || snapshot.tick < 0 ||
      snapshot.tick > freight.dayTicks || !Number.isSafeInteger(snapshot.seed)) throw new Error('Invalid departure')
    const s = new Session(snapshot.seed, { companyId: snapshot.companyId, difficulty: snapshot.difficulty })
    const until = (cursor: number) => {
      if (s.phase !== 'running' || !s.run) return
      while (!s.run.done && s.run.ticks < cursor) tick(s.run)
      if (s.run.done) s.sunset(s.run)
    }
    for (const cmd of snapshot.edits) {
      let ok: boolean
      switch (cmd.kind) {
        case 'event': ok = s.selectEvent(cmd.id); break
        case 'draft': ok = s.draft(cmd.id, cmd.replace); break
        case 'rescue': ok = s.restructure(cmd.sacrifice); break
        case 'newspaper': ok = s.readNews(); break
        case 'dispatch':
          if (![1, 2, 4].includes(cmd.speed)) throw new Error('Invalid departure speed')
          s.speed = cmd.speed
          ok = s.dispatch()
          break
        case 'accept': until(freight.dayTicks); ok = s.accept(); break
        case 'rewind': until(freight.dayTicks); ok = s.rewind(); break
        case 'undo': ok = s.canUndo; s.undo(); break
        case 'redo': ok = s.canRedo; s.redo(); break
        case 'reset': ok = s.planning && s.active !== s.initial; s.reset(); break
        default: ok = !s.commit(cmd as Command)
      }
      if (!ok) throw new Error('Invalid departure decision')
    }
    until(snapshot.tick)
    s.speed = snapshot.speed
    if (snapshot.phase === 'paused') s.pause()
    if (s.ticks !== snapshot.tick || s.phase !== snapshot.phase) throw new Error('Invalid dispatch cursor')
    s.pause()
    return s
  }
}
