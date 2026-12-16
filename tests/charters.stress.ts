// Run separately with node tests/charters.stress.ts. Reuse only verified
// player decisions and vary the starting charter and third contract.
import assert from 'node:assert/strict'
import { companyIds, difficultyIds, type Charter } from '../src/content/companies.ts'
import { freight, rulesHash, rulesVersion } from '../src/content/freight.ts'
import { buildId } from '../src/content/table.ts'
import { emptyProfile, recordProfile } from '../src/persistence/profile.ts'
import { capture, exportJSON, importJSON } from '../src/persistence/schema.ts'
import { Session, type Snapshot } from '../src/session/session.ts'
import { campaign, closeDay } from '../tools/campaign.ts'

const seed = 1830
const reference = campaign(seed, 'golden').snapshot

function postpone(edits: Snapshot['edits'], kind: 'rebuild' | 'industry', day: number) {
  const index = edits.findIndex(cmd => cmd.kind === kind)
  const before = edits.filter(cmd => cmd.kind === 'dispatch')[day - 1]
  assert.ok(index >= 0 && before)
  const [purchase] = edits.splice(index, 1)
  edits.splice(edits.indexOf(before), 0, purchase!)
}

function settle({ companyId, difficulty }: Charter, event: 'regatta' | 'exhibition') {
  const edits = structuredClone(reference.edits)
  assert.equal(edits.pop()?.kind, 'accept')
  const contract = edits.find(cmd => cmd.kind === 'event' && cmd.id === 'regatta')
  assert.ok(contract?.kind === 'event')
  contract.id = event
  // After both bridges, these Tycoons cannot afford the Day 4 rebuild.
  // Give the slower steam service its extra day, then place the Joinery
  // after the first excursion so the third leg arrives on exhibition day.
  const deferred = difficulty === 'tycoon' && companyId !== 'blackstone'
  if (deferred) {
    postpone(edits, 'rebuild', 5)
    postpone(edits, 'industry', 8)
  }
  const game = Session.recover({ ...reference, companyId, difficulty, edits, phase: 'receipt', tick: freight.dayTicks, speed: 4 })
  const paper = game.paper
  const reward = event === 'regatta' ? 850 : 950
  assert.ok(paper && game.phase === 'receipt')
  assert.equal(game.records.length, 8)
  assert.deepEqual(paper.event, { id: event, count: event === 'regatta' ? 8 : 4, reward })
  assert.equal(game.state.golden?.arrived, 54)
  assert.equal(paper.units.millwork, 4)
  assert.equal(paper.units.passengers, 24)

  const id = ['golden', companyId, difficulty, event].join('-')
  const sandbox = difficulty === 'sandbox'
  const copy = importJSON(exportJSON(capture(game, id, emptyProfile()))).session
  assert.deepEqual(copy.paper, paper)
  assert.ok(copy.accept())
  assert.equal(copy.phase, sandbox ? 'draft' : 'victory')
  assert.equal(copy.records.length, 9)
  assert.equal(copy.state.cash, paper.closingCash + reward + (sandbox ? 1_000_000 : 0))
  assert.equal(copy.accept(), false)
  const profile = recordProfile(emptyProfile(), id, copy)
  assert.equal(profile.cabinet.length, 3)
  assert.equal(profile.cabinet.find(c => c.id === 'sovereign')?.history.passengers, 54)
  assert.equal(profile.campaigns.length, Number(!sandbox))
  const again = importJSON(exportJSON(capture(copy, id, profile)))
  assert.equal(again.session.resultHash, copy.resultHash)
  assert.deepEqual(again.profile, profile)
  const outcome = { companyId, difficulty, event, deferred, phase: copy.phase, accepted: copy.records.length,
    arrived: copy.state.golden?.arrived, crates: paper.units.millwork, paid: reward, closingCash: copy.state.cash, hash: copy.resultHash }
  if (sandbox) {
    const next = again.session
    while (next.phase === 'draft') assert.ok(next.draft())
    assert.equal(next.state.day, 10)
    closeDay(next, 4)
    assert.equal(next.paper?.event, undefined)
    assert.ok(next.accept())
    assert.equal(next.records.length, 10)
    const last = importJSON(exportJSON(capture(next, id, recordProfile(profile, id, next))))
    assert.equal(last.session.resultHash, next.resultHash)
    return { ...outcome, day10: next.resultHash }
  }
  assert.ok(again.session.restart())
  assert.equal(again.session.phase, 'event')
  assert.equal(again.session.state.day, 1)
  assert.deepEqual(again.session.charter, { companyId, difficulty })
  return outcome
}

const results = (['regatta', 'exhibition'] as const).flatMap(event => companyIds.flatMap(companyId =>
  difficultyIds.map(difficulty => settle({ companyId, difficulty }, event))))
assert.equal(results.length, 24)
console.log(JSON.stringify({ buildId, rulesVersion, rulesHash, seed, route: 'golden', results }, null, 2))
