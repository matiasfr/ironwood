import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { badgeIds, badges, eras, rankOf, type Badge } from '../content/company.ts'
import { companies, companyIds, difficulties, difficultyIds, targetFor, type Charter } from '../content/companies.ts'
import { dailyGrant, openingCash, type EngineId } from '../content/freight.ts'
import type { Controls, RoomPage } from '../input/controls.ts'
import { Backups, ExportButton, SaveBanner } from './backup.tsx'
import { Enamel } from './company.tsx'
import { Crest, Icon, type SymbolName } from './icons.tsx'
import { companyRule, ServiceBook } from './service.tsx'
import { money, number } from './working.tsx'

const sections: { id: RoomPage; label: string; icon: SymbolName }[] = [
  { id: 'company', label: 'New company', icon: 'contract' },
  { id: 'album', label: 'Badge album', icon: 'master' },
  { id: 'cabinet', label: 'Cabinet', icon: 'train' },
  { id: 'ledger', label: 'Ledger', icon: 'cup' },
  { id: 'backups', label: 'Backups', icon: 'receipt' },
]
const metals = ['Bronze', 'Silver', 'Gold'] as const

function Album({ game }: { game: Controls }) {
  const { album } = game.saves.profile
  const [selected, select] = useState<Badge>(album[0]?.id ?? badgeIds[0])
  const badge = badges[selected]
  const highest = rankOf(album, selected) ?? 0
  return <div class="album-page">
    <div class="pin-board" role="group" aria-label="Enamel badge album">
      {badgeIds.map(id => {
        const rank = rankOf(album, id)
        const discovery = rank ? metals[rank - 1] : 'Undiscovered'
        return <button key={id} class={'album-pin' + (rank ? '' : ' undiscovered')} aria-pressed={selected === id}
          aria-label={badges[id].name + ' · ' + discovery} aria-controls="badge-detail"
          title={badges[id].name + ' · ' + discovery + ' · ' + badges[id].ranks[(rank ?? 1) - 1]!.rule}
          onClick={() => select(id)}>
          <Enamel id={id} rank={rank}/><span>{badges[id].name}</span><small>{discovery}</small>
        </button>
      })}
    </div>
    <div class="badge-detail" id="badge-detail" aria-live="polite">
      <small class="letterpress">{album.length} of {badgeIds.length} discovered</small>
      <h3>{badge.name}</h3>
      <p>{badge.group} · {badge.rarity}</p>
      <ol>
        {badge.ranks.map((rank, i) => <li key={i} class={highest > i ? 'collected' : ''}>
          <strong>{metals[i]} {highest > i && '✓'}</strong><span>{rank.rule}</span>
        </li>)}
      </ol>
    </div>
  </div>
}

type Setup = Charter & { seed: string }
function Launch({ game, setup, change }: { game: Controls; setup: Setup; change: (s: Setup) => void }) {
  const [confirm, ask] = useState(false)
  const [busy, wait] = useState(false)
  const focus = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) focus.current?.focus()
    opened.current = true
  }, [confirm])
  const { companyId, difficulty, seed } = setup
  const charter = { companyId, difficulty }, s = game.session
  const numeric = seed.trim() === '' ? 1830 : Number(seed)
  const valid = (!seed.trim() || /^-?\d+$/.test(seed.trim())) && Number.isSafeInteger(numeric)
  const launch = async () => {
    if (busy || !valid) return
    if (!confirm && s.decisionNumber && s.phase !== 'victory' && s.phase !== 'defeat') { ask(true); return }
    wait(true)
    if (await game.saves.launch(charter, numeric)) {
      game.sound.accent('company-seal')
      game.restoreTable()
    }
    else wait(false)
  }
  const blocked = busy || !valid || (!!game.saves.error && !game.saves.offline)
  if (confirm) return <section class="replace-run" aria-labelledby="replace-title">
    <h3 id="replace-title">Replace the active railway?</h3>
    <div class="save-columns">
      <article class="save-contents">
        <small>Current run · Day {s.state.day}</small>
        <strong>{s.operator.name}</strong>
        <span>{s.mode.name} · Seed {s.seed}</span>
      </article>
      <article class="save-contents">
        <small>New company · Day 1</small>
        <strong>{companies[companyId].name}</strong>
        <span>{difficulties[difficulty].name} · Seed {numeric}</span>
      </article>
    </div>
    <p class="room-error" role="alert">Your collection stays. Export first to keep a copy of the current run.</p>
    <div class="room-actions">
      <button ref={focus} type="button" class="ink-link" disabled={busy} onClick={() => ask(false)}>Cancel</button>
      {!game.saves.error && <ExportButton game={game} saves={game.saves}/>}
      <button type="button" class="choice" disabled={blocked} onClick={() => void launch()}>Replace active run</button>
    </div>
  </section>
  const select = (patch: Partial<Setup>) => change({ ...setup, ...patch })
  return <form class="launch-page" onSubmit={e => { e.preventDefault(); void launch() }}>
    <fieldset class="company-cards" disabled={busy}>
      <legend>Starting company</legend>
      {companyIds.map(id => <button type="button" key={id} class={'charter-card ' + id} aria-label={companies[id].name}
        aria-describedby={'terms-' + id} aria-pressed={companyId === id} onClick={() => select({ companyId: id })}>
        <span class="company-stamp"><Icon name={id === 'ironwood' ? 'forest' : id === 'blackstone' ? 'full' : 'scenic'} size={26}/></span>
        <strong>{companies[id].name}</strong>
        <b>{money(openingCash({ companyId: id, difficulty }))} to start</b>
        <span id={'terms-' + id}>{companyRule(id)}</span>
      </button>)}
    </fieldset>
    <fieldset class="mode-cards" disabled={busy}>
      <legend>Difficulty</legend>
      {difficultyIds.map(id => {
        const option = difficulties[id]
        return <button type="button" key={id} aria-pressed={difficulty === id} aria-label={option.name}
          aria-describedby={'mode-' + id} onClick={() => select({ difficulty: id })}>
          <strong>{option.name}</strong>
          <span id={'mode-' + id}>{id === 'sandbox' ? 'Unlimited rewinds · No defeat' :
            option.rewinds + (option.rewinds === 1 ? ' rewind' : ' rewinds') + ' · ' +
            (option.rescues === 1 ? '1 rescue' : option.rescues + ' rescues')}</span>
        </button>
      })}
    </fieldset>
    <p class="terms" aria-live="polite">{difficulty === 'sandbox'
      ? 'Build freely. Keep dispatching after the last era.' :
      eras.map((era, i) => era.name + ' ' + number(targetFor(difficulty, i))).join(' · ') + ' valuation'}
      {' · '}{money(dailyGrant(difficulty))} at sunrise</p>
    <div class="room-actions">
      <label>Seed <input aria-label="Company seed" placeholder="1830" inputMode="numeric" maxLength={17} value={seed}
        aria-invalid={!valid} onInput={e => select({ seed: e.currentTarget.value })}/></label>
      <button ref={focus} type="submit" class="choice" disabled={blocked}>
        {game.saves.offline ? 'Start offline' : 'Start company'}<Icon name="chevron" size={16}/>
      </button>
    </div>
    {!valid && <p role="alert" class="room-error">Enter a whole number within ±9,007,199,254,740,991.</p>}
    {valid && <small>Rewinds renew each era. Rescues last the whole campaign. Leave the seed blank for 1830.</small>}
  </form>
}

// A side elevation engraved into the cabinet's brass builder's plate.
function Portrait({ id, name }: { id: EngineId; name: string }) {
  if (id === 'sovereign') return <svg class="engraving-train" viewBox="0 0 214 94" aria-hidden="true" fill="#902739" stroke="#241914" strokeWidth="2">
    <path d="M4 84H210M10 88H204" stroke="#d0a45e"/>
    <path d="M17 17h51v43H17zM64 26h112q9 0 9 14t-9 15H64z"/>
    <path d="M13 18V12q27-10 59 0v6zM163 26l-2-12-5-4V7h22v3l-5 4-2 12zM83 26v-6q8-10 16 0v6zM119 26v-9q9-10 18 0v9z" fill="#253836"/>
    <path d="M25 39V25q6-6 13 0v14zM46 39V25q6-6 13 0v14zM184 29h7v10h-7z" fill="#ffdf99"/>
    <path d="M15 16h55M21 46h42M73 28h103M80 28v19m22-19v19m28-19v19m26-19v19M19 55h171M158 10h18" stroke="#edba57"/>
    <path d="M8 57h187v6H8zM191 63l13 12h-12" fill="#7e2233"/>
    {[25, 60, 102, 144, 177, 198].map((x, i) => <g key={x} transform={'translate(' + x + (i === 0 || i > 3 ? ' 73) scale(.5)' : ' 63)')}>
      <circle r="20" fill="#252622"/><circle r="17" stroke="#ffda7d"/>
      <path d="M0-16v32M-16 0h32M-11-11l22 22M-11 11l22-22" stroke="#e1ad56"/>
      <circle r="4" fill="#f9d77c"/>
    </g>)}
    <path d="M60 65h84v5H60z" fill="#f0c57c"/>
  </svg>
  const paint = id === 'kestrel' ? '#47788b' : name === 'Monarch' ? '#327360' : '#a6482b'
  return <svg class="engraving-train" viewBox="0 0 214 94" aria-hidden="true" fill={paint} stroke="#22170f" strokeWidth="2">
    <path d="M5 84H209M10 88H204" stroke="#d0a45e"/>
    <path d="M25 17h52v45H25zM72 29h100q9 0 9 14t-9 14H72z"/>
    <path d="M21 18V12l58-1 4 7zM144 29l-3-16-5-4V5h28v4l-5 4-2 16zM91 29v-7q8-11 16 0v7z" fill="#35433c"/>
    <path d="M34 23h14v17H34zM54 23h14v17H54z" fill="#f5ce86"/>
    <path d="M17 55h171v9H17zM180 63l15 13h-15" fill="#713425"/>
    <path d="M84 31v23m7-23v23m30-23v23m39-23v23M32 49h34" stroke="#f8d694" strokeWidth="3"/>
    <path d="M181 35h8v10h-8zM10 57h7v5h-7zM188 57h8v5h-8z" fill="#f3c36f"/>
    {[41, 83, 125, 166].map((x, i) => <g key={x} transform={'translate(' + x + (i < 3 ? ' 65)' : ' 71) scale(.64)')}>
      <circle r="18" fill="#292821"/><circle r="15" stroke="#f1cd88" fill={paint}/>
      <path d="M0-15v30M-15 0h30M-10-10l20 20M-10 10l20-20" stroke="#432516" strokeWidth="3"/>
      <circle r="4" fill="#efc879"/>
    </g>)}
    <path d="M41 62h84v6H41z" fill="#e6c78b"/>
  </svg>
}

function Cabinet({ game }: { game: Controls }) {
  const { cabinet } = game.saves.profile
  const [index, select] = useState(0)
  const current = cabinet[index]
  if (!current) return <div class="empty-shelf"><Portrait id="chestnut" name="Chestnut"/>
    <h3>Locomotive cabinet</h3><p>Accept a working day to put your first engine on display. Service books stay here when a new company opens.</p></div>
  return <div class="cabinet-page">
    <div class="cabinet-drawers" role="group" aria-label="Recorded locomotives">
      {cabinet.map((e, i) => <button key={e.runId + e.id} aria-pressed={i === index} onClick={() => select(i)}>
        <Icon name={e.id === 'sovereign' ? 'sovereign' : 'train'} size={24}/><span><strong>{e.name} · {e.history.distanceMeters} m</strong>
          <small>{companies[e.companyId].name} · Seed {e.seed}</small></span>
      </button>)}
    </div>
    <article aria-live="polite">
      <div class="display-case"><Portrait id={current.id} name={current.name}/>
        <div><strong>{current.name}</strong><small>{companies[current.companyId].name}</small>
          <small>{difficulties[current.difficulty].name} · Seed {current.seed}</small></div>
      </div>
      <ServiceBook engine={current.id} book={current.history}/>
    </article>
  </div>
}

function Ledger({ game, replay }: { game: Controls; replay: (s: Setup) => void }) {
  const { campaigns, bests } = game.saves.profile
  return <div class="room-ledger">
    <h3>Best valuations</h3>
    {bests.length ? <ul class="trophy-shelf">{bests.map(c =>
      <li key={c.runId}><Icon name="cup" size={30}/>
        <span><strong>{number(c.valuation)}</strong>{companies[c.companyId].name} · {difficulties[c.difficulty].name}</span>
      </li>)}</ul> : <p>Finish a campaign to record your best valuation for each company and difficulty.</p>}
    <h3>Campaign ledger</h3>
    {campaigns.length ? <ul>{campaigns.map(c =>
      <li key={c.runId} class="record">
        <span><strong>{companies[c.companyId].name}</strong>{difficulties[c.difficulty].name} · Seed {c.seed}</span>
        <span><strong>{c.outcome === 'victory' ? 'Victory' : 'Defeat'} · {c.days} days</strong>{c.era !== undefined && eras[c.era]!.name + ' · '}{number(c.valuation)} valuation</span>
        <button class="ink-link" onClick={() => replay({ companyId: c.companyId, difficulty: c.difficulty, seed: String(c.seed) })}>
          Use setup<Icon name="chevron" size={15}/>
        </button>
      </li>)}</ul> : <p>There are no closed accounts yet. The table is yours.</p>}
    {game.session.state.companyId !== 'ironwood' && <p>
      <strong>{game.session.operator.name} · {game.session.operator.specialty}.</strong> {companyRule(game.session.state.companyId)}
    </p>}
  </div>
}

export function HobbyRoom({ game, page }: { game: Controls; page: RoomPage }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [setup, change] = useState<Setup>({ ...game.session.charter, seed: '' })
  useLayoutEffect(() => {
    const d = dialog.current!
    d.showModal()
    d.querySelector<HTMLButtonElement>('nav [aria-pressed=true]')?.focus()
    return () => d.close()
  }, [])
  const open = (tab: RoomPage) => {
    game.room = tab
    game.sound.cue('switch')
    game.updateUI()
  }
  return <dialog class="hobby-room" aria-busy={game.saves.replacing} ref={dialog} aria-labelledby="room-title" onCancel={e => {
    e.preventDefault()
    game.closeRoom()
  }}>
    <header>
      <Crest/><h2 id="room-title">Hobby Room</h2>
      <button type="button" class="continue" disabled={game.saves.replacing} onClick={() => game.closeRoom()}
        aria-label={game.saves.error ? 'Return to table' : 'Continue saved run'}>
        {game.saves.error ? 'Return' : 'Continue'}<span>{game.saves.error ? 'to table' : 'saved run'}</span><Icon name="chevron" size={15}/>
      </button>
    </header>
    <nav aria-label="Hobby Room sections">{sections.map(tab =>
      <button key={tab.id} disabled={game.saves.replacing} aria-pressed={tab.id === page} onClick={() => open(tab.id)}>
        <Icon name={tab.icon} size={19}/>{tab.label}
      </button>)}</nav>
    <div class="room-frame">
      <SaveBanner game={game}/>
      <div class="room-paper" key={page}>
        {page === 'company' ? <Launch game={game} setup={setup} change={change}/> :
          page === 'album' ? <Album game={game}/> : page === 'cabinet' ? <Cabinet game={game}/> :
            page === 'ledger' ? <Ledger game={game} replay={s => { change(s); open('company') }}/> : <Backups game={game}/>}
      </div>
    </div>
  </dialog>
}
