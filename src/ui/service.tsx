import { eraAt } from '../content/company.ts'
import { companies, traits, type CompanyId } from '../content/companies.ts'
import type { History } from '../sim/history.ts'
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
export function ServiceBook({ book }: { book: History }) {
  return <div class="service-book">
    <dl>
      <div><dt>Commissioned</dt><dd>{eraAt(book.eraCommissioned).year}</dd></div>
      <div><dt>Days worked</dt><dd>{book.daysWorked}</dd></div>
      <div><dt>Mileage</dt><dd>{number(book.distanceMeters)} m</dd></div>
      <div><dt>Deliveries</dt><dd>{book.deliveries}</dd></div>
      <div><dt>Logs hauled</dt><dd>{book.logsHauled}</dd></div>
      <div><dt>Lumber hauled</dt><dd>{book.lumberHauled}</dd></div>
    </dl>
    <p>Best delivery · <b>{number(book.bestDeliveryValuation)}</b> valuation · <b>{book.quayExports}</b> quay exports</p>
    {book.traits.length ? <ul class="trait-list">{book.traits.map(id =>
      <li key={id}><Icon name={id === 'distance' ? 'distance' : id === 'veteran' ? 'history' : id === 'wharf' ? 'quay' : 'full'} size={22}/>
        <span><b>{traits[id].name}</b> · {traits[id].reason} {traits[id].benefit}</span>
      </li>)}</ul> : <p>Earn Workhorse at 15 deliveries, Wharf Regular at 6 exports or Iron Distance at 500 m.</p>}
  </div>
}
