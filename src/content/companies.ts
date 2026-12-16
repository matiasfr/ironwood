import { z } from 'zod'
import { eraAt, type Era } from './company.ts'

export const companyIds = ['ironwood', 'blackstone', 'crown'] as const
export const difficultyIds = ['hobbyist', 'entrepreneur', 'tycoon', 'sandbox'] as const
export const charterSchema = z.strictObject({ companyId: z.enum(companyIds), difficulty: z.enum(difficultyIds) })
export type Charter = z.infer<typeof charterSchema>
export type CompanyId = Charter['companyId']
export type Difficulty = Charter['difficulty']
export const classic: Charter = { companyId: 'ironwood', difficulty: 'entrepreneur' }
export const firstVisit: Charter = { companyId: 'ironwood', difficulty: 'hobbyist' }

const company = z.strictObject({
  name: z.string().min(1), specialty: z.string().min(1), capital: z.int().min(-150).max(300),
  upkeep: z.int().min(-20).max(60), premium: z.int().min(0).max(20),
}).readonly()
export const companies = z.record(z.enum(companyIds), company).readonly().parse({
  ironwood: { name: 'Ironwood Railway', specialty: 'Balanced freight', capital: 0, upkeep: 0, premium: 0 },
  blackstone: { name: 'Blackstone & Co.', specialty: 'Heavy industry', capital: 160, upkeep: 32, premium: 7 },
  crown: { name: 'Crown Heritage', specialty: 'Scenic excursions', capital: -100, upkeep: -10, premium: 6 },
})

const difficulty = z.strictObject({
  name: z.string().min(1), capital: z.int().min(-100).max(1000000), grant: z.int().min(-55).max(1000000),
  targetPercent: z.int().min(1).max(200), rewinds: z.int().min(0).max(2), rescues: z.int().min(0).max(2),
}).readonly()
export const difficulties = z.record(z.enum(difficultyIds), difficulty).readonly().parse({
  hobbyist: { name: 'Hobbyist', capital: 0, grant: 0, targetPercent: 80, rewinds: 2, rescues: 2 },
  entrepreneur: { name: 'Entrepreneur', capital: 0, grant: 0, targetPercent: 100, rewinds: 1, rescues: 1 },
  tycoon: { name: 'Tycoon', capital: -100, grant: -25, targetPercent: 125, rewinds: 1, rescues: 0 },
  sandbox: { name: 'Sandbox', capital: 999200, grant: 999945, targetPercent: 100, rewinds: 0, rescues: 0 },
})

// Sandbox uses the ordinary targets only as reference marks for stretch rewards.
export const targetFor = (mode: Difficulty, era: Era) =>
  Math.ceil(eraAt(era).target * difficulties[mode].targetPercent / 100)
export const isClassic = ({ companyId, difficulty }: Charter) =>
  companyId === classic.companyId && difficulty === classic.difficulty

export const traitIds = ['veteran', 'workhorse', 'distance', 'wharf', 'conductor'] as const
export type Trait = typeof traitIds[number]
export const traits = z.record(z.enum(traitIds), z.strictObject({
  name: z.string().min(1), reason: z.string().min(1), benefit: z.string().min(1),
  threshold: z.int().positive(), amount: z.int().nonnegative(),
}).readonly()).readonly().parse({
  veteran: { name: 'Veteran', threshold: 1, amount: 0, reason: 'Worked in a previous era.', benefit: 'Qualifies for Living History.' },
  workhorse: { name: 'Workhorse', threshold: 15, amount: 2, reason: 'Made 15 deliveries.', benefit: 'With any hire, lifts take 0.1 s less.' },
  distance: { name: 'Iron Distance', threshold: 500, amount: 1, reason: 'Ran 500 m.', benefit: 'Save $1 every tenth metre, down to $0.' },
  conductor: { name: 'First Class', threshold: 24, amount: 3, reason: 'Brought 24 passengers home.', benefit: 'Earn $3 extra per passenger.' },
  wharf: { name: 'Wharf Regular', threshold: 6, amount: 10, reason: 'Exported 6 bundles at Copper Quay.', benefit: 'With a second engine in service, earn $10 more per export.' },
})
