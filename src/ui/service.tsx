import { eraAt } from '../content/company.ts'
import { companies, traits, type CompanyId } from '../content/companies.ts'
import type { EngineId } from '../content/freight.ts'
import type { History } from '../sim/history.ts'
import { crateLabel } from '../sim/receipt.ts'
import { cashDelta, number } from './working.tsx'
import { Icon } from './icons.tsx'

export function companyRule(id: CompanyId) {
  const company = companies[id]
  const bonus = cashDelta(company.premium)
  if (id === 'blackstone') return bonus + ' per unit from full two-wagon loads. ' + cashDelta(company.upkeep) + ' daily upkeep.'
  if (id === 'crown') return bonus + ' per unit past both sights or on a veteran. ' + cashDelta(company.upkeep) + ' daily upkeep.'
  return 'Standard freight rates and upkeep. Free to focus on any route.'
}

// A builder's plate for both the active order book and archived locomotives.
export function ServiceBook({ book, engine }: { book: History; engine: EngineId }) {
  const express = engine === 'sovereign', passengers = book.passengers ?? 0
  return <div class="service-book">
    <dl>
      <div><dt>Commissioned</dt><dd>{eraAt(book.eraCommissioned).year}</dd></div>
      <div><dt>Days worked</dt><dd>{book.daysWorked}</dd></div>
      <div><dt>Mileage</dt><dd>{number(book.distanceMeters)} m</dd></div>
      <div><dt>{express ? 'Travel parties' : 'Deliveries'}</dt><dd>{book.deliveries}</dd></div>
      {express ? <>
        <div><dt>Passengers</dt><dd>{number(passengers)}</dd></div>
        <div><dt>First Class</dt><dd>{book.earnedOn.conductor
          ? 'Day ' + book.earnedOn.conductor : passengers + ' / ' + traits.conductor.threshold}</dd></div>
      </> : <>
        <div><dt>Logs hauled</dt><dd>{book.logsHauled}</dd></div>
        <div><dt>Lumber hauled</dt><dd>{book.lumberHauled}</dd></div>
        {book.millworkHauled !== undefined && <div><dt>Fine Millwork</dt><dd>{crateLabel(book.millworkHauled)}</dd></div>}
      </>}
    </dl>
    <p>{express ? 'Best passenger booking' : 'Best delivery'} · <b>{number(book.bestDeliveryValuation)}</b> valuation
      {!express && <> · <b>{book.quayExports}</b> quay exports</>}</p>
    {book.traits.length ? <ul class="trait-list">{book.traits.map(id =>
      <li key={id}><Icon name={id === 'conductor' ? 'passengers' : id === 'distance' ? 'distance' : id === 'veteran' ? 'history' : id === 'wharf' ? 'quay' : 'full'} size={22}/>
        <span><b>{traits[id].name}</b> · {traits[id].reason} {traits[id].benefit}</span>
      </li>)}</ul> : express ? <p>Bring {traits.conductor.threshold} passengers to their stops to earn First Class.</p> : <p>Earn Workhorse at 15 deliveries, Wharf Regular at 6 exports or Iron Distance at 500 m.</p>}
  </div>
}
