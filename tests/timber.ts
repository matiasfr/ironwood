import { Session } from '../src/session/session.ts'
import { nextDay } from '../src/sim/day.ts'

// The isolated A/B comparisons choose the fair and decline new badges.
// Only clearance cases that explicitly require both purchases use B funds.
export class TimberSession extends Session {
  constructor(seed = 1830, capital?: number) {
    super(seed)
    this.selectEvent('fair')
    if (capital !== undefined) this.state.cash = capital
  }
  override accept() {
    const accepted = super.accept()
    if (accepted && this.phase === 'draft') this.draft()
    return accepted
  }
}

// A 12-day endurance fixture needs the next operational sunrise even when
// the test is deliberately running a failing service. Never shipped.
export class Endurance extends TimberSession {
  override accept() {
    if (!this.completed || !this.run) return false
    this.openDay(nextDay(this.run), 'planning')
    return true
  }
}
