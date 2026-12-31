"""Squirrel Keeper: a great curled plume of a tail behind a small, quick archer."""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from mathutils import Vector
from mathutils.bvhtree import BVHTree

from _lib.clay import ball, bead, biped_clips, both, build_unit, clay, limb, mix, node, rgb, rod, sheet, step


FUR, DARK, PALE = rgb("#C57D58"), rgb("#8E5744"), rgb("#F6E9D4")
FOREST, WOOD, STRING, ACORN, CUP = rgb("#7E9E70"), rgb("#A87C58"), rgb("#EADFC8"), rgb("#D9A55C"), rgb("#957353")
M = "Painted"


def eyes(head, skin, x, z, r):
    """Dark beads with a glint, seated on the painted skin."""
    pivot = Vector(head["at"])
    tree = BVHTree.FromPolygons([v.co + pivot for v in skin.data.vertices], [p.vertices[:] for p in skin.data.polygons])
    for s in (1, -1):
        out = Vector((s * 0.58, -0.8, 0.14)).normalized()
        hit = tree.ray_cast(Vector((s * x, -0.06, z)) + out, -out)[0]
        bead("Eye", head, hit - out * 0.003, (r, 0.014, r * 1.1), "Bead", (0, 0, s * 0.63))
        bead("Glint", head, hit + out * 0.011 + Vector((-0.005, 0, 0.011)), r * 0.3, "BlossomCream")


def build():
    root = node("ANIM_squirrel_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, 0.14), root)
    head = node("ANIM_head", (0, -0.02, 0.44), body)
    arm_l = node("ANIM_arm_L", (0.12, -0.04, 0.36), body)
    arm_r = node("ANIM_arm_R", (-0.12, -0.04, 0.36), body)
    leg_l = node("ANIM_leg_L", (0.1, 0.01, 0.14), root)
    leg_r = node("ANIM_leg_R", (-0.1, 0.01, 0.14), root)
    tail = node("ANIM_tail", (0, 0.13, 0.16), body)
    cape = node("ANIM_cloak", (0, 0.03, 0.43), body)

    clay("Torso", body, [ball((0, 0.01, 0.22), (0.165, 0.155, 0.15)), ball((0, -0.01, 0.35), (0.125, 0.115, 0.12))],
         lambda p, _n: mix(FUR, PALE, step(0.105, 0.08, abs(p.x)) * step(-0.04, -0.08, p.y)), M, tris=460)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [ball((s * 0.115, 0.0, 0.12), (0.068, 0.09, 0.085)), limb((s * 0.12, 0.0, 0.04, 0.04), (s * 0.13, -0.11, 0.034, 0.036))],
             lambda p, _n: mix(FUR, DARK, 0.7 * step(0.07, 0.04, p.z)), M, tris=200)

    def plume(p, _n):
        # Paler at the fringe, dark along the spine of the curl.
        mid = 0.02 + 0.1 * step(0.5, 0.85, p.z)
        side = abs(p.x - mid)
        streak = 0.5 + 0.5 * math.sin((p.x - mid) * 95)
        return mix(mix(FUR, DARK, 0.3 * streak + 0.2 * step(0.06, 0.0, side)), mix(FUR, PALE, 0.35), step(0.1, 0.16, side))

    path = [(0, 0.1, 0.13, 0.05), (0, 0.22, 0.13, 0.095), (0.01, 0.32, 0.26, 0.142), (0.03, 0.32, 0.45, 0.165), (0.06, 0.27, 0.64, 0.155), (0.1, 0.29, 0.79, 0.12), (0.16, 0.38, 0.83, 0.082), (0.2, 0.44, 0.76, 0.045)]
    clay("Tail", tail, [limb(*path)],
         plume, M, tris=900)

    def face(p, _n):
        x = abs(p.x)
        c = mix(FUR, PALE, step(0.53, 0.505, p.z) * step(-0.05, -0.1, p.y) * step(0.1, 0.075, x))
        ring = math.hypot(x - 0.1, p.z - 0.6)
        c = mix(c, PALE, 0.45 * step(0.046, 0.034, ring) * step(0.0, -0.05, p.y))
        return mix(c, DARK, step(0.76, 0.81, p.z))

    skin = clay("Head", head, [
        ball((0, -0.02, 0.575), (0.15, 0.145, 0.125)),
        *both(ball((0.075, -0.075, 0.535), (0.082, 0.085, 0.066)),
              limb((0.085, 0.0, 0.66, 0.042), (0.1, 0.005, 0.735, 0.036), (0.108, 0.01, 0.785, 0.024), (0.112, 0.018, 0.83, 0.013), (0.116, 0.03, 0.885, 0.005))),
        limb((0, -0.1, 0.565, 0.085), (0, -0.145, 0.553, 0.066), (0, -0.16, 0.55, 0.056)),
    ], face, M, tris=1250, voxel=0.009, soften=6)
    bead("Nose", head, (0, -0.214, 0.575), (0.022, 0.016, 0.016), "Bead")
    eyes(head, skin, 0.095, 0.6, 0.027)

    sheet("Cape", cape, [(0.45, 0.115, 0.1), (0.36, 0.175, 0.15), (0.25, 0.215, 0.185), (0.17, 0.235, 0.205)], (-22, 202), FOREST, M, folds=0.014)
    clay("Hood", cape, [limb(*[(math.cos(a) * 0.12, math.sin(a) * 0.115 - 0.01, 0.43 + 0.02 * math.sin(a), 0.042 + 0.01 * math.sin(a)) for a in [i * math.tau / 10 for i in range(11)]])],
         mix(FOREST, (1, 0.96, 0.86), 0.14), M, tris=360, surface="garment")

    clay("ArmL", arm_l, [limb((0.11, -0.03, 0.36, 0.05), (0.18, -0.1, 0.31, 0.043), (0.13, -0.22, 0.32, 0.04))], FUR, M, tris=220)
    clay("ArmR", arm_r, [limb((-0.11, -0.03, 0.36, 0.05), (-0.18, -0.09, 0.32, 0.043), (-0.06, -0.17, 0.32, 0.04))], FUR, M, tris=220)

    # Bow canted across the chest so it still reads from above.
    grip, along, fwd = Vector((0.13, -0.265, 0.33)), Vector((0.5, -0.1, 0.86)).normalized(), Vector((0, -1, 0))
    curve = [(-0.27, -0.045), (-0.235, -0.075), (-0.14, -0.015), (0, 0.0), (0.14, -0.015), (0.235, -0.075), (0.27, -0.045)]
    bow = [grip + along * a + fwd * f for a, f in curve]
    clay("Bow", arm_l, [limb(*[(*p, 0.017 if 0 < i < 6 else 0.011) for i, p in enumerate(bow)])], WOOD, M, tris=300, voxel=0.007, soften=3, surface="plain")
    nock = grip - fwd * 0.1
    for tip in (bow[0], bow[-1]):
        rod("String", arm_l, tip, nock, 0.004, 0.004, STRING, M, sides=3)
    rod("Arrow", arm_l, nock, grip + fwd * 0.08, 0.008, 0.008, WOOD, M, sides=5)
    clay("Acorn", arm_l, [ball(grip + fwd * 0.115, (0.032, 0.042, 0.032))], ACORN, M, tris=80, voxel=0.008, soften=2, surface="plain")
    rod("Cup", arm_l, grip + fwd * 0.07, grip + fwd * 0.105, 0.022, 0.039, CUP, M, sides=9)

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, tail=tail, cape=cape)
    clips = biped_clips(bounce=0.035, sway=6, stride=34, lean=4, walk_frames=18)
    z = (0, 0, 0)
    q = clips["walk"][1]
    for arm in ("arm_L", "arm_R"):
        q[arm] = [(1, z, z), (5, z, (-4, 0, 0)), (10, z, z), (14, z, (-4, 0, 0)), (19, z, z)]
    clips["attack"] = (22, {
        "root": [(1, z, z), (7, (0, 0.05, 0), (-13, 0, -12)), (11, (0, -0.07, 0.02), (12, 0, 6)), (15, (0, -0.02, 0), (3, 0, 2)), (22, z, z)],
        "arm_L": [(1, z, z), (7, (0, -0.02, 0.02), (-8, 0, 0)), (11, (0, -0.05, 0.02), (-2, 0, 0)), (22, z, z)],
        "arm_R": [(1, z, z), (7, (-0.02, 0.08, 0.04), (-6, 0, -20)), (11, (-0.03, 0.06, 0.02), (10, 0, -52)), (22, z, z)],
        "tail": [(1, z, z), (7, z, (12, 0, 0)), (11, z, (-14, 0, 0)), (22, z, z)],
    })
    return nodes, clips


if __name__ == "__main__":
    build_unit("squirrel", build, size=0.69)
