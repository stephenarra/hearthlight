"""Gale Warden: a wind spirit shaped like a great pale owl, all swept wings, long streamers and a blown scarf."""

from __future__ import annotations

import math
import sys
from pathlib import Path

UNITS = Path(__file__).resolve().parent
for path in (UNITS, UNITS.parent):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from mathutils import Matrix, Vector

from _lib.clay import ball, bead, build_unit, clay, limb, mix, node, rgb, step
from crow import along, fan, feather_paint, flap_keys, swoop_keys, wings


DUSK, REED, CREAM, BAR = rgb("#8D8A84"), rgb("#CFC8B8"), rgb("#F4ECDA"), rgb("#94806E")
HORN, RIM, SEA = rgb("#8F7757"), rgb("#75655C"), rgb("#7F9DA0")
M = "RaiderPainted"


def ribbon(name, parent, path, span, color, thick=0.014, surface="garment", pieces=3):
    """A streaming strip. Path stations are (x, y, z, half width); it lies flat, facing up."""
    spots = [p[:3] for p in path]
    widths = [(p[3], 0, 0) for p in path]
    us = [span[0] + (span[1] - span[0]) * i / (pieces * 3) for i in range(pieces * 3 + 1)]
    left = [along(spots, u) - Vector((along(widths, u).x, 0, 0)) for u in us]
    right = [along(spots, u) + Vector((along(widths, u).x, 0, 0)) for u in us]
    return fan(name, parent, left, right, pieces, color, notch=(0, 0), rows=(0, 0.33, 0.67, 1), thick=(thick, thick * 0.8), ragged=0, surface=surface)


def build():
    h = 1.15
    root = node("ANIM_gale_boss_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, h), root)
    head = node("ANIM_head", (0, -0.24, h + 0.1), body)
    tail = node("ANIM_tail", (0, 0.25, h), body)
    plume = node("ANIM_plume", (0, 0.58, h - 0.01), tail)
    scarf = node("ANIM_scarf", (0, -0.12, h + 0.2), body)
    flow = node("ANIM_flow", (0, 0.2, h + 0.27), scarf)
    feet = node("ANIM_feet", (0, 0.1, h - 0.1), body)
    nodes = dict(root=root, body=body, head=head, tail=tail, plume=plume, scarf=scarf, flow=flow, feet=feet)

    def coat(p, n):
        fleck = math.sin((p.y + 0.05 * abs(math.sin(p.x * 34))) * 62)
        return mix(mix(REED, BAR, 0.55 * step(0.45, 0.95, fleck) * step(-0.2, 0.3, n.z)), CREAM, step(0.1, -0.5, n.z))

    clay("Torso", body, [limb((0, 0.33, h, 0.065), (0, 0.16, h, 0.125), (0, -0.04, h + 0.01, 0.17), (0, -0.2, h + 0.06, 0.145))], coat, M, tris=700, voxel=0.016)

    # Long crescent wings, swept back as if leaning into weather.
    roots = [(0.07, -0.14, h + 0.08), (0.27, -0.27, h + 0.12), (0.5, -0.2, h + 0.16), (0.71, 0.03, h + 0.2)]
    tips = [(0.09, 0.2, h + 0.05), (0.31, 0.17, h + 0.08), (0.6, 0.25, h + 0.14), (0.8, 0.42, h + 0.24)]

    def barred(u, v, f):
        c = feather_paint(DUSK, REED, CREAM)(u, v, f)
        band = step(0.35, 0.5, v) * step(0.65, 0.5, v) + step(0.7, 0.8, v) * step(0.95, 0.85, v)
        return mix(mix(c, BAR, 0.7 * band), DUSK, 0.35 * step(0.75, 1.0, u))

    wings(nodes, body, roots, tips, (0.1, 0, h + 0.08), (0.44, 0, h + 0.15), barred,
          [(0.48, feather_paint(DUSK, REED, CREAM, tip=0.8))], arm=5, hand=5, split=0.55, fingers=0.3, thick=(0.026, 0.008))

    fan("Tail", tail, [(-0.05, 0.25, h), (0, 0.25, h + 0.015), (0.05, 0.25, h)], [(-0.21, 0.58, h - 0.02), (0, 0.66, h), (0.21, 0.58, h - 0.02)], 5, barred,
        notch=(0.2, 0.2), rows=(0, 0.3, 0.5, 0.75, 1), thick=(0.02, 0.008))

    def streamer(u, v, _f):
        # One long plume each: a drawn quill, soft bars, a pale vane.
        c = mix(REED, CREAM, step(0.5, 0.2, abs(v - 0.5)))
        c = mix(c, BAR, 0.7 * step(0.1, 0.7, math.sin(u * 34)))
        return mix(c, DUSK, 0.45 * step(0.8, 1.0, u))

    for s in (1, -1):
        ribbon("Streamer", plume, [(s * 0.05, 0.5, h - 0.005, 0.03), (s * 0.12, 0.7, h + 0.015, 0.045), (s * 0.13, 0.88, h - 0.03, 0.034), (s * 0.2, 1.03, h, 0.066), (s * 0.29, 1.15, h + 0.03, 0.008)],
               (0, 1), streamer, thick=0.009, surface="fur", pieces=5)

    # The face: a wide dish of pale feathers with a drawn rim, tipped up toward the light.
    c0, lean = Vector((0, -0.375, h + 0.225)), Matrix.Rotation(math.radians(30), 3, "X")

    def on_face(x, z, out=0.0):
        """A spot on the dish: across, up, and proud of it."""
        return c0 + lean.inverted() @ Vector((x, -0.062 - out, z))

    def face(p, _n):
        d = lean @ (p - c0)
        front = step(0.045, 0.0, d.y)
        # Two round cheeks meeting at the beak make the heart.
        out = math.hypot(abs(d.x) - 0.045, d.z)
        crown = mix(REED, BAR, 0.6 * step(0.3, 0.9, math.sin(p.y * 60 + abs(p.x) * 40)))
        c = mix(crown, CREAM, front * step(0.125, 0.112, out))
        c = mix(c, RIM, 0.95 * front * step(0.027, 0.01, abs(out - 0.122)))
        socket = step(0.066, 0.034, math.hypot(abs(d.x) - 0.07, d.z - 0.02))
        return mix(c, BAR, 0.65 * socket * front)

    clay("Head", head, [
        ball((0, -0.3, h + 0.2), (0.165, 0.145, 0.15)), ball(c0, (0.168, 0.062, 0.138), (math.radians(-30), 0, 0)),
        limb((0, -0.2, h + 0.1, 0.13), (0, -0.27, h + 0.17, 0.13)),
        # Feathers at the back of the crown, blown flat.
        *[limb((x, -0.22, h + 0.3, 0.045), (x * 1.5, -0.1, h + 0.31, 0.034), (x * 2, 0.0, h + 0.3 + z, 0.008)) for x, z in ((0, 0.03), (0.075, 0), (-0.075, 0))],
    ], face, M, tris=1900, voxel=0.0105, soften=6)
    for s in (1, -1):
        bead("Eye", head, on_face(s * 0.07, 0.022), (0.037, 0.016, 0.0205), "RaiderEye", (math.radians(-30), s * -0.38, s * 0.2))
        bead("Pupil", head, on_face(s * 0.067, 0.022, 0.015), (0.012, 0.008, 0.0165), "Bead", (math.radians(-30), 0, 0))
    clay("Beak", head, [limb((*on_face(0, -0.01, -0.01), 0.024), (*on_face(0, -0.04, 0.02), 0.021), (*on_face(0, -0.08, 0.012), 0.007))], HORN, M, tris=140, voxel=0.007, soften=4, surface="plain")

    # Scarf: a soft roll at the throat and two long tails flying behind.
    clay("Wrap", scarf, [limb(*[(math.cos(a) * 0.15, math.sin(a) * 0.13 - 0.19, h + 0.105 + 0.075 * math.sin(a), 0.048) for a in [i * math.tau / 12 for i in range(13)]])],
         lambda p, n: mix(SEA, CREAM, 0.22 * step(0.3, 1, n.z) + 0.08 * math.sin(p.x * 60 + p.y * 40)), M, tris=460, soften=6, surface="garment")

    def cloth(u, v, f):
        return mix(mix(SEA, CREAM, 0.2 + 0.16 * math.sin(u * 15)), DUSK, 0.2 * step(0.3, 0.5, abs(v - 0.5)))

    long = [(0.03, -0.07, h + 0.2, 0.04), (0.06, 0.1, h + 0.29, 0.055), (0.02, 0.28, h + 0.26, 0.06), (0.09, 0.47, h + 0.31, 0.065), (0.05, 0.66, h + 0.25, 0.07), (0.13, 0.82, h + 0.31, 0.06)]
    short = [(-0.03, -0.07, h + 0.2, 0.035), (-0.08, 0.1, h + 0.25, 0.045), (-0.13, 0.27, h + 0.29, 0.05), (-0.11, 0.42, h + 0.23, 0.052), (-0.18, 0.56, h + 0.28, 0.045)]
    for path in (long, short):
        ribbon("Tail", scarf, path, (0, 0.45), cloth)
        ribbon("Flow", flow, path, (0.42, 1), cloth)

    for s in (1, -1):
        clay("Foot", feet, [limb((s * 0.06, 0.08, h - 0.1, 0.045), (s * 0.06, 0.17, h - 0.16, 0.034), (s * 0.065, 0.25, h - 0.17, 0.026)),
                            *[limb((s * 0.065, 0.24, h - 0.17, 0.018), (s * 0.065 + x, 0.3, h - 0.2, 0.012)) for x in (-0.03, 0, 0.03)]],
             lambda p, _n: mix(CREAM, HORN, step(0.2, 0.26, p.y)), M, tris=170, voxel=0.01, soften=4)

    def blown(clip, end, beats):
        """Scarf and streamers ripple a beat behind the body."""
        keys = flap_keys(end, beats[0], *beats[1:])
        n = beats[0] * 4
        for name, amp, late in (("scarf", 7, 0.9), ("flow", 9, 1.9), ("plume", 9, 1.4)):
            keys[name] = [(1 + (end - 1) * i / n, (0, 0, 0), (amp * math.sin(i * math.tau / 4 - late), 0, amp * 0.7 * math.cos(i * math.tau / 4 - late))) for i in range(n + 1)]
        return end, keys

    strike = swoop_keys(24, back=0.1, drop=0.18, reach=0.2)
    strike["scarf"] = [(1, (0, 0, 0), (0, 0, 0)), (7, (0, 0, 0), (10, 0, 0)), (11, (0, 0, 0), (6, 0, 0)), (24, (0, 0, 0), (0, 0, 0))]
    strike["flow"] = [(1, (0, 0, 0), (0, 0, 0)), (7, (0, 0, 0), (-18, 0, 12)), (13, (0, 0, 0), (20, 0, -8)), (24, (0, 0, 0), (0, 0, 0))]
    strike["plume"] = [(1, (0, 0, 0), (0, 0, 0)), (7, (0, 0, 0), (-14, 0, 0)), (13, (0, 0, 0), (18, 0, 0)), (24, (0, 0, 0), (0, 0, 0))]
    clips = {
        "idle": blown("idle", 65, (2, 14, 12, 12, 0.03, -4, 3)),
        "walk": blown("walk", 21, (1, 24, 18, 18, 0.04, 3, 5)),
        "attack": (24, strike),
    }
    return nodes, clips


if __name__ == "__main__":
    build_unit("gale_boss", build, asset_class="boss")
