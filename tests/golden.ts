import { Session, type Snapshot } from '../src/session/session.ts'
import { campaign } from '../tools/campaign.ts'

// Public command journal from an ordinary, fully-funded playthrough.
// Re-enter the actual morning and choose different edits without minting money.
let journal: Snapshot | undefined
export function goldenMorning(start: 'news' | 'planning' | 'dispatch' = 'dispatch', day = 7, rebuilt = true) {
  journal ??= campaign(1830, 'golden').snapshot
  let n = 0
  const end = journal.edits.findIndex(cmd => start === 'news' ? cmd.kind === 'newspaper' && ++n === 2 :
    start === 'planning' ? cmd.kind === 'build' && cmd.from === 'hill' : cmd.kind === 'dispatch' && ++n === day)
  if (end < 0) throw new Error('Missing Golden Age morning')
  const edits = journal.edits.slice(0, end).filter(cmd => rebuilt || cmd.kind !== 'rebuild')
  return Session.recover({ ...journal, edits, speed: 1, tick: 0, phase: start === 'news' ? 'newspaper' : 'planning' })
}
