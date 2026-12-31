"""The Lantern Thief: a stooped old raccoon under a yoke of stolen lanterns. (Internal ID: stoat_boss.)"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import _finish, ball, bead, both, build_unit, clay, limb, mix, node, rgb, rod, step
from _lib.geometry import link_obj


FUR, DARK, PALE = rgb("#A89A8C"), rgb("#6F5D55"), rgb("#F1E6D0")
RED, WOOD, TIN, GLASS = rgb("#A2564B"), rgb("#A07C5E"), rgb("#8F8A84"), rgb("#D9D6CB")
M = "RaiderPainted"

# The coat: (z, half width, half depth, how far back it sits), top to hem.
COAT = [(0.86, 0.17, 0.15, 0.02), (0.78, 0.27, 0.24, 0.03), (0.64, 0.32, 0.29, 0.05), (0.46, 0.345, 0.32, 0.07), (0.28, 0.37, 0.35, 0.09), (0.1, 0.4, 0.39, 0.11)]


def coat_point(u, v, out=0.0):
    """u runs round the back from his left hip to his right (0..1), v from collar to hem (0..1)."""
    k = min(len(COAT) - 1.001, v * (len(COAT) - 1))
    i, f = int(k), k - int(k)
    z, rx, ry, cy = (COAT[i][n] + (COAT[i + 1][n] - COAT[i][n]) * f for n in range(4))
    a = math.radians(-52 + 284 * u)
    fold = math.sin(u * 34.0) * 0.022 * v + out
    return math.cos(a) * (rx + fold), cy + math.sin(a) * (ry + fold), z


def cloth(name, parent, u0, u1, v0, v1, cols, rows, color, out=0.0, tatter=0.0, thick=0.018):
    """A piece of the coat, following its folds. Patches are the same cloth, a little proud of it."""
    bm = bmesh.new()
    grid = []
    for r in range(rows + 1):
        row = []
        for c in range(cols + 1):
            u, v = u0 + (u1 - u0) * c / cols, v0 + (v1 - v0) * r / rows
            x, y, z = coat_point(u, v, out)
            if r == rows:
                z += tatter * (0.5 + 0.5 * math.sin(c * 2.3 + 0.7))
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for r in range(rows):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    def paint(p, _n):
        u = (math.degrees(math.atan2(p.y - 0.07, p.x)) + 52) % 360 / 284
        crease = 0.5 - 0.5 * math.sin(u * 34.0)
        low = step(0.8, 0.1, p.z)
        return mix(mix(color, (1.0, 0.93, 0.8), 0.12 * (1 - low)), (0.24, 0.15, 0.2), 0.12 * low + 0.24 * crease * low)

    return _finish(link_obj(bpy.data.objects.new(name, mesh)), parent, paint, M, "garment")


def lantern(parent, x, y, top, s, lit=False):
    """A stolen lantern hanging from (x, y, top): ring, hat, glass, four bars and a foot."""
    at = lambda dz, dx=0.0, dy=0.0: (x + dx * s, y + dy * s, top - dz * s)
    rod("Cord", parent, at(-0.02), at(0.09), 0.011, 0.011, WOOD, M, sides=5)
    rod("Knob", parent, at(0.075), at(0.115), 0.022 * s, 0.032 * s, TIN, M, sides=8)
    rod("Hat", parent, at(0.185), at(0.105), 0.125 * s, 0.035 * s, TIN, M, sides=8)
    rod("Glass", parent, at(0.36), at(0.185), 0.066 * s, 0.078 * s, GLASS, "LanternGlow" if lit else M, sides=8)
    for i in range(4):
        a = math.tau * (i + 0.5) / 4
        rod("Bar", parent, at(0.37, math.cos(a) * 0.078, math.sin(a) * 0.078), at(0.18, math.cos(a) * 0.09, math.sin(a) * 0.09), 0.012, 0.012, TIN, M, sides=5)
    rod("Foot", parent, at(0.405), at(0.36), 0.1 * s, 0.092 * s, TIN, M, sides=8)


def build():
    root = node("ANIM_stoat_boss_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.04, 0.22), root)
    head = node("ANIM_head", (0, -0.08, 0.82), body)
    arm_l = node("ANIM_arm_L", (0.2, 0.0, 0.78), body)
    arm_r = node("ANIM_arm_R", (-0.2, 0.0, 0.78), body)
    leg_l = node("ANIM_leg_L", (0.13, 0.02, 0.25), root)
    leg_r = node("ANIM_leg_R", (-0.13, 0.02, 0.25), root)
    tail = node("ANIM_tail", (0, 0.24, 0.22), body)
    lamp = node("ANIM_lantern", (-0.68, 0.05, 0.93), body)
    loot = node("ANIM_loot", (0.64, 0.05, 0.93), body)

    def torso(p, _n):
        return mix(FUR, PALE, step(0.19, 0.13, abs(p.x)) * step(-0.06, -0.12, p.y))

    clay("Torso", body, [ball((0, 0.05, 0.36), (0.27, 0.25, 0.23)), ball((0, 0.02, 0.6), (0.22, 0.2, 0.2)), ball((0, 0.0, 0.76), (0.18, 0.16, 0.13))], torso, M, tris=620, voxel=0.016)
    cloth("Coat", body, 0, 1, 0, 1, 34, 8, RED, tatter=0.05)
    for u0, u1, v0, v1, tint in ((0.2, 0.32, 0.6, 0.82, 0.3), (0.53, 0.67, 0.36, 0.58, 0.22), (0.77, 0.87, 0.66, 0.88, 0.34)):
        cloth("Patch", body, u0, u1, v0, v1, 5, 3, mix(RED, rgb("#E3B48C"), tint + 0.2), out=0.014, thick=0.012)
    clay("Cowl", body, [limb(*[(math.cos(a) * 0.19, math.sin(a) * 0.16 - 0.01, 0.83 + 0.035 * math.sin(a), 0.062 + 0.018 * math.sin(a)) for a in [i * math.tau / 12 for i in range(13)]]),
                        limb((0, 0.13, 0.86, 0.09), (0, 0.24, 0.8, 0.085), (0, 0.31, 0.68, 0.05), (0, 0.33, 0.6, 0.014))],
         lambda p, _n: mix(RED, (1.0, 0.93, 0.8), 0.1 + 0.12 * step(0.8, 0.92, p.z)), M, tris=620, surface="garment")

    for leg, s in ((leg_l, 1), (leg_r, -1)):
        clay("Leg", leg, [limb((s * 0.13, 0.03, 0.26, 0.1), (s * 0.14, 0.01, 0.08, 0.075)), ball((s * 0.15, -0.06, 0.055), (0.088, 0.145, 0.055))], DARK, M, tris=230)

    # An old face: long pale brows, white cheeks, the mask gone smoky. Tipped up toward the board camera.
    def face(p, _n):
        x, zz = abs(p.x), p.z - (p.y + 0.2) * 0.12
        front = step(-0.17, -0.23, p.y)
        c = mix(FUR, PALE, front * step(1.06, 1.02, zz) * step(0.915, 0.945, zz + x * 0.22))
        c = mix(c, PALE, step(0.872, 0.845, zz) * step(-0.2, -0.26, p.y))
        mid = 0.915 - x * 0.24
        c = mix(c, DARK, step(0.07, 0.055, abs(zz - mid)) * step(0.022, 0.04, x) * step(-0.14, -0.2, p.y))
        c = mix(c, DARK, 0.75 * step(0.036, 0.022, x) * step(-0.32, -0.36, p.y) * step(0.835, 0.865, zz))
        if p.z > 1.045 and x > 0.09:
            c = mix(DARK, PALE, step(1.125, 1.145, p.z))
        return c

    clay("Head", head, [
        ball((0, -0.2, 0.885), (0.235, 0.205, 0.185)),
        *both(limb((0.12, -0.22, 0.85, 0.105), (0.215, -0.19, 0.815, 0.065), (0.285, -0.15, 0.755, 0.016)),
              limb((0.11, -0.25, 0.79, 0.07), (0.15, -0.25, 0.71, 0.014)),
              limb((0.05, -0.375, 0.965, 0.022), (0.12, -0.355, 0.985, 0.028), (0.19, -0.31, 0.985, 0.022), (0.235, -0.28, 0.965, 0.008)),
              limb((0.135, -0.18, 1.02, 0.072), (0.18, -0.16, 1.11, 0.044), (0.2, -0.155, 1.17, 0.014))),
        limb((0, -0.34, 0.85, 0.1), (0, -0.44, 0.835, 0.066), (0, -0.5, 0.83, 0.043)),
        limb((0, -0.36, 0.78, 0.05), (0, -0.37, 0.7, 0.014)),
    ], face, M, tris=1700, voxel=0.0105, soften=7)
    bead("Nose", head, (0, -0.542, 0.85), (0.042, 0.029, 0.031), "Bead")
    for s in (1, -1):
        bead("Eye", head, (s * 0.094, -0.397, 0.918), (0.038, 0.016, 0.025), "RaiderEye", (0.1, s * 0.34, s * 0.42))
        bead("Pupil", head, (s * 0.092, -0.414, 0.918), (0.0105, 0.007, 0.018), "Bead")

    pts = [(0, 0.22, 0.22, 0.07), (0.02, 0.42, 0.17, 0.115), (0.06, 0.62, 0.23, 0.15), (0.1, 0.73, 0.42, 0.155), (0.11, 0.71, 0.62, 0.125), (0.1, 0.63, 0.77, 0.075), (0.09, 0.56, 0.83, 0.016)]

    def rings(p, _n):
        # Bands follow the tail's own length.
        best = (9.0, 0.0)
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            d = [b[k] - a[k] for k in range(3)]
            t = max(0.0, min(1.0, sum((p[k] - a[k]) * d[k] for k in range(3)) / sum(k * k for k in d)))
            best = min(best, (sum((p[k] - a[k] - d[k] * t) ** 2 for k in range(3)), i + t))
        return mix(FUR, DARK, step(-0.15, 0.2, math.sin(best[1] * 4.9 - 0.8)))

    clay("Tail", tail, [limb(*pts)], rings, M, tris=1200, voxel=0.013)

    # Both paws hold the yoke, so the whole load swings when he does.
    for arm, s in ((arm_l, 1), (arm_r, -1)):
        clay("Sleeve", arm, [limb((s * 0.19, 0.0, 0.76, 0.09), (s * 0.31, -0.06, 0.7, 0.085), (s * 0.375, -0.06, 0.77, 0.082))],
             lambda p, _n: mix(RED, (0.24, 0.15, 0.2), 0.16 * step(0.76, 0.66, p.z)), M, tris=260, surface="garment")
        clay("Paw", arm, [limb((s * 0.37, -0.06, 0.76, 0.055), (s * 0.4, -0.03, 0.88, 0.05), (s * 0.405, 0.02, 0.955, 0.056), (s * 0.405, 0.08, 0.95, 0.04))], DARK, M, tris=230)

    clay("Yoke", body, [limb((-0.76, 0.06, 0.965, 0.026), (-0.62, 0.05, 0.945, 0.032), (-0.3, 0.05, 0.965, 0.036), (0, 0.06, 1.0, 0.04), (0.3, 0.05, 0.955, 0.036), (0.6, 0.05, 0.945, 0.032), (0.8, 0.07, 1.0, 0.022)),
                        limb((-0.55, 0.05, 0.95, 0.024), (-0.6, 0.1, 1.05, 0.014)), limb((0.5, 0.05, 0.95, 0.026), (0.53, 0.0, 1.04, 0.016))],
         lambda p, _n: mix(WOOD, DARK, 0.35 * step(0.2, 0.9, math.sin(p.x * 46))), M, tris=560, soften=5, surface="plain")
    lantern(lamp, -0.68, 0.05, 0.93, 1.2, lit=True)
    lantern(loot, 0.72, 0.06, 0.94, 0.95)
    lantern(loot, 0.545, 0.02, 0.92, 0.72)

    flame = bpy.data.objects.new("SOCKET_halo_lantern", None)
    link_obj(flame)
    flame.parent = lamp
    flame.location = (0, 0, -0.33)

    nodes = dict(root=root, body=body, head=head, arm_L=arm_l, arm_R=arm_r, leg_L=leg_l, leg_R=leg_r, tail=tail, lamp=lamp, loot=loot)
    return nodes, clips()


def clips():
    """Slow and burdened: the lanterns always arrive half a beat after he does."""
    z = (0.0, 0.0, 0.0)
    up = (0, 0, 0.022)
    return {
        "idle": (61, {
            "body": [(1, z, z), (31, (0, 0, -0.008), (2, 0, 1.5)), (61, z, z)],
            "head": [(1, z, z), (17, z, (1, 0, 14)), (28, z, (1, 0, 14)), (44, z, (-2, 3, -12)), (61, z, z)],
            "tail": [(1, z, (0, 0, -7)), (31, z, (4, 0, 8)), (61, z, (0, 0, -7))],
            "lamp": [(1, z, (0, -4, 0)), (31, z, (2, 4, 0)), (61, z, (0, -4, 0))],
            "loot": [(1, z, (0, 3, 0)), (31, z, (-2, -4, 0)), (61, z, (0, 3, 0))],
        }),
        "walk": (37, {
            "root": [(1, z, z), (10, up, (0, -4, 0)), (19, z, z), (28, up, (0, 4, 0)), (37, z, z)],
            "body": [(1, z, (3, 0, 0)), (10, z, (5, 0, 6)), (19, z, (3, 0, 0)), (28, z, (5, 0, -6)), (37, z, (3, 0, 0))],
            "head": [(1, z, (-3, 0, 0)), (10, z, (-5, 3, -6)), (19, z, (-3, 0, 0)), (28, z, (-5, -3, 6)), (37, z, (-3, 0, 0))],
            "tail": [(1, z, (3, 0, -11)), (19, z, (-3, 0, 11)), (37, z, (3, 0, -11))],
            "leg_L": [(1, z, z), (10, (0, 0, 0.025), (-26, 0, 0)), (19, z, z), (28, z, (22, 0, 0)), (37, z, z)],
            "leg_R": [(1, z, z), (10, z, (22, 0, 0)), (19, z, z), (28, (0, 0, 0.025), (-26, 0, 0)), (37, z, z)],
            "lamp": [(1, z, (-9, 6, 0)), (10, z, (4, 9, 0)), (19, z, (9, -6, 0)), (28, z, (-4, -9, 0)), (37, z, (-9, 6, 0))],
            "loot": [(1, z, (9, 6, 0)), (10, z, (-4, 9, 0)), (19, z, (-9, -6, 0)), (28, z, (4, -9, 0)), (37, z, (9, 6, 0))],
        }),
        # Winds up over one shoulder, then swings the lit end round like a flail.
        "attack": (28, {
            "root": [(1, z, z), (9, (0, 0.06, 0.0), (-5, 0, 0)), (13, (0, -0.12, 0), (9, 0, 0)), (17, (0, -0.1, 0), (6, 0, 0)), (28, z, z)],
            "body": [(1, z, z), (9, z, (-3, 0, -34)), (13, z, (6, 0, 44)), (17, z, (5, 0, 50)), (28, z, z)],
            "head": [(1, z, z), (9, z, (0, 0, 28)), (13, z, (-6, 0, -34)), (17, z, (-6, 0, -36)), (28, z, z)],
            "tail": [(1, z, z), (9, z, (0, 0, 20)), (14, z, (0, 0, -26)), (28, z, z)],
            "lamp": [(1, z, z), (9, z, (-18, 10, 0)), (13, z, (30, 42, 0)), (18, z, (-22, 30, 0)), (23, z, (12, -10, 0)), (28, z, z)],
            "loot": [(1, z, z), (9, z, (16, -10, 0)), (13, z, (-26, -34, 0)), (18, z, (18, -20, 0)), (23, z, (-10, 8, 0)), (28, z, z)],
        }),
    }


if __name__ == "__main__":
    build_unit("stoat_boss", build, size=1.0, asset_class="boss")
