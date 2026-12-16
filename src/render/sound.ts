import type { Ledger } from '../sim/ledger.ts'
import { type Cue, type Session } from '../session/session.ts'
import { clamp } from '../sim/geometry.ts'
import { score, type Channel, type SoundName } from './cues.ts'

const chimes = ['badge-chime-1', 'badge-chime-2', 'badge-chime-3'] as const
const keys = [659, 831, 988, 1319] as const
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
export type MilestoneCSound = keyof typeof cSoundMeta
const cSoundNames = Object.keys(cSoundMeta) as MilestoneCSound[]

export class RailwaySound {
  levels: Record<Channel, number> = { controls: 0.72, train: 0.45, whistle: 0.38 }
  muted = false
  private realtime = typeof window.AudioContext === 'function'
  private pcm = !!document.createElement('audio').canPlayType('audio/wav')
  private samples = new Map<SoundName, { audio: HTMLAudioElement; gain: number }>()
  private cSamples = new Map<MilestoneCSound, { audio: HTMLAudioElement; gain: number }>()
  private cBuffers = new Map<MilestoneCSound, AudioBuffer>()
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
        for (const name of cSoundNames) {
          const audio = new Audio(cSoundMeta[name].url)
          audio.preload = 'auto'
          this.cSamples.set(name, { audio, gain: 1 })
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
    for (const name of cSoundNames) {
      void fetch(cSoundMeta[name].url)
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status))))
        .then(buf => ctx.decodeAudioData(buf))
        .then(decoded => { if (!this.disposed) this.cBuffers.set(name, decoded) })
        .catch(() => { /* Graceful fallback to synth notes if decode fails. */ })
    }
  }

  mix() {
    for (const [name, voice] of this.samples) {
      const level = this.levels[score[name].channel]
      voice.audio.volume = this.muted ? 0 : clamp(level * voice.gain, 0, 1)
      if (this.muted || !level) voice.audio.pause()
    }
    for (const [name, voice] of this.cSamples) {
      const { channel, gain } = cSoundMeta[name]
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

  private playC(name: MilestoneCSound, gain = 1, delay = 0, rate = 1, fallback?: () => void) {
    const meta = cSoundMeta[name]
    if (this.muted || !this.levels[meta.channel]) return
    const sample = this.cSamples.get(name)
    if (sample) {
      const trigger = () => {
        if (this.disposed || this.muted || !this.levels[meta.channel]) return
        const { audio } = sample
        sample.gain = gain
        audio.volume = clamp(this.levels[meta.channel] * meta.gain * gain, 0, 1)
        if (audio.currentTime > 0) audio.currentTime = 0
        audio.playbackRate = rate
        void audio.play().catch(() => { /* An interrupted or muted voice is safe to drop. */ })
      }
      if (delay > 0) {
        const id = window.setTimeout(() => { this.timers.delete(id); trigger() }, Math.round(delay * 1000))
        this.timers.add(id)
      } else trigger()
      return
    }
    const ctx = this.context, buffer = this.cBuffers.get(name)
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

  cue(event: Cue, heavy = false) {
    if (!this.unlocked || this.muted) return
    switch (event) {
      case 'lever':
        this.lastTie = this.lastPulse = 0
        this.play('lever')
        this.play('release')
        if (heavy) this.playC('whistle-era2', 1, 0, 1, () => this.play('whistle', 1, .76))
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
      case 'badge': this.playC('badge-snap', 1, 0, 1, () => this.play('switch')); break
      case 'rewind': this.playC('rewind', 1, 0, 1, () => this.play('switch')); break
      case 'newspaper': this.playC('era-newspaper', 1, 0, 1, () => this.play('bell')); break
      case 'victory': this.playC('victory', 1, 0, 1, () => this.play('bell')); break
      case 'restructure': this.playC('restructure', 1, 0, 1, () => this.play('bell', .8, .75)); break
      default: this.play('switch')
    }
  }

  // A cue asked for directly by a tap: a platform bell or a whistle toot.
  chime(name: SoundName | 'whistle-era2', gain = 1, rate = 1) {
    if (!this.unlocked || this.muted) return
    if (name === 'whistle-era2') this.playC('whistle-era2', gain, 0, rate, () => this.play('whistle', gain, .76))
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
      if (e.kind !== 'freight' || !e.hits) continue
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
      // Resolve the fourth note an octave above the first using the
      // calibrated first sample. A double repeat still strikes once.
      const strike = fired++
      this.playC(chimes[strike % chimes.length]!, .68, delay, strike === 3 ? 2 : 1, () => {
        this.note('whistle', delay, .4, key, key, .126)
        this.note('whistle', delay, .19, key * 2.01, key * 2, .05)
      })
    }
    if (exceptional && fired < 3 && !(mask & 8)) {
      this.playC('badge-chime-3', .72, .27, 1, () => this.note('whistle', .27, .59, 1319, 1319, .104))
    }
  }

  // A replayed ledger must not sing its old badge strikes on first render.
  sync(session: Session) {
    this.book = session.run?.ledger
    this.charges = this.book?.entries.length ?? 0
    this.uses = this.book?.operations?.length ?? 0
  }

  update(session: Session, scale: number) {
    if (session.run) this.strikes(session.run.ledger)
    else this.book = undefined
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
    for (const { audio } of [...this.samples.values(), ...this.cSamples.values()]) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    this.samples.clear()
    this.cSamples.clear()
    this.cBuffers.clear()
    if (this.context) void this.context.close()
  }
}
