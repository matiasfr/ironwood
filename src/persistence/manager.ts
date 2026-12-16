import { firstVisit, type Charter } from '../content/companies.ts'
import { Session, type Cue } from '../session/session.ts'
import { hz } from '../sim/motion.ts'
import { capture, cursorFor, exportJSON, IncompatibleSave, type Restored, type Save } from './schema.ts'
import { emptyProfile, recordProfile } from './profile.ts'
import { SaveStore, StaleSave, type Version } from './store.ts'

// Run identity is local to persistence. It never seeds simulation or enters
// replay hashes. getRandomValues also works on an HTTP development origin.
function runId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('')
}

export class SaveManager {
  session: Session
  profile = emptyProfile()
  id = runId()
  version: Version = { generation: 0 }
  fallback = false
  hasBackup = false
  offline = false
  error = ''
  stale = false
  protectedSave = false
  replacing = false
  pending = 0
  durableTick = 0
  onChange: (cue?: Cue) => void = () => {}
  refresh: () => void = () => {}
  private queue = Promise.resolve()
  private store?: SaveStore
  private observed = 0
  private lastCursor = 0
  private lastSpeed = 1
  private durableRun?: string
  private durableAttempt?: string

  // Without a store a headless Controls fixture stays entirely synchronous.
  constructor(session = new Session(), store?: SaveStore) {
    this.store = store
    this.session = session
    this.bind({ session, runId: this.id, profile: this.profile })
  }

  static async open(store = new SaveStore(), charter: Charter = firstVisit) {
    const manager = new SaveManager(new Session(1830, charter), store)
    try {
      const saved = await store.load()
      manager.version = saved.version
      manager.hasBackup = saved.hasBackup
      manager.fallback = !!saved.fallback
      if (saved.game) manager.bind(saved.game)
      else await manager.commit(manager.capture(), 'launch')
    } catch (error) {
      manager.protectedSave = error instanceof IncompatibleSave
      manager.fail(error)
    }
    return manager
  }

  private bind({ session, runId, profile }: Restored) {
    this.session.onChange = () => {}
    this.session = session
    this.id = runId
    this.profile = profile
    this.observed = session.decisionNumber
    this.lastCursor = this.durableTick = session.ticks
    this.lastSpeed = session.speed
    if (this.version.generation) this.durableRun = runId
    this.durableAttempt = session.run && !session.completed ? cursorFor(session, runId).attemptId : undefined
    session.onChange = cue => {
      this.observe(cue)
      this.onChange(cue)
    }
  }

  private fail(reason: unknown) {
    this.stale = reason instanceof StaleSave
    this.error = this.stale || reason instanceof IncompatibleSave ? (reason as Error).message :
      reason instanceof Error && reason.name === 'QuotaExceededError' ? 'Storage full. Free space or export this run.' :
        'Could not save locally. Retry or export before leaving.'
    this.refresh()
  }

  private capture() { return capture(this.session, this.id, this.profile) }
  export() { return exportJSON(this.capture()) }
  original() { return this.store!.original() }
  backup() { return this.store!.backup() }
  settled() { return this.queue }

  private enqueue(write: () => Promise<void>) {
    if (!this.store || this.error) return
    this.pending++
    this.queue = this.queue.then(async () => {
      if (!this.error) await write()
    }).catch(error => this.fail(error)).finally(() => {
      this.pending--
      if (!this.pending) this.refresh()
    })
  }

  private async commit(save: Save, mode: 'update' | 'launch' | 'import') {
    const { cursor } = save.recovery
    if (mode === 'update' && cursor && cursor.attemptId === this.durableAttempt) {
      // Retry of a cursor after a quota failure, with the same departure.
      this.version = await this.store!.cursor(this.version, cursor)
    } else {
      const generation = this.version.generation
      this.version = await this.store!.save(this.version, save, mode)
      if (mode === 'import' && generation) this.hasBackup = true
    }
    this.durableRun = save.campaign.runId
    this.durableAttempt = cursor?.attemptId
    this.durableTick = cursor?.tick ?? save.campaign.journal.tick
    if (cursor && cursor.attemptId === cursorFor(this.session, this.id).attemptId) this.session.awaitingDeparture = false
  }

  private observe(cue?: Cue) {
    const s = this.session
    const changed = this.observed !== s.decisionNumber
    if (changed || cue === 'finish') {
      const restart = this.observed > s.decisionNumber
      if (restart) this.id = runId()
      this.observed = s.decisionNumber
      this.lastCursor = 0
      this.lastSpeed = s.speed
      this.profile = recordProfile(this.profile, this.id, s)
      if (cue === 'lever' && this.store && !this.offline) s.awaitingDeparture = true
      if (!this.store || this.error) return
      // Capture now. Another edit can arrive before the preceding
      // transaction completes, notably two consecutive draft picks.
      const save = this.capture()
      this.enqueue(() => this.commit(save, restart ? 'launch' : 'update'))
    } else if (s.run && !s.completed && (cue === 'pause' || this.lastSpeed !== s.speed || s.ticks - this.lastCursor >= 2 * hz * s.speed)) {
      this.flushCursor()
    }
  }

  flushCursor() {
    if (!this.store || this.error || this.replacing || !this.session.run || this.session.completed) return
    const cursor = cursorFor(this.session, this.id)
    this.lastCursor = cursor.tick
    this.lastSpeed = cursor.speed
    this.enqueue(async () => {
      this.version = await this.store!.cursor(this.version, cursor)
      this.durableTick = cursor.tick
    })
  }

  playOffline() {
    if (!this.error) return
    this.offline = true
    this.session.awaitingDeparture = false
    this.refresh()
  }

  async retry() {
    if (!this.error || this.stale || this.protectedSave || this.pending) return
    this.error = ''
    const save = this.capture()
    this.enqueue(async () => {
      await this.commit(save, this.durableRun === this.id ? 'update' : 'launch')
      this.offline = false
    })
    await this.queue
  }

  // The room pauses an active dispatch. Keep the current game in place
  // until the replacement and any pre-import backup have committed together.
  async replace(game: Restored, mode: 'launch' | 'import') {
    if (this.replacing || !this.store) return false
    if (mode === 'launch' && this.offline && this.error) {
      this.bind(game)
      this.durableRun = this.durableAttempt = undefined
      return true
    }
    if (this.error) return false
    this.replacing = true
    this.pending++
    this.refresh()
    const result = this.queue.then(async () => {
      if (this.error) return false
      await this.commit(capture(game.session, game.runId, game.profile), mode)
      this.bind(game)
      this.fallback = false
      return true
    }).catch(error => {
      this.fail(error)
      return false
    }).finally(() => {
      this.replacing = false
      this.pending--
      this.refresh()
    })
    this.queue = result.then(() => {})
    return result
  }

  launch(charter: Charter, seed: number) {
    return this.replace({ session: new Session(seed, charter), profile: this.profile, runId: runId() }, 'launch')
  }
}
