"""Otter Keeper: one long river-worn curve from broad muzzle to heavy tail."""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from mathutils import Vector
from mathutils.bvhtree import BVHTree

from _lib.clay import ball, bead, biped_clips, both, build_unit, clay, limb, mix, node, rgb, rod, step


FUR, DARK, PALE = rgb("#9F7F64"), rgb("#775E50"), rgb("#F0E0C4")
TEAL, WOOD, STONE, CORD = rgb("#7FACAA"), rgb("#B88C62"), rgb("#C9C2B2"), rgb("#D8BE92")
M = "Painted"


def skin_tree(obj, parent):
    pivot = Vector(parent["at"])
    return BVHTree.FromPolygons([v.co + pivot for v in obj.data.vertices], [p.vertices[:] for p in obj.data.polygons])


def eyes(head, skin, x, y, z, r):
    """Dark beads with a glint, seated on the painted skin."""
    tree = skin_tree(skin, head)
    for s in (1, -1):
        out = Vector((s * 0.42, -0.85, 0.32)).normalized()
        hit = tree.ray_cast(Vector((s * x, y, z)) + out, -out)[0]
        bead("Eye", head, hit - out * 0.003, (r, 0.014, r * 1.05), "Bead", (-0.33, 0, s * 0.46))
        bead("Glint", head, hit + out * 0.011 + Vector((-0.005, 0, 0.009)), r * 0.3, "BlossomCream")


def build():
    root = node("ANIM_otter_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.12, 0.15), root)
    head = node("ANIM_head", (0, -0.1, 0.46), body)
    arm_l = node("ANIM_arm_L", (0.12, -0.08, 0.35), body)
    arm_r = node("ANIM_arm_R", (-0.12, -0.08, 0.35), body)
    leg_l = node("ANIM_leg_L", (0.12, 0.12, 0.13), root)
    leg_r = node("ANIM_leg_R", (-0.12, 0.12, 0.13), root)
    tail = node("ANIM_tail", (0, 0.24, 0.14), body)

    torso = clay("Torso", body, [limb((0, 0.2, 0.15, 0.13), (0, 0.1, 0.19, 0.158), (0, -0.02, 0.29, 0.145), (0, -0.08, 0.4, 0.125), (0, -0.1, 0.5, 0.115))],
                 lambda p, n: mix(FUR, PALE, step(-0.35, -0.62, n.y - n.z * 0.2) * step(0.1, 0.075, abs(p.x))), M, tris=680)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [ball((s * 0.12, 0.12, 0.12), (0.075, 0.1, 0.09)), limb((s * 0.13, 0.09, 0.06, 0.05), (s * 0.14, 0.03, 0.035, 0.042)), ball((s * 0.15, -0.02, 0.026), (0.07, 0.07, 0.025))],
             lambda p, _n: mix(FUR, DARK, step(0.08, 0.04, p.z)), M, tris=220)
    clay("Tail", tail, [limb((0, 0.2, 0.15, 0.11), (0.0, 0.33, 0.1, 0.088), (0.03, 0.46, 0.065, 0.064), (0.09, 0.57, 0.05, 0.044), (0.16, 0.64, 0.05, 0.016))],
         lambda p, _n: mix(FUR, DARK, 0.8 * step(0.35, 0.62, p.y)), M, tris=420)

    def face(p, _n):
        x = abs(p.x)
        # Brown cap, cream from the cheeks down.
        line = 0.568 + step(-0.22, -0.28, p.y) * 0.02
        c = mix(FUR, PALE, step(line + 0.012, line - 0.012, p.z) * step(-0.02, -0.08, p.y))
        c = mix(c, PALE, 0.55 * step(0.03, 0.018, math.hypot(x - 0.09, (p.z - 0.665) * 1.4)) * step(-0.12, -0.16, p.y))
        return mix(c, DARK, 0.7 * step(0.155, 0.168, x) * step(0.575, 0.6, p.z))

    skin = clay("Head", head, [
        ball((0, -0.11, 0.58), (0.162, 0.16, 0.1)),
        limb((0, -0.09, 0.47, 0.115), (0, -0.1, 0.55, 0.12)),
        *both(ball((0.062, -0.255, 0.545), (0.078, 0.066, 0.052)), ball((0.155, -0.05, 0.615), (0.03, 0.022, 0.03))),
        ball((0, -0.25, 0.57), (0.07, 0.072, 0.045)), ball((0, -0.24, 0.52), (0.06, 0.05, 0.03)),
    ], face, M, tris=1350, voxel=0.009, soften=7)
    bead("Nose", head, (0, -0.317, 0.598), (0.044, 0.022, 0.026), "Bead")
    eyes(head, skin, 0.088, -0.19, 0.628, 0.022)

    # The sash is wound on the finished body, so it always hugs it.
    tree = skin_tree(torso, body)
    loops = []
    for k in (-0.04, -0.02, 0.0, 0.02, 0.04):
        mid = Vector((0, -0.035, 0.32)) + Vector((-0.55, 0.0, 0.83)) * k
        ring = []
        for i in range(17):
            a = i * math.tau / 16
            out = (Vector((0.83, 0, 0.55)) * math.cos(a) + Vector((0, 1, 0)) * math.sin(a)).normalized()
            hit = tree.ray_cast(mid + out * 0.6, -out)[0]
            ring.append((*(hit - out * 0.002), 0.031))
        loops.append(limb(*ring))

    def cloth(p, _n):
        fold = 0.5 + 0.5 * math.sin((-0.55 * p.x + 0.83 * (p.z - 0.32)) * 105 + p.y * 5)
        return mix(mix(TEAL, (1, 0.97, 0.88), 0.14), (0.2, 0.3, 0.34), 0.5 * fold * fold)

    clay("Sash", body, loops, cloth, M, tris=1100, voxel=0.011, soften=5, surface="garment")

    paw = lambda p, _n: mix(FUR, DARK, step(-0.12, -0.17, p.y))
    clay("ArmL", arm_l, [limb((0.105, -0.07, 0.35, 0.056), (0.165, -0.13, 0.28, 0.048), (0.12, -0.2, 0.25, 0.043))], paw, M, tris=220)
    clay("ArmR", arm_r, [limb((-0.105, -0.07, 0.35, 0.056), (-0.18, -0.12, 0.29, 0.048), (-0.215, -0.2, 0.33, 0.045))], paw, M, tris=230)
    at = lambda z: (-0.225 - (z - 0.33) * 0.22, -0.225 + (z - 0.33) * 0.12, z)
    rod("Shaft", arm_r, at(0.02), at(0.76), 0.018, 0.016, WOOD, M, sides=7)
    rod("Cord", arm_r, at(0.7), at(0.76), 0.026, 0.026, CORD, M, sides=7)
    rod("Barb", arm_r, at(0.75), at(0.79), 0.018, 0.043, STONE, M, sides=5)
    rod("Point", arm_r, at(0.79), at(0.93), 0.043, 0.002, STONE, M, sides=5)

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, tail=tail)
    clips = biped_clips(bounce=0.018, sway=9, stride=30, lean=4, walk_frames=24)
    z = (0, 0, 0)
    clips["walk"][1]["tail"] = [(1, z, (0, 0, -14)), (13, z, (2, 0, 14)), (25, z, (0, 0, -14))]
    clips["attack"] = (22, {
        "root": [(1, z, z), (7, (0, 0.05, 0), (-7, 0, -8)), (11, (0, -0.1, 0), (8, 0, 8)), (22, z, z)],
        "head": [(1, z, z), (7, z, (4, 0, 6)), (11, z, (-4, 0, -6)), (22, z, z)],
        "arm_R": [(1, z, z), (7, (0, 0.05, 0.03), (12, 0, 0)), (11, (0, -0.08, 0.02), (74, 0, 0)), (14, (0, -0.06, 0.02), (66, 0, 0)), (22, z, z)],
        "arm_L": [(1, z, z), (7, z, (-18, 0, 0)), (11, z, (20, 0, 0)), (22, z, z)],
        "tail": [(1, z, z), (7, z, (0, 0, 16)), (11, z, (3, 0, -16)), (22, z, z)],
    })
    return nodes, clips


if __name__ == "__main__":
    build_unit("otter", build, size=0.75)
