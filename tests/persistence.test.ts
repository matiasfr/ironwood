import { describe, expect, it, vi } from 'vitest'
import { classic, firstVisit } from '../src/content/companies.ts'
import { buildId } from '../src/content/table.ts'
import { rulesHash, rulesVersion } from '../src/content/freight.ts'
import { Session } from '../src/session/session.ts'
import { SaveManager } from '../src/persistence/manager.ts'
import { emptyProfile, recordProfile } from '../src/persistence/profile.ts'
import { capture, cursorFor, exportJSON, importJSON, maxBytes, restore, seal } from '../src/persistence/schema.ts'
import { MemoryDriver, SaveStore, StaleSave } from '../src/persistence/store.ts'
import { baseline, hashRun } from '../src/sim/replay.ts'
import { fingerprint } from '../src/sim/seed.ts'
import { campaign } from '../tools/campaign.ts'

function setup(s: Session) {
  expect(s.selectEvent('fair')).toBe(true)
  for (const cmd of baseline) expect(s.commit(cmd)).toBeUndefined()
}
function until(s: Session, tick: number) {
  for (let k = 0; k < 900 && s.ticks < tick; k++) s.advance(50 / s.speed)
  expect(s.ticks).toBe(tick)
}
async function open() {
  const driver = new MemoryDriver(), store = new SaveStore(driver)
  const manager = await SaveManager.open(store)
  const session = manager.session
  setup(session)
  await manager.settled()
  return { driver, store, manager, session }
}
async function dispatch(manager: SaveManager) {
  expect(manager.session.dispatch()).toBe(true)
  manager.session.advance(200)
  expect(manager.session.ticks).toBe(0)
  await manager.settled()
  expect(manager.error).toBe('')
  expect(manager.session.awaitingDeparture).toBe(false)
}

describe('Native save transaction contract with headless rows', () => {
  it('commits edits, confirmed purchases, RNG, undo, redo and reset without leaking a proposal', async () => {
    const { manager, store, session: s } = await open()
    const generation = manager.version.generation
    s.quote({ kind: 'reshape', id: 's1', bend: 1400 })
    expect(manager.version.generation).toBe(generation)
    s.commit({ kind: 'reroll' })
    s.commit({ kind: 'hire', item: s.company.offers[0]!, buy: true })
    const bought = structuredClone(s.state)
    s.reset()
    s.undo()
    s.undo()
    await manager.settled()
    const saved = await store.load()
    const restored = saved.game!.session
    expect(saved.version.generation).toBe(generation + 5)
    expect(restored.state).toEqual(s.state)
    expect(restored.canUndo && restored.canRedo).toBe(true)
    restored.redo()
    expect(restored.state).toEqual(bought)
    restored.redo()
    expect(restored.state).toEqual(s.initial.state)
    expect(restored.issue).toMatch(/Connect/)
  })

  it('commits tick zero first and only writes a small pointer until sunset', async () => {
    const { manager, store, driver, session: s } = await open()
    const departure = structuredClone(s.state)
    await dispatch(manager)
    const slot = manager.version.slot
    const campaign = driver.rows.get('campaign/' + slot)
    const profile = driver.rows.get('profile/' + slot)
    expect(campaign).toMatchObject({ campaign: { state: departure, journal: { tick: 0, phase: 'running' } } })
    expect((await store.load()).game!.session.phase).toBe('paused')
    until(s, 225)
    await manager.settled()
    expect(manager.durableTick).toBe(200)
    expect(driver.rows.get('campaign/' + slot)).toBe(campaign)
    expect(driver.rows.get('profile/' + slot)).toBe(profile)
    expect(JSON.stringify(driver.rows.get('head')).length).toBeLessThan(1024)
    s.setSpeed(4)
    s.pause()
    await manager.settled()
    const recovered = await SaveManager.open(store), live = recovered.session
    expect(live.phase).toBe('paused')
    expect([live.ticks, live.speed, live.rewinds]).toEqual([225, 4, 2])
    expect(hashRun(live.run!)).toBe(hashRun(s.run!))
    live.resume()
    until(live, 880)
    await recovered.settled()
    const frozen = await SaveManager.open(store)
    expect(frozen.session.phase).toBe('receipt')
    expect(frozen.session.paper).toEqual(live.paper)
    expect(frozen.profile).toEqual(emptyProfile())
    expect(frozen.session.rewind()).toBe(true)
    await frozen.settled()
    const repeat = await SaveManager.open(store)
    expect(repeat.session.state).toEqual(departure)
    expect(repeat.session.canUndo).toBe(true)
    expect(repeat.session.rewinds).toBe(1)
    await dispatch(repeat)
    until(repeat.session, 880)
    expect(repeat.session.lastHash).toEqual(live.lastHash)
    await repeat.settled()
  })

  it('rejects stale campaigns and stale cursors transactionally, including a racing acceptance', async () => {
    const { manager, store, session: s } = await open()
    const other = await SaveManager.open(store)
    await dispatch(manager)
    other.session.commit({ kind: 'wagon', buy: true })
    await other.settled()
    expect(other.stale).toBe(true)
    await other.retry()
    expect(other.stale).toBe(true)
    until(s, 120)
    await manager.settled()
    const old = cursorFor(s, manager.id)
    await expect(store.cursor(manager.version, { ...old, tick: 119 })).rejects.toThrow(StaleSave)
    await expect(store.cursor(manager.version, { ...old, attemptId: 'old' })).rejects.toThrow(StaleSave)
    until(s, 880)
    await manager.settled()
    await expect(store.cursor(manager.version, old)).rejects.toThrow(StaleSave)
    const duplicate = await SaveManager.open(store)
    expect(s.accept()).toBe(true)
    expect(s.accept()).toBe(false)
    expect(duplicate.session.accept()).toBe(true)
    await Promise.all([manager.settled(), duplicate.settled()])
    expect([manager, duplicate].filter(m => m.stale)).toHaveLength(1)
    const result = await SaveManager.open(store)
    expect(result.profile.cabinet).toHaveLength(1)
    expect(result.session.state.cash).toBe(s.paper!.closingCash + s.grant)
    expect(result.session.phase).toBe('draft')
    expect(result.session.accept()).toBe(false)
    const real = result.session.state.cash
    expect(result.session.draft()).toBe(true)
    await result.settled()
    const next = (await store.load()).game!.session
    expect(next.state.cash).toBe(real + 120)
    expect(next.draft()).toBe(false)
    const { campaign } = JSON.parse(result.export())
    expect(campaign.decisionId).toMatch(/\/draft$/)
    expect(campaign.acceptanceId).toMatch(/\/accept$/)
  })

  it('pairs both rows of the previous generation after corruption and preserves that good pair on repair', async () => {
    const { driver, store, manager, session: s } = await open()
    const original = structuredClone(s.state), priorVersion = manager.version
    s.commit({ kind: 'wagon', buy: true })
    await manager.settled()
    driver.rows.set('profile/' + manager.version.slot, { broken: true })
    const fallback = await SaveManager.open(store)
    expect(fallback.fallback).toBe(true)
    expect(fallback.session.state).toEqual(original)
    expect(fallback.version).toMatchObject({ slot: priorVersion.slot, generation: manager.version.generation })
    fallback.session.undo()
    await fallback.settled()
    expect(fallback.version.generation).toBe(priorVersion.generation + 2)
    expect((await store.load()).game!.session.state.mill).toBeUndefined()
    driver.rows.delete('campaign/' + fallback.version.slot)
    expect((await store.load()).game!.session.state).toEqual(original)
  })

  it('falls back to a sealed departure after cursor damage and resumes saving with a fresh generation', async () => {
    const { driver, manager, store, session: s } = await open()
    await dispatch(manager)
    until(s, 160)
    await manager.settled()
    const head = driver.rows.get('head') as { current: { cursorCheck: string } }
    head.current.cursorCheck = 'broken'
    const restored = await SaveManager.open(store)
    expect(restored.fallback).toBe(true)
    expect(restored.session.phase).toBe('paused')
    expect(restored.session.ticks).toBe(0)
    expect(restored.session.rewinds).toBe(2)
    expect(restored.version.generation).toBeGreaterThan(manager.version.generation)
    restored.session.resume()
    until(restored.session, 80)
    await restored.settled()
    expect((await store.load()).game!.session.ticks).toBe(80)
    expect(restored.error).toBe('')
  })

  it('serializes a replacement against queued choices and ignores a second overlapping launch', async () => {
    const { manager, store, session: s } = await open()
    s.commit({ kind: 'wagon', buy: true })
    const first = manager.launch(classic, 14)
    const other = manager.launch(firstVisit, 72)
    expect(await Promise.all([first, other])).toEqual([true, false])
    expect(manager.error).toBe('')
    expect(manager.pending).toBe(0)
    expect((await store.load()).game!.session.seed).toBe(14)
    expect(manager.session.seed).toBe(14)
  })

  it('keeps the last committed state on failure, blocks movement and can retry the departure', async () => {
    const { driver, store, manager, session: s } = await open()
    const previous = structuredClone(driver.rows)
    const quota = new DOMException('Storage full', 'QuotaExceededError')
    vi.spyOn(driver, 'transaction').mockRejectedValueOnce(quota)
    s.dispatch()
    await manager.settled()
    expect(manager.error).toMatch(/Storage full/)
    expect(driver.rows).toEqual(previous)
    s.advance(250)
    expect(s.ticks).toBe(0)
    expect(importJSON(manager.export()).session.phase).toBe('paused')
    await manager.retry()
    expect(manager.error).toBe('')
    expect(s.awaitingDeparture).toBe(false)
    vi.spyOn(driver, 'transaction').mockRejectedValueOnce(quota)
    until(s, 40)
    await manager.settled()
    expect(manager.error).toMatch(/Storage full/)
    expect((await store.load()).game!.session.ticks).toBe(0)
    await manager.retry()
    expect((await store.load()).game!.session.ticks).toBe(40)
  })

  it('remembers playback speed between periodic writes and keeps the pre-dispatch speed after rewind', async () => {
    const { manager, session: s, store } = await open()
    s.setSpeed(2)
    await dispatch(manager)
    until(s, 7)
    s.setSpeed(4)
    await manager.settled()
    const next = await SaveManager.open(store)
    expect([next.session.speed, next.session.ticks]).toEqual([4, 7])
    next.session.resume()
    until(next.session, 880)
    expect(next.session.rewind()).toBe(true)
    await next.settled()
    const restored = await store.load()
    expect(restored.game!.session.speed).toBe(2)
  })

  it('allows offline experimentation without replacing the on-disk campaign or its profile', async () => {
    const { driver, manager, session: s, store } = await open()
    vi.spyOn(driver, 'transaction').mockRejectedValueOnce(new DOMException('Unavailable', 'NotAllowedError'))
    s.commit({ kind: 'wagon', buy: true })
    await manager.settled()
    expect(manager.error).toBeTruthy()
    manager.playOffline()
    expect(await manager.launch({ companyId: 'crown', difficulty: 'sandbox' }, 17)).toBe(true)
    setup(manager.session)
    expect(manager.session.dispatch()).toBe(true)
    until(manager.session, 40)
    expect(importJSON(manager.export()).session.ticks).toBe(40)
    expect((await store.load()).game!.session.seed).toBe(1830)
    await manager.retry()
    expect(manager.error).toBe('')
    expect((await store.load()).game!.session.seed).toBe(17)
  })

  it('does not expose partial rows if a multi-key write aborts', async () => {
    const driver = new MemoryDriver()
    await expect(driver.transaction(['head'], 'readwrite', (_, put) => {
      put('campaign/0', 'partial')
      put('profile/0', 'partial')
      throw new Error('interrupted')
    })).rejects.toThrow('interrupted')
    expect(driver.rows.size).toBe(0)
  })
})

describe('Portable backups and Hobby Room', () => {
  it('validates size, the whole checksum, compatibility, individual commands, phases and materialized state', async () => {
    const { manager, session: s } = await open()
    await dispatch(manager)
    until(s, 880)
    await manager.settled()
    const json = manager.export()
    const valid = JSON.parse(json)
    expect(valid).toMatchObject({ schema: 1, rules: rulesVersion, build: buildId, contentHash: rulesHash })
    expect(importJSON(json).session.paper).toEqual(s.paper)
    expect(() => importJSON('{')).toThrow(/JSON/)
    expect(() => importJSON(' '.repeat(maxBytes + 1))).toThrow(/limit/)
    const long = structuredClone(valid)
    long.campaign.journal.edits = Array(12001).fill({ kind: 'undo' })
    expect(() => exportJSON(long)).toThrow(/12,000/)
    expect(() => importJSON(JSON.stringify(long))).toThrow(/12,000/)
    expect(() => importJSON(json.replace('ironwood-', 'other-'))).toThrow(/checksum/)
    for (const key of ['build', 'schema', 'rules', 'contentHash']) {
      const { checksum, ...body } = valid
      body[key] = 'future'
      expect(() => restore({ ...body, checksum: fingerprint(body) })).toThrow(/protected/)
    }
    const changed = structuredClone(valid)
    changed.campaign.state.cash++
    expect(() => restore(seal(changed))).toThrow(/do not match/)
    changed.campaign.state.cash--
    changed.recovery.pending.net++
    expect(() => restore(seal(changed))).toThrow(/do not match/)
    const invalid = structuredClone(valid)
    invalid.campaign.journal.edits[0].kind = 'invent'
    expect(() => restore(seal(invalid))).toThrow(/Invalid backup/)
    const wrongPhase = structuredClone(valid)
    wrongPhase.campaign.journal.edits.push({ kind: 'accept' }, { kind: 'accept' })
    expect(() => restore(seal(wrongPhase))).toThrow(/decision/)
    const album = structuredClone(valid)
    album.profile.album.push({ id: 'scenic', rank: 4 })
    expect(() => restore(seal(album))).toThrow(/album/)
  })

  it('retains an independent pre-import backup including the interrupted cursor', async () => {
    const { manager, store, session: s } = await open()
    await dispatch(manager)
    until(s, 175)
    s.pause()
    await manager.settled()
    const other = Session.recover(campaign(1830, true).snapshot)
    const imported = importJSON(exportJSON(capture(other, 'other', recordProfile(emptyProfile(), 'other', other))))
    expect(await manager.replace(imported, 'import')).toBe(true)
    const reopened = await SaveManager.open(store)
    expect(reopened.hasBackup).toBe(true)
    expect(reopened.session.resultHash).toBe(other.resultHash)
    expect(reopened.profile.campaigns[0]).toMatchObject({ ...classic, seed: 1830, outcome: 'victory' })
    const backup = await reopened.backup()
    expect([backup.session.phase, backup.session.ticks]).toEqual(['paused', 175])
    expect(backup.profile).toEqual(emptyProfile())
    expect(await reopened.launch(firstVisit, -12)).toBe(true)
    const fresh = await SaveManager.open(store)
    expect(fresh.session.state).toEqual(new Session(-12, firstVisit).state)
    expect(fresh.profile).toEqual(imported.profile)
    expect((await fresh.backup()).session.ticks).toBe(175)
  })

  it('keeps best ranks, best company outcomes and independent engines on replay and restart', () => {
    const direct = Session.recover(campaign(1830, false).snapshot)
    const scenic = Session.recover(campaign(1830, true).snapshot)
    const before = recordProfile(emptyProfile(), 'scenic', scenic)
    const after = recordProfile(before, 'direct', direct)
    expect(before.campaigns).toHaveLength(1)
    expect(after.campaigns).toHaveLength(2)
    expect(after.cabinet).toHaveLength(2)
    expect(after.bests).toEqual(before.bests)
    expect(after.album.find(b => b.id === 'full')!.rank).toBe(3)
    expect(recordProfile(after, 'direct', direct)).toEqual(after)
    expect(direct.restart()).toBe(true)
    expect(after.cabinet[0]!.history.daysWorked).toBe(6)
    expect(direct.trains[0]!.history.daysWorked).toBe(0)
  })
})
