import { company } from '../content/company.ts'
import { useRef, useState } from 'preact/hooks'
import type { ActivePlace } from '../content/places.ts'
import { type EngineId, type Stop, engineName, stopNames } from '../content/freight.ts'
import { paired } from '../sim/planning.ts'
import { routePreview, stopDetails, stopIcon } from './working.tsx'
import { trainStatus } from '../session/journey.ts'
import type { Controls } from '../input/controls.ts'
import type { Point } from '../sim/geometry.ts'
import { incident } from '../sim/network.ts'
import { Icon, type SymbolName } from './icons.tsx'

type Place = { name: string; detail: string } & (
  | { action: 'visit'; id: Stop }
  | { action: 'focus'; id: string; at: Point }
  | { action: 'train'; id: EngineId; at: Point }
)
type Group = { heading: string; icon: SymbolName; places: Place[] }

export function Directory({ game }: { game: Controls }) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const s = game.session, ed = game.editor, state = s.state
  const route = s.routes[s.choice]
  const destinations = game.places
  const visit = (place: ActivePlace): Place => ({
    action: 'visit', id: place.id,
    name: stopNames[place.id] + (place.kind === 'industry' ? ' · ' + place.info.name : ''),
    detail: stopDetails(s, place.id, place.kind === 'wharf'),
  })
  const groups: Group[] = [
    { heading: 'Stations', icon: 'station', places: destinations.filter(p => p.kind === 'station' || p.kind === 'pavilion').map(visit) },
    { heading: 'Trains', icon: 'train', places: state.trains.map(t => {
      const p = game.world.engines[t.id] ?? game.world.locomotive
      return { action: 'train', id: t.id, name: engineName(state, t.id),
        detail: t.wagons + (t.id === 'sovereign' ? t.wagons === 1 ? ' coach' : ' coaches' : t.wagons === 1 ? ' wagon' : ' wagons') + ' · ' + trainStatus(t, state, true, s.service),
        at: { x: p.x * 1000, y: p.y * 1000 } }
    }) },
    { heading: 'Timber line', icon: 'mill', places: [
      { action: 'focus', id: 'camp', name: 'Alderbrook forest', detail: stopDetails(s, 'alder'), at: { x: -9510, y: -2950 } },
      ...destinations.filter(p => p.kind === 'wharf' || p.kind === 'industry').map(visit),
      { action: 'focus', id: 'town', name: 'Pine Ridge market', detail: stopDetails(s, 'pine', true), at: { x: 9050, y: 6680 } },
    ] },
    { heading: 'Scenery', icon: 'scenic', places: company.vistas.map((place, i) => ({
      action: 'focus', id: 'view' + i, name: place.name, at: place, detail: 'Scenic Route · sight ' + (i + 1) + ' of 2',
    })) },
    { heading: 'Junctions', icon: 'junction', places: s.plan.anchors.filter(a => incident(s.plan, a.id).length > 2)
      .map((a, i) => ({ action: 'focus', id: a.id, name: 'Junction ' + (i + 1),
        detail: a.id === 'west' ? 'Alderbrook side' : a.id === 'east' ? 'Meadow side' : ed.describe(a.id), at: a })) },
    { heading: 'Open ends', icon: 'plus', places: ed.open.map(n => ({
      action: 'focus', id: n.id, name: ed.describe(n.id), detail: 'Open track end', at: n,
    })) },
    { heading: 'Track sections', icon: 'build', places: [...s.plan.edges, ...(paired(state) ? s.service?.sidings ?? [] : [])].map(edge => ({
      action: 'focus', id: edge.id, name: edge.name, at: edge.samples[Math.floor(edge.samples.length / 2)]!,
      detail: (edge.fixed ? 'Fixed' : 'Editable') + ' · ' + (edge.length / 1000).toFixed(1) + ' m' +
        (route?.edges.includes(edge.id) ? ' · On route' : ''),
    })) },
  ]
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const filtered = groups.map(group => ({
    ...group,
    places: group.places.filter(place => {
      const entry = [group.heading, place.name, place.detail].join(' ').toLowerCase()
      return terms.every(word => entry.includes(word))
    }),
  })).filter(group => group.places.length)
  const count = filtered.reduce((n, group) => n + group.places.length, 0)
  const first = filtered[0]?.places[0]
  const search = (value: string) => {
    setQuery(value)
    if (results.current) results.current.scrollTop = 0
  }
  const show = (place: Place) => {
    switch (place.action) {
      case 'visit': return game.openPlace(place.id, 'find')
      case 'train': game.selectTrain(place.id); break
      case 'focus': break
      default: throw new Error('Unknown Find action ' + (place satisfies never))
    }
    game.dismiss()
    game.focus(place.at)
  }
  const clear = () => {
    search('')
    input.current?.focus({ preventScroll: true })
  }

  return <>
    <div class="directory-search" role="search">
      <Icon name="search" size={21}/>
      <input ref={input} type="search" aria-label="Search stations, trains, junctions and track"
        placeholder="Search stations, trains or track" value={query} autoComplete="off" spellcheck={false}
        enterKeyHint="search" aria-controls="directory-results"
        onInput={e => search(e.currentTarget.value)}
        onKeyDown={e => {
          if (e.isComposing) return
          if (e.key === 'Escape' && query) { e.preventDefault(); clear() }
          if (e.key === 'Enter' && terms.length && first) { e.preventDefault(); show(first) }
        }}/>
      {query && <button type="button" aria-label="Clear search" onClick={clear}><Icon name="close" size={19}/></button>}
    </div>
    <span class="sr" role="status">{count === 1 ? '1 result' : count + ' results'}</span>
    <div ref={results} id="directory-results" class="directory-results" tabIndex={-1}>
      {!count && <div class="no-results">
        <h3>No matches</h3>
        <p>Try a station name like Pine Ridge, or clear the search to see the whole railway.</p>
        <button class="choice" onClick={clear}>Show all</button>
      </div>}
      {filtered.map(group => <section class="places" key={group.icon}>
        <h3>{group.heading}</h3>
        <ul>{group.places.map(place => <li key={place.id}>
          <button class="row place" data-visit={place.action === 'visit' ? place.id : undefined} onClick={() => show(place)}>
            <span class={'place-icon ' + (group.icon === 'station' ? place.id : '')}>
              <Icon name={place.action === 'visit' ? stopIcon[place.id] : place.id === 'sovereign' ? 'sovereign' : group.icon} size={23}/>
            </span>
            <span class="place-name">{place.name}{group.icon === 'station' && <span class="sr"> Station</span>}
              <small>{place.detail}</small></span>
            <span class="locate">Show on map <Icon name="chevron" size={14}/></span>
          </button>
        </li>)}</ul>
        {group.icon === 'train' && !terms.length && <section class="service">
          <h3>Dispatch route</h3>
          {route ? state.trains.map(t => <p key={t.id}>{engineName(state, t.id)} · {routePreview(s, t)}</p>) :
            <p>Join the open ends to complete the circuit.</p>}
          <div>{s.routes.map((r, i) => <button key={i} disabled={!s.planning || ed.pending || !!game.site} aria-pressed={i === s.choice}
            onClick={() => game.chooseRoute(i)}>Route {i + 1} · {(r.length / 1000).toFixed(1)} m
            {i === s.choice && <Icon name="check" size={18}/>}</button>)}</div>
        </section>}
      </section>)}
    </div>
  </>
}
