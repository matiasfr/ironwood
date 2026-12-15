import { Session } from '../src/session/session.ts'
import { baseline } from '../src/sim/replay.ts'
import { closeDay } from '../tools/campaign.ts'

// Three real revenue days. A 1.3 m bend puts Kestrel's cab 326 mm from
// the bridge points in the morning, pulling two logs towards the mill.
export function atBrookBridge() {
  const game = new Session(1830)
  game.selectEvent('fair')
  for (const edit of baseline) game.commit(edit)
  closeDay(game, 4)
  game.accept()
  game.draft('scenic')
  game.commit({ kind: 'reshape', id: 's1', bend: 1300 })
  game.commit({ kind: 'engine', buy: true })
  game.commit({ kind: 'wagon', buy: true })
  closeDay(game, 4)
  game.accept()
  game.draft('master')
  closeDay(game, 4)
  game.accept()
  game.readNews()
  game.selectEvent('steamship')
  game.draft()
  game.draft()
  return game
}
