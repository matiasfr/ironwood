import { useState } from 'preact/hooks'
import { performanceFor } from '../sim/company.ts'
import { engineName, freight, order, passengerStops, stopNames, type EngineId, type Stop } from '../content/freight.ts'
import type { Controls } from '../input/controls.ts'
import { trainStatus } from '../session/journey.ts'
import { capacity, expected, orderError, upkeep } from '../sim/day.ts'
import { quantity } from '../sim/ledger.ts'
import { goodsLabel } from '../sim/receipt.ts'
import { fare } from '../sim/passengers.ts'
import { express, paired, planningError, salePrice, type Manage } from '../sim/planning.ts'
import { ServiceBook } from './service.tsx'
import { Icon } from './icons.tsx'
import { fares, joineryRates, lineName, money, rates, stopIcon, stopDetails } from './working.tsx'

export function Equipment({ game, commit, select }: {
  game: Controls; commit: (cmd: Manage, notice: string) => boolean; select: (id: EngineId) => void
}) {
  const s = game.session, state = s.state
  const royal = express(state)
  const roster = (kind: 'engine' | 'wagon' | 'sovereign' | 'coach') => {
    const wagon = kind === 'wagon', coach = kind === 'coach', loco = kind === 'sovereign'
    const buy = wagon ? state.trains[0]!.wagons === 1 : coach ? royal?.wagons !== 2 : loco ? !royal : !paired(state)
    const value = wagon ? freight.wagonPrice : coach ? freight.coachPrice : loco ? freight.sovereignPrice : freight.enginePrice
    const sale = salePrice(s.revision, kind)
    const name = wagon ? 'wagon' : coach ? 'Clerestory Coach' : loco ? 'The Sovereign' : 'Kestrel'
    const label = (buy ? (wagon ? 'Buy ' : coach ? 'Attach ' : 'Commission ') : sale === value ? 'Refund ' : 'Sell ') + name
    const cmd = { kind, buy } as const
    const error = planningError(s.revision, cmd)
    const detail = loco ? '1910 express · ' + freight.engines.sovereign.speed / 1000 + ' m/s · includes one ' + freight.seats + '-seat Clerestory Coach'
      : coach ? 'Add ' + freight.seats + ' passenger seats · fares paid on arrival' : wagon
      ? engineName(state, 'chestnut') + ' · +' + freight.wagonCapacity + ' bundles per load · same ' + money(performanceFor(state, state.trains[0]!).costPerM) + '/m'
      : 'Opposing engine · ' + money(freight.engines.kestrel.costPerM) + '/m · may wait at bridge & tunnel · includes passing tracks'
    return <div class="equipment">
      <button class={'purchase choice' + (loco || coach ? ' express-key' : '')} disabled={!!error} aria-describedby={kind + '-info'}
        onClick={() => {
          const action = buy ? ' added.' : sale === value ? ' refunded.' : ' sold.'
          const result = commit(cmd, (wagon ? 'Wagon' : name) + action)
          if (result) select(coach || loco && buy ? 'sovereign' : !wagon && buy ? 'kestrel' : 'chestnut')
        }}>
        <Icon name={kind === 'engine' ? 'train' : kind} size={20}/><span>{label}</span><b>{buy ? money(value) : '+' + money(sale)}</b>
      </button>
      <small id={kind + '-info'}>{error ?? (buy ? detail : sale === value ? 'Full planning refund' : freight.resalePercent + '% resale · rounded down')}</small>
    </div>
  }
  return <div class={'purchases' + (state.golden ? ' golden' : '')}>
    {state.golden && <>{roster('sovereign')}{roster('coach')}</>}
    {roster('wagon')}{roster('engine')}
  </div>
}

export function Orders({ game }: { game: Controls }) {
  const s = game.session, state = s.state
  const [selected, select] = useState<EngineId>(game.selected.id)
  const [message, say] = useState('')
  const t = state.trains.find(t => t.id === selected) ?? state.trains[0]!
  const engine = { name: engineName(state, t.id), ...performanceFor(state, t) }, site = state.mill
  const edges = s.routes[s.choice]?.edges, quay = edges?.includes('wharf'), pavilion = edges?.includes('excursion')
  const passenger = t.id === 'sovereign'
  const available: Stop[] = passenger ? passengerStops.filter(id => pavilion || id !== 'pavilion') : [...order]
  if (!passenger && quay) available.push('quay')
  if (!passenger && state.joinery) available.push('joinery')
  const stops: Stop[] = [...order]
  if (s.plan.expanded) stops.push('quay')
  if (state.joinery) stops.push('joinery')
  if (s.plan.terrace) stops.push('pavilion')
  const crates = state.joinery && joineryRates(state.joinery, site)
  const rate = site && rates(site)
  const editing = s.planning && !game.editor.pending && !game.site
  const commit = (cmd: Manage, notice: string) => {
    const error = s.commit(cmd)
    if (!error) game.editor.note = ''
    say(error ?? (notice + (cmd.kind === 'order' ? '' : ' Cash ' + money(s.state.cash) + '.')))
    return !error
  }
  const reorder = (stops: Stop[]) => {
    const message = stops.map(k => stopNames[k]).join(' → ')
    commit({ kind: 'order', engine: t.id, stops }, message)
  }
  const shift = (i: number, step: number) => {
    const stops = [...t.order]
    const [item] = stops.splice(i, 1)
    stops.splice(i + step, 0, item!)
    reorder(stops)
  }
  return <div class="order-book">
    <div class="ledger-strip">
      <span><Icon name="cash" size={17}/> Cash <b>{money(state.cash)}</b></span>
      <span>Daily upkeep <b>{money(upkeep(state))}</b></span>
    </div>
    <div class="fleet" aria-label="Locomotives">
      {state.trains.map(train => <button key={train.id} class={train.id} aria-pressed={train.id === t.id}
        onClick={() => { select(train.id); say('') }}>
        <Icon name={train.id === 'sovereign' ? 'sovereign' : 'train'} size={22}/>{engineName(state, train.id)}
      </button>)}
      <button class="follow-engine" title={'Follow ' + engine.name} aria-label={'Follow ' + engine.name + ' on table'}
        onClick={() => {
          if (!game.view.follow || game.world.selected !== t.id) game.follow(t.id)
          game.togglePanel()
        }}><Icon name="follow" size={19}/> Follow</button>
    </div>
    <div class="consist">
      <span><Icon name={passenger ? 'coach' : 'wagon'} size={18}/>{quantity(t.cargo)} / {capacity(t)} {passenger ? 'seats' : t.cargo[0]?.stage ?? 'bundles'}</span>
      <span>{money(engine.costPerM)} per m</span>
      <span>{(engine.speed / 1000).toFixed(2).replace(/0$/, '')} m/s</span>
    </div>
    {passenger && <div class="ticket-board">
      <strong><Icon name="passengers" size={18}/> {t.wagons} Clerestory {t.wagons > 1 ? 'Coaches' : 'Coach'}</strong>
      {t.cargo.map(lot => <span key={lot.first}>{lot.count} from {stopNames[lot.from!]} to {stopNames[lot.destination!]} · {money(lot.count * fare(lot.from!, lot.destination!).amount)}</span>)}
      {passengerStops.map(from => <span key={from}><b>{stopNames[from]}</b> · {fares(s, from).map(f =>
        f.passengers + ' to ' + stopNames[f.to] + ' at ' + money(f.price)).join(' · ')}</span>)}
    </div>}
    <details class="service-history" key={t.id}>
      <summary><Icon name="history" size={18}/>{engine.name} service history
        <span>{t.history.distanceMeters} m · {passenger ? goodsLabel('passengers', t.history.passengers ?? 0)
          : t.history.deliveries + (t.history.deliveries === 1 ? ' delivery' : ' deliveries')}</span>
      </summary>
      <ServiceBook engine={t.id} book={t.history}/>
    </details>
    <div class="order-title">
      <b>Calling order</b>
      <span>{s.planning ? 'Next · ' + stopNames[t.next] : trainStatus(t, state, true, s.service)}</span>
    </div>
    <ol class="stops" aria-label={engine.name + ' ordered stops'}>
      {t.order.map((stop, i) => {
        const name = stopNames[stop]
        const without = t.order.filter(k => k !== stop)
        const rule = orderError(without, t)
        return <li key={stop}>
          <span class="ordinal">{i + 1}</span>
          <span class="stop-note"><b>{name}</b><small>{expected(t, stop)}</small></span>
          {editing && <div class="stop-tools">
            <button disabled={!i} aria-label={'Move ' + name + ' earlier'} title="Earlier" onClick={() => shift(i, -1)}>
              <Icon name="previous" size={16}/></button>
            <button disabled={i === t.order.length - 1} aria-label={'Move ' + name + ' later'} title="Later" onClick={() => shift(i, 1)}>
              <Icon name="chevron" size={16}/></button>
            <button disabled={!!rule} aria-label={'Skip ' + name} title={rule ?? 'Skip stop'} onClick={() => reorder(without)}>
              <Icon name="minus" size={16}/></button>
          </div>}
          {!editing && <small class="inventory-note">{stopDetails(s, stop, true)}</small>}
        </li>
      })}
    </ol>
    {editing && available.filter(k => !t.order.includes(k)).map(k =>
      <button key={k} class="restore-stop" onClick={() => reorder([...t.order, k])}><Icon name="plus" size={16}/>Add {stopNames[k]}</button>)}
    <p class="order-help">{state.golden && edges ? 'Via ' + lineName(edges) + '.' : quay ? 'Runs via Copper Quay.' : t.id === 'chestnut' ? 'Runs toward Brook bridge.' : 'Runs toward Hollow Hill.'}{' '}
      Calls repeat in order. {passenger ? 'Passengers keep their tickets through intermediate stops.' : t.cargo.length ? 'Loaded cargo keeps its destination.' : 'Passing an unscheduled stop leaves cargo aboard.'}</p>
    {editing && <Equipment game={game} commit={commit} select={select}/>}
    <div class={'order-message' + (s.issue && s.planning ? ' blocked' : '')} role="status">
      <Icon name={s.issue && s.planning ? 'stop' : 'check'} size={17}/>
      <span>{s.planning && !editing ? 'Confirm or cancel the table edit to change orders.' : s.planning
        ? s.issue ?? (message || 'Route ready · Orders take effect at sunrise.')
        : 'Orders are fixed until sunset.'}</span>
    </div>
    <div class={'stocklist' + (s.plan.expanded ? ' industrial' : '')}>
      {stops.map(k => <span key={k}><Icon name={stopIcon[k]} size={20}/>
        <b>{k === 'mill' ? site ? freight.sites[site].name : 'Mill needed' : stopNames[k]}</b>
        <small>{stopDetails(s, k)}</small>
      </span>)}
    </div>
    <p class="order-help">{rate ? 'Mill pays ' + money(rate.logs) + ' per log. Town pays ' + money(rate.lumber) +
      ' per bundle of lumber including the chain bonus.' : 'Place the mill to see the freight rates.'}{' '}
      {rate && s.plan.expanded && 'Copper Quay pays ' + money(rate.quay) + ' per bundle. '}
      {crates && crates.lumber && 'Joinery pays ' + money(crates.lumber) + ' per bundle. Fine Millwork pays ' + money(crates.pine) +
        ' at Pine Ridge or ' + money(crates.quay) + ' at Copper Quay. '}
      {editing ? 'New purchases refund in full until dispatch.' : ''}</p>
    <div class="actions">
      {editing && <button class="ink-link" onClick={() => { game.togglePanel(); game.works() }}>
        <Icon name={state.golden ? 'works' : 'mill'} size={17}/>{state.golden ? 'Works' : site ? 'Move sawmill' : 'Site the mill'}</button>}
      {editing && <button class="ink-link" onClick={() => game.togglePanel('catalogue')}><Icon name="catalogue" size={17}/>Catalogue</button>}
      <button class="choice" onClick={() => game.togglePanel()}>{editing ? 'Done' : 'Back to table'}</button>
    </div>
  </div>
}
