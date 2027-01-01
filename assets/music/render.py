"""Renders the music: an original folk tune as matching layers, built from recorded instruments.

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
BEAT = 60 / 80            # 80 beats a minute, four to the bar
BAR = 4 * BEAT
BARS = 32
LOOP = round(BARS * BAR * SR)
PAD = SR // 2             # each file repeats half a second of the loop at both ends, so any cut inside is clean
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']


def midi(name):
    m = re.fullmatch(r'([A-G]#?)(-?\d)', name)
    return NAMES.index(m[1]) + 12 * (int(m[2]) + 1)


# ---------- instruments ----------
SUSTAINED = {'whistle', 'flute', 'fiddle', 'violin', 'viola', 'cello', 'bass', 'vtrem', 'ctrem', 'horn', 'bassoon', 'organ'}
UNPITCHED = {'drum', 'hand', 'tap', 'war', 'swell', 'gong', 'click', 'knock', 'snap', 'shake'}
TRUE_NAMES = {'harp', 'fiddle', 'lute'}   # the other recordings are named an octave low
CUTOFF = dict(harp=7500, whistle=5200, flute=5500, fiddle=4200, lute=4200, organ=2400, violin=6000, viola=5000, cello=4500, bass=1400,
              pizz=4000, spic=3000, vtrem=3500, ctrem=2600, horn=1600, bassoon=2200, glock=9000,
              drum=1500, hand=2600, tap=3500, war=1800, roll=900, swell=6000, gong=1800,
              click=5000, knock=4000, snap=4500, shake=7000)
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
        note = 42 if inst == 'roll' else 60
        if inst == 'organ':               # numbered by key: 122 is the C two below middle C
            note = int(re.search(r'_(\d+)_', os.path.basename(path))[1]) - 86
        elif n and inst not in UNPITCHED:
            note = midi(n[1].replace('s', '#') + n[2]) + (0 if inst in TRUE_NAMES else 12)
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
    step = 2 * 2 ** ((note - true) / 12) if inst not in UNPITCHED else 2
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

    def play(self, inst, note, beat, beats, vel=1., pan=0., attack=None, release=None, loose=.010, skip=0.):
        if isinstance(note, str):
            note = midi(note)
        sus = inst in SUSTAINED
        attack = attack if attack is not None else (.06 if sus else .001)
        release = release if release is not None else (.35 if sus else .5)
        self.take += 1
        x = sound(inst, note, beats * BEAT + release + skip, self.take)[int(skip * SR):]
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
        """Add the echo of a stone hall, close the loop, and set the average loudness (dB)."""
        rng = np.random.default_rng(7)
        t = np.arange(int(3.2 * SR)) / SR
        ir = rng.normal(0, 1, (len(t), 2)) * np.exp(-t / .62)[:, None]
        ir = sosfilt(butter(1, [200, 2400], 'bandpass', fs=SR, output='sos'), ir, axis=0)
        ir = np.concatenate([np.zeros((int(.030 * SR), 2)), ir])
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
# One string per bar: note and length in beats. "~" is a folk player's quick flick from the note above.
# The scale is an old one: D major with the seventh lowered (C, never C#), so phrases settle instead of announcing themselves.
A1 = ['F#5~ 1.5 E5 .5 D5 1 A4 1', 'B4 1 D5 1 A4 2', 'A4 1 D5 1 F#5 1.5 E5 .5', 'E5 3 r 1',
      'F#5 1.5 E5 .5 D5 1 A4 1', 'B4 1 D5 1 G5 1.5 F#5 .5', 'E5 1 D5 .5 C5 .5 A4 1 C5 1', 'D5 3 r 1']
A2 = ['F#5 1.5 E5 .5 D5 1 A4 1', 'B4 1 D5 1 A4 2', 'B4 1 D5 1 F#5 1 A5 1', 'G5~ 1.5 F#5 .5 E5 2',
      'A5 1.5 F#5 .5 D5 1 A4 1', 'B4 1 D5 1 G5 1.5 F#5 .5', 'E5 1.5 D5 .5 C5 1 A4 1', 'D5 3 r 1']
B = ['B5~ 1.5 A5 .5 G5 1 D5 1', 'A5 1.5 G5 .5 F#5 2', 'G5 1 F#5 .5 E5 .5 B4 1 E5 1', 'A4 1 C5 1 E5 2',
     'F#5 1 B5 1.5 A5 .5 F#5 1', 'G5 1 F#5 .5 E5 .5 D5 2', 'E5 1.5 F#5 .5 G5 1 E5 1', 'D5 3 r 1']
# A slow low line that fits under all of it
LOW = ['D3 4', 'G3 2 F#3 2', 'F#3 2 A3 2', 'C4 2 A3 2', 'F#3 4', 'G3 2 B3 2', 'A3 2 G3 2', 'F#3 3 r 1',
       'D3 4', 'G3 2 F#3 2', 'F#3 2 D3 2', 'G3 2 A3 2', 'F#3 4', 'G3 2 B3 2', 'A3 2 G3 2', 'F#3 3 r 1',
       'G3 4', 'F#3 2 A3 2', 'B3 2 G3 2', 'A3 2 C4 2', 'B3 2 F#3 2', 'G3 4', 'G3 2 E3 2', 'F#3 3 r 1',
       'D3 4', 'G3 2 F#3 2', 'F#3 2 D3 2', 'G3 2 A3 2', 'F#3 4', 'G3 2 B3 2', 'A3 2 G3 2', 'D3 3 r 1']
TUNE = A1 + A2 + B + A2
CHORD = {'D': 'D F# A', 'G': 'G B D', 'C': 'C E G', 'Bm': 'B D F#', 'Em': 'E G B', 'Am': 'A C E',
         'Dm': 'D F A', 'Gm': 'G A# D', 'Bb': 'A# D F'}


def halves(text):
    """Chords by half bar. "G-D" splits a bar between two."""
    out = []
    for bar in text.split():
        c = bar.split('-')
        out += [c[0], c[-1]]
    return out


CHORDS_A1, CHORDS_A2 = 'D G-D D Am D G Am D', 'D G-D Bm-D Em-Am D G Am D'
DAY = halves(f'{CHORDS_A1} {CHORDS_A2} G D Em Am Bm G Em D {CHORDS_A2}')
# At night the same tune is half as fast, two octaves down and in the minor: the sunny notes sink.
NIGHT = halves('Dm Gm-Dm Dm Am Dm Gm Am Dm  Gm Dm Gm-C Am Bb Gm C Dm')   # one per bar
SINK = {'F#': -1, 'B': -1}


def notes(bars, start, stretch=1, shift=0, sink=False):
    for i, bar in enumerate(bars):
        at = (start + i * stretch) * 4
        p = bar.split()
        for name, beats in zip(p[::2], p[1::2]):
            beats = float(beats) * stretch
            if name != 'r':
                flick = name.endswith('~')
                name = name.rstrip('~')
                yield midi(name) + shift + (SINK.get(name[:-1], 0) if sink else 0), at, beats, flick
            at += beats


def sing(t, inst, tune, vel, pan=0., overlap=.06, attack=.06, release=.3, flicks=True):
    for n, at, d, flick in tune:
        v = vel * (1.06 if at % 4 == 0 else .92) * (1 + (n - 72) * .006)
        if flick and flicks:
            t.play(inst, n + 2, at, .07, v * .45, pan, .010, .05, loose=.004)
            at, d = at + .09, d - .09
        # leave a small breath after the long notes that close a phrase
        t.play(inst, n, at, d * .93 if d >= 3 else d + overlap, v, pan, attack, release, loose=.016)


def pcs(ch):
    return [NAMES.index(x) for x in CHORD[ch].split()]


def near(pc, target):
    return min((pc + 12 * o for o in range(11)), key=lambda n: abs(n - target))


def pads(t, chords, centres, vel, attack=.5, release=.9, unit=2, longest=4):
    """Held chords, one per unit of beats. centres is [(instrument, pitch, pan)]; each voice moves as little as it can."""
    held = [c[1] for c in centres]
    voices = [[] for _ in centres]
    for i, ch in enumerate(chords):
        used = set()
        for v, (_, home, _) in enumerate(centres):
            options = [p for p in pcs(ch) if p not in used] or pcs(ch)
            n = min((near(p, held[v]) for p in options), key=lambda n: abs(n - held[v]) + .45 * abs(n - home))
            used.add(n % 12)
            held[v] = n
            if voices[v] and voices[v][-1][0] == n and voices[v][-1][2] < longest:
                voices[v][-1][2] += 1
            else:
                voices[v].append([n, i, 1])
    for (inst, _, pan), line in zip(centres, voices):
        for n, at, length in line:
            t.play(inst, n, at * unit - .15, length * unit + .1, vel, pan, attack, release, loose=.02)


# ---------- layers ----------
# The game decides who has the tune in each group of 8 bars, or whether it rests, so the same minute and a half
# keeps coming out differently. Every layer that carries the tune therefore has all of it.
def pluck(t, n, at, long, vel, pan=-.05):
    """A lute: harp strings with a little of a plucked gut string on top."""
    t.play('harp', n, at, long, vel, pan, release=.8, loose=.012)
    if n >= 55:
        t.play('lute', n, at, min(long, .8), vel * .22, pan, release=.3, loose=.006)


# Ways of picking a half bar: beat, which note of the chord (0 root, 1 third, 2 fifth, 3 root above, 4 third above), how loud
PICKS = [[(0, 0, .60), (1, 2, .30), (1.5, 3, .26)],
         [(0, 0, .56), (.5, 2, .24), (1, 3, .32), (1.5, 1, .22)],
         [(0, 0, .60), (1, 4, .30)],
         [(0, 0, .54), (.5, 3, .24), (1, 2, .28), (1.5, 4, .26)]]


def lute(t, chords, vel=1., lead=0.):
    for i, ch in enumerate(chords):
        p, at = pcs(ch), i * 2 + lead
        low = near(p[0], 44)
        if i % 4 == 2 and chords[i - 1] == ch:
            low = near(p[2], 45)
        reach = [low, near(p[1], 57), near(p[2], 57), near(p[0], 62), near(p[1], 65)]
        # each phrase has its own way of picking, and its last bar is left nearly bare
        pick = PICKS[2] if i % 16 >= 14 else PICKS[(i // 16 + i % 2 * (1 + i // 16)) % 4]
        for beat, which, v in pick:
            pluck(t, reach[which], at + beat, 3 if which == 0 else 2, v * vel * (.9 if i % 2 else 1))


def day_lute():
    t = Track(1)
    lute(t, DAY)
    return t.finish(.34, -25)


def day_recorder():
    t = Track(2)
    sing(t, 'whistle', notes(TUNE, 0), .9, .10, attack=.045, release=.20)
    return t.finish(.48, -27)


def day_fiddle():
    """The tune an octave lower, where a fiddle is warm, leaning on its open strings at the ends of lines."""
    t = Track(3)
    sing(t, 'fiddle', notes(TUNE, 0, shift=-12), .9, -.2, attack=.08, release=.25)
    for bar in range(3, 32, 4):
        t.play('fiddle', 'A3', bar * 4, 3.2, .30, -.2, .4, .7)
    return t.finish(.44, -26.5)


def day_low():
    """Bassoon and cello, half asleep: an old badger humming along."""
    t = Track(4)
    sing(t, 'bassoon', notes(LOW, 0), .55, .2, attack=.10, release=.35)
    sing(t, 'cello', notes(LOW, 0), .7, .15, attack=.18, release=.5)
    return t.finish(.44, -29)


def skin(t, bars, vel=1., start=0, lead=0.):
    """A tabor played with the fingers. It sits out the last bar of each phrase."""
    for b in range(bars):
        if b % 8 == 7:
            continue
        at = (start + b) * 4 + lead
        for beat, v, inst in ((0, .9, 'hand'), (1.5, .26, 'tap'), (2, .50, 'hand'), (3, .26, 'tap'), (3.5, .30, 'tap')):
            if beat != 1.5 or b % 2:
                t.play(inst, 60, at + beat, 1, v * vel, .12)


def day_hall():
    """The abbey filling up: a quiet organ, strings and the tabor."""
    t = Track(5)
    pads(t, DAY, [('organ', 50, 0), ('organ', 57, .1), ('organ', 62, -.1)], .55, .35, .6)
    pads(t, DAY, [('cello', 50, .25), ('viola', 57, .1), ('viola', 62, -.1), ('violin', 66, -.25)], .55, .5, .8)
    skin(t, BARS, 1.15)
    return t.finish(.44, -28)


def night_drone():
    """Cold stone: a low D that never leaves, an organ fifth, and now and then a note rubbing against it."""
    t = Track(6)
    for b in range(0, BARS, 2):
        t.play('bass', 'D2', b * 4, 8.3, .9, 0, .9, 1.4)
        t.play('organ', 'D2', b * 4, 8.3, .5, 0, 1.2, 1.4)
        t.play('organ', 'A2', b * 4, 8.3, .36, .1, 1.2, 1.4)
        if b % 8 == 6:
            t.play('ctrem', 'A#2' if b % 16 == 6 else 'D#3', b * 4 - 1, 6.5, .34, -.15, 2.4, 2.2)
            t.play('vtrem', 'F4' if b % 16 == 6 else 'D4', b * 4, 5.5, .20, .25, 2.4, 2.2)
    return t.finish(.50, -26)


def night_pulse():
    """Something walking, slowly. It stops to listen at the end of each phrase."""
    t = Track(7)
    for b in range(BARS):
        if b % 8 == 7:
            continue
        t.play('drum', 60, b * 4, 3, 1.0)
        if b % 2 == 0:
            t.play('drum', 60, b * 4 + .5, 2.5, .42)
        t.play('pizz', 'D2' if NIGHT[b] not in ('Am', 'C') else near(pcs(NIGHT[b])[0], 35), b * 4, 2, .7, .1)
        if b % 4 == 1:
            t.play('pizz', near(pcs(NIGHT[b])[2], 45), b * 4 + 2, 2, .38, .1)
            t.play('pizz', near(pcs(NIGHT[b])[1], 45), b * 4 + 3, 1.5, .42, .1)
    return t.finish(.40, -27.5)


NIGHT_TUNE = A1 + B


def night_tune():
    """The day's tune gone dark: half as fast, minor, and down where the cellos growl."""
    t = Track(8)
    line = list(notes(NIGHT_TUNE, 0, 2, -24, True))
    sing(t, 'cello', line, .9, .12, .12, .18, .5, flicks=False)
    sing(t, 'bassoon', line, .36, -.1, .10, .14, .4, flicks=False)
    return t.finish(.50, -26.5)


def night_chant():
    """When the cellos rest: voices of the organ, moving together in bare fifths like monks at their office."""
    t = Track(9)
    line = ['D3 4', 'G3 2 F3 2', 'D3 2 F3 2', 'A2 4', 'D3 4', 'G3 4', 'A2 2 C3 2', 'D3 4',
            'G3 4', 'F3 2 D3 2', 'G3 2 C3 2', 'A2 4', 'A#2 4', 'G3 4', 'C3 4', 'D3 4']
    for n, at, d, _ in notes(line, 0, 2):
        for up, v in ((0, .7), (7, .5), (12, .32)):
            t.play('organ', n + up, at, d + .05, v, 0, .22, .5, loose=.02)
    return t.finish(.60, -29)


def night_recorder():
    """The recorder, far off in the dark: home is still there."""
    t = Track(10)
    for start, bars in ((5, ['r 2 D5 1 E5 1', 'F5 1.5 E5 .5 D5 2']), (13, ['r 2 A4 1 C5 1', 'D5 4']),
                        (21, ['r 2 E5 1 D5 1', 'A4 4']), (29, ['r 2 C5 1 A4 1', 'D5 4'])):
        sing(t, 'whistle', notes(bars, start), .8, -.25, attack=.10, release=.5)
    return t.finish(1.5, -31)


def dread():
    """Boss nights: low strings that won't stop, war drums, and horns over the hill."""
    t = Track(11)
    steps = (['D2', 'D2', 'F2', 'D2', 'D2', 'G2', 'F2', 'D2'], ['D2', 'D2', 'D#2', 'D2', 'D2', 'F2', 'D#2', 'D2'])
    for b in range(BARS):
        for k, n in enumerate(steps[b // 4 % 2]):
            if b % 8 == 7 and k >= 4:             # a held breath before it comes again
                break
            t.play('spic', n, b * 4 + k * .5, .8, .80 if k % 4 == 0 else .44, .1)
        for beat, v in ((0, 1.1), (1.5, .55), (2, .8), (3.5, .5)) if b % 2 else ((0, 1.1), (2, .75)):
            if b % 8 != 7 or beat < 2:
                t.play('war', 60, b * 4 + beat, 2, v, -.05)
    for b, line in ((2, 'D3 A3'), (6, 'F3 C4'), (10, 'G3 D4'), (14, 'E3 A3'), (18, 'D3 A3'), (22, 'F3 C4'), (26, 'D#3 A#3'), (30, 'D3 A3')):
        for n in line.split():
            t.play('horn', n, b * 4, 6.5, .60, .2, .9, 1.2)
            t.play('organ', midi(n) - 12, b * 4, 6.5, .40, 0, .9, 1.2)
    return t.finish(.40, -24)


def nightfall():
    """Once, as the dark comes in: a swell that lands when the last ink arrives, then dies away."""
    dusk = 1.6                # seconds; DUSK_SECONDS in src/game/constants.ts
    t = Track(12, round((dusk + 4.5) * SR), wrap=False)
    lands = dusk / BEAT
    t.play('swell', 60, 0, 6, .6, .1, .4, 2.5, 0, skip=3.75 - dusk)
    for n, v in (('D2', .8), ('A2', .5)):
        t.play('ctrem', n, 0, 3.5, v, -.1, dusk - .2, 2.4, 0)
        t.play('organ', n, 0, 3.5, v * .6, 0, dusk - .2, 2.4, 0)
    t.play('war', 60, lands, 2, 1.2, 0, loose=0)
    t.play('drum', 60, lands, 3, 1.5, 0, loose=0)
    return t.finish(.55, -25)


def victory():
    """A feast: everyone plays the tune, and the organ joins for the second verse."""
    bars, lead = 17, .25
    t = Track(13, round((bars * 4 + 7) * BEAT * SR), wrap=False)
    chords = halves(f'{CHORDS_A1} {CHORDS_A2}')
    def tune(part, start, shift=0):
        return [(n, at + lead, d, f) for n, at, d, f in notes(part, start, shift=shift)]
    sing(t, 'whistle', tune(A1 + A2, 0), .8, .08, attack=.04, release=.18)
    sing(t, 'fiddle', tune(A1 + A2, 0, -12), .6, -.2, attack=.07, release=.2)
    sing(t, 'violin', tune(A2, 8, -12), .5, -.1, attack=.1, release=.3)
    sing(t, 'bassoon', tune(LOW[:16], 0), .45, .2, attack=.09, release=.3)
    pads(t, chords, [('cello', 50, .25), ('viola', 57, .1), ('viola', 62, -.1)], .5, .3, .7)
    lute(t, chords, 1.25, lead)
    skin(t, 8, 1.1, 0, lead)
    skin(t, 8, 1.5, 8, lead)
    for i, ch in enumerate(chords[16:], 16):
        low = near(pcs(ch)[0], 38)
        for n, v in ((low, .55), (near(pcs(ch)[2], 57), .4), (near(pcs(ch)[1], 62), .4)):
            t.play('organ', n, i * 2 + lead, 1.95, v, 0, .10, .3)
    end = 16 * 4 + lead
    for k, n in enumerate('D2 A2 D3 F#3 A3 D4 F#4 A4 D5'.split()):
        t.play('harp', n, end + k * .13, 6, .55, 0, release=2)
    for inst, n, pan in (('bass', 'D2', 0), ('organ', 'D2', 0), ('organ', 'A3', 0), ('organ', 'D4', 0), ('organ', 'F#4', 0),
                         ('cello', 'D3', .2), ('viola', 'A3', .1), ('violin', 'F#4', -.2), ('whistle', 'D5', .08)):
        t.play(inst, n, end, 5, .42, pan, .2, 2.4)
    return t.finish(.46, -23)


LAYERS = [day_lute, day_recorder, day_fiddle, day_low, day_hall,
          night_drone, night_pulse, night_tune, night_chant, night_recorder, dread, nightfall, victory]
ONCE = {'nightfall', 'victory'}


def render(name):
    x = globals()[name]()
    looped = name not in ONCE
    peak = abs(x).max()
    if peak > .9:
        x = x * .9 / peak
    y = np.concatenate([x[-PAD:], x, x[:PAD]]) if looped else x
    out = sys.argv[2]
    small = resample_poly(y, 320, 441, axis=0)      # 32 kHz
    sf.write(f'{out}/{name}.mp3', small, 32000, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=.8)
    return name, len(x) / SR, peak, os.path.getsize(f'{out}/{name}.mp3') // 1024


if __name__ == '__main__':
    os.makedirs(sys.argv[2], exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        for name, secs, peak, kb in pool.map(render, sys.argv[3:] or [f.__name__ for f in LAYERS]):
            print(f'{name:13} {secs:6.2f}s  peak {peak:.2f}  {kb} KB')
