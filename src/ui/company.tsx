import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { badges, company, eras, events, hires, effectOf, rankOf, slotCount, picksPerDay, numerals, type Badge, type EventId, type Rank } from '../content/company.ts'

import { targetFor } from '../content/companies.ts'
import { SaveBanner } from './backup.tsx'
import { companyRule } from './service.tsx'
import type { Controls } from '../input/controls.ts'
import type { DecisionPhase, Session } from '../session/session.ts'
import { eligible, scenic } from '../sim/badges.ts'
import { eraValue, targetMet } from '../sim/company.ts'
import { planningError, type Manage } from '../sim/planning.ts'
import { Crest, Icon, type SymbolName } from './icons.tsx'
import { Equipment } from './orders.tsx'
import { cashDelta, lineName, money, number, rates } from './working.tsx'

const emblem = (id: Badge) => id === 'junction' ? 'crossing' : id
const eventMark: Record<EventId, SymbolName> = { fair: 'market', canal: 'logs', roof: 'station', steamship: 'quay', exhibition: 'millwork', regatta: 'pavilion' }
const metals = ['Bronze', 'Silver', 'Gold'] as const

export function Enamel({ id, rank = 1 }: { id: Badge; rank?: Rank }) {
  return <span class={'enamel-pin ' + badges[id].group + ' ' + metals[rank - 1]} aria-hidden="true">
    <Icon name={emblem(id)}/><span class="rank-pips">{numerals.slice(0, rank).map(n => <i key={n}/>)}</span>
  </span>
}

function struck(s: Session, slot: number) {
  const book = s.run?.ledger
  if (!book || s.completed) return
  // Only inspect the tail of the ledger. Even a fast dispatch leaves
  // time to read a delivery and its successive multiplier stamps.
  const window = Math.max(24, s.speed * 14)
  for (let i = book.entries.length - 1; i >= 0; i--) {
    const d = book.entries[i]!
    if (s.ticks - d.tick > window) break
    if (d.kind !== 'freight' && d.kind !== 'fare') continue
    const hit = d.hits?.find(h => h.slot === slot)
    if (hit) {
      let factor = hit.factor
      if (hit.repeat) for (const copy of d.hits!) if (copy !== hit && copy.slot === slot) factor *= copy.factor
      return { id: d.id, text: factor > 1 ? '×' + factor : cashDelta(hit.cash) }
    }
  }
  const op = book.operations?.findLast(o => o.slot === slot && s.ticks - o.tick <= window)
  if (op) return { id: op.engine + op.tick, text: 'On' }
}

export function BadgeTray({ game }: { game: Controls }) {
  const s = game.session, strip = s.company.badges
  const titles = strip.map(({ id, rank }, i) => badges[id].name + ' ' + numerals[rank - 1] + (eligible(s.state, s.service, i) && !s.issue ? ' ready' : ' inactive'))
  return <nav class="badge-tray" data-slots={slotCount(s.company.era)} aria-label="Company desk">
    <button class="strip" onClick={() => game.togglePanel('badges')} aria-label="Company badges"
      title={titles.join(' · ') || 'Free company badges after each day'}>
      <span class="sr">{titles.join(', ') || slotCount(s.company.era) + ' empty badge slots'}</span>
      {numerals.slice(0, slotCount(s.company.era)).map((roman, i) => {
        const pin = strip[i], pulse = pin && struck(s, i)
        const ready = !s.issue && eligible(s.state, s.service, i)
        return <span key={roman} class={'well' + (ready ? ' eligible' : '')} style={{ '--strike': (i * 90) + 'ms' }}>
          {pin ? <><Enamel {...pin}/><span class="pip" aria-hidden="true">{ready ? '✓' : '–'}</span>
            {pulse && <b class="fired" key={pulse.id}>{pulse.text}</b>}</> : <i>{roman}</i>}
        </span>
      })}
    </button>
    <button class="shop-key" aria-label="Equipment catalogue" title="Equipment catalogue" onClick={() => game.togglePanel('catalogue')}>
      <Icon name="catalogue" size={21}/><span>Catalogue</span>
    </button>
  </nav>
}

const contractDay = (s: Session) => s.state.day + s.era.days - s.company.day

function Charter({ game }: { game: Controls }) {
  const s = game.session
  return <>
    <div class="banner">
      <Crest/>
      <div><small>{s.operator.name} · {s.mode.name} · Era {numerals[s.company.era]}</small>
        <h2 id="decision-title">{s.era.name} · {s.era.year}</h2></div>
    </div>
    <div class="charter-body">
      <p class="mandate">{s.sandbox ? 'Build freely · No charter defeat' :
        <>Grow valuation by <strong>{number(s.era.target)}</strong> over <strong>{s.era.days} days</strong>.</>}</p>
      <p class="brief">Choose an optional day {contractDay(s)} contract. {s.sandbox ? 'Keep playing after the last era.' : 'Only valuation decides survival.'}</p>
      <div class="tenders">
        {s.era.events.map(id => {
          const event = events[id]
          return <button class="tender" key={id} aria-label={'Choose ' + event.name} aria-describedby={'event-' + id}
            onClick={() => { if (s.selectEvent(id)) game.beginPlanning() }}>
            <span class="tender-head"><Icon name={eventMark[id]} size={25}/>{event.name}</span>
            <span id={'event-' + id} class="offer-copy">
              <i>{event.headline}</i><span>{event.objective} on day {contractDay(s)}.</span>
              <strong>{cashDelta(event.reward)} cash <Icon name="chevron" size={14}/></strong>
            </span>
          </button>
        })}
      </div>
      <div class="funding"><Icon name="cash" size={19}/>{money(s.state.cash)} to invest
        <span>·</span><Icon name="pocket" size={20}/>{s.sandbox ? 'Unlimited rewinds' :
          s.rewinds + (s.rewinds === 1 ? ' rewind' : ' rewinds') + ' this era'}</div>
      {!s.company.era && <div class="launch-links">
        <button class="ink-link" onClick={() => game.openRoom('company')}><Icon name="contract" size={17}/>New company</button>
        <button class="ink-link" onClick={() => game.openRoom()}><Icon name="cup" size={17}/>Hobby Room</button>
      </div>}
    </div>
  </>
}

function Draft({ game }: { game: Controls }) {
  const s = game.session, c = s.company
  const [pick, choose] = useState<Badge>()
  const full = c.badges.length === slotCount(c.era)
  const count = picksPerDay(c.era)
  const take = (id?: Badge, replace?: number) => {
    if (s.draft(id, replace) && s.planning) game.beginPlanning()
  }
  return <>
    <div class="banner"><div><small>{s.era.name} · Day {s.state.day} · {money(s.state.cash)} on hand
      {count > 1 && ' · Pick ' + (count - c.picks + 1) + ' of ' + count}</small>
      <h2 id="decision-title">{pick ? 'Replace a badge' : 'Choose a free badge'}</h2></div></div>
    <div class="draft-body">
      {pick ? <>
        <p class="brief" role="status">Pin <b>{badges[pick].name}</b> in place of one of these badges.</p>
        <div class="draft-grid replacement">{c.badges.map((pin, i) =>
          <button class="badge-offer" key={pin.id} aria-label={'Replace ' + badges[pin.id].name} onClick={() => take(pick, i)}>
            <Enamel {...pin}/><strong>{badges[pin.id].name}</strong>
            <small>Slot {numerals[i]} · Rank {numerals[pin.rank - 1]}</small>
            <span>{effectOf(pin).rule}</span>
          </button>)}</div>
        <button class="ink-link" onClick={() => choose(undefined)}><Icon name="previous" size={15}/>Back to offers</button>
      </> : <>
        <div class="draft-grid">{c.draft.map(id => {
          const badge = badges[id], current = rankOf(c.badges, id)
          const rank = current === 2 ? 3 : current === 1 ? 2 : 1
          const label = current ? 'Rank up ' + badge.name + ' to ' + numerals[current] : 'Take ' + badge.name
          return <button class={'badge-offer' + (current ? ' upgrade ' + metals[rank - 1] : '')} key={id}
            aria-label={label} aria-describedby={'draft-' + id} onClick={() => !current && full ? choose(id) : take(id)}>
            <Enamel id={id} rank={rank}/><strong>{badge.name}</strong>
            <small>{current ? 'Rank up · ' + numerals[current - 1] + ' → ' + numerals[current] :
              'New · ' + badge.group + ' · ' + badge.rarity}</small>
            <span id={'draft-' + id}>
              {current && <span class="old-rule">{badge.ranks[current - 1]!.rule}</span>}
              {badge.ranks[rank - 1]!.rule}
            </span>
          </button>
        })}</div>
        <div class="draft-footer"><span>{full ? 'Rank up in place or replace a badge' :
          'New badges go in slot ' + numerals[c.badges.length]}</span>
          <button class="ink-link" onClick={() => take()}>Skip draft · {cashDelta(company.skipCash)}<Icon name="chevron" size={15}/></button></div>
      </>}
    </div>
  </>
}

function Gazette({ game }: { game: Controls }) {
  const s = game.session, record = s.records.at(-1)!
  return <article class="newsprint">
    <div class="press-line"><span>Special edition</span><span>Willowmere · {s.era.year}</span><span>One penny</span></div>
    <h2 id="decision-title">The Willowmere Gazette</h2>
    {s.era.leaf === 'harbor' && !s.records.some(r => eras[r.era]?.leaf === 'harbor') ? <>
    <p class="gazette-lead">Copper Quay opens for trade</p>
    <div class="press-columns">
      <div class="engraving"><Icon name="quay" size={72}/><strong>Pioneer · {number(record.growth)}</strong></div>
      <p>A new harbor leaf has unfolded to the east. Connect the brass pins at <b>Copper Quay</b> for
        a <b>{money(company.quay.premium)} export premium</b> on each bundle. {company.quay.orders} orders a day await.</p>
      <p><b>Slot IV unlocked!</b> Take two picks each morning. Keep your Pioneer loop or open a long-haul route.
        Chestnut can become <b>Monarch</b> for {money(company.rebuild.price)}.</p>
    </div>
    </> : s.era.leaf === 'terrace' ? <>
      <p class="gazette-lead">Golden Age · Excursions to Grand Pavilion</p>
      <div class="press-columns">
        <div class="engraving"><Icon name="sovereign" size={76}/><strong>Industrial · {number(record.growth)}</strong></div>
        <p>The western terrace opens for the regatta. Connect the brass pins and commission <b>The Sovereign</b> to
          bring passengers to <b>Grand Pavilion</b> in a Clerestory Coach.</p>
        <p><b>Slot V unlocked!</b> A fresh pocket watch is yours. Open <b>Works</b> to turn lumber into
          Fine Millwork at a <b>Timber Joinery</b>. Buyers in town and at the quay pay a premium.</p>
      </div>
    </> : <p class="gazette-lead">The {s.era.name} era begins · {s.era.slots} badge slots · {s.era.picks} picks each morning</p>}
    <div class="news-footer"><b>{s.sandbox ? 'Sandbox · Free play' : s.era.name + ' target · +' + number(s.era.target)}</b>
      <button class="choice" onClick={() => s.readNews()}>{s.era.leaf === 'harbor' && !s.records.some(r => eras[r.era]?.leaf === 'harbor')
        ? 'Open the eastern leaf' : s.era.leaf === 'terrace' ? 'Open the western terrace' : 'Read the new charter'}<Icon name="chevron" size={16}/></button></div>
  </article>
}

function Restructure({ game }: { game: Controls }) {
  const s = game.session, short = BigInt(s.era.target) - eraValue(s.state)
  return <>
    <div class="banner"><Icon name="contract" size={37}/><div><small>Board of directors · {s.era.year}</small>
      <h2 id="decision-title">Emergency restructuring</h2></div></div>
    <div class="charter-body">
      <p class="mandate">The railway is <strong>{number(short.toString())}</strong> short.</p>
      <p class="brief">Trade one asset for an extra dispatch. {s.rescues === 1 ? 'One rescue remains.' : s.rescues + ' rescues remain.'} No grant, draft or event this time.</p>
      <div class="sacrifices">{s.sacrifices.map(item => {
        const option = item.kind === 'badge' ? 'Surrender ' + badges[item.id as Badge].name :
          item.kind === 'auction' ? 'Auction Kestrel' : 'Mortgage the railway'
        return <button key={item.id} class="tender" onClick={() => { if (s.restructure(item.id)) game.beginPlanning() }}>
          {item.kind === 'badge' ? <Enamel id={item.id as Badge} rank={rankOf(s.company.badges, item.id as Badge)}/> : <Icon name={item.kind === 'auction' ? 'train' : 'cash'}/>}
          <span><strong>{option}</strong><small>{item.kind === 'badge' ? 'Give up this badge for the run.' :
            item.kind === 'auction' ? 'Proceeds go to creditors.' : 'Pay ' + money(company.rescueCost) + ' now. Debt is allowed.'}</small></span>
          <Icon name="chevron" size={14}/>
        </button>
      })}</div>
      <p class="brief">{money(s.state.cash)} on hand · Reach {number(s.era.target)} valuation to survive.</p>
    </div>
  </>
}

function Ending({ game }: { game: Controls }) {
  const s = game.session, won = s.phase === 'victory'
  return <>
    <div class="banner"><Icon name={won ? 'cup' : 'stop'} size={44}/>
      <div><small>{s.operator.name} · {s.mode.name} · Final accounts</small><h2 id="decision-title">{won ? 'Victory' : 'Defeat'}</h2></div>
    </div>
    <div class="charter-body">
      <p class="mandate">{won ? 'All ' + eras.length + ' eras completed.' : 'The railway missed its ' + s.era.name + ' target.'}</p>
      <div class="final-book">{eras.map((era, i) => {
        const record = s.records.findLast(r => r.era === i)
        const contract = s.records.find(r => r.era === i && r.event)?.event
        if (!record) return null
        return <div key={i}>
          <div><b>{era.name} · {era.year}</b><strong>{number(record.growth)} / {number(targetFor(s.state.difficulty, i))}</strong></div>
          <small>{record.rescue ? 'Extra dispatch · ' : ''}{contract && events[contract.id].name}
            {contract && (contract.reward ? ' · ' + cashDelta(contract.reward) : ' · Reward missed')}</small>
        </div>
      })}</div>
      <p class="final-capital"><b>{number(s.state.valuation)}</b> lifetime valuation · <b>{money(s.state.cash)}</b> cash</p>
      <div class="news-footer"><small>{s.records.length} dispatches · Replay <code>{s.resultHash}</code></small>
        <button class="ink-link" onClick={() => game.openRoom('ledger')}><Icon name="cup" size={18}/>Hobby Room</button>
        <button class="choice" onClick={() => game.restart()}><Icon name="reset" size={18}/>Restart</button></div>
    </div>
  </>
}

export function Decision({ game, phase }: { game: Controls; phase: DecisionPhase }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector('button')?.focus({ preventScroll: true })
    return () => {
      // The board is inert until the native modal has been dismissed.
      d.close()
      if (game.session.planning) game.canvas.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} class={'decision ' + phase} aria-labelledby="decision-title" onCancel={e => e.preventDefault()}>
    <section><SaveBanner game={game}/>{phase === 'event' ? <Charter game={game}/> : phase === 'draft' ? <Draft game={game}/> :
      phase === 'newspaper' ? <Gazette game={game}/> : phase === 'rescue' ? <Restructure game={game}/> :
        <Ending game={game}/>}</section>
  </dialog>
}

function Arrangement({ game, editing, commit }: {
  game: Controls; editing: boolean; commit: (cmd: Manage, notice: string) => boolean
}) {
  const s = game.session, c = s.company, contract = events[c.event!]
  return <>
    <div class="company-target">
      <b>{s.operator.name} · {s.mode.name}</b>
      <span>{companyRule(s.state.companyId)}</span>
      <b>{s.era.name} · {c.rescue ? 'Rescue' : 'Day ' + s.state.day + (s.sandbox ? '' : ' of ' + contractDay(s))}</b>
      <strong>{number(eraValue(s.state).toString())}{!s.sandbox && ' / ' + number(s.era.target)} valuation</strong>
      <span>{s.sandbox ? 'Free play · No charter defeat.' : targetMet(s.state) ? 'Target reached · play on for extra offers.' :
        'Extra choice at ' + number(Math.ceil(s.era.target * 1.5)) + ' · premium at ' + number(Math.ceil(s.era.target * 2.5))}</span>
      {!c.rescue && c.day <= s.era.days && <span>{contract.name} · {contract.objective} on day {contractDay(s)} for {cashDelta(contract.reward)}.</span>}
      <span>{s.sandbox ? 'Unlimited rewinds' : <>
        {s.rewinds} {s.rewinds === 1 ? 'rewind' : 'rewinds'} · {s.rescues} {s.rescues === 1 ? 'rescue' : 'rescues'}
      </>} · {number(s.state.valuation)} lifetime</span>
    </div>
    <h3>Badge order</h3>
    <p class="fine-print">Triggers run from left to right. A tick means the current plan can qualify.</p>
    <ol class="pin-list">{numerals.slice(0, slotCount(s.company.era)).map((roman, i) => {
      const pin = c.badges[i]
      if (!pin) return <li class="vacant" key={i}><b>{roman}</b> Empty · draft a badge at sunrise</li>
      const { id, rank } = pin
      const ready = !s.issue && eligible(s.state, s.service, i)
      return <li key={i}>
        <Enamel {...pin}/><div><strong>{badges[id].name} {numerals[rank - 1]}</strong>
          <small class={ready ? 'is-ready' : 'is-idle'}>{ready ? '✓ Eligible' : '– Inactive'} · {rank === 3 ? 'Gold Masterwork' : metals[rank - 1]}</small>
          <span>{effectOf(pin).rule}</span>
        </div>
        {editing && c.badges.length > 1 && <div class="pin-tools">{[-1, 1].map(step => {
          const to = i + step, label = 'Move ' + badges[id].name + (step < 0 ? ' left' : ' right')
          return <button key={step} disabled={!c.badges[to]} aria-label={label} title={label}
            onClick={() => commit({ kind: 'swap', from: i, to }, badges[id].name + ' in slot ' + numerals[to] + '.')}>
            <Icon name={step < 0 ? 'previous' : 'chevron'} size={16}/></button>
        })}</div>}
      </li>
    })}</ol>
  </>
}

function Lines({ game, commit }: { game: Controls; commit: (cmd: Manage, notice: string) => boolean }) {
  const s = game.session, road = s.service?.roads.chestnut
  const edge = game.alignment, site = s.state.mill, rate = site && rates(site)
  const sights = road && scenic(road), rank = rankOf(s.company.badges, 'scenic')
  if (!s.routes.length) return null
  return <>
    <h3>Survey the line</h3>
    {s.plan.expanded && <>
      <div class="route-book">{s.routes.map((r, choice) => {
        const port = r.edges.includes('wharf'), label = lineName(r.edges)
        return <button key={choice} aria-pressed={s.choice === choice} class="tender"
          onClick={() => { if (choice !== s.choice) commit({ kind: 'route', choice }, label + ' selected.') }}>
          <Icon name={r.edges.includes('excursion') ? 'pavilion' : port ? 'quay' : 'bend'} size={19}/><b>{label}</b>
          <span>{(r.length / 1000).toFixed(1)} m</span>
          {s.choice === choice && <Icon name="check" size={16}/>}
        </button>
      })}
        {s.plan.terrace && game.pavilionRoute < 0 && <button class="tender" onClick={() => game.showConnection('pavilion')}>
          <Icon name="build" size={19}/>Connect Grand Pavilion</button>}
        {game.quayRoute < 0 && <button class="tender" onClick={() => game.showConnection()}>
          <Icon name="build" size={19}/>Connect Copper Quay</button>}
      </div>
      <p class="fine-print">{rate && 'Lumber pays ' + money(rate.lumber) + ' in town or ' + money(rate.quay) +
        ' at the quay. '}{game.quayRoute < 0 ? 'Join both pairs of brass pins, then select the quay line.' :
          'Freight trains can call at the quay. Loaded wagons keep their buyer.'}</p>
    </>}
    {s.plan.terrace && <p class="fine-print">Select a Pavilion circuit to add Grand Pavilion to the express timetable.
      Passengers keep their destinations until they alight.</p>}
    <p class="fine-print">{sights ? 'Both sights on the line.' : 'The inland curve passes Copper Folly and Willowmere Lake.'}{' '}
      {rank ? badges.scenic.ranks[rank - 1]!.rule : 'Look for Scenic Route in the draft.'}</p>
    {edge ? <div class="route-book">
      <button class="tender" aria-label="Preview direct line" disabled={edge.bend === 0} onClick={() => game.previewLine(false)}>
        <Icon name="build" size={19}/>Direct line{!edge.bend && <Icon name="check" size={15}/>}</button>
      <button class="tender" aria-label="Preview scenic curve" disabled={sights} onClick={() => game.previewLine(true)}>
        <Icon name="scenic" size={19}/>Scenic curve{sights && <Icon name="check" size={15}/>}</button>
    </div> : <p class="fine-print">Use Adjust on the gap between Alderbrook and the meadow to change the curve.</p>}
  </>
}

export function CompanyBook({ game, panel }: { game: Controls; panel: 'catalogue' | 'badges' }) {
  const s = game.session, c = s.company
  const [note, say] = useState('')
  const editing = s.planning && !game.site && !game.editor.pending
  const shop = panel === 'catalogue'
  const [page, open] = useState('Stock')
  const commit = (cmd: Manage, notice: string) => {
    const error = s.commit(cmd)
    if (!error) { game.editor.note = ''; game.offer = false }
    say(error ?? notice)
    return !error
  }
  const rebuild = { kind: 'rebuild', buy: !c.rebuilt } as const
  const reroll = { kind: 'reroll' } as const
  const cost = company.rebuild.price
  return <div class="company-book">
    <div class="ledger-strip">
      {shop && <nav class="book-tabs" aria-label="Catalogue pages">
        {['Stock', 'Hires', ...(editing && s.routes.length ? ['Routes'] : [])].map(key =>
          <button key={key} aria-pressed={key === page} onClick={() => { open(key); say('') }}>{key}</button>)}
      </nav>}
      <span><Icon name="cash" size={19}/><b>{money(s.state.cash)}</b> cash</span>
      {editing && note && <p class="book-note" role="status">{note}</p>}
      <button class="ink-link" aria-label={shop ? 'Company badges' : 'Catalogue'} onClick={() => game.togglePanel(shop ? 'badges' : 'catalogue')}>
        <Icon name={shop ? 'master' : 'catalogue'} size={18}/>{shop ? <span><span class="book-owner">Company </span>badges</span> : 'Catalogue'}<Icon name="chevron" size={13}/>
      </button>
    </div>
    {!editing && <p class="book-note" role="status">{s.planning ?
      'Confirm or cancel the current edit to make changes.' : 'The books reopen at sunrise.'}</p>}
    {!shop && <Arrangement game={game} editing={editing} commit={commit}/>}
    {editing && !shop && rankOf(c.badges, 'scenic') && <Lines game={game} commit={commit}/>}
    {shop && <>
      <div class="book-pages">
      <section class={'stock-page' + (page === 'Stock' ? ' current' : '')}>
      <h3>Rolling stock</h3>
      {editing && <Equipment game={game} commit={commit} select={id => game.selectTrain(id)}/>}
      {!editing && <p class="fine-print">View the manifest for the fleet and its cargo.</p>}
      {c.era === 0 ? <p class="fine-print"><b>Coming in 1870</b> · Keep {money(cost)} for the Monarch rebuild.</p> :
        <div class="rebuild">
        <div><Icon name="train"/><b>Monarch rebuild</b></div>
        <span>Refit Chestnut for the rest of the run · {company.rebuild.speed / 1000} m/s · {money(company.rebuild.costPerM)}/m.</span>
        {s.revision.owned.rebuilt ? <b>In service</b> : editing &&
          <button class="choice" disabled={!!planningError(s.revision, rebuild)}
            onClick={() => commit(rebuild, c.rebuilt ? 'Rebuild refunded.' : 'Monarch in service.')}>
            {c.rebuilt ? 'Refund rebuild' : 'Rebuild Chestnut'} · {money(cost)}
          </button>}
      </div>}
      </section>
      <section class={'hires-page' + (page === 'Hires' ? ' current' : '')}>
      <h3>For hire · one day</h3>
      <p class="fine-print">One per day. Full refund before dispatch. New stock daily.
        {c.stretch > 0 && <b> {c.stretch === 2 ? 'Extra choice + patent.' : 'Extra choice unlocked.'}</b>}</p>
      <div class="hire-stock">{c.offers.map(id => {
        const offer = hires[id], hired = c.hire === id, cmd = { kind: 'hire', item: id, buy: !hired } as const
        return <button key={id} class={'tender' + (id === 'patent' ? ' premium' : '')}
          aria-pressed={hired} disabled={!editing || !!planningError(s.revision, cmd)}
          onClick={() => commit(cmd, offer.name + (hired ? ' returned.' : ' hired.'))}>
          <strong>{offer.name}</strong><b>{hired ? 'Return' : 'Hire'} · {money(offer.price)}</b>
          <span>{offer.rule}</span>
        </button>
      })}</div>
      {editing && <button class="ink-link reroll" disabled={!!planningError(s.revision, reroll)}
        onClick={() => commit(reroll, 'New stock arrived.')}>
        <Icon name="reset" size={17}/>Reroll hires · {money(company.reroll)}
      </button>}
      </section>
      {editing && s.routes.length > 0 && <section class={'lines-page' + (page === 'Routes' ? ' current' : '')}>
        <Lines game={game} commit={commit}/>
      </section>}
      </div>
    </>}
    <div class="actions">
      <button class="ink-link" onClick={() => game.togglePanel('orders')}><Icon name="train" size={17}/>{s.planning ? 'Train orders' : 'Manifest'}</button>
      <button class="choice" onClick={() => game.togglePanel()}>Back to table</button>
    </div>
  </div>
}
