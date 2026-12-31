"""Hare Keeper: upright and light on its feet, all ears, holding the lantern up."""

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


FUR, DARK, PALE = rgb("#C4A27C"), rgb("#8A6A54"), rgb("#F4E8D2")
PINK, SAGE, LEATHER, IRON = rgb("#E9B7A4"), rgb("#9FB07C"), rgb("#A97C58"), rgb("#86807C")
M = "Painted"


def eyes(head, skin, x, z, r):
    """Dark beads with a glint, seated on the painted skin."""
    pivot = Vector(head["at"])
    tree = BVHTree.FromPolygons([v.co + pivot for v in skin.data.vertices], [p.vertices[:] for p in skin.data.polygons])
    for s in (1, -1):
        out = Vector((s * 0.62, -0.78, 0.1)).normalized()
        hit = tree.ray_cast(Vector((s * x, -0.06, z)) + out, -out)[0]
        bead("Eye", head, hit - out * 0.003, (r, 0.014, r * 1.12), "Bead", (0, 0, s * 0.67))
        bead("Glint", head, hit + out * 0.011 + Vector((-0.005, 0, 0.011)), r * 0.3, "BlossomCream")


def build():
    root = node("ANIM_hare_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, 0.18), root)
    head = node("ANIM_head", (0, 0, 0.49), body)
    ears = node("ANIM_ears", (0, 0.03, 0.74), head)
    arm_l = node("ANIM_arm_L", (0.12, -0.01, 0.42), body)
    arm_r = node("ANIM_arm_R", (-0.12, -0.01, 0.42), body)
    leg_l = node("ANIM_leg_L", (0.08, 0.02, 0.18), root)
    leg_r = node("ANIM_leg_R", (-0.08, 0.02, 0.18), root)

    def tunic(p, _n):
        crease = 0.5 + 0.5 * math.sin(math.atan2(p.y, p.x) * 11)
        c = mix(SAGE, (1.0, 0.96, 0.84), 0.16 * step(0.3, 0.46, p.z))
        c = mix(c, (0.3, 0.3, 0.22), 0.2 * crease * step(0.32, 0.18, p.z))
        # Belt line and a soft open neck, both only paint.
        c = mix(c, LEATHER, step(0.017, 0.011, abs(p.z - 0.3)))
        return mix(c, PALE, step(0.0, 0.02, p.z - 0.4 - abs(p.x) * 1.3) * step(-0.06, -0.08, p.y))

    clay("Tunic", body, [ball((0, 0.01, 0.36), (0.128, 0.115, 0.14)), ball((0, 0.015, 0.23), (0.168, 0.155, 0.075)), ball((0, 0, 0.47), (0.088, 0.08, 0.06))],
         tunic, M, tris=620, soften=10, surface="garment")
    clay("Scut", body, [ball((0, 0.175, 0.235), (0.055, 0.055, 0.06))], PALE, M, tris=110)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [ball((s * 0.09, 0.03, 0.14), (0.08, 0.1, 0.085)), limb((s * 0.09, 0.05, 0.1, 0.05), (s * 0.095, 0.03, 0.04, 0.038), (s * 0.1, -0.07, 0.035, 0.036), (s * 0.105, -0.15, 0.032, 0.036))],
             lambda p, _n: mix(FUR, PALE, step(-0.06, -0.14, p.y)), M, tris=230)

    def face(p, n):
        x = abs(p.x)
        c = mix(FUR, DARK, 0.35 * step(0.66, 0.74, p.z) * step(0.09, 0.03, x))
        c = mix(c, PALE, step(0.575, 0.55, p.z + p.y * 0.1) * step(0.04, -0.03, p.y))
        ring = math.hypot(x - 0.104, (p.z - 0.65) * 0.95)
        c = mix(c, PALE, 0.8 * step(0.056, 0.044, ring) * step(0.0, -0.05, p.y))
        return mix(c, PALE, 0.7 * step(-0.18, -0.205, p.y) * step(0.045, 0.03, x))

    skin = clay("Head", head, [
        ball((0, 0, 0.625), (0.138, 0.145, 0.135)), ball((0, 0.01, 0.52), (0.09, 0.085, 0.07)),
        *both(ball((0.068, -0.075, 0.565), (0.08, 0.085, 0.066))),
        limb((0, -0.09, 0.605, 0.092), (0, -0.145, 0.59, 0.076), (0, -0.17, 0.585, 0.066)),
    ], face, M, tris=1150, voxel=0.0095, soften=8)
    bead("Nose", head, (0, -0.232, 0.612), (0.025, 0.016, 0.018), "Bead")
    eyes(head, skin, 0.1, 0.65, 0.031)

    def ear(p, n):
        axis = 0.055 + (p.z - 0.74) * 0.3
        inner = step(-0.05, -0.35, n.y) * step(0.034, 0.024, abs(abs(p.x) - axis)) * step(0.76, 0.8, p.z) * step(1.0, 0.95, p.z)
        return mix(mix(FUR, DARK, step(0.965, 1.0, p.z)), PINK, inner)

    clay("Ears", ears, both(ball((0.103, 0.05, 0.9), (0.054, 0.03, 0.155), (-0.12, 0.29, 0)), limb((0.055, 0.02, 0.72, 0.034), (0.075, 0.035, 0.8, 0.036))),
         ear, M, tris=640, voxel=0.0085, soften=6)

    cuff = lambda p, _n: SAGE if p.y > -0.075 else FUR
    clay("ArmL", arm_l, [limb((0.105, -0.01, 0.42, 0.05), (0.17, -0.055, 0.34, 0.044), (0.15, -0.13, 0.3, 0.04))], cuff, M, tris=220, soften=8, surface="garment")
    clay("ArmR", arm_r, [limb((-0.105, -0.01, 0.42, 0.05), (-0.21, -0.06, 0.45, 0.044), (-0.25, -0.14, 0.645, 0.042))], cuff, M, tris=240, soften=8, surface="garment")

    # The lantern hangs from the raised paw.
    lx, ly = -0.262, -0.165
    rod("Ring", arm_r, (lx, ly, 0.595), (lx, ly, 0.660), 0.013, 0.013, IRON, M, sides=6)
    rod("Cap", arm_r, (lx, ly, 0.560), (lx, ly, 0.610), 0.074, 0.02, IRON, M, sides=6)
    rod("Glass", arm_r, (lx, ly, 0.450), (lx, ly, 0.562), 0.05, 0.056, (0, 0, 0), "LanternGlow", sides=6)
    rod("Base", arm_r, (lx, ly, 0.425), (lx, ly, 0.455), 0.068, 0.062, IRON, M, sides=6)
    for i in range(6):
        a = i * math.tau / 6
        dx, dy = math.cos(a), math.sin(a)
        rod("Bar", arm_r, (lx + dx * 0.054, ly + dy * 0.054, 0.445), (lx + dx * 0.06, ly + dy * 0.06, 0.570), 0.008, 0.008, IRON, M, sides=4)
    node("SOCKET_halo_lantern", (lx, ly, 0.505), arm_r)

    nodes = dict(root=root, body=body, head=head, ears=ears, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r)
    clips = biped_clips(bounce=0.055, sway=4, stride=34, lean=5, walk_frames=20)
    z = (0, 0, 0)
    clips["idle"][1]["ears"] = [(1, z, z), (9, z, (0, 0, 0)), (12, z, (7, 4, 0)), (15, z, z), (32, z, (-4, 0, 0)), (49, z, z)]
    clips["walk"][1]["ears"] = [(1, z, (-3, 0, 0)), (6, z, (-13, 0, 0)), (11, z, (-3, 0, 0)), (16, z, (-13, 0, 0)), (21, z, (-3, 0, 0))]
    clips["attack"] = (22, {
        "root": [(1, z, z), (6, (0, 0.03, -0.02), (-6, 0, 0)), (10, (0, -0.09, 0.05), (10, 0, 0)), (15, (0, -0.05, 0), (4, 0, 0)), (22, z, z)],
        "ears": [(1, z, z), (6, z, (8, 0, 0)), (10, z, (-16, 0, 0)), (22, z, z)],
        "arm_R": [(1, z, z), (6, z, (22, 0, 0)), (10, (0, -0.02, 0.03), (-26, 0, 8)), (15, z, (-14, 0, 4)), (22, z, z)],
        "arm_L": [(1, z, z), (6, z, (-14, 0, 0)), (10, z, (26, 0, 0)), (22, z, z)],
    })
    return nodes, clips


if __name__ == "__main__":
    build_unit("hare", build, size=0.72)
