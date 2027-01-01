"""Renders the music sketch: one tune as matching layers, built from recorded instruments.

Samples: VSCO 2 Community Edition (CC0), https://github.com/sgossner/VSCO-2-CE
Usage: python render.py <samples dir> <output dir> [layer ...]      (needs numpy, scipy, soundfile)
<samples dir> has one folder per instrument; see README.md for which files go in each.

Every looped layer is the same length, so the game only has to change volumes.
"""
import glob, os, re, sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
import numpy as np, soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

SR = 44100
BEAT = 60 / 78            # waltz, 78 beats a minute
BAR = 3 * BEAT
BARS = 32
LOOP = round(BARS * BAR * SR)
PAD = SR // 2             # each file repeats half a second of the loop at both ends, so any cut inside is clean
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']


def midi(name):
    m = re.fullmatch(r'([A-G]#?)(-?\d)', name)
    return NAMES.index(m[1]) + 12 * (int(m[2]) + 1)


# ---------- instruments ----------
SUSTAINED = {'clar', 'flute', 'violin', 'viola', 'cello', 'bass', 'vtrem'}
CUTOFF = dict(harp=7500, clar=6500, flute=7500, violin=6000, viola=5000, cello=4500, bass=1400,
              pizz=4000, vtrem=3500, glock=9000, drum=1500, roll=1200)
SAMPLES = sys.argv[1] if len(sys.argv) > 1 else 'samples'


def tuning(x, note):
    """How far the recording is from its named note, in semitones."""
    s = int(.3 * SR)
    w = x[s:s + int(.8 * SR)]
    w = w * np.hanning(len(w))
    n = 2 ** 18
    spec = abs(np.fft.rfft(w, n))
    def score(c):
        f0 = 440 * 2 ** ((note + c - 69) / 12)
        return sum(spec[int(round(f0 * i * n / SR))] ** .5 / i for i in range(1, 5))
    cents = np.arange(-.3, .31, .02)
    return float(cents[np.argmax([score(c) for c in cents])])


@lru_cache(None)
def bank(inst):
    out = {}
    for path in sorted(glob.glob(f'{SAMPLES}/{inst}/*.wav')):
        a, sr = sf.read(path, always_2d=True)
        assert sr == SR
        a = a[:, :2] if a.shape[1] > 1 else np.repeat(a, 2, 1)
        m = a.mean(1)
        peak = abs(m).max()
        if inst == 'harp' and peak < .012:
            continue                      # recorded too quietly; its hiss would show
        on = max(0, np.argmax(abs(m) > peak * (.12 if inst in SUSTAINED else .05)) - int(.008 * SR))
        a, m = a[on:], m[on:]
        n = re.search(r'_([A-G]s?)(\d)[_.]', os.path.basename(path))
        note = 60
        if n:
            note = midi(n[1].replace('s', '#') + n[2]) + (0 if inst == 'harp' else 12)
            note += tuning(m, note)
        body = m[int(.4 * SR):int(3 * SR)] if inst in SUSTAINED else m[:int(.5 * SR)]
        size = np.sqrt(np.mean(body ** 2)) + 1e-9
        if inst == 'harp':                # some strings were plucked much harder: even out the attacks too
            size = np.sqrt(size * abs(m).max() / 6)
        a = a / size
        a = sosfilt(butter(2, CUTOFF[inst], fs=SR, output='sos'), a, axis=0)
        out.setdefault(round(note), []).append((note, resample_poly(a, 2, 1, axis=0)))
    return out


def sound(inst, note, seconds, take=0):
    b = bank(inst)
    key = min(b, key=lambda k: abs(k - note))
    true, a = b[key][take % len(b[key])]
    step = 2 * 2 ** ((note - true) / 12) if inst not in ('drum', 'roll') else 2
    n = min(int(seconds * SR), int((len(a) - 2) / step))
    pos = np.arange(n) * step
    i = pos.astype(int)
    f = (pos - i)[:, None]
    return a[i] * (1 - f) + a[i + 1] * f


class Track:
    """Notes placed on a timeline. Anything ringing past the end wraps to the start."""
    def __init__(self, seed, length=LOOP, wrap=True):
        self.rng = np.random.default_rng(seed)
        self.length, self.wrap = length, wrap
        self.buf = np.zeros((length + 12 * SR, 2))
        self.take = 0

    def play(self, inst, note, beat, beats, vel=1., pan=0., attack=None, release=None, loose=.010):
        if isinstance(note, str):
            note = midi(note)
        sus = inst in SUSTAINED
        attack = attack if attack is not None else (.06 if sus else .001)
        release = release if release is not None else (.35 if sus else .5)
        self.take += 1
        x = sound(inst, note, beats * BEAT + release, self.take)
        n = len(x)
        env = np.ones(n)
        a, r = min(n, int(attack * SR)), min(n, int(release * SR))
        env[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
        env[n - r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
        vel *= 1 + self.rng.normal(0, .05)
        at = beat * BEAT + self.rng.normal(0, loose)
        s = int(at * SR)
        x = x * env[:, None] * vel * np.array([1 - max(0, pan), 1 + min(0, pan)])
        if s < 0:
            if self.wrap: s += self.length
            else: s = 0
        self.buf[s:s + n] += x[:len(self.buf) - s]

    def finish(self, wet, level):
        """Add a soft wooden-hall echo, close the loop, and set the average loudness (dB)."""
        rng = np.random.default_rng(7)
        t = np.arange(int(2.4 * SR)) / SR
        ir = rng.normal(0, 1, (len(t), 2)) * np.exp(-t / .42)[:, None]
        ir = sosfilt(butter(1, [180, 2600], 'bandpass', fs=SR, output='sos'), ir, axis=0)
        ir = np.concatenate([np.zeros((int(.022 * SR), 2)), ir])
        ir /= np.sqrt((ir ** 2).sum(0))
        x = self.buf
        y = np.stack([fftconvolve(x[:, c], ir[:, c]) for c in (0, 1)], 1) * wet
        y[:len(x)] += x
        y = sosfilt(butter(2, 30, 'highpass', fs=SR, output='sos'), y, axis=0)
        if self.wrap:
            out = np.zeros((self.length, 2))
            for s in range(0, len(y), self.length):
                part = y[s:s + self.length]
                out[:len(part)] += part
        else:
            out = y[:self.length]
        return out / np.sqrt(np.mean(out ** 2)) * 10 ** (level / 20)


# ---------- the tune ----------
# One string per bar: note and length in beats.
A1 = ['D4 1 G4 1 A4 1', 'B4 2 A4 1', 'G4 1.5 A4 .5 E4 1', 'D4 3',
      'D4 1 G4 1 A4 1', 'B4 1 D5 2', 'C5 1.5 B4 .5 G4 1', 'A4 3']
A2 = ['D4 1 G4 1 A4 1', 'B4 2 A4 1', 'G4 1.5 A4 .5 E4 1', 'F#4 3',
      'E4 1 G4 1 B4 1', 'C5 1.5 B4 .5 G4 1', 'A4 1.5 B4 .5 F#4 1', 'G4 3']
B = ['E5 2 D5 1', 'D5 1 B4 2', 'C5 1.5 B4 .5 A4 1', 'B4 1 G4 1 E4 1',
     'E5 2 D5 1', 'D5 1 G5 2', 'E5 1 C5 1 A4 1', 'B4 1 A4 2']
A3 = ['D4 1 G4 1 A4 1', 'B4 2 A4 1', 'G4 1.5 A4 .5 E4 1', 'F#4 1 A4 2',
      'B4 1 D5 2', 'B4 1.5 A4 .5 G4 1', 'A4 2 F#4 1', 'G4 3']
CHORD = {'G': 'G B D', 'Em': 'E G B', 'Em7': 'E G B D', 'C': 'C E G', 'Cmaj7': 'C E G B', 'D': 'D F# A',
         'Bm': 'B D F#', 'Am7': 'A C E G', 'Am': 'A C E', 'G/B': 'B D G', 'Dsus': 'D G A', 'D/F#': 'F# A D'}
DAY = ('G Em7 Cmaj7 D G Bm C D  G Em7 Cmaj7 D Em C D G '
       'C G/B Am7 Em C G/B Am7 D  G Em7 Cmaj7 D Bm Em D G').split()
# At night each bar of the tune lasts two, and it leans on E minor.
NIGHT = [c for c in 'Em7 Em C Em7 Em7 G C Am  C G/B Am Em C G Am Bm'.split() for _ in range(2)]


def notes(bars, start, stretch=1, shift=0):
    for i, bar in enumerate(bars):
        at = (start + i * stretch) * 3
        p = bar.split()
        for name, beats in zip(p[::2], p[1::2]):
            beats = float(beats) * stretch
            if name != 'r':
                yield midi(name) + shift, at, beats
            at += beats


def sing(t, inst, tune, vel, pan=0., overlap=.06, attack=.06, release=.3):
    line = list(tune)
    for i, (n, at, d) in enumerate(line):
        beat = at % 3
        v = vel * (1.06 if beat == 0 else .92) * (1 + (n - 67) * .012)
        # leave a small breath after the long notes that close a phrase
        t.play(inst, n, at, d * .93 if d >= 3 else d + overlap, v, pan, attack, release, loose=.014)


def pcs(ch):
    return [NAMES.index(x) for x in CHORD[ch].split()]


def near(pc, target):
    return min((pc + 12 * o for o in range(11)), key=lambda n: abs(n - target))


def pads(t, chords, centres, vel, attack=.5, release=.9, start=0):
    """Held chords. centres is [(instrument, pitch, pan)]; each voice moves as little as it can."""
    held = [c[1] for c in centres]
    voices = [[] for _ in centres]
    for i, ch in enumerate(chords):
        used = set()
        for v, (_, home, _) in enumerate(centres):
            options = [p for p in pcs(ch) if p not in used] or pcs(ch)
            n = min((near(p, held[v]) for p in options), key=lambda n: abs(n - held[v]) + .45 * abs(n - home))
            used.add(n % 12)
            held[v] = n
            if voices[v] and voices[v][-1][0] == n and voices[v][-1][2] < 2:
                voices[v][-1][2] += 1
            else:
                voices[v].append([n, start + i, 1])
    for (inst, _, pan), line in zip(centres, voices):
        for n, bar, length in line:
            t.play(inst, n, bar * 3 - .15, length * 3 + .1, vel, pan, attack, release, loose=.02)


# ---------- layers ----------
def day_harp():
    t = Track(1)
    for i, ch in enumerate(DAY):
        p = pcs(ch)
        low = near(p[0], 45)
        fifth = near(p[2 if ch != 'G/B' else 1], low + 8)
        if i % 2 == 0:
            t.play('harp', low, i * 3, 5, .62, -.1, release=1.2)
            t.play('harp', fifth, i * 3 + 1, 4, .42, 0, release=1.2)
            t.play('harp', near(p[1], 62), i * 3 + 2, 4, .40, .1, release=1.2)
        else:                                   # every other bar is nearly empty
            t.play('harp', low, i * 3, 5, .52, -.1, release=1.2)
            if i % 4 == 1:
                t.play('harp', near(p[1], 62), i * 3 + 1.5, 4, .32, .1, release=1.2)
    # The harp has the tune to itself for four bars, and hints at it elsewhere
    for n, at, d in notes(A2[:4], 8):
        t.play('harp', n, at, d + 2, .78, .05, release=1)
    for n, at, d in list(notes(A1[:1], 0)) + list(notes(A3[:1], 24)):
        t.play('harp', n, at, d + 2, .45, .05, release=1)
    return t.finish(.32, -25)


def day_clarinet():
    t = Track(2)
    sing(t, 'clar', notes(A1, 0), .9, .08)
    sing(t, 'clar', notes(A2[4:], 12), .85, .08)
    sing(t, 'clar', notes(B, 16), .95, .08)
    sing(t, 'clar', notes(A3, 24), .9, .08)
    return t.finish(.34, -25.5)


def day_strings():
    t = Track(3)
    pads(t, DAY, [('cello', 48, .25), ('viola', 57, .1), ('viola', 62, -.1), ('violin', 67, -.25)], .8)
    return t.finish(.42, -27)


def day_bloom():
    t = Track(4)
    sing(t, 'flute', notes(['r 3', 'r 3', 'r 3', 'F#5 1 A5 2', 'r 3', 'r 3', 'r 3', 'F#5 1 E5 1 D5 1'], 0), .6, -.15)
    sing(t, 'flute', notes(A2[:4], 8, shift=12), .7, -.15)
    sing(t, 'flute', notes(['G5 3', 'E5 3', 'D5 3', 'D5 3'], 12), .6, -.15)
    sing(t, 'flute', notes(['G5 3', 'G5 2 D5 1', 'E5 3', 'G5 3', 'G5 3', 'B5 3', 'A5 2 G5 1', 'F#5 3'], 16), .7, -.15)
    sing(t, 'flute', notes(['D5 3', 'G5 3', 'E5 3', 'D5 1 F#5 2', 'F#5 3', 'G5 2 E5 1', 'D5 3', 'D5 3'], 24), .6, -.15)
    for i, ch in enumerate(DAY):                # small glints, like lanterns catching
        if i % 4 in (1, 3):
            p = pcs(ch)
            t.play('glock', near(p[1], 88), i * 3 + 1, 3, .20, .3)
            t.play('glock', near(p[2], 91), i * 3 + 1.5, 3, .15, .3)
    return t.finish(.45, -28)


def night_harp():
    t = Track(5)
    for i, ch in enumerate(NIGHT):
        p = pcs(ch)
        low = near(p[0], 42)
        t.play('harp', low, i * 3, 5, .7, -.1, release=1.2)
        if i % 2 == 0:
            t.play('harp', near(p[2], low + 8), i * 3 + 1, 4, .42, 0, release=1.2)
            t.play('harp', low + 12, i * 3 + 1.5, 4, .38, .05, release=1.2)
        else:
            t.play('harp', near(p[1], 57), i * 3 + 2, 4, .34, .1, release=1.2)
    return t.finish(.38, -26)


def night_tune():
    t = Track(6)
    sing(t, 'cello', notes(A1, 0, 2, -12), .9, .12, .12, .16, .5)
    sing(t, 'cello', notes(B, 16, 2, -12), .9, .12, .12, .16, .5)
    return t.finish(.42, -26)


def night_warm():
    t = Track(7)
    pads(t, NIGHT, [('viola', 55, .15), ('viola', 62, -.15), ('clar', 59, 0)], .7, .7, 1.1)
    return t.finish(.45, -29)


def night_pulse():
    t = Track(8)
    for i, ch in enumerate(NIGHT):
        low = near(pcs(ch)[0], 40)
        t.play('pizz', low, i * 3, 1.5, .9, .1)
        t.play('pizz', low, i * 3 + 1.5, 1, .45, .1)
        t.play('pizz', near(pcs(ch)[2], low + 7), i * 3 + 2, 1, .55, .1)
        t.play('drum', 60, i * 3, 3, .42)
    return t.finish(.28, -27)


def dread():
    t = Track(9)
    for b in range(0, BARS, 2):
        t.play('bass', 'E1', b * 3, 6.4, 1.0, 0, .9, 1.4)
        t.play('bass', 'B1', b * 3, 6.4, .5, .1, .9, 1.4)
        # a cold half-step rub that comes and goes
        t.play('vtrem', 'E3' if b % 4 == 0 else 'F3', b * 3, 6.2, .42, -.2, 1.4, 1.6)
        t.play('vtrem', 'B3' if b % 8 < 4 else 'C4', b * 3 + 1, 5.2, .30, .2, 1.6, 1.6)
    for b in range(BARS):                       # heartbeat
        t.play('drum', 60, b * 3, 3, 1.0)
        t.play('drum', 60, b * 3 + .5, 2.5, .6)
        if b % 4 == 3:
            t.play('drum', 60, b * 3 + 2, 2, .7)
            t.play('drum', 60, b * 3 + 2.5, 2, .85)
    for b in (4, 12, 20, 28):
        t.play('roll', 60, b * 3, 11, .5, 0, 3.0, 3.0)
    return t.finish(.35, -24)


def victory():
    """The whole tune, once, with everyone playing."""
    bars = 24
    t = Track(10, round((bars * 3 + 7) * BEAT * SR), wrap=False)
    chords = DAY[:8] + DAY[16:]
    lead = .25
    def tune(shift=0, a=0):
        for part, at in ((A1, 0), (B, 8), (A3, 16)):
            if at >= a:
                for n, b, d in notes(part, at, shift=shift):
                    yield n, b + lead, d
    sing(t, 'clar', tune(), .75, .1)
    sing(t, 'violin', tune(0, 8), .75, -.2, .1, .12, .4)
    sing(t, 'flute', tune(12, 16), .6, -.1)
    pads(t, chords[:-1], [('cello', 48, .25), ('viola', 57, .1), ('viola', 62, -.1)], .62)
    for i, ch in enumerate(chords[:-1]):
        p = pcs(ch)
        low = near(p[0], 43)
        run = [low, near(p[2], low + 7), low + 12, near(p[1], low + 16), near(p[2], low + 19), near(p[1], low + 16)]
        for k, n in enumerate(run):
            t.play('harp', n, i * 3 + k * .5 + lead, 3, .62 if k == 0 else .36, -.1 + k * .04, release=1)
        t.play('bass', near(p[0], 31), i * 3 + lead, 2.8, .32, 0, .15, .5)
        if i >= 8 and i % 2 == 0:
            t.play('glock', near(p[2], 91), i * 3 + lead, 3, .2, .3)
        if i >= 16:
            t.play('drum', 60, i * 3 + lead, 3, .35)
    end = 23 * 3 + lead
    for k, n in enumerate('G2 D3 G3 B3 D4 G4 B4 D5 G5'.split()):
        t.play('harp', n, end + k * .12, 6, .55, 0, release=2)
    for inst, n, pan in (('bass', 'G1', 0), ('cello', 'G2', .2), ('cello', 'D3', .2), ('viola', 'B3', .1), ('violin', 'D4', -.2)):
        t.play(inst, n, end, 5, .5, pan, .2, 2.2)
    for k, n in enumerate('D6 G6 B6'.split()):
        t.play('glock', n, end + 1.5 + k * .33, 4, .2, .3)
    return t.finish(.4, -22)


LAYERS = [day_harp, day_clarinet, day_strings, day_bloom, night_harp, night_tune, night_warm, night_pulse, dread, victory]


def render(name):
    x = globals()[name]()
    looped = name != 'victory'
    peak = abs(x).max()
    if peak > .9:
        x = x * .9 / peak
    y = np.concatenate([x[-PAD:], x, x[:PAD]]) if looped else x
    out = sys.argv[2]
    small = resample_poly(y, 320, 441, axis=0)      # 32 kHz; nothing here reaches higher
    sf.write(f'{out}/{name}.mp3', small, 32000, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=.75)
    return name, len(x) / SR, peak, os.path.getsize(f'{out}/{name}.mp3') // 1024


if __name__ == '__main__':
    os.makedirs(sys.argv[2], exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        for name, secs, peak, kb in pool.map(render, sys.argv[3:] or [f.__name__ for f in LAYERS]):
            print(f'{name:13} {secs:6.2f}s  peak {peak:.2f}  {kb} KB')
