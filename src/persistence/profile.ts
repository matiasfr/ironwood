import { z } from 'zod'
import { badgeIds, eras } from '../content/company.ts'
import { charterSchema, traitIds } from '../content/companies.ts'
import { engineIds, engineName } from '../content/freight.ts'
import type { Session } from '../session/session.ts'

export const runIdSchema = z.string().regex(/^[\w-]{1,64}$/)
const value = z.string().regex(/^-?(0|[1-9][0-9]{0,99})$/)
const count = z.int().nonnegative()
const pin = z.strictObject({ id: z.enum(badgeIds), rank: z.literal([1, 2, 3]) })
const history = z.strictObject({
  distanceMeters: count, deliveries: count, logsHauled: count, lumberHauled: count,
  passengers: count.optional(), millworkHauled: count.optional(),
  quayExports: count, daysWorked: count, bestDeliveryValuation: value, eraCommissioned: count.max(eras.length - 1),
  traits: z.array(z.enum(traitIds)).max(traitIds.length),
  earnedOn: z.partialRecord(z.enum(traitIds), z.int().positive()),
}).refine(h => h.quayExports <= h.lumberHauled + (h.millworkHauled ?? 0) && new Set(h.traits).size === h.traits.length &&
  traitIds.every(id => h.traits.includes(id) === !!h.earnedOn[id]), 'Invalid service record')
const provenance = { ...charterSchema.shape, runId: runIdSchema, seed: z.int() }
const engine = z.strictObject({
  ...provenance, id: z.enum(engineIds), name: z.string().min(1).max(48), history,
})
const outcome = z.strictObject({
  ...provenance, outcome: z.enum(['victory', 'defeat']), valuation: value, days: z.int().positive(),
  era: count.max(eras.length - 1).optional(),
})
const cabinetSize = 36, ledgerSize = 200
export const profileSchema = z.strictObject({
  album: z.array(pin).max(badgeIds.length),
  cabinet: z.array(engine).max(cabinetSize),
  campaigns: z.array(outcome).max(ledgerSize),
  bests: z.array(outcome).max(64),
}).refine(p => new Set(p.album.map(b => b.id)).size === p.album.length &&
  new Set(p.campaigns.map(c => c.runId)).size === p.campaigns.length &&
  new Set(p.bests.map(c => c.companyId + '/' + c.difficulty)).size === p.bests.length &&
  new Set(p.cabinet.map(e => e.runId + '/' + e.id)).size === p.cabinet.length, 'Duplicate keepsake')

export type Profile = z.infer<typeof profileSchema>
export const emptyProfile = (): Profile => ({ album: [], cabinet: [], campaigns: [], bests: [] })

// No campaign opens with profile bonuses. A draft is a confirmed discovery.
// The cabinet and trophy shelf see accepted service only, never a preview.
export function recordProfile(before: Profile, runId: string, s: Session): Profile {
  if (s.lastDecision !== 'accept' && s.lastDecision !== 'draft') return before
  const profile = structuredClone(before)
  for (const pin of s.company.badges) {
    const owned = profile.album.find(b => b.id === pin.id)
    if (owned) { if (pin.rank > owned.rank) owned.rank = pin.rank }
    else profile.album.push({ ...pin })
  }
  if (s.lastDecision !== 'accept') return profile
  const provenance = { ...s.charter, runId, seed: s.seed }
  for (const t of s.trains) {
    if (!t.history.daysWorked) continue
    const i = profile.cabinet.findIndex(e => e.runId === runId && e.id === t.id)
    // A sale and recommission shouldn't erase a longer-serving namesake.
    if (i >= 0) {
      if (profile.cabinet[i]!.history.daysWorked > t.history.daysWorked) continue
      profile.cabinet.splice(i, 1)
    }
    profile.cabinet.unshift({ ...provenance, id: t.id, name: engineName(s.state, t.id), history: structuredClone(t.history) })
  }
  if (profile.cabinet.length > cabinetSize) {
    profile.cabinet.sort((a, b) => b.history.deliveries - a.history.deliveries)
    profile.cabinet.length = cabinetSize
  }
  if (s.phase === 'victory' || s.phase === 'defeat') {
    const record: Profile['campaigns'][number] = {
      ...provenance, outcome: s.phase, valuation: s.state.valuation, days: s.records.length, era: s.company.era,
    }
    profile.campaigns = [record, ...profile.campaigns.filter(c => c.runId !== runId)].slice(0, ledgerSize)
    const index = profile.bests.findIndex(c => c.companyId === record.companyId && c.difficulty === record.difficulty)
    const best = profile.bests[index]
    if (!best) profile.bests.push(record)
    else if (BigInt(best.valuation) < BigInt(record.valuation)) profile.bests[index] = record
  }
  return profile
}
