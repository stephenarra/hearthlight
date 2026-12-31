"""Crow Matriarch: an old, broad queen in a feather ruff, a red shawl and a crown of twigs and berries."""

from __future__ import annotations

import math
import sys
from pathlib import Path

UNITS = Path(__file__).resolve().parent
for path in (UNITS, UNITS.parent):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from _lib.clay import ball, bead, build_unit, clay, limb, mix, node, rgb, rod, step
from crow import fan, feather_paint, flap_keys, swoop_keys, wings


INK, PLUM, ASH, SILVER = rgb("#5E5461"), rgb("#877C8A"), rgb("#B5ABB0"), rgb("#EAE5DC")
HORN, TWIG, RED = rgb("#BFA67F"), rgb("#9A7A5B"), rgb("#A34A48")
M = "RaiderPainted"


def build():
    h = 1.15
    root = node("ANIM_crow_boss_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, h), root)
    head = node("ANIM_head", (0, -0.2, h + 0.17), body)
    tail = node("ANIM_tail", (0, 0.24, h - 0.02), body)
    feet = node("ANIM_feet", (0, 0.05, h - 0.13), body)
    nodes = dict(root=root, body=body, head=head, tail=tail, feet=feet)

    def coat(p, n):
        row = math.sin((p.y - p.z * 0.7 + 0.07 * abs(math.sin(p.x * 26))) * 58)
        return mix(mix(INK, PLUM, 0.5 + 0.4 * row), ASH, 0.35 * step(-0.1, -0.9, n.z))

    clay("Torso", body, [limb((0, 0.3, h - 0.02, 0.09), (0, 0.14, h - 0.02, 0.175), (0, -0.04, h, 0.21), (0, -0.16, h + 0.08, 0.175), (0, -0.23, h + 0.2, 0.13))], coat, M, tris=640, voxel=0.018)

    roots = [(0.08, -0.14, h + 0.09), (0.28, -0.25, h + 0.15), (0.47, -0.25, h + 0.21), (0.57, -0.17, h + 0.25)]
    tips = [(0.11, 0.33, h + 0.04), (0.35, 0.38, h + 0.1), (0.63, 0.3, h + 0.2), (0.765, 0.0, h + 0.32)]

    def flight(u, v, f):
        # Age has silvered the wingtips, more on some feathers than others.
        c = feather_paint(INK, PLUM, ASH)(u, v, f)
        moult = step(0.45, 0.95, u * 0.75 + v * 0.45 + 0.07 * math.sin(u * 41))
        return mix(c, SILVER, 0.85 * moult * (0.45 + 0.55 * step(0, 0.5, 1 - abs(2 * f - 1))))

    wings(nodes, body, roots, tips, (0.13, 0, h + 0.09), (0.4, 0, h + 0.18), flight,
          [(0.62, feather_paint(INK, PLUM, ASH, tip=0.6)), (0.36, feather_paint(INK, mix(INK, PLUM, 0.6), ASH, tip=0.8))],
          arm=4, hand=5, fingers=0.42, thick=(0.03, 0.009))
    fan("Tail", tail, [(-0.08, 0.24, h), (0, 0.24, h + 0.02), (0.08, 0.24, h)], [(-0.28, 0.54, h - 0.05), (0, 0.63, h - 0.02), (0.28, 0.54, h - 0.05)], 7,
        lambda u, v, f: mix(feather_paint(INK, PLUM, ASH)(u, v, f), SILVER, 0.5 * step(0.75, 1, v)), notch=(0.2, 0.2), rows=(0, 0.35, 0.7, 1), thick=(0.025, 0.009))

    def ring(center, rx, ry, slope, a0, a1, count=9):
        out = []
        for i in range(count):
            a = math.radians(a0 + (a1 - a0) * i / (count - 1))
            out.append((center[0] + math.cos(a) * rx, center[1] + math.sin(a) * ry, center[2] + math.sin(a) * slope))
        return out

    # Shawl over the shoulders, then two rows of ruff standing out over it.
    def cloth(u, v, f):
        return mix(mix(RED, (1, 0.86, 0.72), 0.12 * step(0, 0.6, 1 - abs(2 * f - 1))), (0.3, 0.16, 0.18), 0.3 * step(0.7, 0.8, v) * step(0.95, 0.85, v))

    neck = (0, -0.2, h + 0.1)
    fan("Shawl", body, ring((0, -0.17, h + 0.25), 0.11, 0.1, -0.03, -35, 215), ring((0, -0.1, h + 0.1), 0.29, 0.34, -0.0, -35, 215), 8, cloth,
        notch=(0.16, 0.16), rows=(0, 0.35, 0.7, 0.85, 1), thick=(0.02, 0.012), center=neck, surface="garment")
    ruff = feather_paint(INK, PLUM, SILVER, tip=0.55)
    fan("RuffLow", body, ring((0, -0.2, h + 0.27), 0.1, 0.1, -0.02, -90, 270), ring((0, -0.2, h + 0.18), 0.235, 0.225, 0.02, -90, 270), 11, ruff,
        notch=(0.3, 0.3), rows=(0, 0.4, 0.75, 1), thick=(0.022, 0.008), center=neck)
    fan("RuffHigh", body, ring((0, -0.21, h + 0.33), 0.09, 0.09, -0.02, -90, 270), ring((0, -0.21, h + 0.26), 0.195, 0.185, 0.02, -90, 270), 8, ruff,
        notch=(0.3, 0.3), rows=(0, 0.4, 0.75, 1), thick=(0.02, 0.008), center=neck)

    def face(p, _n):
        c = mix(INK, PLUM, 0.45 + 0.35 * math.sin(p.y * 55 + abs(p.x) * 24))
        brow = step(0.03, 0.012, abs(p.z - (h + 0.475) - abs(p.x) * 0.35)) * step(-0.3, -0.36, p.y) * step(0.03, 0.05, abs(p.x))
        # Silvered crown, so the head shows inside its wreath.
        c = mix(c, ASH, 0.65 * step(h + 0.5, h + 0.545, p.z))
        return mix(c, SILVER, 0.75 * brow + 0.4 * step(h + 0.4, h + 0.32, p.z) * step(-0.3, -0.36, p.y))

    clay("Head", head, [ball((0, -0.3, h + 0.42), (0.155, 0.165, 0.14)), limb((0, -0.2, h + 0.22, 0.12), (0, -0.26, h + 0.38, 0.125))], face, M, tris=740, voxel=0.013, soften=8)
    clay("Beak", head, [limb((0, -0.41, h + 0.41, 0.085), (0, -0.53, h + 0.4, 0.064), (0, -0.63, h + 0.35, 0.034), (0, -0.665, h + 0.3, 0.012))],
         lambda p, _n: mix(mix(HORN, INK, 0.35 * step(-0.5, -0.66, p.y)), INK, 0.6 * step(0.014, 0.002, abs(p.z - (h + 0.375) - (p.y + 0.42) * 0.22))), M, tris=310, voxel=0.011, soften=5, surface="plain")
    for s in (1, -1):
        bead("Eye", head, (s * 0.113, -0.396, h + 0.452), (0.04, 0.018, 0.024), "RaiderEye", (0.2, s * 0.4, s * 0.8))
        bead("Pupil", head, (s * 0.12, -0.413, h + 0.452), (0.012, 0.009, 0.018), "Bead")

    # Crown: a wound twig ring, uneven snapped points, berries tucked between.
    at, tilt = (0, -0.28, h + 0.495), -0.15
    def rim(deg, r=0.13, up=0.0):
        a = math.radians(deg)
        return (at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, at[2] + up + math.sin(a) * r * tilt)
    for turn in (0, 1):
        clay("Wreath", head, [limb(*[(*rim(i * 36, 0.13, 0.014 * math.sin(i * 1.9 + turn * math.pi)), 0.017) for i in range(11)])], lambda p, n: mix(TWIG, HORN, 0.4 * step(0.2, 1, n.z)), M, tris=170, soften=2, surface="plain")
    for i, deg in enumerate((270, 318, 6, 54, 102, 150, 198, 234)):
        tall = (0.17, 0.11, 0.15, 0.1, 0.14, 0.1, 0.16, 0.1)[i]
        rod("Point", head, rim(deg), rim(deg + 6, 0.16, tall), 0.018, 0.007, TWIG, M, sides=5)
    for deg in (294, 342, 30, 80, 126, 172, 216, 250):
        clay("Berry", head, [ball(rim(deg, 0.138, 0.018), 0.034)], lambda p, n: mix(RED, (1, 0.86, 0.72), 0.25 * step(0.5, 1.0, n.z)), M, tris=48, soften=2, surface="garment")

    for s in (1, -1):
        clay("Foot", feet, [limb((s * 0.09, 0.05, h - 0.14, 0.05), (s * 0.095, 0.07, h - 0.24, 0.024), (s * 0.095, 0.05, h - 0.3, 0.024)),
                            *[limb((s * 0.095, 0.05, h - 0.3, 0.022), (s * 0.095 + x, -0.01, h - 0.325, 0.018), (s * 0.095 + x * 1.3, -0.035, h - 0.37, 0.006)) for x in (-0.04, 0, 0.04)],
                            limb((s * 0.095, 0.05, h - 0.3, 0.02), (s * 0.095, 0.1, h - 0.34, 0.008))],
             lambda p, _n: mix(HORN, INK, step(h - 0.2, h - 0.15, p.z)), M, tris=170, voxel=0.01, soften=4, surface="plain")

    clips = {
        "idle": (61, flap_keys(61, 2, up=16, down=16, tip=12, bob=0.035, pitch=-6)),
        "walk": (25, flap_keys(25, 1, up=26, down=22, tip=18, bob=0.045, pitch=3, bank=3)),
        "attack": (26, swoop_keys(26, back=0.1, drop=0.2, reach=0.2)),
    }
    return nodes, clips


if __name__ == "__main__":
    build_unit("crow_boss", build, asset_class="boss")
