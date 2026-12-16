import { badges, hasTerrace, eraAt, lastEra, events, numerals } from '../content/company.ts'
import { companies, difficulties, traits } from '../content/companies.ts'
import { companyRule } from './service.tsx'
import { freight, stopNames } from '../content/freight.ts'
import type { Controls } from '../input/controls.ts'
import { goodsLabel, seconds, type Receipt } from '../sim/receipt.ts'
import { Crest, Icon } from './icons.tsx'
import { cashDelta, clockTime, money, number, signed } from './working.tsx'

function Consignments({ paper }: { paper: Receipt }) {
  const todayLogs = new Set(paper.deliveries.filter(d => d.lot.stage === 'logs').map(d => d.id))
  return <details class="consignments">
    <summary><Icon name="receipt" size={18}/> Consignment book <span>{paper.trace.length}<span class="unit"> {paper.trace.length === 1 ? 'delivery' : 'deliveries'}</span></span></summary>
    <p>Each delivery pays once. Subtract that engine’s costs since its previous payment, then multiply a positive margin
      by {freight.goods.logs.factor} for logs or {freight.goods.lumber.factor} for lumber{hasTerrace(paper.era) &&
        ', ' + freight.goods.millwork.factor + ' for Fine Millwork or ' + freight.goods.passengers.factor + ' for fares'}. Prestige multiplies that result.
      Cash bonuses stay in the till. Losses count once.</p>
    <p><b>{companies[paper.companyId].name}</b> · {companyRule(paper.companyId)}</p>
    {paper.skipCash > 0 && <p>Draft capital · {cashDelta(paper.skipCash)} included in opening cash before dispatch.</p>}
    {paper.badgeReport.map(line => <div class="engine-entry pin-report" key={line.slot}>
      <b>{line.slot + 1} · {badges[line.id].name} {numerals[line.rank - 1]}</b>
      <span>{line.reason ?? (line.uses ? 'In use on ' + line.uses + (line.uses === 1 ? ' engine' : ' engines') :
        line.count + (line.count === 1 ? ' strike' : ' strikes') +
        (line.repeats.length ? ' · Repeated ' + line.repeats.map(id => badges[id].name).join(' and ') :
          line.factor > 1 ? ' · ×' + line.factor + ' valuation' : '') +
        (line.cash ? ' · ' + cashDelta(line.cash) + ' cash' : ''))}</span>
    </div>)}
    {paper.engines.map(t => <div key={t.id} class="engine-entry">
      <b>{t.name} · {(t.distance / 1000).toFixed(1)} m</b>
      {t.id === 'sovereign' && <small>{goodsLabel('passengers', t.passengers)} alighted · {money(paper.fares)} in fares</small>}
      <span>{money(t.running)} running · {cashDelta(t.net)} before upkeep</span>
      <small>Waits (real time) · {seconds(t.bridge + t.tunnel)} traffic · {seconds(t.queued)} platform · {seconds(t.supply)} supply</small>
    </div>)}
    {paper.trace.map(({ delivery: d, running, valuation }) => {
      const last = d.lot.first + d.lot.count - 1
      const ref = d.kind === 'fare' ? 'Tickets #' + d.lot.first + '–' + last : d.lot.count > 1 ? `Lots #${d.lot.first}–${last}` : `Lot #${d.lot.first}`
      const carried = (d.lot.stage === 'lumber' || d.lot.stage === 'millwork') && !!d.lot.paid[0] && !todayLogs.has(d.lot.paid[0])
      const lineage = d.kind === 'fare' ? stopNames[d.lot.from!] + ' → ' + stopNames[d.to] :
        d.lot.stage === 'millwork' ? 'Logs → Lumber → Fine Millwork' : d.lot.stage === 'lumber' ? 'Logs → Lumber' : 'Logs from Alderbrook'
      return <div class="consignment" key={d.id}>
        <strong>{clockTime(d.tick)} · {paper.engines.find(t => t.id === d.engine)!.name} → {stopNames[d.to]}</strong>
        <span>{goodsLabel(d.lot.stage, d.lot.count)} · {cashDelta(d.amount)} · {signed(valuation)} valuation</span>
        <small>Base {money(d.base)} + distance {money(d.distance)} + demand {money(d.demand)}
          {d.completion > 0 && ' + completion ' + money(d.completion)} · running {money(running)}</small>
        {!!d.charter && <small class="stamped">{companies[paper.companyId].name} · {cashDelta(d.charter)} cash</small>}
        {!!d.conductor && <small class="stamped">First Class · {cashDelta(d.conductor)} cash</small>}
        {!!d.wharf && <small class="stamped">Wharf Regular · {cashDelta(d.wharf)} cash</small>}
        {d.hits?.map(hit => <small class="stamped" key={hit.slot + hit.badge + hit.repeat}>{badges[hit.badge].name} {numerals[hit.rank - 1]}
          {hit.repeat && ' repeats ' + badges[hit.repeat].name}{hit.factor > 1 && ' · ×' + hit.factor + ' valuation'}{hit.cash > 0 && ' · ' + cashDelta(hit.cash) + ' cash'}
        </small>)}
        <small>{ref} · {lineage}{carried && ' · From earlier day'}</small>
      </div>
    })}
    <p>Remaining running costs {money(paper.unallocated)} and shared upkeep {money(paper.upkeep)} count once.</p>
  </details>
}

export function ReceiptSlip({ game }: { game: Controls }) {
  const s = game.session, paper = s.paper!
  const era = eraAt(paper.era), due = paper.eraDay === era.days, met = BigInt(paper.growth) >= paper.target
  const ending = due && !s.sandbox && (!met || lastEra(paper.era))
  const golden = hasTerrace(paper.era)
  const intake = paper.deliveries.filter(d => d.to === 'joinery')
  const boards = intake.reduce((n, d) => n + d.lot.count, 0), paid = intake.reduce((n, d) => n + d.amount, 0)
  const event = paper.event, unlocked = paper.stretch === 2 ? 'Extra offer + patent' : paper.stretch ? 'Extra offer' : ''
  return <div class={'slip' + (golden ? ' golden' : '')}>
    <div class="masthead">
      <Crest/>
      <div><strong>{companies[paper.companyId].name}</strong><small>{difficulties[paper.difficulty].name} · {era.name} · {era.year}{paper.rescue && ' · Rescue'}</small></div>
      <span aria-hidden="true" class="postmark">Day<b>{paper.day}</b></span>
    </div>
    <div class="bill">
      <div class="accounts-heading">
        <h2 id="drawer-title">Day {paper.day} receipt</h2><span>{freight.sites[paper.site].name}<span class="unit"> mill</span></span>
      </div>
      <dl class="charges">
        <div><dt><Icon name="logs" size={17}/> Logs to sawmill × {paper.units.logs}</dt><dd>{money(paper.freight.logs)}</dd></div>
        <div><dt><Icon name="lumber" size={17}/> {paper.era ? 'Lumber sold' : 'Lumber to town'} × {paper.units.lumber - boards}</dt><dd>{money(paper.freight.lumber - paid)}</dd></div>
        {boards > 0 && <div><dt><Icon name="joinery" size={17}/> Lumber to joinery × {boards}</dt><dd>{money(paid)}</dd></div>}
        {golden && <>
          <div><dt><Icon name="millwork" size={17}/> Fine Millwork × {paper.units.millwork}</dt><dd>{money(paper.freight.millwork)}</dd></div>
          <div><dt><Icon name="passengers" size={17}/> Passenger fares × {paper.units.passengers}</dt><dd>{money(paper.fares)}</dd></div>
        </>}
        <div class="sum"><dt>{golden ? 'Total receipts' : 'Freight receipts'}</dt><dd>{money(paper.revenue)}</dd></div>
        <div><dt>Running expenses</dt><dd>{money(-paper.running)}</dd></div>
        <div><dt>Shared upkeep</dt><dd>{money(-paper.upkeep)}</dd></div>
      </dl>
    </div>
    <div class="result">
      <div class="receipt-totals">
        <div><span><Icon name="cash" size={19}/> Net cash</span><b>{cashDelta(paper.net)}</b>
          <small>{money(paper.closingCash)} on hand</small></div>
        <div><span><Icon name="valuation" size={19}/><span>Valuation<span class="unit"> change</span></span></span><b>{signed(paper.valuation)}</b>
          <small>{number(paper.closingValue)} cumulative</small></div>
      </div>
      <div class={'era-account' + (met ? ' met' : '')}>
        <b>{number(paper.growth)} {s.sandbox ? 'valuation · Free play' : '/ ' + number(paper.target) +
          ' · ' + (met ? 'Target met' : due ? 'Target missed' : era.name + ' valuation')}</b>
        {unlocked && !ending && <span>{unlocked} at sunrise</span>}
        {event && <span>{events[event.id].name} · {event.count}/{events[event.id].goal} · {event.reward ?
          cashDelta(event.reward) + (s.completed ? ' on acceptance' : ' awarded') : 'Reward missed'}</span>}
      </div>
      {paper.aboard.length > 0 && <p class="aboard">
        <b>Still aboard · </b>
        {paper.aboard.map((a, i) => {
          const through = a.stage === 'passengers' && paper.aboard[i - 1]?.id === a.id
          return <span key={a.id + i}>
            {through ? ' and ' + a.count : (i ? ' · ' : '') + a.name + ' carrying ' +
              (a.stage === 'lumber' ? a.count + ' lumber' : goodsLabel(a.stage, a.count))} to {stopNames[a.next]}
          </span>
        })}
      </p>}
      {paper.engines.map(t => t.earned.map(id => <p key={t.id + id} class="honour">
        <b>{t.name} · {traits[id].name}</b> · <span class={golden ? 'unit' : undefined}>{traits[id].reason} </span>{traits[id].benefit}</p>))}
      <details class="observation">
        <summary><strong>Stationmaster’s note</strong></summary>
        <p>{paper.observation}</p>
      </details>
    </div>
    <Consignments paper={paper}/>
    <div class="receipt-actions">
      <button class="ink-link" onClick={() => game.togglePanel()}>{s.completed ? 'Inspect table' : 'Close receipt'}</button>
      {s.completed && <>
        <button class="rewind" aria-label={s.watch ? 'Rewind day' : 'Rewind spent'} disabled={!s.watch}
          title={s.watch ? 'Restore the pre-dispatch plan · ' + (s.sandbox ? 'Unlimited' : s.rewinds + ' remaining') : 'Watch spent for this era'}
          onClick={() => game.rewind()}><Icon name="pocket" size={25}/>{s.watch ? 'Rewind' + (s.sandbox ? ' ∞' : ' ' + s.rewinds) : 'Spent'}</button>
        <button class="choice" onClick={() => game.nextDay()}>{due ? 'Accept day' : 'Plan day ' + (paper.day + 1)}<Icon name="chevron" size={15}/></button>
      </>}
    </div>
    {s.completed && <small class="grant">{ending ? 'Accept to close the era' : 'Trains stay in place · ' + money(s.grant) + ' grant at sunrise'}
      {!s.sandbox && ' · ' + s.rescues + (s.rescues === 1 ? ' rescue' : ' rescues')}</small>}
  </div>
}
