"""Tunnel Mole: a velvet pebble with a star nose and shovels for hands. Travels as a heap of earth."""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import ball, bead, biped_clips, both, build_unit, clay, hollow, limb, mix, node, rgb, rod, sheet, soaked, step


FUR, DARK, PALE = rgb("#7C7378"), rgb("#554D54"), rgb("#A89C98")
PINK, ROSE, CLAW = rgb("#A07F80"), rgb("#A8606A"), rgb("#C9BDA6")
GREEN, NUT, STEM = rgb("#7B8E62"), rgb("#8E7150"), rgb("#5F4A3A")
EARTH, LOAM = rgb("#6B564A"), rgb("#3F3738")
INK = rgb("#2B2A31")
M = "RaiderPainted"


def build():
    root = node("ANIM_mole_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.03, 0.08), root)
    head = node("ANIM_head", (0, -0.02, 0.29), body)
    arm_l = node("ANIM_arm_L", (0.14, -0.05, 0.23), body)
    arm_r = node("ANIM_arm_R", (-0.14, -0.05, 0.23), body)
    leg_l = node("ANIM_leg_L", (0.085, 0.03, 0.08), root)
    leg_r = node("ANIM_leg_R", (-0.085, 0.03, 0.08), root)
    tail = node("ANIM_tail", (0, 0.18, 0.1), body)
    mound = node("ANIM_mound", (0, 0, 0), root)

    # Body and head are nearly one egg: moles have no neck.
    clay("Torso", body, [ball((0, 0.045, 0.18), (0.185, 0.175, 0.155)), ball((0, 0.0, 0.27), (0.15, 0.135, 0.12))],
         lambda p, _n: soaked(DARK, INK, max(p.y + 0.09, 0.19 - p.z), p), M, tris=620)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Foot", leg, [limb((s * 0.085, 0.03, 0.08, 0.05), (s * 0.095, -0.02, 0.03, 0.036)), ball((s * 0.1, -0.07, 0.024), (0.045, 0.075, 0.024))], INK, M, tris=150, surface="plain")
    clay("Tail", tail, [limb((0, 0.18, 0.1, 0.022), (0.01, 0.25, 0.1, 0.016), (0.02, 0.29, 0.14, 0.008))], PINK, M, tris=80, voxel=0.008, soften=4, surface="plain")

    def face(p, _n):
        c = mix(FUR, DARK, 0.45 * step(0.38, 0.44, p.z))
        c = mix(c, PALE, 0.7 * step(-0.12, -0.2, p.y))
        c = mix(c, PINK, step(-0.235, -0.26, p.y))
        c = mix(c, INK, hollow(p, 0.064, 0.394, 0.04, 0.026, 0.4) * step(-0.08, -0.12, p.y))
        return soaked(c, INK, p.y + 0.02, p, 0.02)

    clay("Head", head, [
        ball((0, -0.04, 0.345), (0.15, 0.14, 0.12)), *both(ball((0.065, -0.1, 0.315), (0.07, 0.07, 0.06))),
        limb((0, -0.12, 0.34, 0.085), (0, -0.21, 0.345, 0.052), (0, -0.275, 0.358, 0.034)),
    ], face, M, tris=900, voxel=0.0085, soften=7)
    # The star: a ring of stubby feelers around the nose.
    rays = [limb((0, -0.285, 0.36, 0.026), (math.cos(a) * 0.034, -0.296, 0.36 + math.sin(a) * 0.034, 0.017), (math.cos(a) * 0.066, -0.302, 0.36 + math.sin(a) * 0.066, 0.011))
            for a in (math.tau * (i + 0.25) / 8 for i in range(8))]
    clay("Star", head, rays, ROSE, M, tris=440, voxel=0.0065, soften=3, surface="plain")
    for s in (1, -1):
        bead("Eye", head, (s * 0.066, -0.163, 0.394), (0.018, 0.011, 0.009), "RaiderEye", (0.4, -s * 0.4, s * 0.45))

    # Acorn-cap digger's hat, pushed to the back of the head.
    def cap(p, _n):
        a = math.atan2(p.y - 0.01, p.x) * 11
        scale = math.sin(a + p.z * 130) * math.sin(a - p.z * 130)
        # Ink along the rim, where it is pulled down over the brow.
        return mix(mix(NUT, STEM, 0.5 * step(-0.1, 0.5, scale)), INK, 0.85 * step(0.435, 0.42, p.z))

    clay("Cap", head, [ball((0, -0.012, 0.438), (0.125, 0.115, 0.058), (0.02, 0, 0)), limb((0, -0.01, 0.485, 0.019), (0.01, 0.0, 0.525, 0.015), (0.028, 0.005, 0.545, 0.014))],
         cap, M, tris=440, voxel=0.009, soften=5, surface="plain")

    # Neckerchief, knotted in front with its point down the back.
    kerchief = sheet("Kerchief", body, [(0.315, 0.155, 0.158), (0.29, 0.182, 0.19), (0.26, 0.198, 0.206), (0.15, 0.214, 0.226)], (12, 168), GREEN, M, center=(0, 0.015), cols=12, folds=0.006, tatter=0.09, ink=INK)
    # Gather the hem up at the sides so it hangs to a point.
    top = 0.315 - body["at"][2]
    for v in kerchief.data.vertices:
        v.co.z = top - (top - v.co.z) * (1.2 - 0.85 * min(1.0, abs(v.co.x) / 0.2))
    clay("Roll", body, [limb(*[(math.cos(a) * 0.142, math.sin(a) * 0.135, 0.3 + 0.018 * math.sin(a), 0.032) for a in [i * math.tau / 10 for i in range(11)]]),
                        limb((0, -0.14, 0.28, 0.034), (0.035, -0.17, 0.235, 0.024), (0.05, -0.18, 0.19, 0.008)), limb((0, -0.14, 0.28, 0.034), (-0.035, -0.17, 0.24, 0.022), (-0.055, -0.175, 0.205, 0.008))],
         mix(GREEN, (1, 0.96, 0.86), 0.16), M, tris=420, soften=8, surface="garment")

    # Shovels: broad pink palms turned outward, four thick claws each.
    for arm, s in ((arm_l, 1), (arm_r, -1)):
        clay("Sleeve", arm, [limb((s * 0.13, -0.04, 0.23, 0.058), (s * 0.19, -0.1, 0.2, 0.05))], INK, M, tris=100)
        clay("Hand", arm, [ball((s * 0.235, -0.15, 0.2), (0.078, 0.034, 0.07), (-0.95, 0, s * 0.3))], PINK, M, tris=150, surface="plain")
        for k in range(4):
            a = s * (0.85 - k * 0.47)
            x, y, h = s * 0.235, -0.17, 0.19
            rod("Claw", arm, (x + math.sin(a) * 0.062, y - 0.03 * math.cos(a), h + 0.012), (x + math.sin(a) * 0.145, y - 0.045 - 0.1 * math.cos(a), h - 0.055), 0.021, 0.004, CLAW, M, sides=6)

    def earth(p, _n):
        lump = math.sin(p.x * 41 + 1) * math.sin(p.y * 37 + 2)
        return mix(EARTH, LOAM, 0.75 * step(-0.1, 0.6, lump) + 0.25 * step(0.05, 0.0, p.z))

    clods = [(0.0, 0.02, 0.06, 0.12), (0.09, -0.06, 0.055, 0.075), (-0.1, -0.03, 0.06, 0.07), (0.05, 0.11, 0.05, 0.08), (-0.03, -0.13, 0.04, 0.062), (-0.13, 0.09, 0.035, 0.055), (0.15, 0.06, 0.035, 0.055), (0.02, 0.0, 0.135, 0.05), (-0.05, 0.05, 0.12, 0.042), (0.05, -0.05, 0.115, 0.036)]
    clay("Heap", mound, [ball((0, 0, 0.015), (0.215, 0.205, 0.045))] + [ball((x, y, z), (r, r, r * 0.85)) for x, y, z, r in clods], earth, M, tris=520, voxel=0.011, soften=2, surface="plain")
    for i, (x, y, r) in enumerate([(0.2, -0.13, 0.042), (-0.235, 0.0, 0.026), (-0.1, -0.215, 0.034), (0.235, -0.04, 0.02)]):
        bead_paint = mix(EARTH, LOAM, 0.35 * (i % 3))
        clay("Clod", mound, [ball((x, y, r * 0.7), (r, r * 0.85, r * 0.8), (0, 0, i))], bead_paint, M, tris=60, voxel=0.01, soften=2, surface="plain")

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, tail=tail, mound=mound)
    clips = biped_clips(bounce=0.012, sway=9, stride=24, lean=4, walk_frames=20)
    z = (0.0, 0.0, 0.0)
    # Wades along with a swimming, digging stroke; strikes with both shovels.
    clips["walk"][1].update({
        "arm_L": [(1, z, z), (6, z, (-22, 0, 12)), (11, z, z), (16, z, (18, 0, -8)), (21, z, z)],
        "arm_R": [(1, z, z), (6, z, (18, 0, 8)), (11, z, z), (16, z, (-22, 0, -12)), (21, z, z)],
    })
    clips["attack"][1].update({
        "arm_L": [(1, z, z), (7, z, (-62, 0, 10)), (11, z, (24, 0, -14)), (22, z, z)],
        "arm_R": [(1, z, z), (7, z, (-62, 0, -10)), (11, z, (24, 0, 14)), (22, z, z)],
    })
    return nodes, clips


if __name__ == "__main__":
    build_unit("mole", build, size=0.96)
