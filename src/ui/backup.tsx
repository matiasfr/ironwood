import { useRef, useState } from 'preact/hooks'
import type { Controls } from '../input/controls.ts'
import type { SaveManager } from '../persistence/manager.ts'
import { importJSON, maxBytes, type Restored } from '../persistence/schema.ts'
import type { Profile } from '../persistence/profile.ts'
import type { Session } from '../session/session.ts'
import { Icon } from './icons.tsx'
import { money, number } from './working.tsx'

function download(json: string, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  link.download = name + '.json'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function ExportButton({ saves, original = false, game }: { saves: SaveManager; original?: boolean; game?: Controls }) {
  const [error, setError] = useState('')
  const save = async () => {
    try {
      const json = original ? await saves.original() : saves.export()
      download(json, original ? 'ironwood-original' : 'ironwood-' + saves.session.seed + '-day-' + saves.session.state.day)
      game?.sound.accent('save-stamp')
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not export the backup.')
    }
  }
  return <>
    <button class="choice" onClick={save}><Icon name="lower" size={18}/>{original ? 'Export original' : 'Export JSON'}</button>
    {error && <span role="alert">{error}</span>}
  </>
}

export function SaveBanner({ game }: { game: Controls }) {
  const { saves } = game
  if (saves.error) {
    if (saves.offline && !game.room && !game.panel && !game.session.decision) return null
    return <div class="save-banner" role="alert">
      <strong>{saves.error}</strong>
      {saves.protectedSave ? <ExportButton game={game} saves={saves} original/> :
        saves.stale ? <button class="choice" onClick={() => location.reload()}>Reload saved run</button> :
          <button class="choice" disabled={!!saves.pending} onClick={() => saves.retry()}>Retry save</button>}
      <ExportButton game={game} saves={saves}/>
      {!saves.offline && <button class="ink-link" onClick={() => saves.playOffline()}>Play without saving</button>}
    </div>
  }
  if (!saves.fallback) return null
  return <div class="save-banner" role="alert"><strong>Latest save damaged. Restored the previous good save.</strong>
    <button class="choice" onClick={() => { saves.fallback = false; game.updateUI() }}>Dismiss notice</button>
  </div>
}

function Contents({ label, session: s, profile }: { label: string; session: Session; profile: Profile }) {
  const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')
  return <article class="save-contents">
    <small>{label}</small>
    <strong>{s.operator.name}</strong>
    <span>{s.mode.name} · Seed {s.seed}</span>
    <span>{s.era.name} · Day {s.state.day} · {s.phase[0]!.toUpperCase() + s.phase.slice(1)}{s.ticks > 0 && ' · Tick ' + s.ticks}</span>
    <span>{money(s.state.cash)} · {number(s.state.valuation)} valuation</span>
    <span>{count(profile.album.length, 'badge')} · {count(profile.cabinet.length, 'engine')} · {count(profile.campaigns.length, 'campaign')}</span>
  </article>
}

export function Backups({ game }: { game: Controls }) {
  const { saves } = game
  const input = useRef<HTMLInputElement>(null)
  const [preview, show] = useState<Restored>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [storage, note] = useState('')
  const read = async (file?: File) => {
    wait(true)
    warn('')
    try {
      if (file && file.size > maxBytes) throw new Error('The backup exceeds the 4 MiB limit.')
      show(file ? importJSON(await file.text()) : await saves.backup())
    } catch (reason) {
      warn(reason instanceof Error ? reason.message : 'Could not read this file.')
    } finally { wait(false) }
  }
  const replace = async () => {
    if (!preview || busy) return
    wait(true)
    if (await saves.replace(preview, 'import')) game.restoreTable()
    else wait(false)
  }
  const persist = async () => {
    warn('')
    try {
      const retained = await navigator.storage.persist()
      note(retained ? 'Persistent storage granted. Keep a backup too.' : 'The browser declined. Export a backup to keep a copy.')
    } catch { note('Device storage protection is unavailable. Export a backup to keep a copy.') }
  }
  return <div class="backups-page">
    <h3>{preview ? 'Review before replacing' : 'Save & export'}</h3>
    <div class="save-columns">
      <Contents label="On this device" session={game.session} profile={saves.profile}/>
      {preview ? <Contents label="Incoming backup" {...preview}/> :
        <article class="save-contents">
          <small>Local autosave</small>
          <strong>{saves.error ? 'Unsaved changes' : saves.pending ? 'Saving…' : 'Saved on this device'}</strong>
          <span>Generation {saves.version.generation}{saves.durableTick > 0 && ' · Tick ' + saves.durableTick}</span>
          <span>Trips reopen paused at the last checkpoint. You keep every unused rewind.</span>
        </article>}
    </div>
    {preview ? <>
      <p role="status">Import replaces both the active railway and the Hobby Room. A copy of the current save stays here until the next import.</p>
      <div class="room-actions">
        <button class="ink-link" disabled={busy} onClick={() => show(undefined)}>Cancel import</button>
        <button class="choice" disabled={busy || !!saves.error} onClick={replace}>Replace with backup</button>
      </div>
    </> : <>
      {error ? <p class="room-error" role="alert">{error} Your railway is unchanged.</p> :
        storage ? <p role="status">{storage}</p> :
          <p>Keep a portable copy of your campaign and collection. Clearing browser data can erase local saves.</p>}
      <div class="room-actions">
        {!saves.error && <ExportButton game={game} saves={saves}/>}
        <button class="choice" disabled={busy || !!saves.error} onClick={() => input.current?.click()}>
          <Icon name="lift" size={18}/>Import JSON
        </button>
        <input ref={input} hidden type="file" aria-label="Ironwood JSON file" accept=".json,application/json" onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void read(file)
        }}/>
        {saves.hasBackup && <button class="ink-link" disabled={busy} onClick={() => read()}>Review pre-import backup</button>}
        {typeof navigator.storage?.persist === 'function' &&
          <button class="ink-link" disabled={busy} onClick={persist}>Request persistent storage</button>}
      </div>
    </>}
  </div>
}
