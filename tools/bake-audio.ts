import { mkdir, writeFile } from 'node:fs/promises'
import { score, type Note } from '../src/render/cues.ts'
import { stream, next } from '../src/sim/seed.ts'

// Mono PCM files for WebKit builds that only expose HTML media playback.
// Generate locally with Node. No recording, network request or encoder.
const rate = 22050
const folder = new URL('../assets/sound/', import.meta.url)
await mkdir(folder, { recursive: true })

function mix(samples: Float32Array, note: Note, seed: number) {
  const [start, duration, from, to, level, noise] = note
  const attack = Math.min(.055, duration * .09)
  const offset = Math.round((start + .032) * rate)
  let phase = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < duration * rate; i++) {
    const t = i / rate
    const amplitude = t < attack ? level * t / attack : level * (.0001 / level) ** ((t - attack) / (duration - attack))
    const frequency = from * (to / from) ** Math.min(1, t / (duration * (noise ? 1 : .24)))
    const omega = 2 * Math.PI * frequency / rate
    let sample: number
    if (noise) {
      // Band-pass shaped steam and metal impacts.
      seed = next(seed)
      const x = seed / 2147483648 - 1, a = Math.sin(omega) / 2
      sample = (a * (x - x2) + 2 * Math.cos(omega) * y1 - (1 - a) * y2) / (1 + a)
      x2 = x1; x1 = x; y2 = y1; y1 = sample
    } else {
      phase += omega
      sample = Math.sin(phase)
    }
    samples[offset + i] = samples[offset + i]! + sample * amplitude
  }
}

for (const [name, { notes }] of Object.entries(score)) {
  const span = Math.max(...notes.map(([delay, duration]) => delay + duration)) + .056
  const samples = new Float32Array(Math.ceil(span * rate))
  notes.forEach((note, i) => mix(samples, note, stream(1830, name + i)))
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round(30000 * Math.tanh(1.7 * samples[i]!)), 44 + i * 2)
  }
  await writeFile(new URL(name + '.wav', folder), wav)
  console.log(name, wav.length, 'bytes')
}
