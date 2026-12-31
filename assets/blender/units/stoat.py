"""Raccoon Raider: a round-hipped thief with a candle snuffer. (Internal ID: stoat.)"""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import ball, bead, biped_clips, both, build_unit, clay, limb, mix, node, rgb, rod, sheet, step


FUR, DARK, PALE = rgb("#AE9B88"), rgb("#6F5B51"), rgb("#EFE1C8")
RED, WOOD, TIN, BRASS = rgb("#BC6450"), rgb("#A98260"), rgb("#A39C92"), rgb("#D7A654")
M = "RaiderPainted"


def build():
    root = node("ANIM_stoat_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, 0.14), root)
    head = node("ANIM_head", (0, 0, 0.47), body)
    arm_l = node("ANIM_arm_L", (0.15, -0.02, 0.41), body)
    arm_r = node("ANIM_arm_R", (-0.15, -0.02, 0.41), body)
    leg_l = node("ANIM_leg_L", (0.09, 0, 0.16), root)
    leg_r = node("ANIM_leg_R", (-0.09, 0, 0.16), root)
    tail = node("ANIM_tail", (0, 0.13, 0.2), body)

    def torso(p, _n):
        belly = step(0.125, 0.10, abs(p.x)) * step(-0.05, -0.09, p.y) * step(0.11, 0.15, p.z)
        return mix(FUR, PALE, belly)

    clay("Torso", body, [ball((0, 0.01, 0.26), (0.2, 0.175, 0.17)), ball((0, 0, 0.4), (0.145, 0.125, 0.12))], torso, M, tris=520)
    clay("Scarf", body, [limb(*[(math.cos(a) * 0.125, math.sin(a) * 0.11, 0.475 - 0.02 * math.sin(a - 1.57), 0.043) for a in [i * math.tau / 10 for i in range(11)]]),
                         limb((0, -0.12, 0.455, 0.05), (0.01, -0.165, 0.38, 0.035), (0.015, -0.185, 0.31, 0.01))], RED, M, tris=420, surface="garment")

    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [limb((s * 0.09, 0.01, 0.17, 0.07), (s * 0.095, 0, 0.06, 0.055)), ball((s * 0.1, -0.035, 0.042), (0.062, 0.092, 0.042))], DARK, M, tris=190)

    # Face turned up a little, toward the board camera.
    def face(p, _n):
        x, zz = abs(p.x), p.z - p.y * 0.12
        c = FUR
        front = step(0.02, -0.03, p.y)
        c = mix(c, PALE, front * step(0.80, 0.77, zz) * step(0.69, 0.715, zz + x * 0.22))
        muzzle = step(0.655, 0.63, zz) * step(-0.03, -0.07, p.y)
        c = mix(c, PALE, muzzle)
        mask_mid = 0.69 - x * 0.24
        mask = step(0.058, 0.044, abs(zz - mask_mid)) * step(0.018, 0.034, x) * step(0.04, 0.0, p.y)
        c = mix(c, DARK, mask)
        bridge = step(0.03, 0.018, x) * step(-0.1, -0.13, p.y) * step(0.62, 0.65, zz)
        c = mix(c, DARK, bridge * 0.75)
        if p.z > 0.81 and x > 0.07:
            c = mix(DARK, PALE, step(0.885, 0.9, p.z))
        return c

    clay("Head", head, [
        ball((0, 0, 0.665), (0.2, 0.17, 0.155)),
        *both(limb((0.1, -0.03, 0.63, 0.085), (0.175, 0.0, 0.61, 0.05), (0.222, 0.03, 0.58, 0.014)),
              limb((0.115, 0.01, 0.78, 0.06), (0.15, 0.02, 0.86, 0.035), (0.165, 0.02, 0.905, 0.012))),
        limb((0, -0.12, 0.635, 0.085), (0, -0.2, 0.625, 0.055), (0, -0.25, 0.625, 0.036)),
    ], face, M, tris=1500, voxel=0.0095, soften=8)
    bead("Nose", head, (0, -0.283, 0.64), (0.034, 0.024, 0.026), "Bead")
    for s in (1, -1):
        bead("Eye", head, (s * 0.078, -0.163, 0.692), (0.031, 0.013, 0.021), "RaiderEye", (0.1, s * 0.32, s * 0.42))
        bead("Pupil", head, (s * 0.076, -0.177, 0.692), (0.0085, 0.006, 0.015), "Bead")

    def rings(p, _n):
        # Bands follow the curl of the tail.
        along = math.atan2(p.z - 0.36, p.y - 0.2)
        return mix(FUR, DARK, step(-0.1, 0.25, math.sin(along * 7.2 + 0.6)))

    clay("Tail", tail, [limb((0, 0.12, 0.19, 0.05), (0.01, 0.24, 0.18, 0.082), (0.03, 0.35, 0.27, 0.1), (0.05, 0.38, 0.41, 0.09), (0.05, 0.36, 0.52, 0.05), (0.05, 0.33, 0.57, 0.012))], rings, M, tris=620)

    clay("ArmL", arm_l, [limb((0.14, -0.01, 0.41, 0.058), (0.215, -0.06, 0.33, 0.05), (0.2, -0.14, 0.28, 0.045))],
         lambda p, _n: mix(FUR, DARK, step(-0.07, -0.11, p.y)), M, tris=230)
    clay("ArmR", arm_r, [limb((-0.14, -0.01, 0.41, 0.058), (-0.225, -0.07, 0.36, 0.05), (-0.235, -0.15, 0.36, 0.047))],
         lambda p, _n: mix(FUR, DARK, step(-0.08, -0.12, p.y)), M, tris=230)
    # The snuffer: one oversized prop that says "I put out lanterns".
    rod("Pole", arm_r, (-0.245, -0.165, 0.02), (-0.245, -0.165, 0.93), 0.02, 0.016, WOOD, M)
    rod("Hook", arm_r, (-0.245, -0.165, 0.92), (-0.245, -0.285, 0.99), 0.016, 0.013, TIN, M)
    rod("Cone", arm_r, (-0.245, -0.295, 0.84), (-0.245, -0.295, 1.0), 0.088, 0.016, TIN, M, sides=12)
    rod("Rim", arm_r, (-0.245, -0.295, 0.825), (-0.245, -0.295, 0.85), 0.096, 0.094, BRASS, M, sides=12)

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, tail=tail)
    return nodes, biped_clips(bounce=0.022, sway=9, stride=30, lean=5, walk_frames=28)


if __name__ == "__main__":
    build_unit("stoat", build, size=0.78)
