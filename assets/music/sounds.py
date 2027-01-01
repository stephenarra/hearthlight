"""Renders every sound effect from the music's own instruments, in its key and its room.

Usage: python sounds.py <samples dir>        (run get-samples.py first)
Writes public/music/sounds.mp3, one file holding every sound, and src/game/sounds.json, which says where each one is.

Wood is the player's hands. Lute, recorder and organ are light and home.
Wet brush, low drum and horn are ink, raiders and fighting. Notes are D, G, A and C, which fit both the day tune and the night one.
"""
import json, pathlib, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt
from render import BEAT, SR, Track

HERE = pathlib.Path(__file__).parent
GAP = .12          # silence between sounds, so a decoder that starts a little early or late is harmless
DUSK = 1.6         # DUSK_SECONDS in src/game/constants.ts
SOUNDS = {}


def sound(peak, seconds, wet=.22, variants=1):
    """Registers a sound: how loud it peaks, how long it lasts, how much room it has, and how many versions."""
    def add(f):
        def make(k):
            t = Track(40 + k, round(seconds * SR), wrap=False)
            f(t, k)
            x = t.finish(wet, -20).mean(1)
            fade = int(min(.25, seconds * .3) * SR)
            x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
            return x

        def versions():
            """All equally loud, so no version stands out from the others."""
            all_ = [make(k) for k in range(variants)]
            all_ = [x / np.sqrt(np.mean(x[:int(.35 * SR)] ** 2)) for x in all_]
            top = np.median([abs(x).max() for x in all_])
            return [np.clip(x / top, -1.4, 1.4) * peak for x in all_]
        SOUNDS[f.__name__] = versions
        return f
    return add


def put(t, inst, note, at, long, vel=1., take=None, **kw):
    """One note, in seconds. take picks a recording."""
    if take is not None:
        t.take = take - 1
    t.play(inst, note, at / BEAT, long / BEAT, vel, loose=0, **kw)


def brush(t, at, long, high, low, vel):
    """A wet brush drawn across rough paper: a swell of bristle noise whose tone slides from high to low."""
    n = int(long * SR)
    u = np.arange(n) / n
    noise = t.rng.normal(0, 1, n)
    out = np.zeros(n)
    steps = np.geomspace(high, low, 5)
    for i, f in enumerate(steps):
        band = sosfilt(butter(2, [f / 1.5, f * 1.5], 'bandpass', fs=SR, output='sos'), noise)
        out += band / band.std() * np.clip(1 - abs(u * 4 - i), 0, 1)
    grain = sosfilt(butter(1, 28, fs=SR, output='sos'), t.rng.normal(0, 1, n))
    out *= np.sin(np.pi * u ** .8) ** 1.5 * (1 + .25 * grain / grain.std())
    s = int(at * SR)
    t.buf[s:s + n] += (out * vel * .25)[:, None]


def crackle(t, at, long, pops, vel):
    """Embers."""
    for _ in range(pops):
        s, n = int((at + long * t.rng.random() ** 1.6) * SR), int(.012 * SR)
        pop = t.rng.normal(0, 1, n) * np.exp(-np.arange(n) / (.002 * SR))
        t.buf[s:s + n] += (pop * vel * t.rng.uniform(.3, 1))[:, None]


def dull(t, top):
    """Takes the brightness off everything so far."""
    t.buf[:] = sosfilt(butter(2, top, fs=SR, output='sos'), t.buf, axis=0)


def owl(t, at, vel=1.):
    for start, long in ((0, .42), (.95, .10), (1.12, .10), (1.30, .75)):
        put(t, 'flute', 'D4', at + start, long, vel, attack=.05, release=.14)


# ---------- wood: the player's hands ----------
# The more often a sound is heard, the quieter it is and the more versions it has.
@sound(.09, .12, .10, 3)
def press(t, k): put(t, 'click', 60, 0, .05, take=k, release=.04)

@sound(.13, .32, .18, 4)
def click(t, k): put(t, 'knock', 60, 0, .15, take=3 + k); dull(t, 2200)

@sound(.16, .40, .18, 2)
def invalid(t, k):
    put(t, 'knock', 60, 0, .08, take=k, release=.06)
    put(t, 'knock', 60, .12, .15, .8, take=3 + k)
    dull(t, 1400)

@sound(.27, .55, .24, 6)
def place_path(t, k):                 # earth patted flat
    put(t, 'hand', 60, 0, .2, 1, take=k)
    put(t, 'shake', 60, .05 + .01 * (k % 3), .1, .22, take=k)
    put(t, 'shake', 60, .14, .1, .14, take=k + 3)
    dull(t, 2600)

@sound(.32, 1.2, .32, 5)
def place_building(t, k):             # two knocks, and a low string settles it
    put(t, 'knock', 60, 0, .15, .8, take=3 + k)
    put(t, 'knock', 60, .13 + .01 * (k % 2), .2, .55, take=5 + k)
    put(t, 'harp', ('D3', 'G3', 'A3', 'C3', 'D3')[k], .13, .9, .7)
    put(t, 'harp', ('A3', 'D4', 'D4', 'G3', 'D4')[k], .20, .8, .35)

# ---------- lute, recorder and a small bell: light and home ----------
def lute(t, n, at, long, vel=1.):
    put(t, 'harp', n, at, long, vel)
    put(t, 'lute', n, at, min(long, .7), vel * .22, release=.3)

@sound(.15, .9, .34, 8)
def select(t, k): lute(t, ('D4', 'G4', 'A4', 'C4', 'D5', 'A4', 'G4', 'D4')[k], 0, .7); dull(t, 3200)

@sound(.28, 1.8, .42, 4)
def place_lantern(t, k):              # a wick catching: three rising notes
    for i, n in enumerate((('D4', 'A4', 'D5'), ('G4', 'A4', 'D5'), ('C4', 'G4', 'D5'), ('A3', 'D4', 'A4'))[k]): lute(t, n, .02 + i * .085, 1.3, .8 - i * .08)
    put(t, 'glock', 'D6', .21, .9, .09)

@sound(.13, 1.1, .42, 4)
def link(t, k): lute(t, ('D5', 'A4', 'G4', 'C5')[k], 0, .8, .8); put(t, 'glock', ('D6', 'A5', 'G5', 'D6')[k], .01, .7, .14)

@sound(.32, 4.0, .55)
def relic(t, k):                      # something old and warm opening its eyes
    for i, n in enumerate(('D3', 'A3', 'D4', 'G4', 'A4')): lute(t, n, i * .15, 2.2, .8)
    for n, v in (('D3', .5), ('A3', .4), ('D4', .3)): put(t, 'organ', n, .2, 2.0, v, attack=.8, release=1.3)

@sound(.28, 3.8, .55, 4)
def dawn(t, k):                       # wet strokes of colour, and a few notes of the tune over the organ
    for i in range(2): brush(t, .05 + i * .6, .8 + i * .3, 2200, 800, .22)
    for n, v in (('D3', .30), ('A3', .24), ('D4', .18)): put(t, 'organ', n, .1, 2.2, v, attack=.7, release=1.2)
    call = (((.5, 'A4', .3), (.85, 'D5', .3), (1.2, 'F#5', 1.3)), ((.5, 'D5', .3), (.85, 'B4', .3), (1.2, 'A4', 1.3)),
            ((.5, 'F#5', .5), (1.1, 'E5', .2), (1.35, 'D5', 1.2)), ((.5, 'G4', .3), (.85, 'B4', .3), (1.2, 'D5', 1.3)))[k]
    for at, n, d in call: put(t, 'whistle', n, at, d, .5, attack=.06, release=.35)
    for i, n in enumerate(('D4', 'A4')): lute(t, n, .1 + i * .15, 1.5, .55)

@sound(.34, 3.2, .50)
def win(t, k):
    for i, n in enumerate('D3 A3 D4 E4 F#4 A4 B4 D5 E5 F#5'.split()): lute(t, n, i * .075, 1.6, .5 + i * .03)
    for n, v in (('D3', .5), ('A3', .4), ('D4', .35), ('F#4', .3)): put(t, 'organ', n, .5, 1.5, v, attack=.4, release=1.2)

# ---------- wet brush, low drum and horn: ink and raiders ----------
# Fighting has no notes in it: these repeat all night, and any tune in them turns the fight into a toy.
@sound(.07, .26, .20, 6)
def shot(t, k): brush(t, 0, .2, 1100 - k * 60, 420, 1)       # something heavy leaves through the air

@sound(.20, .48, .24, 8)
def hit(t, k):                        # a blunt thud, and a little ink knocked loose
    put(t, 'hand', 60, 0, .25, 1, take=k)
    put(t, 'drum', 60, 0, .25, .35, take=k)
    dull(t, 1100 - 60 * (k % 4))
    brush(t, .02, .2, 800 - 60 * (k % 3), 260, .30)

@sound(.07, .34, .16, 3)
def sting_bee(t, k):                  # a low, angry drone
    put(t, 'ctrem', 'D#3', 0, .18, 1, take=k, attack=.02, release=.12)
    put(t, 'ctrem', 'D3', 0, .18, 1, take=k, attack=.02, release=.12)

@sound(.09, .5, .16, 3)
def sting_ember(t, k): brush(t, 0, .4, 3800, 1500, .6); crackle(t, 0, .25, 5, .35)

@sound(.27, 1.1, .32, 4)
def stopped(t, k):                    # the heavier thud, and the raider runs to a blot
    put(t, 'war', 60, 0, .5, .9, take=k)
    put(t, 'hand', 60, .01, .3, .8, take=k + 1)
    dull(t, 800)
    brush(t, .05, .75, 850, 170, .75)

@sound(.30, 1.3, .32, 2)
def snap(t, k):                       # a cord breaks and the ink runs in
    put(t, 'snap', 60, 0, .15, .9, take=0)
    put(t, 'harp', ('C4', 'D4')[k], .01, .5, .8)
    brush(t, .08, .8, 1000, 200, .6)

@sound(.60, 1.9, .34, 3)
def fire_hit(t, k):
    put(t, 'war', 60, 0, .8, 1.3, take=0)
    put(t, 'snap', 60, 0, .15, .8, take=1)
    put(t, 'cello', 'D2', 0, .35, .7, attack=.01, release=.5)
    put(t, 'cello', 'A2', 0, .35, .4, attack=.01, release=.5)
    crackle(t, .06, .9, 16, .5)

@sound(.55, 4.6, .55)
def boss(t, k):                       # horns over the hill
    for at in (0, .45): put(t, 'war', 60, at, .9, 1.2, take=at > 0)
    for n, v in (('D2', .9), ('A2', .7), ('D3', .5)): put(t, 'horn', n, .45, 1.7, v, attack=.12, release=1.2)
    put(t, 'horn', 'F3', 1.2, 1.0, .45, attack=.4, release=1.2)
    put(t, 'ctrem', 'D2', .3, 2.2, .6, attack=.6, release=1.2)

@sound(.13, DUSK + 1, .34, 4)
def nightfall(t, k):                  # two soft strokes of ink; it is heard every night, so it stays small
    brush(t, .05 * k, 1.1, 1500 - 120 * k, 480, .6)
    brush(t, DUSK - .95, 1.8, 850 - 50 * k, 160, 1)

@sound(.12, 2.8, 1.2, 2)
def far_owl(t, k): owl(t, .05 + .02 * k)

@sound(.42, 5.8, .60)
def lose(t, k):                       # the tune's first bar sinking, the ink closing in, the Fire hissing out
    for i, n in enumerate(('F3', 'E3', 'D3', 'A2')):
        put(t, 'cello', n, i * .5, .55 if i < 3 else 1.6, .8, attack=.08, release=.5 if i < 3 else 1.2)
        put(t, 'organ', n, i * .5, .5 if i < 3 else 1.6, .4, attack=.12, release=.5)
    put(t, 'war', 60, 1.5, .9, .9, take=1)
    brush(t, .3, 2.0, 900, 160, .7); brush(t, 1.4, 2.2, 600, 120, .9); brush(t, 2.8, 1.8, 4500, 2500, .22)


if __name__ == '__main__':
    parts, places, at = [np.zeros(int(GAP * SR))], {}, GAP
    for name, versions in SOUNDS.items():
        places[name] = []
        for x in versions():
            places[name].append([round(at, 4), round(len(x) / SR, 4)])
            parts += [x, np.zeros(int(GAP * SR))]
            at += len(x) / SR + int(GAP * SR) / SR
    small = resample_poly(np.concatenate(parts), 320, 441)
    out = HERE / '../../public/music/sounds.mp3'
    sf.write(out, small, 32000, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=.6)
    rows = ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in places.items())
    (HERE / '../../src/game/sounds.json').write_text('{\n' + rows + '\n}\n')
    print(f'{sum(map(len, places.values()))} sounds, {at:.1f}s, {out.stat().st_size // 1024} KB')
