"""Rootbound Brute: a very old bear the forest has started to keep. Bark on its arms, a sapling on its back."""

from __future__ import annotations

import math
import sys
from pathlib import Path

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from mathutils import Vector

from _lib.clay import ball, bead, both, build_unit, clay, limb, mix, node, rgb, rod, step


FUR, DARK, GREY = rgb("#A08069"), rgb("#6E574B"), rgb("#DCCFB8")
BARK, CRACK, SPLIT, CLAW = rgb("#7D6854"), rgb("#43352C"), rgb("#C2A57F"), rgb("#A58F78")
MOSS, FERN, LEAF = rgb("#A0A56C"), rgb("#7C8653"), rgb("#BDC57E")
ROOT = rgb("#8D6E58")
SHELF, RIM = rgb("#C98A5E"), rgb("#EBD0A4")
M = "RaiderPainted"


def moss_paint(p, n):
    clump = math.sin(p.x * 31 + 1.3) * math.sin(p.y * 29 + 0.4) * math.sin(p.z * 27)
    return mix(mix(FERN, MOSS, step(-0.35, 0.2, clump)), LEAF, 0.55 * step(0.1, 0.5, clump) * step(0.2, 0.8, n.z))


def bark_paint(slabs, top):
    """Each plate its own piece of wood: dark where plates meet and where one has cracked across, pale where it broke off.
    Moss creeps in from above `top`. Slabs are centre lines, top end first."""
    lines = []
    for slab in slabs:
        at = [Vector(q[:3]) for q in slab]
        lines.append([(at[k].lerp(at[k + 1], f / 6), (k + f / 6) / (len(at) - 1)) for k in range(len(at) - 1) for f in range(7)])

    def paint(p, n):
        near = sorted((min(((p - q).length, t) for q, t in line), i) for i, line in enumerate(lines))
        (d, t), i = near[0]
        across = 0.38 + 0.3 * ((i * 0.618) % 1.0)
        tone = ((i * 2 + (t > across)) * 0.381) % 1.0
        c = mix(BARK, CRACK, 0.34 * tone)
        c = mix(c, SPLIT, 0.8 * step(0.86, 0.98, t))
        c = mix(c, CRACK, 0.9 * max(step(0.03, 0.008, near[1][0][0] - d), step(0.07, 0.02, abs(t - across + 0.04 * math.sin(p.y * 60 + p.x * 50)))))
        return mix(c, MOSS, 0.9 * step(top, top + 0.06, p.z + 0.05 * math.sin(p.x * 23 + p.y * 31)) * step(-0.1, 0.5, n.z))

    return paint


def bark_sleeve(line, seed):
    """Uneven slabs of bark round a limb, no two the same width or length. Line is (x, y, z, radius) from the top down."""
    shapes = []
    for a, wide, up in ((0.2, 0.085, 0.05), (1.35, 0.06, -0.035), (2.3, 0.08, 0.02), (3.5, 0.07, 0.06), (4.5, 0.09, -0.02), (5.5, 0.062, 0.03)):
        a += seed * 0.4
        shapes.append([(x + math.cos(a) * (r - 0.02), y + math.sin(a) * (r - 0.02), z + up * (1 - 1.5 * k / (len(line) - 1)), wide * w) for k, ((x, y, z, r), w) in enumerate(zip(line, (0.55, 1.0, 1.0, 0.7)))])
    return [limb(*q) for q in shapes], bark_paint(shapes, 0.66)


def shoulder_bark(s):
    """Three broad slabs lapped over the shoulder, each broken off at its own length."""
    slabs = []
    for y, wide, low, out in ((-0.17, 0.085, 0.02, 0.0), (-0.02, 0.1, -0.07, 0.025), (0.11, 0.075, 0.07, -0.01)):
        tuck = 0.9 * (y + 0.055) ** 2
        slabs.append([(s * 0.27, y * 0.8, 1.08 - tuck, wide * 0.6), (s * 0.38, y, 1.055 - tuck, wide), (s * (0.48 + out), y, 0.95 - tuck, wide), (s * (0.525 + out - tuck), y - 0.01, 0.84 + low, wide * 0.8), (s * (0.545 + out - tuck), y - 0.02, 0.76 + low, wide * 0.35)])
    return [limb(*q) for q in slabs], bark_paint(slabs, 1.08)


def lumber():
    z = (0.0, 0.0, 0.0)
    # Weight rolls over each planted fist before the next step begins.
    return {
        "idle": (73, {
            "body": [(1, z, z), (37, (0, 0, 0.018), (-1.5, 0, 0)), (73, z, z)],
            "head": [(1, z, z), (22, z, (4, 0, 7)), (50, z, (2, 0, -6)), (73, z, z)],
            "sapling": [(1, z, (0, -3, 0)), (37, z, (2, 4, 0)), (73, z, (0, -3, 0))],
        }),
        "walk": (41, {
            "root": [(1, z, z), (11, (0.02, 0, 0.03), (0, 3, 0)), (21, z, z), (31, (-0.02, 0, 0.03), (0, -3, 0)), (41, z, z)],
            "body": [(1, z, (2, 0, 0)), (11, z, (0, 3, 5)), (21, z, (2, 0, 0)), (31, z, (0, -3, -5)), (41, z, (2, 0, 0))],
            "head": [(1, z, (5, 0, 0)), (11, z, (-2, -3, -5)), (21, z, (5, 0, 0)), (31, z, (-2, 3, 5)), (41, z, (5, 0, 0))],
            "arm_L": [(1, z, z), (11, z, (15, 0, 0)), (21, z, z), (31, (0, 0, 0.05), (-19, 0, 0)), (41, z, z)],
            "arm_R": [(1, z, z), (11, (0, 0, 0.05), (-19, 0, 0)), (21, z, z), (31, z, (15, 0, 0)), (41, z, z)],
            "leg_L": [(1, z, z), (11, (0, 0, 0.03), (-20, 0, 0)), (21, z, z), (31, z, (18, 0, 0)), (41, z, z)],
            "leg_R": [(1, z, z), (11, z, (18, 0, 0)), (21, z, z), (31, (0, 0, 0.03), (-20, 0, 0)), (41, z, z)],
            "sapling": [(1, z, (-4, 0, 0)), (11, z, (3, -7, 0)), (21, z, (-4, 0, 0)), (31, z, (3, 7, 0)), (41, z, (-4, 0, 0))],
        }),
        "attack": (22, {
            "body": [(1, z, z), (7, (0, 0.04, 0.05), (-19, 0, 0)), (11, (0, -0.05, -0.03), (9, 0, 0)), (22, z, z)],
            "head": [(1, z, z), (7, z, (4, 0, 0)), (11, z, (-9, 0, 0)), (22, z, z)],
            "arm_L": [(1, z, z), (7, z, (-72, 0, 0)), (11, z, (-22, 0, 0)), (22, z, z)],
            "arm_R": [(1, z, z), (7, z, (-82, 0, 0)), (11, z, (-18, 0, 0)), (22, z, z)],
            "sapling": [(1, z, z), (7, z, (12, 0, 0)), (11, z, (-16, 0, 0)), (15, z, (8, 0, 0)), (22, z, z)],
        }),
    }


def build():
    root = node("ANIM_brute_boss_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.24, 0.45), root)
    head = node("ANIM_head", (0, -0.27, 0.93), body)
    arm_l = node("ANIM_arm_L", (0.36, -0.08, 0.92), body)
    arm_r = node("ANIM_arm_R", (-0.36, -0.08, 0.92), body)
    leg_l = node("ANIM_leg_L", (0.2, 0.26, 0.4), root)
    leg_r = node("ANIM_leg_R", (-0.2, 0.26, 0.4), root)
    sapling = node("ANIM_sapling", (0.06, 0.13, 1.2), body)

    # A great hunched hill of a back, sloping to small hips.
    clay("Torso", body, [
        ball((0, 0.02, 0.88), (0.38, 0.31, 0.31)), ball((0, 0.17, 0.66), (0.33, 0.3, 0.3)), ball((0, 0.28, 0.47), (0.28, 0.24, 0.23)),
    ], lambda p, _n: mix(mix(FUR, GREY, 0.35 * step(-0.12, -0.26, p.y)), DARK, 0.6 * step(0.55, 0.3, p.z)), M, tris=900, voxel=0.022)
    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [limb((s * 0.19, 0.27, 0.4, 0.17), (s * 0.23, 0.22, 0.2, 0.135), (s * 0.235, 0.2, 0.1, 0.115)), ball((s * 0.24, 0.12, 0.07), (0.125, 0.18, 0.07))],
             lambda p, _n: mix(DARK, FUR, 0.8 * step(0.1, 0.35, p.z)), M, tris=300, voxel=0.02)

    def face(p, _n):
        x = abs(p.x)
        # Grey with age from the brow down, darker hollows round the eyes.
        c = mix(FUR, GREY, step(-0.46, -0.57, p.y + 0.12 * x))
        c = mix(c, GREY, 0.55 * step(0.06, 0.02, x) * step(1.03, 1.1, p.z))
        c = mix(c, DARK, 0.75 * step(0.075, 0.035, math.hypot(x - 0.115, (p.z - 1.055) * 1.1)) * step(-0.4, -0.45, p.y))
        return mix(c, DARK, 0.7 * step(1.18, 1.23, p.z) * step(0.12, 0.15, x))

    clay("Head", head, [
        ball((0, -0.38, 1.02), (0.225, 0.205, 0.18)), *both(ball((0.13, -0.42, 0.95), (0.12, 0.13, 0.11)), ball((0.17, -0.31, 1.18), (0.07, 0.045, 0.07))),
        limb((0, -0.48, 0.97, 0.135), (0, -0.6, 0.94, 0.1), (0, -0.67, 0.935, 0.08)),
    ], face, M, tris=1480, voxel=0.0145, soften=8)
    bead("Nose", head, (0, -0.745, 0.965), (0.06, 0.036, 0.042), "Bead")
    for s in (1, -1):
        # Heavy lids that droop at the outer corner: tired, not fierce.
        bead("Eye", head, (s * 0.105, -0.563, 1.058), (0.034, 0.018, 0.024), "RaiderEye", (0.2, -s * 0.22, s * 0.35))
        bead("Pupil", head, (s * 0.102, -0.58, 1.054), (0.013, 0.008, 0.017), "Bead")
        clay("Lid", head, [limb((s * 0.06, -0.572, 1.1, 0.018), (s * 0.11, -0.565, 1.092, 0.022), (s * 0.155, -0.535, 1.055, 0.016))], DARK, M, tris=90, soften=4)

    for arm, s in ((arm_l, 1), (arm_r, -1)):
        clay("Arm", arm, [limb((s * 0.34, -0.06, 0.92, 0.17), (s * 0.46, -0.14, 0.66, 0.135), (s * 0.47, -0.25, 0.4, 0.15), (s * 0.45, -0.32, 0.18, 0.135)), ball((s * 0.445, -0.37, 0.1), (0.145, 0.16, 0.1))],
             lambda p, _n: mix(DARK, FUR, step(0.1, 0.5, p.z)), M, tris=400, voxel=0.02)
        # Forearm sheathed in bark, held on by a root that climbed up from the ground.
        staves, grain = bark_sleeve([(s * 0.47, -0.215, 0.56, 0.115), (s * 0.47, -0.25, 0.44, 0.13), (s * 0.46, -0.29, 0.28, 0.135), (s * 0.45, -0.325, 0.14, 0.13)], s)
        clay("Gauntlet", arm, staves, grain, M, tris=580, voxel=0.0135, soften=4, surface="plain")
        clay("Root", arm, [limb(*[(s * (0.465 + math.cos(t) * r), -0.27 + (h - 0.35) * 0.3 + math.sin(t) * r, h, w) for t, h, r, w in
                                  ((-0.9, 0.09, 0.19, 0.036), (-0.2, 0.2, 0.185, 0.036), (0.8, 0.33, 0.185, 0.034), (2.2, 0.45, 0.17, 0.032), (3.6, 0.56, 0.165, 0.028), (4.9, 0.68, 0.165, 0.022), (5.9, 0.8, 0.16, 0.009))])],
             ROOT, M, tris=240, voxel=0.014, soften=3, surface="plain")
        slabs, split = shoulder_bark(s)
        clay("Pauldron", arm, slabs, split, M, tris=520, voxel=0.0135, soften=4, surface="plain")
        for k in (-1, 0, 1):
            rod("Claw", arm, (s * 0.445 + k * 0.075, -0.49, 0.075), (s * 0.445 + k * 0.08, -0.555, 0.03), 0.03, 0.011, CLAW, M, sides=6)

    # Moss: the one thing that is still green in the dark.
    clay("Moss", body, [
        ball((0, 0.1, 1.08), (0.29, 0.24, 0.13), (-0.35, 0, 0)), ball((0.13, 0.27, 0.9), (0.2, 0.17, 0.2)), ball((-0.13, 0.24, 0.95), (0.18, 0.16, 0.17)),
        ball((-0.24, 0.03, 1.07), (0.13, 0.13, 0.09)), ball((0.24, 0.02, 1.07), (0.13, 0.14, 0.09)), ball((0.03, 0.4, 0.7), (0.13, 0.09, 0.17)),
    ], moss_paint, M, tris=800, voxel=0.018, soften=5, surface="garment")
    for x, y, zz, r in ((-0.28, 0.3, 0.84, 0.1), (-0.27, 0.36, 0.72, 0.078), (-0.2, 0.43, 0.63, 0.06)):
        clay("Shelf", body, [ball((x, y, zz), (r, r, r * 0.34), (0.1, -0.15, 0))], lambda p, _n, x=x, y=y, r=r: mix(SHELF, RIM, step(0.6, 0.95, math.hypot(p.x - x, p.y - y) / r)), M, tris=110, soften=3, surface="plain")

    clay("Trunk", sapling, [limb((0.06, 0.13, 1.16, 0.034), (0.075, 0.14, 1.3, 0.024), (0.05, 0.15, 1.44, 0.014)), limb((0.072, 0.14, 1.29, 0.018), (0.13, 0.14, 1.36, 0.012), (0.17, 0.14, 1.41, 0.01))], BARK, M, tris=200, voxel=0.009, soften=4, surface="plain")
    for x, y, zz, dx, dy, dz in ((0.05, 0.15, 1.44, -0.05, 0.0, 0.11), (0.05, 0.15, 1.43, 0.08, -0.03, 0.09), (0.045, 0.15, 1.42, -0.12, -0.02, 0.03), (0.17, 0.14, 1.41, 0.12, 0.0, 0.04), (0.165, 0.14, 1.4, 0.05, -0.08, 0.05), (0.06, 0.15, 1.38, -0.02, 0.11, 0.05)):
        tip = lambda k: (x + dx * k, y + dy * k, zz + dz * k)
        clay("Leaf", sapling, [limb((*tip(0), 0.012), (*tip(0.55), 0.036), (*tip(1.05), 0.03), (*tip(1.5), 0.006))], mix(LEAF, MOSS, 0.4 * (dz < 0.06)), M, tris=74, voxel=0.01, soften=4, surface="garment")

    return dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, sapling=sapling), lumber()


if __name__ == "__main__":
    build_unit("brute_boss", build, asset_class="boss")
