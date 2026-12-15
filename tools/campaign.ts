import { strict as assert } from 'node:assert'
import { Session, type Speed } from '../src/session/session.ts'
import { company, type Badge } from '../src/content/company.ts'
import { rulesHash } from '../src/content/freight.ts'
import { buildId } from '../src/content/table.ts'
import { fingerprint } from '../src/sim/seed.ts'
import { baseline } from '../src/sim/replay.ts'

export function closeDay(s: Session, speed: Speed) {
  assert.ok(s.dispatch(), s.issue)
  s.setSpeed(speed)
  const steps = [23, 8, 94, 12, 17, 175, 6, 241]
  for (let i = 0; !s.completed; ++i) {
    assert.ok(i < 2000, 'Dispatch exceeded the tick budget')
    s.advance(steps[i % steps.length]!)
  }
  return { hash: s.lastHash, ledger: fingerprint(s.run!.ledger), offers: fingerprint(s.company) }
}

// Use ordinary decisions throughout. On other seeds these priorities can
// produce quite different drafts and results, including a failed company.
export function campaign(seed: number, scenic: boolean, speed: Speed = 4, rewind = false) {
  const s = new Session(seed)
  const priority: Badge[] = scenic
    ? ['scenic', 'master', 'full', 'express', 'history', 'distance', 'hoist', 'boiler', 'contract']
    : ['full', 'master', 'history', 'distance', 'express', 'hoist', 'boiler', 'contract']
  assert.ok(s.selectEvent('fair'))
  for (const cmd of baseline) assert.equal(s.commit(cmd), undefined)
  const days = []
  const ids = new Set<string>()
  while (s.phase !== 'victory' && s.phase !== 'defeat') {
    assert.ok(days.length < 7)
    if (s.phase === 'rescue') assert.ok(s.restructure('mortgage'))
    if (s.phase === 'newspaper') {
      assert.ok(s.readNews())
      assert.ok(s.selectEvent(scenic ? 'steamship' : 'roof'))
    }
    const c = s.company
    if (s.phase === 'draft') {
      const pick = priority.find(b => c.draft.includes(b))
      const last = priority.toReversed().find(b => c.badges.includes(b))
      const upgrade = pick && (c.badges.length < 3 || last && priority.indexOf(pick) < priority.indexOf(last))
      assert.ok(s.draft(upgrade ? pick : undefined, last && c.badges.indexOf(last)))
    }
    if (!c.era && c.day === 2) {
      if (scenic) assert.equal(s.commit({ kind: 'reshape', id: 's1', bend: company.scenicBend }), undefined)
      assert.equal(s.commit({ kind: 'wagon', buy: true }), undefined)
    }
    if (c.era && !c.rebuilt && s.state.cash >= company.rebuild.price) {
      assert.equal(s.commit({ kind: 'rebuild', buy: true }), undefined)
    }
    if (c.era && scenic && !s.routes[s.choice]!.edges.includes('wharf')) {
      // An occupied approach may keep the original routing through sunset.
      s.choose(s.routes.findIndex(route => route.edges.includes('wharf')))
    }
    const watch = s.watch, before = fingerprint([s.state, s.records])
    const day = closeDay(s, speed)
    if (rewind && watch) {
      assert.ok(s.rewind())
      assert.equal(fingerprint([s.state, s.records]), before)
      assert.deepEqual(closeDay(s, speed), day)
      assert.equal(s.rewind(), false)
    }
    for (const entry of s.run!.ledger.entries) {
      assert.ok(!ids.has(entry.id), 'Duplicate entry ' + entry.id)
      ids.add(entry.id)
    }
    const length = s.path.length
    assert.ok(s.accept())
    assert.equal(s.accept(), false)
    days.push({ ...day, ...s.records.at(-1)!, length, nextOffers: fingerprint(s.company) })
  }
  return { buildId, contentHash: rulesHash, seed, route: scenic ? 'scenic' : 'direct',
    days, result: s.phase, finalHash: s.resultHash, snapshot: s.snapshot() }
}

export function compareRoutes(seed: number) {
  return [false, true].map(scenic => {
    const normal = campaign(seed, scenic, 1)
    const fast = campaign(seed, scenic, 4)
    const repeated = campaign(seed, scenic, 4, true)
    for (const other of [fast, repeated]) {
      assert.deepEqual(other.days, normal.days)
      assert.equal(other.finalHash, normal.finalHash)
    }
    if (seed === 1830) assert.equal(normal.result, 'victory')
    const { snapshot: _journal, ...report } = normal
    return report
  })
}
