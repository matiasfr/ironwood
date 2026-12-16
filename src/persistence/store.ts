import { z } from 'zod'
import { fingerprint } from '../sim/seed.ts'
import { cursorSchema, IncompatibleSave, restore, seal, type Cursor, type Envelope, type Restored, type Save } from './schema.ts'

// The callback is synchronous. All requests, including the compare and
// the writes it authorizes, belong to a single native transaction.
type Rows = Map<string, unknown>
type Put = (key: string, value: unknown) => void
type Access<T> = (read: Rows, put: Put) => T
export interface Driver {
  transaction<T>(keys: string[], mode: IDBTransactionMode, access: Access<T>): Promise<T>
}

export class MemoryDriver implements Driver {
  readonly rows: Rows = new Map()
  async transaction<T>(keys: string[], mode: IDBTransactionMode, access: Access<T>) {
    const pending: Rows = new Map()
    const result = access(new Map(keys.map(key => [key, structuredClone(this.rows.get(key))])), (key, value) => {
      if (mode !== 'readwrite') throw new Error('Read-only transaction')
      pending.set(key, structuredClone(value))
    })
    for (const [key, value] of pending) this.rows.set(key, value)
    return result
  }
}

const databaseName = 'ironwood'
const storeName = 'saves'
class IndexedDriver implements Driver {
  private connection?: Promise<IDBDatabase>

  private open() {
    this.connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(databaseName, 1)
      let blocked = false
      request.onblocked = () => {
        blocked = true
        reject(new Error('Close the other Ironwood tabs and retry.'))
      }
      request.onupgradeneeded = () => request.result.createObjectStore(storeName)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        if (blocked) { db.close(); return }
        db.onversionchange = db.onclose = () => { db.close(); this.connection = undefined }
        resolve(db)
      }
    }).catch(error => { this.connection = undefined; throw error })
    return this.connection
  }

  async transaction<T>(keys: string[], mode: IDBTransactionMode, access: Access<T>) {
    const db = await this.open()
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode, { durability: 'strict' })
      const rows: Rows = new Map(), table = tx.objectStore(storeName)
      let result: T, failure: unknown
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('The save was interrupted.'))
      let remaining = keys.length
      for (const key of keys) {
        const request = table.get(key)
        request.onsuccess = () => {
          rows.set(key, request.result)
          if (--remaining) return
          try {
            result = access(rows, (key, value) => { table.put(value, key) })
          } catch (error) {
            failure = error
            tx.abort()
          }
        }
      }
    })
  }
}

export class StaleSave extends Error {
  constructor() { super('Another tab saved a newer railway. Export this copy or reload the saved run.') }
}

type Slot = 0 | 1
type Pointer = {
  slot: Slot; runId: string; decision: number; checksum: string; receipt: boolean
  cursor?: Cursor; cursorCheck?: string
}
type Head = { generation: number; current: Pointer; previous?: Pointer; hasBackup: boolean }
export type Version = { generation: number; slot?: Slot }
export type Loaded = { version: Version; game?: Restored; fallback?: boolean; hasBackup: boolean }
const manifest = z.strictObject({
  generation: z.int().positive(), hasBackup: z.boolean(),
  current: z.object({ slot: z.literal([0, 1]) }).passthrough(),
  previous: z.object({ slot: z.literal([0, 1]) }).passthrough().optional(),
})
const keys = (slot: Slot) => ['campaign/' + slot, 'profile/' + slot]
const indexes = ['head', 'index-backup']
const all = [...indexes, ...keys(0), ...keys(1)]
const stamp = (checksum: string, cursor: Cursor) => fingerprint([checksum, cursor])
const versionOf = (head: Head, ref = head.current): Version => ({ generation: head.generation, slot: ref.slot })

// The two campaign slots need an independent record of which one was
// committed last. Never guess by comparing balances or journal lengths
// (imports, rewinds and replacements can all move those backwards).
function stableIndex(head: Head): Head {
  const { cursor: _cursor, cursorCheck: _stamp, ...current } = head.current
  return { ...head, current }
}

function writeHead(put: Put, next: Head) {
  const index = stableIndex(next)
  put('index-backup', { index, checksum: fingerprint(index) })
  put('head', next)
}

function readHead(rows: Rows) {
  const head = rows.get('head') as Head | undefined
  const backup = rows.get('index-backup') as { index?: Head; checksum?: string } | undefined
  if (backup?.index && manifest.safeParse(backup.index).success && fingerprint(backup.index) === backup.checksum) {
    if (!head || !manifest.safeParse(head).success || fingerprint(stableIndex(head)) !== backup.checksum) {
      return backup.index
    }
    return head
  }
  if (head === undefined) {
    if (all.some(key => rows.get(key) !== undefined)) throw new Error('The save index is unreadable.')
    return
  }
  if (!manifest.safeParse(head).success) throw new Error('The save index is unreadable.')
  return head
}

function verifyVersion(rows: Rows, expected: Version) {
  const head = readHead(rows)
  if (expected.generation !== (head?.generation ?? 0)) throw new StaleSave()
  const current = head?.current.slot === expected.slot ? head?.current : head?.previous
  if (head && (!current || current.slot !== expected.slot)) throw new StaleSave()
  return { head, current }
}

// Keep the profile out of the campaign row. The seal covers their union,
// so a torn or incorrectly paired generation can never be played.
function envelopeAt(rows: Rows, slot: Slot): Envelope {
  const row = rows.get('campaign/' + slot) as Omit<Envelope, 'profile'>
  const profile = rows.get('profile/' + slot) as Envelope['profile']
  if (!row || !profile) throw new Error('This save is incomplete.')
  const { schema, build, rules, contentHash, campaign, recovery, checksum } = row
  return { schema, build, rules, contentHash, campaign, profile, recovery, checksum }
}

function checked(rows: Rows, pointer: Pointer, departureOnly = false): Envelope {
  const data = envelopeAt(rows, pointer.slot)
  if (data.checksum !== pointer.checksum || data.campaign.runId !== pointer.runId ||
      data.campaign.journal.edits.length !== pointer.decision || !!data.recovery.pending !== pointer.receipt ||
      (!departureOnly && !!data.recovery.cursor !== !!pointer.cursor)) throw new Error('Invalid save pointer.')
  if (!departureOnly && pointer.cursor) {
    const cursor = cursorSchema.parse(pointer.cursor)
    if (pointer.cursorCheck !== stamp(data.checksum, cursor)) throw new Error('Damaged dispatch cursor.')
  }
  return data
}

function readGame(rows: Rows, pointer: Pointer): Restored {
  return restore(checked(rows, pointer), pointer.cursor)
}

export class SaveStore {
  private driver: Driver
  constructor(driver?: Driver) {
    this.driver = driver ?? (typeof window === 'undefined' ? new MemoryDriver() : new IndexedDriver())
  }

  private repair(head: Head, pointer: Pointer) {
    return this.driver.transaction(indexes, 'readwrite', (latest, put) => {
      const { current } = verifyVersion(latest, versionOf(head))
      if (!current || current.checksum !== head.current.checksum) throw new StaleSave()
      const next = { ...head, generation: head.generation + 1, current: pointer }
      writeHead(put, next)
      return versionOf(next)
    })
  }

  async load(): Promise<Loaded> {
    const rows = await this.driver.transaction(all, 'readonly', rows => rows)
    const head = readHead(rows)
    if (!head) return { version: { generation: 0 }, hasBackup: false }
    let game: Restored
    try {
      game = readGame(rows, head.current)
    } catch (error) {
      // An older tab must never overwrite a newer rules pack.
      if (error instanceof IncompatibleSave) throw error
      // The fast cursor is deliberately outside the immutable departure's
      // seal. Damage to this one field should cost progress, never a watch.
      let departure: { cursor: Cursor; game: Restored } | undefined
      try {
        const data = checked(rows, head.current, true)
        if (data.recovery.cursor) departure = { cursor: data.recovery.cursor, game: restore(data) }
      } catch (problem) {
        if (problem instanceof IncompatibleSave) throw problem
      }
      if (departure) {
        const { cursor, game } = departure
        const version = await this.repair(head, { ...head.current, cursor, cursorCheck: stamp(head.current.checksum, cursor) })
        return { version, game, fallback: true, hasBackup: head.hasBackup }
      }
      if (!head.previous) throw error
      return { version: versionOf(head, head.previous), game: readGame(rows, head.previous),
        fallback: true, hasBackup: head.hasBackup }
    }
    if (rows.get('head') !== head) {
      const version = await this.repair(head, head.current)
      return { version, game, fallback: true, hasBackup: head.hasBackup }
    }
    return { version: versionOf(head), game, hasBackup: head.hasBackup }
  }

  // Used only when the installed build cannot read the active save.
  async original() {
    return this.driver.transaction(all, 'readonly', rows => {
      const head = readHead(rows)
      if (!head) throw new Error('No original save found.')
      const data = envelopeAt(rows, head.current.slot)
      if (head.current.cursor) data.recovery.cursor = head.current.cursor
      const { checksum: _old, ...body } = data
      return JSON.stringify({ ...body, checksum: fingerprint(body) })
    })
  }

  async backup() {
    const data = await this.driver.transaction(['backup'], 'readonly', rows => rows.get('backup'))
    if (!data) throw new Error('There is no pre-import backup.')
    return restore(data)
  }

  async save(expected: Version, data: Save, mode: 'update' | 'launch' | 'import' = 'update'): Promise<Version> {
    const { profile, ...row } = seal(data)
    const { runId, journal } = data.campaign
    const cursor = data.recovery.cursor
    const decision = journal.edits.length, receipt = journal.phase === 'receipt'
    const read = mode === 'import' || !expected.generation ? all : indexes
    return this.driver.transaction(read, 'readwrite', (rows, put) => {
      const { head, current } = verifyVersion(rows, expected)
      if (current && mode === 'update') {
        // The only same-decision transition is a dispatch reaching sunset.
        if (runId !== current.runId || decision < current.decision) throw new StaleSave()
        if (decision === current.decision) {
          if (row.checksum === current.checksum) return expected
          if (!current.cursor || !receipt) throw new StaleSave()
        }
      }
      const slot = current?.slot === 0 ? 1 : 0
      const previous = current
      let hasBackup = head?.hasBackup ?? false
      if (mode === 'import' && previous) {
        const original = checked(rows, previous)
        if (previous.cursor) original.recovery.cursor = previous.cursor
        put('backup', seal(original))
        hasBackup = true
      }
      const pointer: Pointer = { slot, runId, decision, receipt, checksum: row.checksum }
      if (cursor) {
        pointer.cursor = cursor
        pointer.cursorCheck = stamp(row.checksum, cursor)
      }
      const next: Head = { generation: expected.generation + 1, current: pointer, previous, hasBackup }
      put('campaign/' + slot, row)
      put('profile/' + slot, profile)
      writeHead(put, next)
      return versionOf(next)
    })
  }

  // Cursor writes touch only the small index rows. Progress cannot move
  // backwards, advance a different attempt or reopen a frozen receipt.
  async cursor(expected: Version, progress: Cursor): Promise<Version> {
    const cursor = cursorSchema.parse(progress)
    return this.driver.transaction(indexes, 'readwrite', (rows, put) => {
      const { head, current } = verifyVersion(rows, expected)
      if (!head || !current?.cursor || current.cursor.attemptId !== cursor.attemptId ||
        current.cursor.tick > cursor.tick) throw new StaleSave()
      if (current.cursor.tick === cursor.tick && current.cursor.speed === cursor.speed) return expected
      const next: Head = { ...head, generation: head.generation + 1,
        current: { ...current, cursor, cursorCheck: stamp(current.checksum, cursor) },
        previous: current === head.current ? head.previous : undefined }
      writeHead(put, next)
      return versionOf(next)
    })
  }
}
