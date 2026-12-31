"""Badger Keeper: broad, low and steady, behind a barrel-lid shield."""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import ball, bead, biped_clips, both, build_unit, clay, limb, mix, node, rgb, rod, sheet, step


FUR, DARK, PALE = rgb("#93806F"), rgb("#665650"), rgb("#F1E5CF")
BLUE, WOOD, IRON, BRASS = rgb("#7F9DB0"), rgb("#B89068"), rgb("#A39C92"), rgb("#D7A654")
M = "Painted"


def build():
    root = node("ANIM_badger_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, 0.12), root)
    head = node("ANIM_head", (0, -0.02, 0.41), body)
    arm_l = node("ANIM_arm_L", (0.17, -0.03, 0.34), body)
    arm_r = node("ANIM_arm_R", (-0.17, -0.03, 0.34), body)
    leg_l = node("ANIM_leg_L", (0.1, 0, 0.13), root)
    leg_r = node("ANIM_leg_R", (-0.1, 0, 0.13), root)
    cape = node("ANIM_cloak", (0, 0.06, 0.43), body)

    clay("Torso", body, [ball((0, 0.0, 0.23), (0.215, 0.185, 0.17)), ball((0, -0.01, 0.34), (0.17, 0.145, 0.12))],
         lambda p, _n: mix(FUR, DARK, 0.5 * step(-0.05, -0.12, p.y)), M, tris=460)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [limb((s * 0.1, 0.01, 0.14, 0.075), (s * 0.105, 0, 0.055, 0.062)), ball((s * 0.11, -0.04, 0.04), (0.068, 0.1, 0.04))], DARK, M, tris=190)

    def face(p, _n):
        x = abs(p.x)
        # Two dark bands from nose to nape, everything else cream.
        inner = 0.028 + step(-0.22, 0.08, p.y) * 0.03
        outer = 0.062 + step(-0.24, -0.06, p.y) * 0.075
        band = step(inner - 0.007, inner + 0.007, x) * step(outer + 0.008, outer - 0.008, x) * step(0.47, 0.5, p.z + p.y * 0.1)
        c = mix(PALE, DARK, band)
        if p.z > 0.69 and x > 0.1:
            c = mix(DARK, PALE, step(0.745, 0.76, p.z))
        return mix(c, FUR, step(0.1, 0.15, p.y))

    clay("Head", head, [
        ball((0, -0.02, 0.575), (0.19, 0.175, 0.145)),
        *both(ball((0.12, -0.05, 0.53), (0.095, 0.1, 0.085)), limb((0.13, 0.01, 0.68, 0.05), (0.155, 0.01, 0.725, 0.04))),
        limb((0, -0.13, 0.55, 0.095), (0, -0.22, 0.54, 0.066), (0, -0.28, 0.54, 0.043)),
    ], face, M, tris=1500, voxel=0.0095, soften=8)
    bead("Nose", head, (0, -0.317, 0.556), (0.042, 0.03, 0.03), "Bead")
    for s in (1, -1):
        bead("Eye", head, (s * 0.085, -0.178, 0.603), (0.021, 0.014, 0.023), "Bead")
        bead("Glint", head, (s * 0.085 - 0.006, -0.19, 0.612), 0.0065, "BlossomCream")

    sheet("Cape", cape, [(0.45, 0.155, 0.13), (0.36, 0.215, 0.195), (0.22, 0.265, 0.25), (0.07, 0.285, 0.3)], (-12, 192), BLUE, M, center=(0, 0.0))
    clay("Collar", cape, [limb(*[(math.cos(a) * 0.15, math.sin(a) * 0.135 - 0.01, 0.435 + 0.015 * math.sin(a), 0.047) for a in [i * math.tau / 10 for i in range(11)]])], mix(BLUE, (1, 0.96, 0.86), 0.16), M, tris=380, surface="garment")
    rod("Clasp", cape, (0, -0.18, 0.42), (0, -0.21, 0.42), 0.03, 0.026, BRASS, M, sides=10)

    clay("ArmR", arm_r, [limb((-0.17, -0.02, 0.34, 0.06), (-0.24, -0.07, 0.26, 0.055), (-0.22, -0.14, 0.21, 0.052))], DARK, M, tris=230)
    clay("ArmL", arm_l, [limb((0.17, -0.02, 0.34, 0.06), (0.23, -0.1, 0.28, 0.055), (0.2, -0.17, 0.26, 0.05))], DARK, M, tris=200)

    def planks(p, _n):
        gap = step(0.012, 0.004, abs((p.x * 0.93 + 0.5) % 0.085 - 0.0425))
        return mix(WOOD, DARK, gap * 0.55)

    c, d = (0.19, -0.225, 0.25), (0.035, -0.05, 0.012)
    at = lambda k: tuple(c[i] + d[i] * k for i in range(3))
    rod("Hoop", arm_l, at(0), at(0.9), 0.168, 0.168, IRON, M, sides=22)
    rod("Lid", arm_l, at(0.1), at(1.15), 0.143, 0.143, planks, M, sides=22)
    clay("Boss", arm_l, [ball(at(1.2), 0.045)], IRON, M, tris=90, surface="plain")

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, cape=cape)
    return nodes, biped_clips(bounce=0.018, sway=7, stride=26, lean=3, walk_frames=26)


if __name__ == "__main__":
    build_unit("badger", build, size=0.74)
