import type { Page } from '@playwright/test'
import { capture, exportJSON } from '../../src/persistence/schema.ts'
import { emptyProfile, recordProfile } from '../../src/persistence/profile.ts'
import type { Session } from '../../src/session/session.ts'
import { controls, expect, openEasternLeaf } from './table.ts'

// Seed through the same portable backup path as a player moving to a new
// browser. Every state, order and payment is reconstructed from the journal.
export async function importMorning(page: Page, session: Session) {
  const runId = 'willowmere-' + session.state.day
  const profile = recordProfile(emptyProfile(), runId, session)
  const json = exportJSON(capture(session, runId, profile))
  const { choose } = controls(page)
  await choose('Hobby Room')
  await choose('Backups')
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), choose('Import JSON')])
  await dialog.setFiles({ name: 'railway.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await choose('Replace with backup')
  await expect(page.locator('.hobby-room')).toHaveCount(0)
}

// These are actual public controls, shared by production timing and the
// accelerated browser journeys. No game internals or synthetic dispatches.
export async function openTerrace(page: Page, touch: boolean) {
  const board = controls(page), choose = (name: string) => board.choose(name, touch)
  await choose('Open the western terrace')
  await choose('Choose Willowmere regatta')
  await choose('Take Master Joiner')
  await choose('Rank up Master Joiner to II')
  await board.button('Works').waitFor()
  return { board, choose }
}

export async function commissionExpress(page: Page, touch: boolean) {
  const board = controls(page), choose = (name: string) => board.choose(name, touch)
  await choose('Equipment catalogue')
  await choose('Commission The Sovereign $1,450')
  await choose('Attach Clerestory Coach $320')
  await choose('Commission Kestrel $440')
  await choose('Close panel')
}

export async function goldenPicks(page: Page, day: number, touch: boolean) {
  const board = controls(page), choose = (name: string) => board.choose(name, touch)
  await choose(day === 8 ? 'Rank up Heavy Hauler to III' : 'Rank up Master Joiner to III')
  await choose(day === 8 ? 'Rank up Scenic Route to III' : 'Rank up Night Express to II')
}

// Follow the ordinary seeded Scenic service through both newspapers.
export async function goldenGazette(page: Page) {
  const { board, run, tap } = await openEasternLeaf(page)
  await tap('Connect quay')
  await board.join(true)
  await board.join(true, true)
  await tap('Equipment catalogue')
  await tap('Rebuild Chestnut · $2,100')
  await tap('Close panel')
  await tap('Serve quay')
  await tap('Fit table')
  await run()
  await tap('Plan day 5')
  await tap('Rank up Station Master to II')
  await tap('Rank up Heavy Hauler to II')
  await run()
  await tap('Plan day 6')
  await tap('Rank up Station Master to III')
  await tap('Rank up Scenic Route to II')
  await run()
  await tap('Accept day')
  await expect(page.locator('.newsprint')).toContainText('Golden Age')
}
