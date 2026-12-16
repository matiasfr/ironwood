"""Milestone D soundscape pack: eight procedural cues for assets/sound/d/.

    .local/art-venv/bin/python tools/build_sounds_d.py           # build, QA, write
    .local/art-venv/bin/python tools/build_sounds_d.py --check   # QA + compare with files on disk

Golden Age 1910, engine traits, saves and the hobby room. Same method as
tools/build_sounds_c.py: everything is synthesised offline with NumPy at 4x
the delivery rate, band-limited, decimated to 16-bit mono 22,050 Hz PCM and
measured against the quality bar in `qa()`. No recordings, no network.

Output is byte-for-byte repeatable. Noise comes from a SplitMix64 hash keyed
by a string, not from a library RNG. `--check` renders every cue twice in this
process, once more in a fresh interpreter, and compares all three with the
files on disk.

Two things differ from the C pack, both from its audio review on an iPad:

* Small speakers. A tablet or phone reproduces little below 400 Hz, so a cue
  whose body or tail lives at 150-300 Hz arrives as a click and nothing else.
  Every cue here carries its identity between 400 Hz and 5 kHz, and `qa()`
  measures that share over the whole file and again over its second half.
* Gain calibration. Matching whole-file RMS to a decaying legacy cue leaves a
  sustained cue too quiet in play (whistle-era2 had to be raised by hand from
  0.21 to 0.28). `recommend()` keeps the RMS match but will not let the
  loudest 100 ms fall more than 6 dB under the neighbour's loudest 100 ms.

The key is the one the C pack uses: D major in just intonation, with A (the
dominant) for the boarding bell so that it asks a question the badges answer.
"""
from pathlib import Path
import argparse
import hashlib
import io
import struct
import subprocess
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "sound" / "d"
LEGACY = ROOT / "assets" / "sound"
SIBLINGS = ROOT / "assets" / "sound" / "c"

SR = 22050          # delivery rate, matches assets/sound/*.wav
OS = 4              # synthesis oversampling
FS = SR * OS
TAU = 2 * np.pi
LEAD = 0.003        # silence before the first event, so the fade-in never eats an attack
PAD_IN, PAD_OUT = 16, 48    # samples of digital silence at either end of every file

SPEAKER = (400.0, 5000.0)   # what a tablet or phone speaker reproduces well
MUD = (150.0, 300.0)        # what it turns into a dull thump or drops altogether
SUSTAIN_FLOOR = 6.0         # dB: see recommend()

# D major, just intonation (beatless thirds and fifths give the "glow").
D4, A4 = 293.66, 440.0
D5, Fs5, A5 = 587.33, 734.16, 881.0
D6, Fs6, A6, D7, Fs7 = 1174.66, 1468.32, 1762.0, 2349.32, 2936.64


# ── primitives ──────────────────────────────────────────────────────────────

def samples(seconds):
    return int(round(seconds * FS))


def axis(seconds):
    return np.arange(samples(seconds)) / FS


def smooth(u):
    u = np.clip(u, 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def noise(n, key):
    """White noise in [-1, 1): SplitMix64 over the sample index, keyed by name."""
    seed = int.from_bytes(hashlib.sha256(f"ironwood-d/{key}".encode()).digest()[:8], "little")
    z = np.arange(1, n + 1, dtype=np.uint64) * np.uint64(0x9E3779B97F4A7C15) + np.uint64(seed)
    z ^= z >> np.uint64(30)
    z *= np.uint64(0xBF58476D1CE4E5B9)
    z ^= z >> np.uint64(27)
    z *= np.uint64(0x94D049BB133111EB)
    z ^= z >> np.uint64(31)
    return (z >> np.uint64(11)).astype(np.float64) / float(1 << 52) - 1.0


def lp(fc, order=2):
    return lambda f: 1.0 / np.sqrt(1.0 + (f / fc) ** (2 * order))


def hp(fc, order=2):
    return lambda f: 1.0 / np.sqrt(1.0 + (fc / np.maximum(f, 1e-9)) ** (2 * order))


def band(lo, hi, order=2):
    low, high = hp(lo, order), lp(hi, order)
    return lambda f: low(f) * high(f)


def reson(f0, q):
    return lambda f: 1.0 / np.sqrt(1.0 + (q * (f / f0 - f0 / np.maximum(f, 1e-9))) ** 2)


def shape(x, gain):
    """Zero-phase spectral filter. Used on noise only; struck sounds are modal."""
    n = len(x)
    m = 1 << int(np.ceil(np.log2(n + FS // 4)))
    spectrum = np.fft.rfft(x, m) * gain(np.fft.rfftfreq(m, 1.0 / FS))
    return np.fft.irfft(spectrum, m)[:n]


def coloured(seconds, key, gain):
    """Filtered noise at unit RMS, so layer gains mean the same thing everywhere."""
    x = shape(noise(samples(seconds), key), gain)
    return x / np.sqrt(np.mean(x * x))


def glide(seconds, key, start, end, stages=6):
    """Noise whose band slides from `start` (lo, hi) to `end`: one noise, crossfaded filters."""
    u = axis(seconds) / seconds * (stages - 1)
    out = np.zeros(samples(seconds))
    for s in range(stages):
        c = s / (stages - 1)
        lo, hi = (a * (b / a) ** c for a, b in zip(start, end))
        out += np.clip(1.0 - np.abs(u - s), 0.0, 1.0) * coloured(seconds, key, band(lo, hi))
    return out


def burst(seconds, key, gain, attack, tau):
    t = axis(seconds)
    return coloured(seconds, key, gain) * (1.0 - np.exp(-t / attack)) * np.exp(-t / tau)


def modes(seconds, partials, attack=0.0008):
    """Struck resonator: a sum of decaying sines (frequency Hz, amplitude, tau s)."""
    t = axis(seconds)
    out = np.zeros_like(t)
    for f, a, tau in partials:
        out += a * np.exp(-t / tau) * np.sin(TAU * f * t)
    return out * (1.0 - np.exp(-t / attack))


def thump(seconds, f_from, f_to, glide_tau, tau):
    t = axis(seconds)
    phase = TAU * np.cumsum(f_to + (f_from - f_to) * np.exp(-t / glide_tau)) / FS
    return np.sin(phase) * np.exp(-t / tau) * (1.0 - np.exp(-t / 0.0012))


def split(table, f0, beat=0.0011):
    """Every bell mode as a slightly detuned pair, as in a real casting: the tone breathes."""
    partials = []
    for ratio, amp, tau in table:
        f = f0 * ratio
        partials += [(f * (1 - beat), amp * 0.55, tau), (f * (1 + beat * 1.3), amp * 0.45, tau * 0.92)]
    return partials


class Mix:
    def __init__(self, seconds):
        self.x = np.zeros(samples(seconds))

    def add(self, at, signal, gain=1.0):
        i = samples(at)
        j = min(len(self.x), i + len(signal))
        if j > i:
            self.x[i:j] += gain * signal[: j - i]


def room(x, mix, rt, key):
    """A small wooden waiting-room: exponentially decaying coloured noise as the response.

    The response starts at 400 Hz, not at the C pack's 260 Hz: a room tail under
    the speaker band is the muddy 150-300 Hz wash the iPad review objected to.
    """
    t = axis(rt)
    ir = coloured(rt, key, band(400, 3800)) * np.exp(-6.91 * t / rt)
    ir[: samples(0.007)] = 0.0
    ir /= np.sqrt(np.sum(ir * ir))
    m = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    wet = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    return x + mix * wet


# ── voices ──────────────────────────────────────────────────────────────────

def bell(f0, seconds, key, ring=1.0, sparkle=1.0, beat=0.0008, felt=0.0015):
    """Small brass bell / celesta bar over a wooden resonator: the C pack's badge voice.

    Inharmonic bar modes (2.76, 5.4) sit over a strong prime and octave.
    """
    table = [(0.5, 0.07, 0.30), (1.0, 1.00, 0.20), (2.0, 0.44, 0.14), (2.76, 0.17, 0.055),
             (3.0, 0.21, 0.10), (4.07, 0.13, 0.06), (5.4, 0.085, 0.035), (6.72, 0.04, 0.022)]
    partials = []
    for ratio, amp, tau in table:
        f = f0 * ratio
        if f > 7800:
            continue
        amp *= min(1.0, 2600.0 / f) ** 0.8          # never shrill: tame the top
        if ratio > 1.0:
            amp *= sparkle
        partials.append((f * (1 - beat), amp * 0.55, tau * ring))
        partials.append((f * (1 + beat * 1.3), amp * 0.45, tau * ring * 0.92))
    out = modes(seconds, partials, attack=felt)
    hammer = burst(0.014, key + "/hammer", band(f0 * 1.5, min(f0 * 6, 6000.0)), 0.0003, 0.003)
    out[: len(hammer)] += 0.16 * hammer
    return out


def brass(f0, seconds, key, bright=1.0, attack=0.03, release=0.07, swell=0.0, vibrato=0.0):
    """Horn: harmonics brighten with breath pressure, the pitch scoops into the note."""
    n = samples(seconds + release)
    t = np.arange(n) / FS
    env = smooth(t / attack) * (0.82 + 0.18 * np.exp(-t / 0.09))
    if swell:
        env *= 1.0 + swell * np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 2
    env *= smooth((seconds + release - t) / release)
    drift = shape(noise(n, key + "/drift"), lp(7))
    drift /= np.sqrt(np.mean(drift * drift))
    wobble = vibrato * np.sin(TAU * 5.3 * t) * smooth((t - 0.2) / 0.22)
    f = f0 * (1.0 - 0.018 * np.exp(-t / 0.018) + 0.0012 * drift + wobble)
    phase = TAU * np.cumsum(f) / FS
    spread = bright * (1.0 + 4.2 * env ** 1.6)      # e-folding width of the spectrum, in harmonics
    out = np.zeros(n)
    for k in range(1, int(7200 // f0) + 1):
        fk = k * f0
        body = (fk / (fk + 180.0)) / np.sqrt(1.0 + (fk / 2800.0) ** 4)   # bore and bell flare
        out += k ** -0.4 * body * np.exp(-(k - 1) / spread) * np.sin(k * phase + 0.9 * k)
    out *= env
    breath = coloured(n / FS, key + "/breath", band(f0 * 2, f0 * 7))[:n]
    return out + 0.012 * breath * env * env


def horns(f0, seconds, key, **kw):
    """Two players a few cents apart."""
    return brass(f0 * 1.0017, seconds, key + "/a", **kw) + 0.5 * brass(f0 * 0.9986, seconds, key + "/b", **kw)


# ── cues ────────────────────────────────────────────────────────────────────

def whistle_era3():
    """The Sovereign, 1910: a three-chime express whistle on A4, D5 and F#5.

    Monarch's freight whistle is B minor at 247-367 Hz. This one is the D major
    triad an octave up, in just intonation so the pipes lock instead of beating,
    with strong second and third harmonics: the chimes sit at 440-2200 Hz, where
    a phone speaker is at its best. The small pipes speak first.
    """
    seconds = 1.30
    m = Mix(seconds)
    n = len(m.x)
    t = np.arange(n) / FS
    opening, closing = smooth(t / 0.105), smooth((1.245 - t) / 0.30)
    flutter = coloured(seconds, "w3/flutter", band(3, 14))
    pressure = opening * closing * (1.0 + 0.04 * flutter)
    for i, (f0, gain, late) in enumerate([(A4, 0.78, 0.024), (D5, 1.0, 0.011), (Fs5, 0.92, 0.0)]):
        p = np.clip(np.interp(t - late, t, pressure, left=0.0), 0.0, None)
        drift = coloured(seconds, f"w3/drift{i}", lp(5))
        # A well-kept valve: the pitch settles within a fifth of a second and barely sags at the end.
        bend = 1.0 - 0.032 * (1 - smooth((t - late) / 0.19)) - 0.028 * (1 - closing) ** 1.2
        phase = TAU * np.cumsum(f0 * (bend + 0.0014 * drift)) / FS
        tone = np.zeros(n)
        for k, amp in enumerate([1.0, 0.64, 0.42, 0.24, 0.12, 0.06, 0.03], start=1):
            tone += amp * p ** (1 + 0.5 * (k - 1)) * np.sin(k * phase + 1.3 * k * i)   # overtones need pressure
        # Steam tearing across the lip: narrow noise riding on each pipe's pitch and its octave.
        edge = coloured(seconds, f"w3/edge{i}",
                        lambda f, f0=f0: reson(f0, 16)(f) + 0.7 * reson(2 * f0, 14)(f) + 0.35 * reson(3 * f0, 12)(f))
        m.add(0, (tone * p ** 0.3 + 0.15 * edge * p) * gain, 0.25)
    turbulence = 1.0 + 0.22 * coloured(seconds, "w3/turb", lp(40))
    # The valve cracks open: a breath of dry steam before the chimes, a thread of it under them, a sigh as it shuts.
    chiff = 1.0 * np.exp(-((t - 0.040) / 0.036) ** 2) + 0.17 * pressure + 0.22 * np.exp(-((t - 1.10) / 0.08) ** 2)
    m.add(0, coloured(seconds, "w3/hiss", band(2200, 6800)) * chiff * turbulence, 0.088)
    m.add(0, coloured(seconds, "w3/air", band(800, 2400)) * (pressure + 0.5 * chiff) * turbulence, 0.026)
    return master(room(m.x, 0.09, 0.26, "w3/room"), seconds, drive=0.85, fade_in=0.005, fade_out=0.08)


def passenger_bell():
    """Platform boarding bell: two taps on a cast brass hand bell tuned to A5.

    The freight bell is two bare sines at 840 and 1260 Hz, struck once and left
    for over a second. This is a casting with a major tierce and a bright
    nominal, a clapper you can hear, and "ding-ding": it rings on the dominant,
    so it sounds like a call rather than an arrival.
    """
    seconds = 0.66
    m = Mix(seconds)
    # hum, prime, tierce (major), quint, nominal, then the upper partials of a small bright bell.
    cast = [(0.5, .09, .28), (1.0, .78, .25), (1.25, .27, .18), (1.5, .24, .16), (2.0, 1.00, .22),
            (2.5, .26, .13), (3.0, .46, .15), (4.0, .26, .09), (5.33, .13, .05), (6.7, .05, .03)]
    for tap, (when, force) in enumerate([(LEAD, 1.0), (LEAD + 0.168, 0.97)]):
        # A second blow on a bell that is still ringing: slightly off the first, never identical.
        partials = split([(r, a * (1.0 if tap == 0 else 1.0 + 0.12 * np.cos(2.1 * i)), tau)
                          for i, (r, a, tau) in enumerate(cast)], A5 * (1.0 + 0.0006 * tap))
        m.add(when, modes(seconds, partials, attack=0.0006), 0.36 * force)
        m.add(when, burst(0.022, f"pbell/clapper{tap}", band(1700, 6200), 0.0003, 0.0034), 0.25 * force)
        m.add(when, burst(0.03, f"pbell/knock{tap}", reson(1320, 2.2), 0.0004, 0.006), 0.10 * force)
    return master(room(m.x, 0.10, 0.24, "pbell/room"), seconds, drive=0.6, fade_out=0.13)


def joinery_craft():
    """Joinery finish: one stroke of the plane, the crate seats, the brass latch drops.

    Kin to timber.wav (a 256 Hz thunk) and badge-snap, but the wood here speaks
    at 430-2200 Hz so the crate is still a crate on a phone.
    """
    seconds = 0.44
    m = Mix(seconds)
    # The stroke: a shaving curls off, rising as the plane gathers speed, and stops dead at the board's end.
    length = 0.168
    t = axis(length)
    u = t / length
    stroke = glide(length, "joinery/plane", (820, 2600), (1450, 4500))
    push = smooth(u / 0.62) ** 1.4 * smooth((1.0 - u) / 0.085)
    chatter = 1.0 + 0.22 * np.sin(TAU * np.cumsum(130.0 + 110.0 * u) / FS)   # the iron singing in the cut
    m.add(LEAD, stroke * push * chatter, 0.20)
    m.add(LEAD, coloured(length, "joinery/sole", reson(620, 2.2)) * push, 0.05)
    curl = noise(7, "joinery/curl")
    for i in range(7):                                   # fibres parting ahead of the iron
        when = LEAD + length * (0.30 + 0.62 * (i + 0.5 + 0.4 * curl[i]) / 7)
        m.add(when, burst(0.005, f"joinery/f{i}", band(2200, 5600), 0.0001, 0.0011), 0.11 * (0.5 + i / 12))
    # The crate seats on the bench.
    seat = LEAD + length + 0.024
    crate = [(432, 1.0, .028), (668, .78, .022), (1010, .52, .015), (1490, .34, .011), (2180, .2, .007)]
    m.add(seat, modes(0.17, crate, attack=0.0007), 0.58)
    m.add(seat, burst(0.02, "joinery/knock", band(1400, 5200), 0.0002, 0.003), 0.44)
    m.add(seat, burst(0.06, "joinery/box", reson(720, 1.6), 0.0005, 0.013), 0.36)
    m.add(seat, thump(0.09, 205, 112, 0.010, 0.021), 0.17)
    # The latch: a small brass tongue dropping into its keeper, then settling.
    latch = seat + 0.088
    tongue = [(1762, 1.0, .036), (2790, .62, .026), (4120, .36, .016), (5630, .16, .009)]
    m.add(latch, burst(0.012, "joinery/latch", band(2000, 6000), 0.0002, 0.0021), 0.34)
    m.add(latch, modes(0.15, tongue, attack=0.0004), 0.30)
    m.add(latch, modes(0.06, [(f * 0.62, a, tau * .5) for f, a, tau in crate[1:4]], attack=0.0006), 0.16)
    m.add(latch + 0.027, burst(0.008, "joinery/settle", band(2200, 5600), 0.0002, 0.0016), 0.10)
    m.add(latch + 0.027, modes(0.08, [(f * 1.045, a, tau * .6) for f, a, tau in tongue], attack=0.0004), 0.09)
    return master(room(m.x, 0.07, 0.16, "joinery/room"), seconds, drive=1.1, fade_out=0.05)


def trait_earned():
    """An engine earns a service trait: a small horn lifts from D5 to A5 and the enamel pin snaps home.

    Tonic to its own fifth, inside one chord: a salute, not a cadence. There is
    no dominant, no bass and no bell, which is what victory.wav is made of.
    """
    seconds = 0.84
    m = Mix(seconds)
    first, lift = LEAD, LEAD + 0.148
    short = dict(attack=0.020, release=0.040)
    m.add(first, horns(D5, 0.105, "trait/d5", bright=0.85, **short), 0.27)
    m.add(first + 0.007, horns(A4, 0.105, "trait/a4", bright=0.8, **short), 0.15)
    held = dict(attack=0.022, release=0.20, swell=0.14, vibrato=0.0026)
    m.add(lift, horns(A5, 0.33, "trait/a5", bright=0.80, **held), 0.27)
    m.add(lift + 0.007, horns(Fs5, 0.33, "trait/fs5", bright=0.85, **held), 0.19)
    m.add(lift + 0.012, horns(D5, 0.33, "trait/d5-held", bright=0.85, **held), 0.16)
    # The pin, right at the onset of the lift: speaks clearly before the horns reach full strength.
    pin = lift + 0.002
    enamel = [(2349, 1.0, .034), (3610, .62, .024), (4980, .36, .015), (6480, .16, .009)]
    m.add(pin, burst(0.012, "trait/pin", band(1600, 4900), 0.0002, 0.0022), 0.48)
    m.add(pin, modes(0.16, enamel, attack=0.0004), 0.16)
    m.add(pin, modes(0.05, [(880, 1.0, .010), (1390, .6, .007)], attack=0.0005), 0.10)     # the plate it lands on
    m.add(pin + 0.033, burst(0.008, "trait/clasp", band(2600, 7000), 0.0002, 0.0015), 0.10)
    return master(room(m.x, 0.14, 0.28, "trait/room"), seconds, drive=0.9, fade_out=0.13)


def save_stamp():
    """Ledger saved: a brass stamp on a felt pad, pressed rather than struck.

    restructure.wav brings the same stamp down hard on 150-260 Hz. This one is
    a quiet "tok" on the desk at 440-1000 Hz with the die just kissing brass.
    """
    seconds = 0.20
    m = Mix(seconds)
    at = LEAD + 0.004
    desk = [(441, 1.0, .026), (662, .62, .019), (985, .34, .013), (294, .24, .026)]
    m.add(at, burst(0.07, "save/felt", band(340, 1700), 0.0016, 0.013), 0.50)
    m.add(at, modes(0.13, desk, attack=0.0016), 0.46)
    m.add(at, thump(0.08, 180, 104, 0.012, 0.022), 0.15)
    die = [(D6, 1.0, .032), (A6, .66, .025), (Fs7 * 1.012, .32, .015), (4130, .14, .008)]
    m.add(at + 0.0015, modes(0.14, die, attack=0.0007), 0.15)
    m.add(at + 0.0015, burst(0.008, "save/kiss", band(1500, 5200), 0.0004, 0.0017), 0.14)
    # The hand lifts: the pad lets go of the paper.
    m.add(at + 0.074, burst(0.03, "save/lift", band(900, 3600), 0.004, 0.007), 0.035)
    return master(m.x, seconds, drive=0.8, fade_in=0.0015, fade_out=0.04)


def hobby_open():
    """Hobby room cabinet / folio: a walnut latch gives, then a sheet of parchment unfolds.

    The paper is a swell, not an impact: it takes 160 ms to arrive, undulates as
    the hand turns it, crackles along the fold and settles. There is no snap.
    """
    seconds = 0.46
    m = Mix(seconds)
    at = LEAD + 0.004
    walnut = [(468, 1.0, .021), (742, .70, .016), (1135, .48, .011), (1720, .28, .008), (2480, .13, .005)]
    m.add(at, modes(0.12, walnut, attack=0.0013), 0.50)
    m.add(at, burst(0.05, "hobby/latch-body", reson(570, 1.6), 0.0013, 0.010), 0.30)
    m.add(at, burst(0.012, "hobby/latch-tick", band(1400, 4800), 0.0005, 0.0024), 0.20)
    m.add(at, thump(0.07, 225, 150, 0.008, 0.016), 0.14)
    # The tongue lifts clear of the keeper.
    m.add(at + 0.043, modes(0.08, [(f * 1.13, a, tau * .7) for f, a, tau in walnut], attack=0.001), 0.19)
    m.add(at + 0.043, burst(0.01, "hobby/latch-lift", band(1600, 5200), 0.0004, 0.002), 0.11)
    # Parchment: stiffer and warmer than newsprint, opening upward in pitch as the sheet comes flat.
    start, length = at + 0.038, 0.392
    t = axis(length)
    u = t / length
    swell = smooth(u / 0.42) * smooth((1.0 - u) / 0.46)
    turn = np.clip(1.0 + 0.30 * coloured(length, "hobby/turn", band(5, 18)), 0.5, 1.5)
    sheet = glide(length, "hobby/sheet", (760, 2800), (1200, 3900))
    body = coloured(length, "hobby/body", band(420, 1300))
    m.add(start, (sheet + 0.40 * body) * swell * turn, 0.135)
    count = 24
    pick = noise(3 * count, "hobby/crackle")
    for i in range(count):                               # the fold letting go, fibre by fibre
        v = (i + 0.5 + 0.45 * pick[i]) / count
        where = 0.06 + 0.82 * v
        strength = float(smooth(where / 0.42) * smooth((1.0 - where) / 0.46)) * (0.6 + 0.4 * pick[count + i])
        centre = 2200.0 * 2.0 ** (0.5 * pick[2 * count + i])
        tick = burst(0.007, f"hobby/c{i}", band(centre * 0.7, min(centre * 2.0, 5600.0)), 0.00025, 0.002)
        m.add(start + length * where, tick, 0.10 * strength)
    return master(room(m.x, 0.06, 0.16, "hobby/room"), seconds, drive=0.9, fade_out=0.07)


def company_seal():
    """A company is chartered: the seal goes into the wax, and D major answers.

    The major twin of restructure.wav. The press is firm but its knock is at
    410-930 Hz, and the answer is a bell fifth with horns under it and the third
    arriving last, on top.
    """
    seconds = 0.80
    m = Mix(seconds)
    at = LEAD + 0.004
    desk = [(196, .34, .040), (412, 1.0, .034), (618, .72, .024), (930, .42, .015)]
    die = [(Fs6, 1.0, .017), (2202, .6, .012), (3303, .3, .007)]
    m.add(at, thump(0.2, 165, 88, 0.016, 0.036), 0.30)
    m.add(at, modes(0.2, desk, attack=0.001), 0.46)
    m.add(at, burst(0.07, "seal/wax", band(380, 1700), 0.001, 0.018), 0.46)
    m.add(at, modes(0.07, die, attack=0.0003), 0.20)
    m.add(at, burst(0.01, "seal/click", band(1500, 6000), 0.0002, 0.002), 0.24)
    home = at + 0.104
    pad = dict(attack=0.045, release=0.26, swell=0.10)
    m.add(home, horns(A4, 0.30, "seal/a4", bright=0.75, **pad), 0.13)
    m.add(home + 0.008, horns(D5, 0.30, "seal/d5", bright=0.75, **pad), 0.115)
    m.add(home, brass(D4, 0.30, "seal/d4", bright=1.0, **pad), 0.05)
    m.add(home, bell(D5, 0.69, "seal/bell-d5", ring=1.7, sparkle=0.85), 0.40)
    m.add(home + 0.004, bell(A5, 0.69, "seal/bell-a5", ring=1.6, sparkle=0.8), 0.29)
    m.add(home + 0.078, bell(Fs6, 0.60, "seal/bell-fs6", ring=1.5, sparkle=0.7), 0.20)
    return master(room(m.x, 0.13, 0.32, "seal/room"), seconds, drive=0.8, fade_out=0.15)


def badge_chime_4():
    """Fourth badge (slots IV and V): the triad turns over and climbs to the third, with a gold shimmer.

    badge-chime-3 rolls D5 F#5 A5 D6 and tops out on the root. This one starts
    where that left its middle, F#5 A5 D6 F#6, so it reads as the next step up;
    the top note is the softest of the four and nothing is struck above 1.5 kHz.
    """
    seconds = 0.56
    m = Mix(seconds)
    for i, (f, g) in enumerate([(Fs5, 0.80), (A5, 0.84), (D6, 0.86), (Fs6, 0.66)]):
        m.add(LEAD + 0.034 * i, bell(f, 0.54, f"chime4/{i}", ring=0.86, beat=0.0011, sparkle=0.9), g)
    t = axis(0.52)
    bloom = smooth(t / 0.13) * np.exp(-t / 0.19)
    # Gold leaf: slow-beating pairs on the fifth, the octave and the third above the roll.
    shimmer = (np.sin(TAU * A6 * t) + np.sin(TAU * (A6 + 4.0) * t)
               + 0.7 * np.sin(TAU * D7 * t) + 0.7 * np.sin(TAU * (D7 + 5.5) * t)
               + 0.35 * np.sin(TAU * Fs7 * t) + 0.35 * np.sin(TAU * (Fs7 + 7.0) * t))
    m.add(LEAD + 0.05, shimmer * bloom, 0.050)
    m.add(LEAD, np.sin(TAU * D5 * t) * smooth(t / 0.05) * np.exp(-t / 0.22), 0.20)   # the remembered tonic
    return master(room(m.x, 0.13, 0.26, "chime4/room"), seconds, drive=0.5, fade_out=0.10)


# name -> (builder, seconds, allowed duration, legacy neighbour, mixer bus of that neighbour)
CUES = {
    "whistle-era3": (whistle_era3, 1.30, (1.20, 1.35), "whistle", "whistle"),
    "passenger-bell": (passenger_bell, 0.66, (0.55, 0.70), "bell", "whistle"),
    "joinery-craft": (joinery_craft, 0.44, (0.35, 0.48), "timber", "train"),
    "trait-earned": (trait_earned, 0.84, (0.75, 0.90), "bell", "whistle"),
    "save-stamp": (save_stamp, 0.20, (0.16, 0.24), "switch", "controls"),
    "hobby-open": (hobby_open, 0.46, (0.35, 0.48), "switch", "controls"),
    "company-seal": (company_seal, 0.80, (0.65, 0.85), "bell", "whistle"),
    "badge-chime-4": (badge_chime_4, 0.56, (0.52, 0.62), "bell", "whistle"),
}
NEIGHBOURS = ("whistle", "bell", "timber", "switch", "lever")

# Milestone C cues these two continue, with the gains src/render/sound.ts ships for them.
FAMILY = {
    "whistle-era3": [("whistle-era2", 0.28)],
    "badge-chime-4": [("badge-chime-1", 0.26), ("badge-chime-2", 0.22), ("badge-chime-3", 0.26)],
}
# A cue heard in the same phrase as a C cue takes its level from that cue, not from the legacy bell.
FOLLOWS = {"badge-chime-4": "badge-chime-3"}


# ── mastering and file format ───────────────────────────────────────────────

def true_peak(y):
    """Largest inter-sample value, from an 8x band-limited reconstruction."""
    return float(np.max(np.abs(np.fft.irfft(np.fft.rfft(y), 8 * len(y)) * 8)))


def master(x, seconds, peak=-1.3, drive=0.9, fade_in=0.002, fade_out=0.03):
    """Warm saturation at 4x, band-limit, decimate, fade, centre, set the true peak."""
    x = x / np.max(np.abs(x))
    x = np.tanh(drive * x) / np.tanh(drive)
    m = 1 << int(np.ceil(np.log2(len(x) + FS // 2)))
    spectrum = np.fft.rfft(x, m)
    f = np.fft.rfftfreq(m, 1.0 / FS)
    taper = 0.5 * (1 + np.cos(np.pi * np.clip((f - 9600.0) / 1200.0, 0, 1)))   # silent from 10.8 kHz
    shelf = 1.0 - 0.25 * f * f / (f * f + 5500.0 ** 2)                          # soften the top octave
    spectrum *= hp(40)(f) * shelf * taper
    y = np.fft.irfft(spectrum[: m // OS // 2 + 1], m // OS) / OS
    n = int(round(seconds * SR))
    y = y[:n]
    a, b = int(round(fade_in * SR)), int(round(fade_out * SR))
    window = np.zeros(n)
    window[PAD_IN: n - PAD_OUT] = 1.0
    window[PAD_IN: PAD_IN + a] = 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    window[n - PAD_OUT - b: n - PAD_OUT] = 0.5 + 0.5 * np.cos(np.pi * (np.arange(b) + 1) / b)
    y *= window
    y -= window * (np.sum(y) / np.sum(window))       # zero mean without lifting the silent ends
    # `peak` is a true-peak target: the sample peak lands at or just under it.
    y *= 10 ** (peak / 20) / true_peak(y)
    return np.round(y * 32768.0).astype("<i2")


def encode(pcm):
    data = pcm.tobytes()
    header = struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36 + len(data), b"WAVE", b"fmt ", 16,
                         1, 1, SR, SR * 2, 2, 16, b"data", len(data))
    return header + data


def render():
    return {name: encode(cue[0]()) for name, cue in CUES.items()}


# ── measurement ─────────────────────────────────────────────────────────────

def db(value):
    return 20 * np.log10(max(float(value), 1e-12))


def db10(value):
    return 10 * np.log10(max(float(value), 1e-12))


def loudest(x, seconds=0.1):
    """RMS of the loudest window: how loud the cue gets, whatever its length or tail."""
    w = min(len(x), int(round(seconds * SR)))
    energy = np.concatenate([[0.0], np.cumsum(x * x)])
    return db(np.sqrt(np.max(energy[w:] - energy[:-w]) / w))


def a_weighted(x):
    """IEC 61672 A-weighting: a fair stand-in for a small speaker and the ear behind it."""
    n = len(x)
    m = 1 << int(np.ceil(np.log2(n + SR // 4)))
    f2 = np.fft.rfftfreq(m, 1.0 / SR) ** 2
    gain = (12194.0 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2))
                                       * (f2 + 12194.0 ** 2)) * 10 ** (2.0 / 20)
    return np.fft.irfft(np.fft.rfft(x, m) * gain, m)[:n]


def share(x, lo, hi):
    """Fraction of the signal's energy between lo and hi Hz."""
    power = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1.0 / SR)
    return float(power[(f >= lo) & (f < hi)].sum() / max(power.sum(), 1e-30))


def read(blob):
    with wave.open(io.BytesIO(blob)) as w:
        fmt = (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getcomptype())
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    return fmt, raw


def loudness(x):
    return {"rms": db(np.sqrt(np.mean(x * x))), "loud": loudest(x), "loud_a": loudest(a_weighted(x))}


def measure(blob):
    fmt, raw = read(blob)
    x = raw.astype(np.float64) / 32768.0
    n = len(x)
    peak = np.max(np.abs(x))
    power = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(n, 1.0 / SR)
    total = power.sum()
    edges = 90.0 * 2 ** (np.arange(22) / 3)                   # third-octave bands, 90 Hz to 11 kHz
    bands = np.array([power[(f >= lo) & (f < hi)].sum() for lo, hi in zip(edges[:-1], edges[1:])])
    return {
        "format": fmt,
        "seconds": n / SR,
        "peak": db(peak),
        "true_peak": db(true_peak(x)),
        **loudness(x),
        "dc": float(np.mean(x)),
        "clipped": int(np.sum(np.abs(raw.astype(np.int32)) >= 32767)),
        "pad_in": bool(np.all(raw[:PAD_IN] == 0)),
        "pad_out": bool(np.all(raw[-PAD_OUT:] == 0)),
        "edge_in": db(np.max(np.abs(x[: PAD_IN + int(0.001 * SR)])) / peak),
        "edge_out": db(np.max(np.abs(x[-PAD_OUT - int(0.002 * SR):])) / peak),
        "guard": db10(power[f > 10800].sum() / total),
        "top": db10(power[f > 6000].sum() / total),
        "centroid": float((power * f).sum() / total),
        "bands": int(np.sum(bands > bands.max() * 10 ** -3.6)),
        "speaker": share(x, *SPEAKER),            # kept by a small speaker, whole cue
        "tail": share(x[n // 2:], *SPEAKER),      # and in the second half, where a muddy tail would live
        "mud": share(x, *MUD),
    }


def reference(folder, names):
    found = {}
    for name in names:
        path = folder / f"{name}.wav"
        if path.exists():
            found[name] = loudness(read(path.read_bytes())[1].astype(np.float64) / 32768.0)
    return found


def match(stats, neighbour, key):
    return 10 ** ((neighbour[key] - stats[key]) / 20)


def recommend(stats, neighbour):
    """play(name, gain) that sits the cue beside a legacy neighbour on the same mixer bus.

    The C pack matched whole-file RMS. That is right for a struck cue against a
    struck neighbour, and too quiet for a sustained cue against a decaying one,
    whose long tail drags its RMS far under the level it is actually heard at.
    So: the RMS match, raised if needed until the cue's loudest 100 ms is no
    more than SUSTAIN_FLOOR dB under the neighbour's. Applied to the nine C
    cues this lands within 1.3 dB of every gain shipped after their iPad review.
    """
    return max(match(stats, neighbour, "rms"), match(stats, neighbour, "loud") * 10 ** (-SUSTAIN_FLOOR / 20))


def calibrate(name, stats, legacy, family):
    """(gain, basis) for one cue: its phrase-mate in the C pack if it has one, else its legacy neighbour."""
    leader = FOLLOWS.get(name)
    if leader in family:
        shipped = dict(FAMILY[name])[leader]
        return shipped * match(stats, family[leader], "loud_a"), f"level with {leader} at {shipped:.2f}"
    beside = CUES[name][3]
    if beside in legacy:
        return recommend(stats, legacy[beside]), f"max(rms, loud - {SUSTAIN_FLOOR:g} dB)"
    return None, f"assets/sound/{beside}.wav not found"


def qa(stats, window, gain):
    """Return the list of quality-bar violations for one cue."""
    lo, hi = window
    limits = [
        (stats["format"] == (1, 2, SR, "NONE"), f"format {stats['format']} is not 16-bit mono {SR} Hz PCM"),
        (lo <= stats["seconds"] <= hi, f"duration {stats['seconds']:.3f}s outside {lo}..{hi}s"),
        (-3.0 <= stats["peak"] <= -1.0, f"peak {stats['peak']:.2f} dBFS outside -3..-1"),
        (stats["true_peak"] < -1.0, f"inter-sample peak {stats['true_peak']:.2f} dBTP is not under -1.0"),
        (stats["clipped"] == 0, f"{stats['clipped']} clipped samples"),
        (abs(stats["dc"]) <= 1e-4, f"DC offset {stats['dc']:+.6f}"),
        (stats["pad_in"] and stats["pad_out"], "file does not start and end on digital silence"),
        (stats["edge_in"] <= -26.0, f"fade-in too abrupt ({stats['edge_in']:.1f} dB in first ms)"),
        (stats["edge_out"] <= -34.0, f"fade-out too abrupt ({stats['edge_out']:.1f} dB in last 2 ms)"),
        (stats["guard"] <= -60.0, f"energy near Nyquist ({stats['guard']:.1f} dB above 10.8 kHz)"),
        (stats["top"] <= -14.0, f"harsh top end ({stats['top']:.1f} dB above 6 kHz)"),
        (stats["bands"] >= 7, f"only {stats['bands']} third-octave bands in use: too close to a bare tone"),
        (-24.0 <= stats["rms"] <= -9.0, f"RMS {stats['rms']:.2f} dBFS outside the pack window -24..-9"),
        (stats["speaker"] >= 0.75, f"only {stats['speaker']:.0%} of the energy is at 400 Hz-5 kHz: thin on a small speaker"),
        (stats["tail"] >= 0.75, f"only {stats['tail']:.0%} of the second half is at 400 Hz-5 kHz: the tail is mud"),
        (stats["mud"] <= 0.10, f"{stats['mud']:.0%} of the energy is at 150-300 Hz"),
    ]
    if gain is not None:
        # HTML audio volume cannot exceed 1, so every cue must reach its
        # neighbour's loudness by attenuation alone.
        limits.append((gain <= 1.0, f"needs gain {gain:.2f} to sit beside its neighbour (RMS {stats['rms']:.2f} dBFS)"))
    return [message for ok, message in limits if not ok]


def fresh_hashes():
    """SHA-256 of every cue as rendered by a new interpreter."""
    done = subprocess.run([sys.executable, str(Path(__file__).resolve()), "--hashes"],
                          capture_output=True, text=True, check=True)
    return dict(line.split() for line in done.stdout.splitlines())


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="verify files on disk instead of writing them")
    parser.add_argument("--hashes", action="store_true", help="render and print name and SHA-256 only")
    args = parser.parse_args()
    blobs = render()
    digest = {name: hashlib.sha256(blob).hexdigest() for name, blob in blobs.items()}
    if args.hashes:
        for name, value in digest.items():
            print(name, value)
        return

    failures = []
    again, fresh = render(), fresh_hashes()
    legacy = reference(LEGACY, NEIGHBOURS)
    family = reference(SIBLINGS, [name for group in FAMILY.values() for name, _ in group])
    stats = {name: measure(blob) for name, blob in blobs.items()}
    gains = {name: calibrate(name, stats[name], legacy, family) for name in CUES}
    if not args.check:
        OUT.mkdir(parents=True, exist_ok=True)
    for name, (_, _, window, _, _) in CUES.items():
        if again[name] != blobs[name]:
            failures.append(f"{name}: two renders in one run differ")
        if fresh.get(name) != digest[name]:
            failures.append(f"{name}: a fresh interpreter renders different bytes")
        failures += [f"{name}: {message}" for message in qa(stats[name], window, gains[name][0])]
        path = OUT / f"{name}.wav"
        if args.check:
            if not path.exists() or path.read_bytes() != blobs[name]:
                failures.append(f"{name}: {path.relative_to(ROOT)} is missing or differs from a fresh render")
        else:
            path.write_bytes(blobs[name])
    stray = sorted(p.name for p in OUT.glob("*.wav") if p.stem not in CUES) if OUT.exists() else []
    failures += [f"{name}: not a cue of this pack" for name in stray]

    print("MEASUREMENTS  (dBFS; loud = loudest 100 ms; loudA = the same, A-weighted)")
    print(f"{'cue':15} {'sec':>6} {'peak':>6} {'tpeak':>6} {'rms':>7} {'loud':>7} {'loudA':>7} "
          f"{'in':>6} {'out':>6} {'>6k':>6} {'cent':>5} {'bands':>5}")
    for name, s in stats.items():
        print(f"{name:15} {s['seconds']:6.3f} {s['peak']:6.2f} {s['true_peak']:6.2f} {s['rms']:7.2f} {s['loud']:7.2f} "
              f"{s['loud_a']:7.2f} {s['edge_in']:6.1f} {s['edge_out']:6.1f} {s['top']:6.1f} {s['centroid']:5.0f} {s['bands']:5d}")

    print("\nSMALL SPEAKER  (share of energy; 400 Hz-5 kHz is what a tablet or phone reproduces)")
    print(f"{'cue':15} {'400-5k':>7} {'dB':>6} {'2nd half':>8} {'150-300':>8} {'<150':>6}")
    for name, s in stats.items():
        x = read(blobs[name])[1].astype(np.float64)
        print(f"{name:15} {s['speaker']:7.1%} {db10(s['speaker']):6.2f} {s['tail']:8.1%} {s['mud']:8.1%} {share(x, 0, MUD[0]):6.1%}")

    print("\nGAIN CALIBRATION  play(name, gain). rms / loud / phone = the gain that matches the legacy neighbour's")
    print("whole-file RMS / loudest 100 ms / A-weighted loudest 100 ms. gain = the recommendation, by the rule named.")
    print(f"{'cue':15} {'bus':9} {'beside':8} {'rms':>5} {'loud':>5} {'phone':>5} {'gain':>5}  {'plays':>7} {'beside':>7}  rule")
    for name, (_, _, _, beside, bus) in CUES.items():
        gain, basis = gains[name]
        if gain is None:
            print(f"{name:15} {bus:9} {beside:8} {basis}")
            continue
        ref = legacy.get(beside)
        columns = " ".join(f"{match(stats[name], ref, key):5.2f}" if ref else f"{'-':>5}" for key in ("rms", "loud", "loud_a"))
        print(f"{name:15} {bus:9} {beside:8} {columns} {gain:5.2f}  {stats[name]['loud_a'] + db(gain):7.2f} "
              f"{ref['loud_a'] if ref else float('nan'):7.2f}  {basis}")
    print("plays / beside = A-weighted loudest 100 ms of the cue at that gain, and of its neighbour at gain 1.")

    print("\nGAIN AGAINST EVERY LEGACY NEIGHBOUR  (rms rule with the sustain floor; '>1' cannot be reached by attenuation)")
    print(f"{'cue':15} " + " ".join(f"{n:>8}" for n in NEIGHBOURS if n in legacy))
    for name in CUES:
        row = [recommend(stats[name], legacy[n]) for n in NEIGHBOURS if n in legacy]
        print(f"{name:15} " + " ".join(f"{g:8.2f}" if g <= 1.0 else f"{'>1':>8}" for g in row))

    print("\nBESIDE THE MILESTONE C FAMILY  (A-weighted loudest 100 ms as played, shipped C gains)")
    for name, group in FAMILY.items():
        gain = gains[name][0]
        if gain is None:
            continue
        mine = stats[name]["loud_a"] + db(gain)
        print(f"{name:15} {mine:7.2f} at gain {gain:.2f}")
        for sibling, shipped in group:
            if sibling in family:
                theirs = family[sibling]["loud_a"] + db(shipped)
                print(f"  {sibling:13} {theirs:7.2f} at gain {shipped:.2f}   difference {mine - theirs:+.2f} dB")

    print("\nSHA-256")
    for name, value in digest.items():
        print(f"{value}  assets/sound/d/{name}.wav")

    if failures:
        print("\nQA FAILED", file=sys.stderr)
        for line in failures:
            print("  " + line, file=sys.stderr)
        sys.exit(1)
    print(f"\nQA ok: {len(CUES)} cues, three renders identical (two here, one in a fresh interpreter), "
          f"{'verified against' if args.check else 'written to'} {OUT.relative_to(ROOT)}/")


if __name__ == "__main__":
    main()
