"""Milestone C soundscape pack: nine procedural cues for assets/sound/c/.

    .local/art-venv/bin/python tools/build_sounds_c.py           # build, QA, write
    .local/art-venv/bin/python tools/build_sounds_c.py --check   # QA + compare with files on disk

Everything is synthesised offline with NumPy: no recordings, no network, no
encoder. Each cue is rendered at 4x the delivery rate (so saturation and
bright partials cannot fold back), band-limited, decimated to 16-bit mono
22,050 Hz PCM and then measured against the quality bar in `qa()`.

Output is byte-for-byte repeatable. Noise comes from a SplitMix64 hash keyed
by a string, not from a library RNG, so the bytes do not depend on NumPy's
generator implementation.

Musical cues share one key so that stacked rewards stay consonant: D major in
just intonation for badges, press day and victory; its relative minor (B) for
the heavy whistle and the restructuring bell.
"""
from pathlib import Path
import argparse
import hashlib
import io
import struct
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "sound" / "c"
LEGACY = ROOT / "assets" / "sound"

SR = 22050          # delivery rate, matches assets/sound/*.wav
OS = 4              # synthesis oversampling
FS = SR * OS
TAU = 2 * np.pi
LEAD = 0.003        # silence before the first event, so the fade-in never eats an attack

# D major, just intonation (beatless thirds and fifths give the "glow").
D3, A3 = 146.83, 220.0
D4, E4, Fs4, G4, A4 = 293.66, 330.0, 367.08, 391.11, 440.0
Cs5, D5, E5, Fs5, A5 = 550.0, 587.33, 660.0, 734.16, 881.0
D6, Fs6, A6, D7 = 1174.66, 1468.32, 1762.0, 2349.32
B3 = 246.94         # relative minor root: whistle and restructuring bell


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
    seed = int.from_bytes(hashlib.sha256(f"ironwood-c/{key}".encode()).digest()[:8], "little")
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


def thump(seconds, f_from, f_to, glide, tau):
    t = axis(seconds)
    phase = TAU * np.cumsum(f_to + (f_from - f_to) * np.exp(-t / glide)) / FS
    return np.sin(phase) * np.exp(-t / tau) * (1.0 - np.exp(-t / 0.0012))


class Mix:
    def __init__(self, seconds):
        self.x = np.zeros(samples(seconds))

    def add(self, at, signal, gain=1.0):
        i = samples(at)
        j = min(len(self.x), i + len(signal))
        if j > i:
            self.x[i:j] += gain * signal[: j - i]


def room(x, mix, rt, key):
    """A small wooden waiting-room: exponentially decaying coloured noise as the response."""
    t = axis(rt)
    ir = coloured(rt, key, band(260, 3600)) * np.exp(-6.91 * t / rt)
    ir[: samples(0.007)] = 0.0
    ir /= np.sqrt(np.sum(ir * ir))
    m = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    wet = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    return x + mix * wet


# ── voices ──────────────────────────────────────────────────────────────────

def bell(f0, seconds, key, ring=1.0, sparkle=1.0, beat=0.0008, felt=0.0015):
    """Small brass bell / celesta bar over a wooden resonator.

    Inharmonic bar modes (2.76, 5.4) sit over a strong prime and octave. Every
    mode is a slightly split pair, as in a real cast bell, so the tone breathes
    instead of sitting still like a test oscillator.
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

def badge_snap():
    """Badge sliding along the wooden strip, then the brass detent seating."""
    m = Mix(0.18)
    slide = coloured(0.02, "snap/slide", band(900, 3800)) * (axis(0.02) / 0.02) ** 2
    m.add(LEAD, slide, 0.05)
    at = LEAD + 0.02
    wood = [(296, 1.0, .022), (512, .7, .018), (843, .5, .012), (1270, .32, .009), (1890, .2, .006)]
    m.add(at, burst(0.02, "snap/click", band(1800, 7000), 0.0002, 0.0028), 0.75)
    m.add(at, modes(0.15, wood, attack=0.0006), 0.60)
    m.add(at, burst(0.05, "snap/body", reson(640, 1.4), 0.0005, 0.011), 0.35)
    m.add(at, thump(0.09, 190, 104, 0.010, 0.020), 0.30)
    enamel = [(2637, 1.0, .030), (3961, .6, .022), (5274, .35, .015), (6890, .2, .009)]
    m.add(at + 0.004, modes(0.13, enamel, attack=0.0004), 0.24)
    # The badge settles: one quieter seat a moment later.
    m.add(at + 0.031, burst(0.012, "snap/seat", band(2000, 6500), 0.0002, 0.002), 0.16)
    m.add(at + 0.031, modes(0.08, [(f * 1.06, a, tau * .7) for f, a, tau in wood], attack=0.0006), 0.15)
    return master(m.x, 0.18, peak=-1.5, drive=1.2, fade_out=0.03)


def badge_chime_1():
    """First badge on a delivery: the tonic, D5."""
    m = Mix(0.32)
    m.add(LEAD, bell(D5, 0.32, "chime1/d5", ring=0.50))
    return master(room(m.x, 0.08, 0.18, "chime1/room"), 0.32, peak=-2.0, drive=0.5, fade_out=0.07)


def badge_chime_2():
    """Second badge: third then fifth, F#5 rising to A5 over the remembered D."""
    m = Mix(0.36)
    m.add(LEAD, bell(Fs5, 0.36, "chime2/fs5", ring=0.55), 0.85)
    m.add(LEAD + 0.075, bell(A5, 0.28, "chime2/a5", ring=0.55), 1.0)
    return master(room(m.x, 0.09, 0.18, "chime2/room"), 0.36, peak=-2.0, drive=0.5, fade_out=0.07)


def badge_chime_3():
    """Third badge: the whole triad rolls upward and blooms."""
    m = Mix(0.48)
    for i, (f, g) in enumerate([(D5, 0.9), (Fs5, 0.8), (A5, 0.85), (D6, 0.8)]):
        m.add(LEAD + 0.034 * i, bell(f, 0.46, f"chime3/{i}", ring=0.78, beat=0.0011), g)
    t = axis(0.44)
    bloom = smooth(t / 0.11) * np.exp(-t / 0.16)
    shimmer = (np.sin(TAU * A6 * t) + np.sin(TAU * (A6 + 5.0) * t)
               + 0.6 * np.sin(TAU * D7 * t) + 0.6 * np.sin(TAU * (D7 + 6.5) * t))
    m.add(LEAD + 0.02, shimmer * bloom, 0.055)
    m.add(LEAD, np.sin(TAU * D4 * t) * smooth(t / 0.05) * np.exp(-t / 0.2), 0.22)   # warm hum under the roll
    return master(room(m.x, 0.13, 0.24, "chime3/room"), 0.48, peak=-2.0, drive=0.5, fade_out=0.09)


def rewind():
    """Pocket-watch crown wound backwards: an accelerating, rising ratchet, then the case shuts."""
    m = Mix(0.65)
    count, span = 14, 0.40
    for k in range(count):
        u = k / (count - 1)
        at = LEAD + 0.016 + span * u ** 0.62           # intervals shrink from ~80 ms to ~20 ms
        pitch = (1.0 + 0.55 * u) * (1.0 if k % 2 == 0 else 0.84)   # tick / tock pallets, winding up
        gain = 0.5 + 0.5 * u
        tick = [(2350 * pitch, 1.0, .0045), (3720 * pitch, .7, .0035),
                (min(5480 * pitch, 8200), .45, .0025), (1180 * pitch, .35, .007)]
        m.add(at, modes(0.035, tick, attack=0.00015), 0.5 * gain)
        m.add(at, burst(0.008, f"rewind/tick{k}", band(3000, 8000), 0.0001, 0.0012), 0.3 * gain)
        # Each tooth is heard arriving: a short reversed tail is the "backwards" signature.
        swell = modes(0.014, [(1180 * pitch, 1.0, .006), (2350 * pitch, .6, .004)], attack=0.0002)[::-1]
        m.add(at - 0.014, swell, 0.13 * gain)
    t = axis(span + 0.02)
    spring = coloured(span + 0.02, "rewind/spring", band(1200, 3200)) * smooth(t / 0.05) * smooth((span + 0.02 - t) / 0.03)
    m.add(LEAD + 0.016, spring * (0.4 + 0.6 * t / span), 0.035)
    shut = LEAD + 0.016 + span + 0.038
    lid = [(1420, 1.0, .030), (2210, .6, .020), (3350, .4, .014), (4870, .2, .008)]
    m.add(shut, burst(0.012, "rewind/shut", band(1500, 6500), 0.0002, 0.0022), 0.5)
    m.add(shut, modes(0.12, lid, attack=0.0004), 0.34)
    m.add(shut, thump(0.08, 210, 120, 0.01, 0.022), 0.4)
    m.add(shut + 0.012, bell(A5, 0.19, "rewind/a5", ring=0.5), 0.40)
    m.add(shut + 0.012, bell(D5, 0.19, "rewind/d5", ring=0.5), 0.26)
    return master(room(m.x, 0.07, 0.16, "rewind/room"), 0.65, peak=-1.5, drive=1.0, fade_out=0.06)


def era_newspaper():
    """Press day: the broadsheet unfolds and snaps open, two horns and a bell announce the new era."""
    m = Mix(1.15)
    rustle = coloured(0.064, "paper/rustle", band(1500, 6000)) * (axis(0.064) / 0.064) ** 2
    m.add(LEAD, rustle, 0.10)
    at = LEAD + 0.064
    m.add(at, burst(0.08, "paper/snap", band(800, 5600), 0.0004, 0.009), 0.45)
    m.add(at, burst(0.10, "paper/air", band(110, 320), 0.002, 0.024), 0.15)
    pick = noise(9, "paper/crackle")
    for i in range(9):                                # fibres letting go after the snap
        when = at + 0.006 + 0.085 * (i + 0.5 + 0.4 * pick[i]) / 9
        m.add(when, burst(0.005, f"paper/c{i}", band(2500, 7000), 0.0001, 0.0011), 0.36 * (1 - i / 11))
    # D major rising: A4, D5, then F#5 held, with a staggered second horn a chord tone below.
    for when, length, top, under in [(0.150, 0.10, A4, Fs4), (0.285, 0.10, D5, A4), (0.420, 0.36, Fs5, D5)]:
        held = length > 0.3
        kw = dict(attack=0.024, release=0.16 if held else 0.045, swell=0.12 if held else 0.0,
                  vibrato=0.0025 if held else 0.0)
        m.add(when, horns(top, length, f"press/top{when}", bright=0.75, **kw), 0.27)
        m.add(when + 0.009, horns(under, length, f"press/under{when}", bright=0.8, **kw), 0.175)
    m.add(0.420, brass(D4, 0.36, "press/bass", bright=0.7, attack=0.03, release=0.16), 0.16)
    m.add(0.424, bell(D6, 0.70, "press/bell-d6", ring=1.5, sparkle=0.8), 0.15)
    m.add(0.424, bell(A5, 0.70, "press/bell-a5", ring=1.5, sparkle=0.8), 0.12)
    return master(room(m.x, 0.15, 0.30, "press/room"), 1.15, peak=-2.5, drive=0.9, fade_out=0.10)


def whistle_era2():
    """Industrial-era chime whistle: B3 and F#4 with a quieter D4, an octave below the 1830s one."""
    seconds = 1.25
    m = Mix(seconds)
    n = len(m.x)
    t = np.arange(n) / FS
    opening, closing = smooth(t / 0.17), smooth((1.19 - t) / 0.36)
    flutter = coloured(seconds, "w2/flutter", band(3, 14))
    pressure = opening * closing * (1.0 + 0.05 * flutter)
    for i, (f0, gain, late) in enumerate([(B3, 1.0, 0.030), (D4, 0.5, 0.012), (Fs4, 0.85, 0.0)]):
        p = np.clip(np.interp(t - late, t, pressure, left=0.0), 0.0, None)   # big pipes speak last
        drift = coloured(seconds, f"w2/drift{i}", lp(5))
        # Pitch trails pressure: it is still climbing after the pipe speaks, and sags as the valve shuts.
        bend = 1.0 - 0.06 * (1 - smooth((t - late) / 0.30)) - 0.05 * (1 - closing) ** 1.2
        phase = TAU * np.cumsum(f0 * (bend + 0.002 * drift)) / FS
        tone = np.zeros(n)
        for k, amp in enumerate([1.0, 0.46, 0.28, 0.12, 0.06, 0.03], start=1):
            tone += amp * p ** (1 + 0.5 * (k - 1)) * np.sin(k * phase + 1.3 * k * i)   # overtones need pressure
        # Steam tearing across the lip: narrow noise riding on each pipe's pitch.
        edge = coloured(seconds, f"w2/edge{i}", lambda f, f0=f0: reson(f0, 16)(f) + 0.5 * reson(2 * f0, 12)(f))
        m.add(0, (tone * p ** 0.3 + 0.20 * edge * p) * gain, 0.25)
    turbulence = 1.0 + 0.25 * coloured(seconds, "w2/turb", lp(40))
    chiff = 0.9 * np.exp(-((t - 0.06) / 0.05) ** 2) + 0.22 * pressure + 0.25 * np.exp(-((t - 1.02) / 0.09) ** 2)
    m.add(0, coloured(seconds, "w2/hiss", band(1700, 6500)) * chiff * turbulence, 0.085)
    m.add(0, coloured(seconds, "w2/roar", band(500, 1500)) * pressure * turbulence, 0.03)
    m.add(0, coloured(seconds, "w2/rumble", lp(180)) * pressure, 0.015)
    return master(room(m.x, 0.09, 0.26, "w2/room"), seconds, peak=-2.6, drive=0.9, fade_in=0.006, fade_out=0.08)


def victory():
    """Era 2 complete: V, V7, then home to D major with bells climbing over the held chord."""
    m = Mix(1.35)
    chords = [
        (LEAD, 0.125, [(A3, .75, .7), (E4, .7, .8), (A4, .8, .9), (Cs5, 1.0, 1.0)]),
        (0.168, 0.135, [(A3, .75, .7), (G4, .7, .8), (Cs5, .8, .9), (E5, 1.0, 1.0)]),
        (0.345, 0.80, [(D3, .5, .6), (D4, .8, .7), (A4 * 1.0011, .7, .8), (D5, .85, .9), (Fs5, 1.0, 1.0)]),
    ]
    for c, (when, length, notes) in enumerate(chords):
        held = length > 0.3
        for v, (f, gain, bright) in enumerate(notes):
            m.add(when, horns(f, length, f"victory/{c}/{v}", bright=bright, attack=0.022,
                              release=0.24 if held else 0.04, swell=0.15 if held else 0.0,
                              vibrato=0.0028 if held else 0.0), 0.15 * gain)
    m.add(0.345, thump(0.2, 150, 73, 0.03, 0.07), 0.16)             # a soft drum under the arrival
    m.add(0.349, bell(D5, 0.95, "victory/bell-d5", ring=1.9, sparkle=0.8), 0.20)
    for i, (f, gain) in enumerate([(D6, .17), (Fs6, .14), (A6, .12)]):
        m.add(0.349 + 0.075 * i, bell(f, 0.9, f"victory/bell{i}", ring=1.6, sparkle=0.7), gain)
    return master(room(m.x, 0.16, 0.34, "victory/room"), 1.35, peak=-2.5, drive=0.9, fade_out=0.16)


def restructure():
    """Emergency Restructuring: the brass stamp comes down, then the low station bell tolls once."""
    m = Mix(0.85)
    at = LEAD + 0.004
    desk = [(182, 1.0, .050), (263, .6, .035), (421, .35, .020)]
    die = [(1650, 1.0, .012), (2480, .6, .009), (3720, .3, .006)]
    m.add(at, thump(0.2, 150, 84, 0.016, 0.040), 0.50)
    m.add(at, modes(0.2, desk, attack=0.001), 0.40)
    m.add(at, burst(0.06, "stamp/pad", lp(900), 0.0008, 0.018), 0.45)
    m.add(at, modes(0.06, die, attack=0.0003), 0.20)
    m.add(at, burst(0.01, "stamp/click", band(1500, 6000), 0.0002, 0.002), 0.28)
    # Cast bell on B3 with a true minor tierce: hum, prime, tierce, quint, nominal and above.
    cast = [(0.5, .32, .90), (1.0, .88, .55), (1.2, .65, .42), (1.5, .40, .32), (2.0, 1.14, .52),
            (2.51, .36, .26), (3.01, .72, .35), (4.1, .39, .16), (5.3, .15, .07), (6.6, .09, .05)]
    partials = []
    for ratio, amp, tau in cast:
        f = B3 * ratio
        partials += [(f * 0.9989, amp * 0.55, tau), (f * 1.0014, amp * 0.45, tau * 0.9)]
    toll = at + 0.105
    m.add(toll, modes(0.75, partials, attack=0.002), 0.34)
    m.add(toll, burst(0.03, "bell/clapper", band(700, 3400), 0.0004, 0.005), 0.26)
    return master(room(m.x, 0.12, 0.32, "restructure/room"), 0.85, peak=-2.0, drive=0.8, fade_out=0.14)


# name -> (builder, seconds, legacy cue it should sit beside in the mix)
CUES = {
    "badge-snap": (badge_snap, 0.18, "switch"),
    "badge-chime-1": (badge_chime_1, 0.32, "bell"),
    "badge-chime-2": (badge_chime_2, 0.36, "bell"),
    "badge-chime-3": (badge_chime_3, 0.48, "bell"),
    "rewind": (rewind, 0.65, "lever"),
    "era-newspaper": (era_newspaper, 1.15, "whistle"),
    "whistle-era2": (whistle_era2, 1.25, "whistle"),
    "victory": (victory, 1.35, "whistle"),
    "restructure": (restructure, 0.85, "bell"),
}


# ── mastering and file format ───────────────────────────────────────────────

def master(x, seconds, peak, drive=0.9, fade_in=0.002, fade_out=0.03):
    """Warm saturation at 4x, band-limit, decimate, fade, centre, set the peak."""
    x = x / np.max(np.abs(x))
    x = np.tanh(drive * x) / np.tanh(drive)
    m = 1 << int(np.ceil(np.log2(len(x) + FS // 2)))
    spectrum = np.fft.rfft(x, m)
    f = np.fft.rfftfreq(m, 1.0 / FS)
    taper = 0.5 * (1 + np.cos(np.pi * np.clip((f - 9600.0) / 1200.0, 0, 1)))   # silent from 10.8 kHz
    shelf = 1.0 - 0.25 * f * f / (f * f + 5500.0 ** 2)                          # soften the top octave
    spectrum *= hp(28)(f) * shelf * taper
    y = np.fft.irfft(spectrum[: m // OS // 2 + 1], m // OS) / OS
    n = int(round(seconds * SR))
    y = y[:n]
    window = np.ones(n)
    a, b = int(round(fade_in * SR)), int(round(fade_out * SR))
    window[:a] = 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    window[n - b:] = 0.5 + 0.5 * np.cos(np.pi * (np.arange(b) + 1) / b)
    y *= window
    y -= window * (np.sum(y) / np.sum(window))       # zero mean without lifting the silent ends
    y *= 10 ** (peak / 20) / np.max(np.abs(y))
    return np.round(y * 32768.0).astype("<i2")


def encode(pcm):
    data = pcm.tobytes()
    header = struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36 + len(data), b"WAVE", b"fmt ", 16,
                         1, 1, SR, SR * 2, 2, 16, b"data", len(data))
    return header + data


# ── measurement ─────────────────────────────────────────────────────────────

def db(value):
    return 20 * np.log10(max(float(value), 1e-12))


def measure(blob):
    with wave.open(io.BytesIO(blob)) as w:
        fmt = (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getcomptype())
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    x = raw.astype(np.float64) / 32768.0
    n = len(x)
    peak = np.max(np.abs(x))
    power = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(n, 1.0 / SR)
    total = power.sum()
    over = np.fft.irfft(np.fft.rfft(x), 8 * n) * 8            # inter-sample peaks
    edges = 90.0 * 2 ** (np.arange(22) / 3)                   # third-octave bands, 90 Hz to 11 kHz
    bands = np.array([power[(f >= lo) & (f < hi)].sum() for lo, hi in zip(edges[:-1], edges[1:])])
    return {
        "format": fmt,
        "seconds": n / SR,
        "peak": db(peak),
        "true_peak": db(np.max(np.abs(over))),
        "rms": db(np.sqrt(np.mean(x * x))),
        "dc": float(np.mean(x)),
        "clipped": int(np.sum(np.abs(raw.astype(np.int32)) >= 32767)),
        "first": int(raw[0]),
        "last": int(raw[-1]),
        "edge_in": db(np.max(np.abs(x[: int(0.001 * SR)])) / peak),
        "edge_out": db(np.max(np.abs(x[-int(0.002 * SR):])) / peak),
        "guard": 10 * np.log10(max(power[f > 10800].sum() / total, 1e-12)),
        "top": 10 * np.log10(max(power[f > 6000].sum() / total, 1e-12)),
        "centroid": float((power * f).sum() / total),
        "bands": int(np.sum(bands > bands.max() * 10 ** -3.6)),
    }


def legacy_rms():
    found = {}
    for path in sorted(LEGACY.glob("*.wav")):
        with wave.open(str(path)) as w:
            x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float64) / 32768.0
        found[path.stem] = db(np.sqrt(np.mean(x * x)))
    return found


def qa(stats, seconds, reference):
    """Return the list of quality-bar violations for one cue."""
    limits = [
        (stats["format"] == (1, 2, SR, "NONE"), f"format {stats['format']} is not 16-bit mono {SR} Hz PCM"),
        (abs(stats["seconds"] - seconds) <= 0.005, f"duration {stats['seconds']:.3f}s, wanted {seconds}s"),
        (-3.0 <= stats["peak"] <= -1.0, f"peak {stats['peak']:.2f} dBFS outside -3..-1"),
        (stats["true_peak"] <= -0.3, f"inter-sample peak {stats['true_peak']:.2f} dBTP above -0.3"),
        (stats["clipped"] == 0, f"{stats['clipped']} clipped samples"),
        (abs(stats["dc"]) <= 1e-4, f"DC offset {stats['dc']:+.6f}"),
        (stats["first"] == 0 and stats["last"] == 0, "file does not start and end on digital silence"),
        (stats["edge_in"] <= -26.0, f"fade-in too abrupt ({stats['edge_in']:.1f} dB in first ms)"),
        (stats["edge_out"] <= -34.0, f"fade-out too abrupt ({stats['edge_out']:.1f} dB in last 2 ms)"),
        (stats["guard"] <= -60.0, f"energy near Nyquist ({stats['guard']:.1f} dB above 10.8 kHz)"),
        (stats["top"] <= -14.0, f"harsh top end ({stats['top']:.1f} dB above 6 kHz)"),
        (stats["bands"] >= 7, f"only {stats['bands']} third-octave bands in use: too close to a bare tone"),
        (-24.0 <= stats["rms"] <= -9.0, f"RMS {stats['rms']:.2f} dBFS outside the pack window -24..-9"),
    ]
    if reference is not None:
        # HTML audio volume cannot exceed 1, so every cue must reach its legacy
        # neighbour's loudness by attenuation alone.
        limits.append((stats["rms"] >= reference, f"RMS {stats['rms']:.2f} dBFS quieter than its reference {reference:.2f}"))
    return [message for ok, message in limits if not ok]


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="verify files on disk instead of writing them")
    args = parser.parse_args()
    legacy = legacy_rms()
    failures = []
    print(f"{'cue':16} {'sec':>6} {'peak':>7} {'tpeak':>7} {'rms':>7} {'top':>6} {'cent':>6} {'bands':>5} {'gain':>5}  sha256")
    if not args.check:
        OUT.mkdir(parents=True, exist_ok=True)
    for name, (build, seconds, beside) in CUES.items():
        blob = encode(build())
        if encode(build()) != blob:
            failures.append(f"{name}: two renders in one run differ")
        stats = measure(blob)
        reference = legacy.get(beside)
        failures += [f"{name}: {message}" for message in qa(stats, seconds, reference)]
        path = OUT / f"{name}.wav"
        if args.check:
            if not path.exists() or path.read_bytes() != blob:
                failures.append(f"{name}: {path.relative_to(ROOT)} is missing or differs from a fresh render")
        else:
            path.write_bytes(blob)
        # Playback gain that puts the cue level with the legacy cue it sits beside.
        gain = 10 ** ((reference - stats["rms"]) / 20) if reference is not None else float("nan")
        print(f"{name:16} {stats['seconds']:6.3f} {stats['peak']:7.2f} {stats['true_peak']:7.2f} {stats['rms']:7.2f} "
              f"{stats['top']:6.1f} {stats['centroid']:6.0f} {stats['bands']:5d} {gain:5.2f}  {hashlib.sha256(blob).hexdigest()}")
    if failures:
        print("\nQA FAILED", file=sys.stderr)
        for line in failures:
            print("  " + line, file=sys.stderr)
        sys.exit(1)
    print(f"\nQA ok: {len(CUES)} cues, {'verified against' if args.check else 'written to'} {OUT.relative_to(ROOT)}/")
    print("gain = playback gain that matches each cue's RMS to its legacy neighbour "
          + ", ".join(sorted({f"{n}->{b}" for n, (_, _, b) in CUES.items()})))


if __name__ == "__main__":
    main()
