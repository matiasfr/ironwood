import type { Ledger } from '../sim/ledger.ts'
import { type Cue, type Session } from '../session/session.ts'
import { clamp } from '../sim/geometry.ts'
import { score, type Channel, type SoundName } from './cues.ts'

const channels: Channel[] = ['controls', 'train', 'whistle']
export class RailwaySound {
  levels: Record<Channel, number> = { controls: 0.72, train: 0.45, whistle: 0.38 }
  muted = false
  private realtime = typeof window.AudioContext === 'function'
  private pcm = !!document.createElement('audio').canPlayType('audio/wav')
  private samples = new Map<SoundName, { audio: HTMLAudioElement; gain: number }>()
  private unlocked = false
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
    if (!this.available || this.muted) return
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
    }
    // iOS Safari also reports "interrupted" after a call or app switch.
    const state: string | undefined = this.context?.state
    if (this.context && (state === 'suspended' || state === 'interrupted')) void this.context.resume().catch(() => {})
  }

  mix() {
    for (const [name, voice] of this.samples) {
      const level = this.levels[score[name].channel]
      voice.audio.volume = this.muted ? 0 : level * voice.gain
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
      audio.volume = this.levels[channel] * gain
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

  cue(event: Cue) {
    if (!this.unlocked || this.muted) return
    switch (event) {
      case 'lever':
        this.lastTie = this.lastPulse = 0
        this.play('lever')
        this.play('release')
        this.play('whistle')
        break
      case 'finish':
      case 'stop':
        this.play('brake')
        this.play('bell')
        break
      case 'track': this.play('track'); break
      case 'load': this.play('timber', .87); break
      case 'delivery': this.play('bell', .42, 1.3); break
      default: this.play('switch')
    }
  }

  // A cue asked for directly by a tap: a platform bell or a whistle toot.
  chime(name: SoundName, gain = 1, rate = 1) {
    if (this.unlocked && !this.muted) this.play(name, gain, rate)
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
    if (!this.context) { this.play('bell', .54, exceptional ? 1.74 : 1.45); return }
    for (const [i, key] of [659, 831, 988].entries()) if (mask & (1 << i)) {
      this.note('whistle', i * .09, .4, key, key, .126)
      this.note('whistle', i * .09, .19, key * 2.01, key * 2, .05)
    }
    if (exceptional) this.note('whistle', .27, .59, 1319, 1319, .104)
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
    for (const { audio } of this.samples.values()) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    this.samples.clear()
    if (this.context) void this.context.close()
  }
}
