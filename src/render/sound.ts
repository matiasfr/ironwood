import type { Ledger } from '../sim/ledger.ts'
import { type Cue, type Session } from '../session/session.ts'
import { clamp } from '../sim/geometry.ts'
import { score, type Channel, type SoundName } from './cues.ts'

const chimes = ['badge-chime-1', 'badge-chime-2', 'badge-chime-3', 'badge-chime-4', 'badge-chime-5'] as const
const keys = [659, 831, 988, 1319, 1480] as const
const channels: Channel[] = ['controls', 'train', 'whistle']

// Milestone C procedural WAV cues in assets/sound/c/, with per-asset RMS
// calibration gains matching legacy assets/sound/*.wav neighbours.
export const cSoundMeta = {
  'badge-snap': { channel: 'controls', gain: 0.36, url: new URL('../../assets/sound/c/badge-snap.wav', import.meta.url).href },
  'badge-chime-1': { channel: 'whistle', gain: 0.26, url: new URL('../../assets/sound/c/badge-chime-1.wav', import.meta.url).href },
  'badge-chime-2': { channel: 'whistle', gain: 0.22, url: new URL('../../assets/sound/c/badge-chime-2.wav', import.meta.url).href },
  'badge-chime-3': { channel: 'whistle', gain: 0.26, url: new URL('../../assets/sound/c/badge-chime-3.wav', import.meta.url).href },
  rewind: { channel: 'controls', gain: 0.62, url: new URL('../../assets/sound/c/rewind.wav', import.meta.url).href },
  'era-newspaper': { channel: 'whistle', gain: 0.28, url: new URL('../../assets/sound/c/era-newspaper.wav', import.meta.url).href },
  'whistle-era2': { channel: 'whistle', gain: 0.28, url: new URL('../../assets/sound/c/whistle-era2.wav', import.meta.url).href },
  victory: { channel: 'whistle', gain: 0.22, url: new URL('../../assets/sound/c/victory.wav', import.meta.url).href },
  restructure: { channel: 'whistle', gain: 0.32, url: new URL('../../assets/sound/c/restructure.wav', import.meta.url).href },
} as const satisfies Record<string, { channel: Channel; gain: number; url: string }>
// Locked native mix. Both playback paths apply these gains before the
// user's channel volume. The fifth bell gets its own PCM voice so the
// fourth ring can decay across the next strike.
export const dSoundMeta = {
  'whistle-era3': { channel: 'whistle', gain: 0.22, url: new URL('../../assets/sound/d/whistle-era3.wav', import.meta.url).href },
  'passenger-bell': { channel: 'whistle', gain: 0.36, url: new URL('../../assets/sound/d/passenger-bell.wav', import.meta.url).href },
  'joinery-craft': { channel: 'train', gain: 0.28, url: new URL('../../assets/sound/d/joinery-craft.wav', import.meta.url).href },
  'trait-earned': { channel: 'whistle', gain: 0.18, url: new URL('../../assets/sound/d/trait-earned.wav', import.meta.url).href },
  'save-stamp': { channel: 'controls', gain: 0.30, url: new URL('../../assets/sound/d/save-stamp.wav', import.meta.url).href },
  'hobby-open': { channel: 'controls', gain: 0.16, url: new URL('../../assets/sound/d/hobby-open.wav', import.meta.url).href },
  'company-seal': { channel: 'whistle', gain: 0.42, url: new URL('../../assets/sound/d/company-seal.wav', import.meta.url).href },
  'badge-chime-4': { channel: 'whistle', gain: 0.24, url: new URL('../../assets/sound/d/badge-chime-4.wav', import.meta.url).href },
} as const satisfies Record<string, { channel: Channel; gain: number; url: string }>
const recorded = { ...cSoundMeta, ...dSoundMeta, 'badge-chime-5': dSoundMeta['badge-chime-4'] }
type Recording = keyof typeof recorded
const recordings = Object.keys(recorded) as Recording[]
type Accent = Exclude<keyof typeof dSoundMeta, 'badge-chime-4'>

export class RailwaySound {
  levels: Record<Channel, number> = { controls: 0.72, train: 0.45, whistle: 0.38 }
  muted = false
  private realtime = typeof window.AudioContext === 'function'
  private pcm = !!document.createElement('audio').canPlayType('audio/wav')
  private samples = new Map<SoundName, { audio: HTMLAudioElement; gain: number }>()
  private voices = new Map<Recording, { audio: HTMLAudioElement; gain: number }>()
  private buffers = new Map<Recording, AudioBuffer>()
  private decoding = new Map<Recording, Promise<void>>()
  private tickets = 0
  private arrivals = 0
  private crafted = 0
  private timers = new Set<number>()
  private unlocked = false
  private disposed = false
  get available() { return this.realtime || this.pcm }
  private context?: AudioContext
  private noise?: AudioBuffer
  private buses = new Map<Channel, GainNode>()
  private lastTie = 0
  private lastPulse = 0
  private lastSound = 0
  private book?: Ledger
  private charges = 0
  private uses = 0

  unlock() {
    if (!this.available || this.muted || this.disposed) return
    if (!this.unlocked) {
      this.unlocked = true
      if (this.realtime) {
        try { this.context = new AudioContext() }
        catch { this.realtime = false }
      }
      if (!this.context) {
        if (!this.pcm) return
        for (const name of Object.keys(score) as SoundName[]) {
          // Some Windows WebKit builds play HTTP WAVs but reject blob URLs.
          const src = new URL(`../../assets/sound/${name}.wav`, import.meta.url)
          const audio = new Audio(src.href)
          audio.preload = 'auto'
          this.samples.set(name, { audio, gain: 1 })
        }
        for (const name of recordings) {
          const audio = new Audio(recorded[name].url)
          audio.preload = 'auto'
          this.voices.set(name, { audio, gain: 1 })
        }
        this.mix()
        return
      }
      const ctx = this.context
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -12
      limiter.knee.value = 8
      limiter.ratio.value = 5
      limiter.connect(ctx.destination)
      for (const channel of channels) {
        const bus = ctx.createGain()
        bus.gain.value = this.levels[channel]
        bus.connect(limiter)
        this.buses.set(channel, bus)
      }
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; ++i) data[i] = Math.random() * 2 - 1
      this.preloadBuffers(ctx)
    }
    // iOS Safari also reports "interrupted" after a call or app switch.
    const state: string | undefined = this.context?.state
    if (this.context && (state === 'suspended' || state === 'interrupted')) void this.context.resume().catch(() => {})
  }

  private preloadBuffers(ctx: AudioContext) {
    if (typeof fetch !== 'function') return
    for (const name of recordings) {
      if (name === 'badge-chime-5') continue
      const load = fetch(recorded[name].url)
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status))))
        .then(buf => ctx.decodeAudioData(buf))
        .then(decoded => { if (!this.disposed) this.buffers.set(name, decoded) })
        .catch(() => { /* Use the local synth on a failed decode. */ })
        .finally(() => { this.decoding.delete(name) })
      this.decoding.set(name, load)
    }
  }

  mix() {
    for (const [name, voice] of this.samples) {
      const level = this.levels[score[name].channel]
      voice.audio.volume = this.muted ? 0 : clamp(level * voice.gain, 0, 1)
      if (this.muted || !level) voice.audio.pause()
    }
    for (const [name, voice] of this.voices) {
      const { channel, gain } = recorded[name]
      const level = this.levels[channel]
      voice.audio.volume = this.muted ? 0 : clamp(level * gain * voice.gain, 0, 1)
      if (this.muted || !level) voice.audio.pause()
    }
    if (!this.context) return
    for (const [key, bus] of this.buses) {
      bus.gain.setTargetAtTime(this.muted ? 0 : this.levels[key], this.context.currentTime, 0.015)
    }
  }

  private note(channel: Channel, start: number, span: number, hz: number, end: number, gain: number, hiss = false) {
    const ctx = this.context
    if (!ctx || this.muted || !this.levels[channel]) return
    const t = ctx.currentTime + start
    const env = ctx.createGain()
    env.connect(this.buses.get(channel)!)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.055, span * 0.09))
    env.gain.exponentialRampToValueAtTime(0.0001, t + span)
    if (hiss) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noise!
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.setValueAtTime(hz, t)
      f.frequency.exponentialRampToValueAtTime(end, t + span)
      noise.connect(f).connect(env)
      noise.start(t, Math.random() * 0.22)
      noise.stop(t + span)
    } else {
      const tone = ctx.createOscillator()
      tone.frequency.setValueAtTime(hz, t)
      tone.frequency.exponentialRampToValueAtTime(end, t + span * 0.24)
      tone.connect(env)
      tone.start(t)
      tone.stop(t + span)
    }
  }

  private play(name: SoundName, gain = 1, rate = 1) {
    const { channel, notes } = score[name]
    if (this.muted || !this.levels[channel]) return
    const sample = this.samples.get(name)
    if (sample) {
      const { audio } = sample
      sample.gain = gain
      audio.volume = clamp(this.levels[channel] * gain, 0, 1)
      // Seeking a freshly loaded clip to zero can interrupt its first
      // playback in WebKit. Only rewind a voice that has actually advanced.
      if (audio.currentTime > 0) audio.currentTime = 0
      audio.playbackRate = rate
      void audio.play().catch(() => { /* An interrupted or muted voice is safe to drop. */ })
      return
    }
    for (const [delay, span, from, to, volume, noise] of notes) {
      this.note(channel, delay / rate, span / rate, from, to, volume * gain, noise)
    }
  }

  private playRecording(name: Recording, gain = 1, delay = 0, rate = 1, fallback?: () => void) {
    const meta = recorded[name]
    if (this.muted || !this.levels[meta.channel]) return
    const sample = this.voices.get(name)
    if (sample) {
      const trigger = () => {
        if (this.disposed || this.muted || !this.levels[meta.channel]) return
        const { audio } = sample
        sample.gain = gain
        audio.volume = clamp(this.levels[meta.channel] * meta.gain * gain, 0, 1)
        if (audio.currentTime > 0) audio.currentTime = 0
        audio.preservesPitch = false
        audio.playbackRate = rate
        void audio.play().catch(() => { /* An interrupted or muted voice is safe to drop. */ })
      }
      if (delay > 0) {
        const id = window.setTimeout(() => { this.timers.delete(id); trigger() }, Math.round(delay * 1000))
        this.timers.add(id)
      } else trigger()
      return
    }
    const source = name === 'badge-chime-5' ? 'badge-chime-4' : name
    const ctx = this.context, buffer = this.buffers.get(source)
    const loading = this.decoding.get(source)
    if (loading && !buffer) {
      // The first gesture can also open the Hobby Room. Hold its cue
      // briefly for the real sample, without blocking the gesture.
      const now = performance.now()
      void loading.then(() => {
        if (!this.disposed && performance.now() - now < 1000) this.playRecording(name, gain, delay, rate, fallback)
      })
      return
    }
    if (ctx && buffer) {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      if (rate !== 1) src.playbackRate.value = rate
      const amp = ctx.createGain()
      amp.gain.value = meta.gain * gain
      src.connect(amp).connect(this.buses.get(meta.channel)!)
      src.start(ctx.currentTime + delay)
      return
    }
    fallback?.()
  }

  accent(name: Accent) {
    if (!this.unlocked || this.muted) return
    this.playRecording(name, 1, 0, 1, () => this.play(name === 'whistle-era3' ? 'whistle' :
      recorded[name].channel === 'controls' ? 'switch' : name === 'joinery-craft' ? 'timber' : 'bell'))
  }

  cue(event: Cue, heavy = false, express = false) {
    if (!this.unlocked || this.muted) return
    switch (event) {
      case 'lever':
        this.lastTie = this.lastPulse = 0
        this.play('lever')
        this.play('release')
        if (express) this.accent('whistle-era3')
        else if (heavy) this.playRecording('whistle-era2', 1, 0, 1, () => this.play('whistle', 1, .76))
        else this.play('whistle')
        break
      case 'finish':
      case 'stop':
        this.play('brake')
        this.play('bell')
        break
      case 'track': this.play('track'); break
      case 'load': this.play('timber', .87); break
      case 'delivery': this.play('bell', .42, 1.3); break
      case 'badge': this.playRecording('badge-snap', 1, 0, 1, () => this.play('switch')); break
      case 'rewind': this.playRecording('rewind', 1, 0, 1, () => this.play('switch')); break
      case 'newspaper': this.playRecording('era-newspaper', 1, 0, 1, () => this.play('bell')); break
      case 'victory': this.playRecording('victory', 1, 0, 1, () => this.play('bell')); break
      case 'restructure': this.playRecording('restructure', 1, 0, 1, () => this.play('bell', .8, .75)); break
      default: this.play('switch')
    }
  }

  // A cue asked for directly by a tap: a platform bell or a whistle toot.
  chime(name: SoundName | 'whistle-era2', gain = 1, rate = 1) {
    if (!this.unlocked || this.muted) return
    if (name === 'whistle-era2') this.playRecording('whistle-era2', gain, 0, rate, () => this.play('whistle', gain, .76))
    else this.play(name, gain, rate)
  }

  // Layer each struck enamel in slot order on the bells channel. The
  // cursors follow a single ledger, even across mute, pause and rewind.
  private strikes(book: Ledger) {
    if (book !== this.book) {
      this.book = book
      this.charges = this.uses = 0
    }
    let mask = 0, exceptional = false
    while (this.charges < book.entries.length) {
      const e = book.entries[this.charges++]!
      if (!('hits' in e) || !e.hits) continue
      for (const hit of e.hits) mask |= 1 << hit.slot
      if (e.hits.length > 1 || e.factor >= 18) exceptional = true
    }
    if (book.operations) while (this.uses < book.operations.length) mask |= 1 << book.operations[this.uses++]!.slot
    if (!mask || this.muted || !this.unlocked) return
    let fired = 0
    for (let slot = 0; slot < keys.length; ++slot) {
      if (!(mask & (1 << slot))) continue
      const delay = slot * .09
      const key = keys[slot]!
      // IV is a native chime at unity. V is its quieter major second.
      fired++
      this.playRecording(chimes[slot]!, slot === 4 ? .51 : .68, delay, slot === 4 ? 2 ** (2 / 12) : 1, () => {
        this.note('whistle', delay, .4, key, key, .126)
        this.note('whistle', delay, .19, key * 2.01, key * 2, .05)
      })
    }
    if (exceptional && fired < 3 && !(mask & 24)) {
      this.playRecording('badge-chime-3', .72, .27, 1, () => this.note('whistle', .27, .59, 1319, 1319, .104))
    }
  }

  // A replayed ledger must not sing its old badge strikes on first render.
  sync(session: Session) {
    this.arrivals = session.state.golden?.arrived ?? 0
    this.tickets = session.state.golden?.nextTicket ?? 1
    this.crafted = session.state.golden?.crafted ?? 0
    this.book = session.run?.ledger
    this.charges = this.book?.entries.length ?? 0
    this.uses = this.book?.operations?.length ?? 0
  }

  update(session: Session, scale: number) {
    if (session.run) {
      const golden = session.state.golden
      if (session.run.ledger !== this.book) {
        this.arrivals = session.departureState?.golden?.arrived ?? 0
        this.tickets = session.departureState?.golden?.nextTicket ?? 1
        this.crafted = session.departureState?.golden?.crafted ?? 0
      }
      if (golden) {
        if (golden.nextTicket > this.tickets || golden.arrived > this.arrivals) this.accent('passenger-bell')
        if (golden.crafted > this.crafted) this.accent('joinery-craft')
        this.arrivals = golden.arrived
        this.tickets = golden.nextTicket
        this.crafted = golden.crafted
      }
      this.strikes(session.run.ledger)
    } else this.book = undefined
    if (this.muted || !this.unlocked || session.phase !== 'running') return
    const moving = session.trains.find(t => t.speed > 0)
    if (!moving) return
    const now = this.context?.currentTime ?? performance.now() / 1000
    if (now - this.lastSound < .04) return
    const d = session.mileage(moving)
    const proximity = clamp(scale / 70, .4, 1)
    const tie = Math.floor(d / 1160), pulse = Math.floor(d / 754)
    const rate = Math.sqrt(session.speed)
    if (tie !== this.lastTie) {
      this.lastTie = tie
      this.play('wheels', proximity, rate)
      this.lastSound = now
    }
    if (pulse !== this.lastPulse) {
      this.lastPulse = pulse
      this.play('chuff', proximity, rate)
      this.lastSound = now
    }
  }

  dispose() {
    this.disposed = true
    for (const id of this.timers) clearTimeout(id)
    this.timers.clear()
    for (const { audio } of [...this.samples.values(), ...this.voices.values()]) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    this.samples.clear()
    this.voices.clear()
    this.buffers.clear()
    if (this.context) void this.context.close()
  }
}
