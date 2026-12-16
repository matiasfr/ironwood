import { z } from 'zod'
import { badgeIds, eventIds, hireIds, type Badge } from '../content/company.ts'
import { charterSchema } from '../content/companies.ts'
import { engineIds, freight, industryIds, rulesHash, rulesVersion, siteIds, stopIds } from '../content/freight.ts'
import { buildId } from '../content/table.ts'
import { Session, type Snapshot } from '../session/session.ts'
import { targetMet } from '../sim/company.ts'
import { fingerprint } from '../sim/seed.ts'
import type { Railway } from '../sim/day.ts'
import type { Receipt } from '../sim/receipt.ts'
import { profileSchema, runIdSchema, type Profile } from './profile.ts'

export const maxBytes = 4 * 1024 * 1024
const maxPortableDecisions = 12000
const metadata = { schema: 1, build: buildId, rules: rulesVersion, contentHash: rulesHash } as const
const speed = z.literal([1, 2, 4])
const index = z.int().nonnegative()
const rail = z.string().regex(/^[a-z][a-z0-9]{0,47}$/)
const point = z.strictObject({ x: z.int().min(-40000).max(40000), y: z.int().min(-20000).max(20000) })
const target = z.union([rail, point, z.strictObject({ edge: rail, index })])
const bend = z.int().min(-8000).max(8000)
const command = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('build'), from: target, to: target, bend, controls: z.array(point).max(95).optional() }),
  z.strictObject({ kind: z.literal('reshape'), id: rail, bend }),
  z.strictObject({ kind: z.literal('remove'), id: rail }),
  z.strictObject({ kind: z.literal('mill'), site: z.enum(siteIds) }),
  z.strictObject({ kind: z.literal('industry'), industry: z.enum(industryIds), site: z.enum(siteIds) }),
  z.strictObject({ kind: z.literal('sellWorks'), industry: z.enum(industryIds) }),
  z.strictObject({ kind: z.literal(['engine', 'wagon', 'rebuild', 'sovereign', 'coach']), buy: z.boolean() }),
  z.strictObject({ kind: z.literal('order'), engine: z.enum(engineIds), stops: z.array(z.enum(stopIds)).max(stopIds.length) }),
  z.strictObject({ kind: z.literal('route'), choice: index }),
  z.strictObject({ kind: z.literal('hire'), item: z.enum(hireIds), buy: z.boolean() }),
  z.strictObject({ kind: z.literal('swap'), from: index, to: index }),
  z.strictObject({ kind: z.literal('event'), id: z.enum(eventIds) }),
  z.strictObject({ kind: z.literal('draft'), id: z.enum(badgeIds).optional(), replace: index.optional() }),
  z.strictObject({ kind: z.literal('rescue'), sacrifice: z.enum([...badgeIds, 'auction', 'mortgage']) }),
  z.strictObject({ kind: z.literal('dispatch'), speed }),
  z.strictObject({ kind: z.literal(['undo', 'redo', 'reset', 'reroll', 'rewind', 'accept', 'newspaper']) }),
])
const journal = z.strictObject({
  ...charterSchema.shape, seed: z.int(), content: z.literal(rulesHash), edits: z.array(command),
  tick: index.max(freight.dayTicks),
  phase: z.enum(['event', 'planning', 'draft', 'running', 'receipt', 'newspaper', 'rescue', 'victory', 'defeat']),
  speed,
})
export const cursorSchema = z.strictObject({
  attemptId: z.string().min(1).max(128), tick: index.max(freight.dayTicks - 1), speed,
})
export type Cursor = z.infer<typeof cursorSchema>

export type Campaign = {
  runId: string; decisionId: string; acceptanceId?: string; journal: Snapshot
  state: Railway; rewinds: number; rescues: number
}
export type Recovery = { cursor?: Cursor; departure?: Railway; pending?: Receipt }
export type Save = { campaign: Campaign; profile: Profile; recovery: Recovery }
export type Envelope = Save & typeof metadata & { checksum: string }
export type Restored = { session: Session; runId: string; profile: Profile }

export function cursorFor(session: Session, runId: string): Cursor {
  return { attemptId: runId + '/' + session.state.day + '/' + session.decisionNumber, tick: session.ticks, speed: session.speed }
}

// Confirmed commands reconstruct the full undo and redo stacks, including
// branch cuts and unselected routes. The frozen state also
// preserves all actual offers, balances, service, cargo and RNG streams.
export function capture(s: Session, runId: string, profile: Profile): Save {
  const journal = s.snapshot(), edits = journal.edits
  const last = edits.findLastIndex(cmd => cmd.kind === 'accept')
  const campaign: Campaign = {
    runId, decisionId: runId + '/' + edits.length + '/' + (s.lastDecision ?? 'start'),
    ...(last < 0 ? {} : { acceptanceId: runId + '/' + (last + 1) + '/accept' }),
    journal, state: structuredClone(s.state), rewinds: s.rewinds, rescues: s.rescues,
  }
  const recovery: Recovery = {}
  if (s.run && !s.completed) {
    // The departure never advances. Only the cursor moves.
    campaign.state = structuredClone(s.departureState!)
    journal.tick = 0
    journal.phase = 'running'
    journal.speed = 1
    recovery.cursor = cursorFor(s, runId)
  } else if (s.completed) {
    recovery.departure = structuredClone(s.departureState!)
    recovery.pending = structuredClone(s.paper!)
  }
  return { campaign, profile, recovery }
}

export class IncompatibleSave extends Error {
  constructor() { super('This railway needs a different build or rules pack. The original is protected.') }
}

const object = z.record(z.string(), z.unknown())
const envelope = z.strictObject({
  schema: z.literal(metadata.schema), build: z.literal(buildId), rules: z.literal(rulesVersion), contentHash: z.literal(rulesHash),
  campaign: z.strictObject({
    runId: runIdSchema, decisionId: z.string().max(128), acceptanceId: z.string().max(128).optional(),
    journal, state: object, rewinds: index.max(2), rescues: index.max(2),
  }),
  profile: profileSchema,
  recovery: z.strictObject({ cursor: cursorSchema.optional(), departure: object.optional(), pending: object.optional() }),
  checksum: z.string().regex(/^[a-f0-9]{8}$/),
})
export function seal(save: Save): Envelope {
  const body = { ...metadata, campaign: save.campaign, profile: save.profile, recovery: save.recovery }
  return { ...body, checksum: fingerprint(body) }
}

function bounded(json: string) {
  if (json.length > maxBytes || new TextEncoder().encode(json).length > maxBytes) {
    throw new Error('The backup exceeds the 4 MiB limit.')
  }
  return json
}
// File limits guard the portable interface. They must not invalidate a
// long-running Sandbox autosave the first time the player reopens it.
function portableDecisions(data: unknown) {
  const edits = (data as { campaign?: { journal?: { edits?: unknown } } } | null)?.campaign?.journal?.edits
  if (Array.isArray(edits) && edits.length > maxPortableDecisions) {
    throw new Error('A portable backup can hold up to 12,000 decisions.')
  }
}
export function exportJSON(save: Save) {
  portableDecisions(save)
  return bounded(JSON.stringify(seal(save)))
}

// Rules 4 used the same commands and economy up to Industrial close.
// Accept only that exact release, re-run its journal and compare every
// stored state field. Never reinterpret an unknown pack or a Sandbox day
// beyond the former end of the campaign.
const d1 = { build: 'ironwood-d1/0.4.0', rules: 4, contentHash: 'a1e00c79' }
// D1 printed these explanations into the sealed receipt. Compare the
// historical text exactly, then let the current receipt supply its own.
const d1Misses: Partial<Record<Badge, string>> = {
  export: 'No lumber reached a buyer.',
  junction: 'No qualifying delivery after the other engine.',
  history: 'No profitable service with a Pioneer veteran.',
  master: 'No Prestige effect fired immediately to the left.',
}
function previousReceipt(paper: Receipt) {
  const { fares: _fares, ...old } = paper
  const badgeReport = old.badgeReport.map(b => {
    if (!b.reason || b.id === 'master' && b.rank === 3) return b
    return { ...b, reason: d1Misses[b.id] ?? b.reason }
  })
  const { millwork: _m, passengers: _p, ...units } = old.units
  const { millwork: _orders, ...freight } = old.freight
  const { sovereign: _express, ...earned } = old.earned
  const engines = old.engines.map(({ millwork: _crates, passengers: _tickets, ...engine }) =>
    old.era === 1 ? { ...engine, earned: engine.earned.filter(trait => trait !== 'veteran') } : engine)
  return { ...old, badgeReport, units, freight, earned, engines }
}

function upgradeD1(raw: Record<string, unknown>, durableCursor?: Cursor): Restored {
  const campaign = object.parse(raw.campaign), journal = object.parse(campaign.journal)
  if (journal.content !== d1.contentHash) throw new IncompatibleSave()
  const data = envelope.parse({ ...raw, ...metadata, campaign: { ...campaign, journal: { ...journal, content: rulesHash } } })
  const { runId, journal: commands } = data.campaign
  const { edits } = commands
  if (edits.some(e => e.kind === 'sovereign' || e.kind === 'coach' || e.kind === 'sellWorks' ||
    e.kind === 'industry' && e.industry !== 'mill') || edits.filter(e => e.kind === 'newspaper').length > 1 ||
    commands.difficulty === 'sandbox' && edits.filter(e => e.kind === 'accept').length >= 6) throw new IncompatibleSave()
  if (commands.phase === 'victory') {
    // Check the old closing balance (contract, no new grant), then accept
    // once under rules 5. Preserve the six-day keepsake until the new close.
    if (durableCursor || edits.at(-1)?.kind !== 'accept' || commands.tick !== 0 || commands.speed !== 1) throw new IncompatibleSave()
    const s = Session.recover({ ...commands, edits: edits.slice(0, -1), phase: 'receipt', tick: freight.dayTicks })
    if (s.company.era !== 1 || s.company.day !== s.era.days || !targetMet(s.state) || s.sandbox) throw new IncompatibleSave()
    const old = structuredClone(s.state), rewinds = s.rewinds
    old.cash += s.paper!.event?.reward ?? 0
    if (!s.accept()) throw new IncompatibleSave()
    const expected = capture(s, runId, data.profile)
    const closed = { ...expected.campaign, journal: { ...expected.campaign.journal, phase: 'victory' },
      state: old, rewinds }
    if (JSON.stringify(data.campaign) !== JSON.stringify(closed) || Object.keys(data.recovery).length) throw new IncompatibleSave()
    return { runId, profile: data.profile, session: s }
  }
  if (commands.phase === 'receipt') {
    const s = Session.recover(commands)
    if (JSON.stringify(data.recovery.pending) !== JSON.stringify(previousReceipt(s.paper!))) throw new IncompatibleSave()
    data.recovery.pending = s.paper!
  }
  const save = { campaign: data.campaign as Campaign, profile: data.profile, recovery: data.recovery as Recovery }
  const restored = restore(seal(save), durableCursor)
  if (restored.session.company.era > 1) throw new IncompatibleSave()
  return restored
}

// Read into a new session before letting an import touch the live game.
// Only typed commands drive replay. Derived railway/receipt objects must
// match it byte for byte and never get assigned to the simulation.
export function restore(raw: unknown, durableCursor?: Cursor): Restored {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid Ironwood backup.')
  const { checksum, ...body } = raw as Record<string, unknown>
  if (fingerprint(body) !== checksum) throw new Error('The backup checksum does not match.')
  if (body.schema === metadata.schema && body.build === d1.build && body.rules === d1.rules && body.contentHash === d1.contentHash) {
    try { return upgradeD1(raw as Record<string, unknown>, durableCursor) }
    catch { throw new IncompatibleSave() }
  }
  if (body.schema !== metadata.schema || body.rules !== rulesVersion ||
    body.contentHash !== rulesHash || body.build !== buildId) throw new IncompatibleSave()
  const parsed = envelope.safeParse(raw)
  if (!parsed.success) throw new Error('Invalid backup data at ' + parsed.error.issues[0]!.path.join('.') + '.')
  const { campaign, profile, recovery } = parsed.data
  const { runId, journal } = campaign
  const cursor = durableCursor ?? recovery.cursor
  if (!!cursor !== (journal.phase === 'running') || (cursor && (journal.tick !== 0 || !recovery.cursor ||
    cursor.attemptId !== recovery.cursor.attemptId || cursor.tick < recovery.cursor.tick))) {
    throw new Error('Invalid departure cursor.')
  }
  const session = Session.recover(cursor ? { ...journal, tick: cursor.tick, speed: cursor.speed } : journal)
  const expected = capture(session, runId, profile)
  if (JSON.stringify(campaign) !== JSON.stringify(expected.campaign) ||
    JSON.stringify({ ...recovery, cursor }) !== JSON.stringify(expected.recovery)) {
    throw new Error('The decisions do not match the saved railway or receipt.')
  }
  return { session, runId, profile }
}

export function importJSON(json: string): Restored {
  bounded(json)
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('Choose an Ironwood JSON backup.') }
  portableDecisions(raw)
  return restore(raw)
}
