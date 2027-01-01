"""Weasel Runner: long neck, tiny ears, thin tail, torn plum cape."""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import ball, bead, biped_clips, both, build_unit, clay, hollow, limb, mix, node, rgb, sheet, soaked, step


FUR, DARK, PALE = rgb("#8A7E76"), rgb("#4E4040"), rgb("#D8CBB4")
PLUM, INK = rgb("#8A4C7E"), rgb("#2B2A31")
M = "RaiderPainted"


def build():
    root = node("ANIM_weasel_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.16, 0.15), root)
    head = node("ANIM_head", (0, -0.15, 0.42), body)
    arm_l = node("ANIM_arm_L", (0.075, -0.09, 0.15), body)
    arm_r = node("ANIM_arm_R", (-0.075, -0.09, 0.15), body)
    leg_l = node("ANIM_leg_L", (0.075, 0.17, 0.13), root)
    leg_r = node("ANIM_leg_R", (-0.075, 0.17, 0.13), root)
    tail = node("ANIM_tail", (0, 0.25, 0.16), body)
    cape = node("ANIM_cloak", (0, -0.1, 0.34), body)

    # One long tube from hips to throat: the silhouette that says weasel.
    clay("Torso", body, [limb((0, 0.24, 0.135, 0.092), (0, 0.1, 0.15, 0.096), (0, -0.05, 0.175, 0.094), (0, -0.14, 0.27, 0.083), (0, -0.165, 0.42, 0.07))],
         lambda p, n: soaked(mix(FUR, PALE, step(-0.1, -0.6, n.y + n.z * 0.5) * step(0.07, 0.045, abs(p.x))), INK, max(p.y + 0.05, 0.2 - p.z), p), M, tris=900)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [limb((s * 0.075, 0.18, 0.14, 0.062), (s * 0.09, 0.17, 0.05, 0.036)), ball((s * 0.095, 0.13, 0.028), (0.04, 0.075, 0.028))],
             INK, M, tris=170)
    for arm, s in ((arm_l, 1), (arm_r, -1)):
        clay("Arm", arm, [limb((s * 0.075, -0.09, 0.15, 0.05), (s * 0.1, -0.12, 0.045, 0.034)), ball((s * 0.105, -0.155, 0.028), (0.038, 0.065, 0.028))],
             INK, M, tris=190)

    def face(p, _n):
        x = abs(p.x)
        # Cream from the lip down; a smoky bandit smudge through the eyes.
        c = mix(FUR, PALE, step(0.475, 0.455, p.z) * step(-0.1, -0.15, p.y))
        smudge = step(0.036, 0.02, abs(p.z - 0.518)) * step(0.02, 0.04, x) * step(-0.17, -0.21, p.y)
        c = mix(c, DARK, smudge * 0.8)
        c = mix(c, INK, hollow(p, 0.062, 0.525, 0.054, 0.034) * step(-0.17, -0.21, p.y))
        return soaked(c, INK, p.y + 0.10, p, 0.02)

    clay("Head", head, [
        ball((0, -0.19, 0.505), (0.105, 0.125, 0.088)),
        *both(ball((0.055, -0.22, 0.475), (0.055, 0.07, 0.045)), ball((0.092, -0.1, 0.562), (0.03, 0.034, 0.02), (0.35, 0.5, 0))),
        limb((0, -0.26, 0.485, 0.066), (0, -0.33, 0.475, 0.05), (0, -0.365, 0.473, 0.036)),
    ], face, M, tris=1100, voxel=0.0075, soften=7)
    bead("Nose", head, (0, -0.4, 0.482), (0.024, 0.018, 0.018), "Bead")
    for s in (1, -1):
        bead("Eye", head, (s * 0.062, -0.288, 0.523), (0.021, 0.011, 0.0095), "RaiderEye", (0.1, -s * 0.45, s * 0.5))

    clay("Tail", tail, [limb((0, 0.24, 0.16, 0.042), (0.01, 0.35, 0.15, 0.032), (0.05, 0.45, 0.2, 0.032), (0.07, 0.49, 0.29, 0.038), (0.07, 0.49, 0.36, 0.012))],
         INK, M, tris=300, soften=8)

    sheet("Cape", cape, [(0.36, 0.09, 0.08), (0.31, 0.125, 0.14), (0.26, 0.15, 0.24), (0.15, 0.175, 0.34)], (0, 180), PLUM, M, center=(0, -0.13), folds=0.014, tatter=0.12, ink=INK)
    clay("Collar", cape, [limb(*[(math.cos(a) * 0.085, math.sin(a) * 0.08 - 0.145, 0.355 + 0.015 * math.sin(a), 0.034) for a in [i * math.tau / 10 for i in range(11)]])], mix(PLUM, (1, 0.96, 0.86), 0.14), M, tris=300, soften=8, surface="garment")

    # Head low and pushed out, like something about to strike.
    head.location.y -= 0.05
    head.location.z -= 0.055
    head.scale = (0.9, 1.0, 0.88)

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, tail=tail, cape=cape)
    return nodes, biped_clips(bounce=0.035, sway=6, stride=42, lean=0, walk_frames=16)


if __name__ == "__main__":
    build_unit("weasel", build, size=0.9)
