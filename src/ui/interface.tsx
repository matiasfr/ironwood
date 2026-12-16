import { type Controls, keyName } from '../input/controls.ts'
import { type Mode, modeNames } from '../input/editor.ts'
import { MapLayer } from './map.tsx'
import { Crest, Icon, type SymbolName } from './icons.tsx'
import { HobbyRoom } from './room.tsx'
import { SaveBanner } from './backup.tsx'
import { Drawer } from './panels.tsx'
import { Accounts, Clock, ServiceToggle, TrainTicket, cashDelta, money, rates, siteLegs, stopDetails } from './working.tsx'
import { BadgeTray, Decision } from './company.tsx'
import { engineName, freight, industries, type Site, stopNames } from '../content/freight.ts'
import type { StationInfo } from '../content/table.ts'
import { unknownPlace } from '../content/places.ts'
import { stationState } from '../session/journey.ts'
import { quantity } from '../sim/ledger.ts'
import { sightLines, scenic } from '../sim/badges.ts'
import { processTicks } from '../sim/company.ts'
import { badges, company, rankOf } from '../content/company.ts'

export function Tool({ icon, label, run, text, active, disabled, extra = '' }: {
  icon: SymbolName; label: string; run: () => void; text?: string; active?: boolean; disabled?: boolean; extra?: string
}) {
  return <button type="button" class={'tool ' + extra} title={label} aria-label={label}
    onClick={run} disabled={disabled} aria-pressed={active}>
    <Icon name={icon}/>{text && <span>{text}</span>}
  </button>
}

function Routing({ game }: { game: Controls }) {
  const auto = game.editor.auto
  const hint = auto ? 'Switch to a manual curve' : 'Find a path around obstacles'
  return <button type="button" class="tool routing" aria-label="Auto-route" aria-pressed={auto}
    title={hint + ' (' + keyName(game.bindings.routing) + ')'} onClick={() => game.toggleRouting()}>
    <Icon name={auto ? 'bend' : 'build'}/><b>{auto ? 'Auto-route' : 'Manual'}</b>
  </button>
}

function Planning({ game }: { game: Controls }) {
  const e = game.editor, s = game.session
  const preview = e.preview
  if (e.route) return <nav class="dock plaque edit-dock" aria-label="Route change">
    <Tool icon="close" label="Cancel route" run={() => e.cancel()}/>
    <span class="length">Route {e.route.choice + 1}
      <small>{s.routes[e.route.choice]!.edges.includes('wharf') ? 'Copper Quay' : 'Brook bridge'}</small></span>
    <Tool icon="junction" label="Confirm route" text="Confirm" extra="confirm" run={() => e.confirm()}/>
  </nav>
  if (game.site) {
    const site = freight.sites[game.site], work = industries[game.industry], placed = s.state[game.industry]
    return <nav class="dock plaque edit-dock plot-dock" aria-label={stopNames[game.industry] + ' placement'}>
      <Tool icon="close" label="Cancel placement" run={() => game.cancelSite()}/>
      <Tool icon="previous" label="Previous site" run={() => game.stepSite(-1)}/>
      <span class="plot-choice"><b>{site.name}</b>
        <small>{placed ? 'Free to move' : 'Build · ' + money(work.price)}</small></span>
      <Tool icon="chevron" label="Next site" run={() => game.stepSite(1)}/>
      <Tool icon="check" label={'Confirm ' + work.name} text={placed ? 'Confirm' : 'Build'}
        disabled={!!game.siteError} run={() => game.confirmSite()} extra="confirm"/>
    </nav>
  }
  if (e.ambiguous.length) return <div class="dock plaque pick-list">
    <span>Which track?</span>
    {e.ambiguous.map(edge => <button class="choice" key={edge.id} onClick={() => e.inspect(edge)}>{edge.name}</button>)}
    <Tool icon="close" label="Cancel" run={() => e.cancel()}/>
  </div>
  if (e.edit && preview) {
    const remove = e.edit.kind === 'remove'
    const price = preview.ok && <small>{preview.price ? (preview.price > 0 ? money(preview.price) :
      cashDelta(-preview.price) + ' refund') : 'No charge'}</small>
    const bend = e.edit.kind !== 'remove' ? e.edit.bend : 0
    return <div class="dock plaque edit-dock">
      <Tool icon="close" label="Cancel edit" run={() => e.cancel()}/>
      {e.edit.kind === 'build' && <Routing game={game}/>}
      {remove ? <span class="length">{e.curve?.name}{price}</span> : <>
        <Tool icon="previous" label="Nudge left" run={() => { e.nudge(-1); game.frameEdit() }}/>
        <button class="bend" onClick={() => {
          if (e.handle !== 'bend') { e.handle = 'bend'; game.updateUI() }
          else if (e.edit?.kind === 'build' && e.auto) e.draw(e.edit.from, e.edit.to)
          else if (e.edit && e.edit.kind !== 'remove') e.prepare({ ...e.edit, bend: 0 })
          game.frameEdit()
        }} title={e.handle === 'bend' ? 'Reset bend' : 'Select bend'}
          aria-label={e.handle === 'bend' ? 'Reset bend' : 'Select bend'}>
          {e.handle === 'bend' ? (bend === 0 ? 'Default' : (bend / 1000).toFixed(1) + ' m') : e.handle === 'from' ? 'Start' : 'Finish'}
          <small>{e.handle === 'bend' ? 'Bend' : 'End point'}</small>
        </button>
        <Tool icon="chevron" label="Nudge right" run={() => { e.nudge(1); game.frameEdit() }}/>
        {e.curve && <span class="length">{(e.curve.length / 1000).toFixed(1)} m{price}</span>}
      </>}
      <Tool icon={remove ? 'remove' : 'check'} label={remove ? 'Confirm removal' : 'Confirm track'}
        text={remove ? 'Remove' : 'Confirm'} run={() => e.confirm()} disabled={!preview.ok} extra={'confirm' + (remove ? ' danger' : '')}/>
    </div>
  }
  return <nav aria-label="Track tools" class="dock plaque planning-dock">
    {(['view', 'build'] as Mode[]).map(mode =>
      <Tool key={mode} icon={mode} label={modeNames[mode]} text={modeNames[mode]} active={e.mode === mode} run={() => e.select(mode)}/>)}
    {e.mode === 'build' && <Routing game={game}/>}
    <Tool icon="junction" label="Add junction" text="Junction" extra="junction-tool" run={() => game.junction()}/>
    {(['adjust', 'remove'] as Mode[]).map(mode =>
      <Tool key={mode} icon={mode} label={modeNames[mode]} text={modeNames[mode]} active={e.mode === mode} run={() => e.select(mode)}/>)}
    <i/>
    <Tool icon="mill" label={s.state.mill ? 'Move sawmill' : 'Place sawmill'} text="Sawmill"
      extra={s.routes.length && !s.state.mill ? 'next-step' : ''} run={() => game.siteMill()}/>
    <Tool icon="train" label="Train orders" text="Orders" run={() => game.togglePanel('orders')}/>
    <i/>
    <Tool icon="undo" label="Undo" disabled={!s.canUndo} run={() => game.history('undo')}/>
    <Tool icon="redo" label="Redo" disabled={!s.canRedo} run={() => game.history('redo')}/>
    <Tool icon="reset" label="Reset railway" disabled={s.revision === s.initial} run={() => game.history('reset')}/>
  </nav>
}

function status(game: Controls) {
  const e = game.editor, s = game.session
  if (s.completed) return 'Sunset · Day ' + s.state.day
  if (game.site) {
    if (game.siteError) return game.siteError
    if (game.industry !== 'mill') return stopNames[game.industry] + ' · ' + freight.sites[game.site].name
    const rate = rates(game.site)
    const legs = siteLegs(s, game.site)
    if (legs) {
      return `Forest ${legs.forestToMill.toFixed(0)} m · Town ${legs.millToTown.toFixed(0)} m · ${money(rate.logs)} / ${money(rate.lumber)}`
    }
    return 'Mill site · ' + money(rate.logs) + ' per log · ' + money(rate.lumber) + ' per bundle'
  }
  if (e.note) return e.note
  if (e.route) return e.route.notice
  if (e.preview && !e.preview.ok) return e.preview.reason
  if (e.preview?.ok && e.preview.notice) return e.preview.notice
  if (e.edit?.kind === 'remove') return 'Remove this section?'
  if (e.edit && e.handle !== 'bend') return e.handle === 'from' ? 'Move the starting point' : 'Move the end point'
  const rank = rankOf(s.company.badges, 'scenic')
  if (e.curve && rank && scenic({ sights: sightLines(e.curve) })) {
    return 'Both sights · ×' + badges.scenic.ranks[rank - 1]!.value + ' valuation'
  }
  if (e.edit?.kind === 'build' && e.auto) return 'Route clear · Confirm or adjust'
  if (e.edit) return 'Adjust the bend, then confirm'
  if (e.start !== undefined) return e.isOpen(e.start) ? 'Choose the other track end' : 'Choose the end of your track'
  if (e.extension && !s.routes.length) return 'Tap the ringed + to extend'
  if (e.mode === 'remove') return 'Select a section to remove'
  if (e.mode === 'adjust') return 'Select a section to reshape'
  if (s.routes.length && e.mode === 'build' && e.connection) return e.connection.to === 'landing' ?
    'Join the brass pins · Quay approach' : 'Join the brass pins · Return bridge'
  if (e.mode === 'build' && s.routes.length) return 'Choose a rail or open ground'
  if (s.routes.length && !s.state.mill) return 'Place a sawmill · ' + money(freight.millPrice)
  if (s.routes.length && s.plan.expanded && !s.issue) {
    if (game.quayRoute < 0) return 'Brook bridge · Ready'
    return game.servingQuay ? 'Via Copper Quay' : 'Quay connected'
  }
  if (s.routes.length) return s.issue ?? (s.routes.length > 1 && game.offer ? 'Circuit ready' : 'Circuit ready · Pull the lever')
  return 'Connect the two track ends'
}

function Lever({ game, unlocked }: { game: Controls; unlocked: boolean }) {
  const s = game.session
  const ready = !s.issue && !game.editor.reviewing && !game.site
  const label = s.planning ? 'Dispatch' : s.completed ? 'Next day' : s.phase === 'paused' ? 'Resume' : 'Pause'
  const hint = game.site ? 'Choose site' : !s.routes.length ? 'Track open' : !s.state.mill ? 'Mill needed' : 'Check plan'
  return <button class={'lever plaque ' + (!s.planning ? 'pulled' : ready ? 'ready' : 'locked') + (unlocked && ready ? ' unlocked' : '')}
    onClick={() => game.dispatch()} aria-label={label} aria-disabled={s.planning && !ready}
    title={s.planning && !ready ? s.issue ?? 'Confirm your edit' : label + ' (' + keyName(game.bindings.dispatch) + ')'}>
    <span class="escutcheon" aria-hidden="true"><span class="channel"/><span class="arm"><i/></span><span class="pivot"/></span>
    <span class="lever-caption"><strong>{label}</strong><small>{s.planning ? ready ? 'Ready' : hint : s.completed ? 'Plan' : 'Viewing'}</small></span>
  </button>
}

function PlacePlaque({ game }: { game: Controls }) {
  if (!game.selectedPlace) return null
  const place = game.places.find(p => p.id === game.selectedPlace)
  if (!place) return null
  switch (place.kind) {
    case 'station': return <StationPlaque game={game} info={place.info}/>
    case 'industry': return <MillPlaque game={game} site={place.site}/>
    case 'wharf': return <QuayPlaque game={game}/>
    default: unknownPlace(place)
  }
}

function StationPlaque({ game, info }: { game: Controls; info: StationInfo }) {
  const { id } = info, s = game.session
  const state = stationState(id, s)
  const watching = game.watch?.id === id
  return <section class={'station-plaque plaque ' + info.stop} aria-label={info.name + ' station'}>
    <header>
      <span class="station-crest"><Icon name="station" size={20}/></span>
      <div><h2>{info.name}</h2><small>{stopDetails(s, info.stop)}</small></div>
      <button class="station-close" aria-label={'Close ' + info.name + ' plaque'} title="Close"
        onClick={() => game.dismiss()}><Icon name="close" size={17}/></button>
    </header>
    <p class="station-state" aria-live="polite"><i class={state.signal} aria-hidden="true"/>{state.text}
      {state.present && <Icon name="train" size={17}/>}</p>
    <div class="station-actions">
      <Tool icon={watching ? 'previous' : 'watch'} label={watching ? 'Previous view' : 'Watch platform'}
        text={watching ? 'Previous' : 'Watch'} run={() => game.watchPlatform(id)}/>
      <Tool icon="peek" label="Peek inside" text="Peek" active={game.world.peek[id]} run={() => game.peek(id)}/>
      <Tool icon="bell" label="Ring bell" text="Bell" run={() => game.ring(id)}/>
      {s.routes.length
        ? <Tool icon="follow" label={'Follow ' + engineName(s.state, game.selected.id)} text="Follow" active={game.view.follow} run={() => game.follow()}/>
        : <Tool icon="build" label="Show gap" text="Show gap" run={() => game.showGap()}/>}
    </div>
  </section>
}

function QuayPlaque({ game }: { game: Controls }) {
  const s = game.session, state = stationState('quay', s)
  const connected = game.quayRoute >= 0, watching = game.watch?.id === 'quay'
  const rate = s.state.mill && rates(s.state.mill)
  const canEdit = s.planning && !game.site && !game.editor.pending
  const line = !connected ? 'Rail not connected' : game.servingQuay ? state.text : 'Rail connected · Using Brook bridge'
  return <section class="station-plaque plaque quay" aria-label={stopNames.quay + ' station'}>
    <header>
      <span class="station-crest"><Icon name="quay" size={21}/></span>
      <div><h2>{stopNames.quay}</h2><small>{stopDetails(s, 'quay')} · +{money(company.quay.premium)} export premium</small></div>
      <button class="station-close" aria-label={'Close ' + stopNames.quay + ' plaque'} title="Close"
        onClick={() => game.dismiss()}><Icon name="close" size={17}/></button>
    </header>
    {rate && <p class="tariff">{money(rate.quay)} per bundle · {money(rate.lumber)} at Pine Ridge</p>}
    <p class="station-state" aria-live="polite"><i class={game.servingQuay ? state.signal : 'stop'} aria-hidden="true"/>{line}
      {state.present && <Icon name="train" size={17}/>}</p>
    <div class="station-actions">
      {canEdit && !game.servingQuay && (connected
        ? <Tool icon="junction" label="Serve Copper Quay" text="Serve quay" extra="quay-key" run={() => game.chooseRoute(game.quayRoute)}/>
        : <Tool icon="build" label="Show connection" text="Show connection" extra="quay-key" run={() => game.showConnection()}/>)}
      {connected && <Tool icon={watching ? 'previous' : 'watch'} label={watching ? 'Previous view' : 'Watch wharf'}
        text={watching ? 'Previous' : 'Watch wharf'} run={() => game.watchPlatform('quay')}/>}
      <Tool icon="train" label="Orders at Copper Quay" text="Orders" run={() => game.togglePanel('orders')}/>
      <Tool icon="bell" label="Ring bell" text={game.world.quayRinging ? 'Bell rung' : 'Bell'}
        extra={game.world.quayRinging ? 'ringing' : ''} run={() => game.ring('quay')}/>
    </div>
    <span class="sr" aria-live="polite">{game.world.quayRinging && 'Copper Quay bell rung'}</span>
  </section>
}

function MillPlaque({ game, site }: { game: Controls; site: Site }) {
  const s = game.session
  const info = freight.sites[site], rate = rates(site)
  const logs = quantity(s.state.logs), lumber = quantity(s.state.lumber)
  const pct = s.state.processing > 0 ? Math.min(100, Math.round(100 * s.state.processing / processTicks(s.state))) : 0
  const present = s.trains.some(t => t.at === 'mill' && t.activity !== 'moving')
  const signal = s.state.processing > 0 ? 'approach' : present ? 'stop' : 'clear'
  const line = s.state.processing > 0
    ? `Sawing log (${pct}%) · ${stopDetails(s, 'mill')}`
    : lumber >= freight.stores.mill
      ? `Lumber yard full · ${stopDetails(s, 'mill')}`
      : logs > 0
        ? `Ready to cut · ${stopDetails(s, 'mill')}`
        : `Awaiting logs · ${stopDetails(s, 'mill')}`
  return <section class="station-plaque plaque mill" aria-label={stopNames.mill}>
    <header>
      <span class="station-crest"><Icon name="mill" size={20}/></span>
      <div><h2>{stopNames.mill}</h2><small>{info.name} · {money(rate.logs)} / {money(rate.lumber)}</small></div>
      <button class="station-close" aria-label={'Close ' + stopNames.mill + ' plaque'} title="Close"
        onClick={() => game.dismiss()}><Icon name="close" size={17}/></button>
    </header>
    <p class="station-state" aria-live="polite"><i class={signal} aria-hidden="true"/>{line}
      {present && <Icon name="train" size={17}/>}</p>
    <div class="station-actions">
      {s.planning && <Tool icon="mill" label="Move sawmill" text="Move" run={() => game.siteMill(site)}/>}
      <Tool icon="train" label={s.planning ? 'Train orders' : 'Manifest'} text={s.planning ? 'Orders' : 'Manifest'}
        run={() => game.togglePanel('orders')}/>
      <Tool icon="follow" label={'Follow ' + engineName(s.state, game.selected.id)} text="Follow"
        active={game.view.follow} run={() => game.follow()}/>
    </div>
  </section>
}

export function Interface({ game }: { game: Controls }) {
  const s = game.session, e = game.editor, v = game.view
  if (game.room) return <HobbyRoom game={game} page={game.room}/>
  if (s.decision) return <Decision key={s.decision + s.company.picks} game={game} phase={s.decision}/>
  const warning = (e.preview && !e.preview.ok) || game.siteError
  const active = !s.planning && !s.completed
  const siteStep = s.planning && !game.site && !e.pending && !!s.routes.length && !s.state.mill && e.mode === 'view'
  const harborAction = s.planning && !!s.plan.expanded && !game.site && !e.pending && !s.issue &&
    e.mode === 'view' && !e.note && (!game.servingQuay || game.brookRoute >= 0)
  const text = status(game)
  const unlocked = game.flourish?.kind === 'complete'
  return <>
    <span id="instructions" class="sr">{keyName(game.bindings.snap)} cycles snap points. Enter selects each end, then confirms.{' '}
      {keyName(game.bindings.routing)} switches between auto-route and manual drawing.{' '}
      {keyName(game.bindings.handle)} cycles handles. Arrow keys move or bend. Escape or a tap away from the line cancels a preview.{' '}
      {keyName(game.bindings.mill)} previews a mill. Use the arrows and Enter to place it.{' '}
      {keyName(game.bindings.orders)} edits train orders. {keyName(game.bindings.dispatch)} dispatches or pauses. The controls and remapping are in Settings.</span>
    <MapLayer game={game}/>
    <header class="brand plaque"><Crest/><div><h1>{s.operator.name.split(' ')[0]}</h1><small>{s.era.name} · {s.era.year}</small></div></header>
    <Accounts game={game}/>
    <BadgeTray game={game}/>
    <nav class="menus plaque" aria-label="Table menu">
      {s.paper && !s.completed && <Tool icon="receipt" label="Last receipt" run={() => game.togglePanel('receipt')}/>}
      <Tool icon="search" label="Find on map" text="Find" extra="find" run={() => game.togglePanel('network')}/>
      <Tool icon={!game.sound.available || game.sound.muted ? 'mute' : 'sound'} disabled={!game.sound.available}
        label={!game.sound.available ? 'Sound unavailable' : game.sound.muted ? 'Unmute' : 'Mute'} run={() => game.mute()}/>
      <Tool icon="help" label="How to play" run={() => game.togglePanel('help')}/>
      <Tool icon="settings" label="Settings" run={() => game.togglePanel('settings')}/>
    </nav>
    {active ? <TrainTicket game={game}/> : <div class={'objective' + (warning ? ' warning' : '')}>
      <Icon name={warning ? 'close' : s.completed ? 'clock' : game.site || siteStep ? 'mill' :
        e.pending || !s.routes.length ? 'build' : s.issue ? 'stop' : 'check'} size={20}/>
      {siteStep ? <button class="site-step" onClick={() => game.siteMill()}><span role="status" aria-live="polite">{text}</span>
        <Icon name="chevron" size={13}/></button> : <span role="status" aria-live="polite">{text}</span>}
      {s.completed && <button class="route-choice" aria-label="View receipt" onClick={() => game.togglePanel('receipt')}>
        <Icon name="receipt" size={16}/>Receipt
      </button>}
      {e.start !== undefined && !e.edit && <button onClick={() => e.cancel()} aria-label="Cancel start"><Icon name="close" size={17}/></button>}
      {harborAction && (game.servingQuay
        ? <button class="route-choice another" onClick={() => game.chooseRoute(game.brookRoute)}>Use bridge<Icon name="junction" size={17}/></button>
        : game.quayRoute < 0
        ? <button class="route-choice another" onClick={() => game.showConnection()}>Connect quay<Icon name="build" size={17}/></button>
        : <button class="route-choice another" onClick={() => game.chooseRoute(game.quayRoute)}>Serve quay<Icon name="quay" size={17}/></button>)}
      {!harborAction && !e.note && s.planning && !game.site && !e.pending && s.routes.length > 1 &&
        <button class="route-choice" onClick={() => game.chooseRoute((s.choice + 1) % s.routes.length)}>
          Route {s.choice + 1}/{s.routes.length}<Icon name="chevron" size={15}/>
        </button>}
      {game.offer && !s.company.era && !game.site && !s.issue && !e.pending && e.mode === 'view' && s.planning && <>
        {s.routes.length === 1 && <button class="route-choice another review-orders" onClick={() => { game.offer = false; game.togglePanel('orders') }}>
          <span class="long">Review orders</span><span class="short">Orders</span><Icon name="chevron" size={15}/>
        </button>}
        <button class="route-choice another" onClick={() => {
          if (rankOf(s.company.badges, 'scenic') && game.alignment && !game.alignment.bend) game.previewLine(true)
          else game.another()
        }}>
          {rankOf(s.company.badges, 'scenic') && game.alignment && !game.alignment.bend ? 'Scenic curve' :
            <><span class="long">Try another line</span><span class="short">New line</span></>}<Icon name="chevron" size={15}/>
        </button>
        <button class="dismiss-offer" aria-label="Dismiss suggestion" title="Dismiss"
          onClick={() => { game.offer = false; game.updateUI() }}><Icon name="close" size={14}/></button>
      </>}
    </div>}
    <PlacePlaque game={game}/>
    <button class="camera-toggle plaque" aria-label="Camera tools" aria-expanded={game.cameraOpen}
      onClick={() => { game.cameraOpen = !game.cameraOpen; game.updateUI() }}><Icon name={game.cameraOpen ? 'close' : 'fit'}/></button>
    <nav class={'camera plaque' + (game.cameraOpen ? ' expanded' : '')} aria-label="Camera controls">
      <Tool icon="follow" label={'Follow ' + engineName(s.state, game.selected.id)} active={v.follow} run={() => game.follow()}/>
      <Tool icon="fit" label="Fit table" run={() => game.home()}/>
      <Tool icon="lantern" label="Dusk lamps" active={game.world.dusk} run={() => game.dusk()}/>
      <i/>
      <Tool icon="plus" label="Zoom in" run={() => game.zoom(1.3)}/>
      <Tool icon="minus" label="Zoom out" run={() => game.zoom(1 / 1.3)}/>
    </nav>
    <nav class={'rotation plaque' + (game.cameraOpen ? ' expanded' : '')} aria-label="Rotate table">
      <Tool icon="left" label="Rotate left" run={() => game.rotate(-1)}/>
      <Tool icon="right" label="Rotate right" run={() => game.rotate(1)}/>
    </nav>
    {s.planning ? <Planning game={game}/> : <nav class="dock plaque playback" aria-label="Playback">
      <Clock ticks={s.ticks}/><i/>
      <Tool icon="follow" label="Follow train" text="Follow" active={v.follow} run={() => game.follow()}/>
      <ServiceToggle game={game}/>
      <Tool icon="receipt" label="Inspect train orders" text="Manifest" run={() => game.togglePanel('orders')}/>
      {!s.completed && <><i/>
      {([1, 2, 4] as const).map(n => <button key={n} class="tool" aria-pressed={s.speed === n}
        title={n + '× speed'} onClick={() => s.setSpeed(n)}>{n}×</button>)}
      <i/>
      <progress value={s.ticks} max={freight.dayTicks} aria-label="Working day progress"/></>}
    </nav>}
    <Lever game={game} unlocked={unlocked}/>
    {game.panel && <Drawer key={game.panel} game={game} panel={game.panel}/>}
    {!game.panel && <SaveBanner game={game}/>}
    {game.lost && <div class="loading plaque" role="alert">Graphics paused. Restoring the table…</div>}
  </>
}
