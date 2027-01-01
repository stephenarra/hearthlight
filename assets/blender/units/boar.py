"""Bristle Boar: a wedge of shoulder on small hooves, under a worn mustard blanket."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import _finish, ball, bead, both, build_unit, clay, hollow, limb, mix, node, rgb, soaked, step
from _lib.geometry import link_obj


FUR, DARK, PALE = rgb("#786E68"), rgb("#4D4241"), rgb("#B7A48C")
SNOUT, HORN, MUSTARD = rgb("#9C7470"), rgb("#F3E8D0"), rgb("#A38446")
INK = rgb("#2B2A31")
M = "RaiderPainted"


def blanket(parent, rows, cols=14, thickness=0.018):
    """Cloth laid across a back. Rows run nose to tail: (y, centre z, radius_x, radius_z, half arc in degrees)."""
    bm = bmesh.new()
    grid = []
    fine = []
    for a, b in zip(rows, rows[1:]):
        fine += [tuple(a[i] + (b[i] - a[i]) * t for i in range(5)) for t in (0, 0.5)]
    rows = fine + [rows[-1]]
    for r, (y, cz, rx, rz, half) in enumerate(rows):
        line = []
        for c in range(cols + 1):
            u = c / cols * 2 - 1
            a = math.radians(90 - half * u)
            wave = 0.014 * math.sin(c * 1.7 + r * 0.25) * u * u
            worn = 0.012 * math.sin(c * 1.9 + 0.5) if r in (0, len(rows) - 1) else 0.0
            line.append(bm.verts.new((math.cos(a) * (rx + wave), y + worn, cz + math.sin(a) * (rz + wave))))
        grid.append(line)
    for r in range(len(rows) - 1):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thickness)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new("Blanket")
    bm.to_mesh(mesh)
    bm.free()

    def paint(p, _n):
        # Faded on top, with one darker woven stripe near each hem.
        c = mix(MUSTARD, (1, 0.95, 0.82), 0.22 * step(0.36, 0.48, p.z))
        stripe = step(0.024, 0.016, min(abs(p.y - rows[1][0]), abs(p.y - rows[-2][0])))
        c = mix(c, rgb("#8E6A4C"), 0.75 * stripe)
        # Ink has climbed the hems.
        return soaked(c, INK, max(0.235 - p.z, p.y - 0.25), p, 0.045)

    return _finish(link_obj(bpy.data.objects.new("Blanket", mesh)), parent, paint, M, "garment")


def bristles(name, parent, spine, tris):
    """One jagged mane: fat tufts melted together, dark at the root and pale at the tip."""
    shapes = [limb(*[(0, y, z - 0.02, 0.036) for y, z, _ in spine])]
    for y, z, h in spine:
        shapes.append(limb((0, y - 0.01, z, 0.036), (0, y + h * 0.3, z + h * 0.6, 0.024), (0, y + h * 0.75, z + h, 0.007)))

    clay(name, parent, shapes, INK, M, tris=tris, voxel=0.009, soften=5)


def walk_and_charge():
    z = (0.0, 0.0, 0.0)

    def leg(a, lift):
        # Planted foot slides back, free foot swings through with a small lift.
        return [(1, z, (-a, 0, 0)), (7, z, (0, 0, 0)), (13, z, (a, 0, 0)), (19, (0, 0, lift), (0, 0, 0)), (25, z, (-a, 0, 0))]

    def leg_off(a, lift):
        return [(1, z, (a, 0, 0)), (7, (0, 0, lift), (0, 0, 0)), (13, z, (-a, 0, 0)), (19, z, (0, 0, 0)), (25, z, (a, 0, 0))]

    return {
        "idle": (49, {
            "body": [(1, z, z), (25, (0, 0, 0.007), (1, 0, 0)), (49, z, z)],
            "head": [(1, z, z), (14, z, (5, 0, 8)), (22, z, (8, 0, 7)), (34, z, (-2, 0, -7)), (49, z, z)],
            "tail": [(1, z, (0, 0, -16)), (13, z, (0, 0, 16)), (25, z, (0, 0, -16)), (37, z, (0, 0, 16)), (49, z, (0, 0, -16))],
        }),
        "walk": (25, {
            "body": [(1, z, (2, 0, 0)), (7, (0, 0, 0.018), (-1, 4, 3)), (13, z, (2, 0, 0)), (19, (0, 0, 0.018), (-1, -4, -3)), (25, z, (2, 0, 0))],
            "head": [(1, z, (6, 0, 0)), (7, z, (-3, 0, -4)), (13, z, (6, 0, 0)), (19, z, (-3, 0, 4)), (25, z, (6, 0, 0))],
            "tail": [(1, z, (0, 0, -18)), (13, z, (0, 0, 18)), (25, z, (0, 0, -18))],
            "leg_FL": leg(26, 0.03), "leg_BR": leg(24, 0.03), "leg_FR": leg_off(26, 0.03), "leg_BL": leg_off(24, 0.03),
        }),
        "attack": (22, {
            "root": [(1, z, z), (7, (0, 0.05, 0), (0, 0, 0)), (11, (0, -0.12, 0), z), (22, z, z)],
            "body": [(1, z, z), (7, (0, 0.01, -0.02), (7, 0, 0)), (11, (0, 0, 0.02), (-9, 0, 0)), (22, z, z)],
            "head": [(1, z, z), (7, z, (20, 0, 0)), (11, z, (-22, 0, 9)), (22, z, z)],
            "leg_FL": [(1, z, z), (7, z, (-16, 0, 0)), (11, (0, 0, 0.03), (-26, 0, 0)), (22, z, z)],
            "leg_FR": [(1, z, z), (7, z, (-10, 0, 0)), (11, (0, 0, 0.03), (-14, 0, 0)), (22, z, z)],
            "leg_BL": [(1, z, z), (7, z, (-10, 0, 0)), (11, z, (24, 0, 0)), (22, z, z)],
            "leg_BR": [(1, z, z), (7, z, (-10, 0, 0)), (11, z, (18, 0, 0)), (22, z, z)],
        }),
    }


def build():
    root = node("ANIM_boar_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.05, 0.2), root)
    head = node("ANIM_head", (0, -0.14, 0.36), body)
    tail = node("ANIM_tail", (0, 0.36, 0.34), body)
    legs = {k: node(f"ANIM_leg_{k}", (s * x, y, 0.2), root) for k, s, x, y in
            (("FL", 1, 0.105, -0.08), ("FR", -1, 0.105, -0.08), ("BL", 1, 0.085, 0.27), ("BR", -1, 0.085, 0.27))}

    # All weight in front, falling away to narrow hips.
    clay("Torso", body, [
        ball((0, -0.05, 0.34), (0.2, 0.19, 0.195)), ball((0, 0.12, 0.31), (0.165, 0.17, 0.155)), ball((0, 0.26, 0.29), (0.13, 0.125, 0.125)),
    ], lambda p, _n: soaked(mix(FUR, DARK, 0.5), INK, max(p.y + 0.06, 0.29 - p.z, p.z - 0.47), p), M, tris=850)
    for key, leg in legs.items():
        x, y = leg["at"][0], leg["at"][1]
        clay("Leg", leg, [limb((x, y, 0.21, 0.07), (x, y - 0.005, 0.1, 0.044), (x, y - 0.012, 0.03, 0.042)), ball((x, y - 0.024, 0.026), (0.047, 0.056, 0.028))],
             INK, M, tris=170)

    def face(p, _n):
        x = abs(p.x)
        c = mix(FUR, PALE, step(-0.24, -0.32, p.y) * step(0.32, 0.27, p.z + 0.5 * (p.y + 0.3)))
        c = mix(c, DARK, 0.6 * step(0.045, 0.02, math.hypot((x - 0.085), (p.y + 0.29) * 0.8)) * step(0.3, 0.34, p.z))
        c = mix(c, SNOUT, step(-0.432, -0.446, p.y))
        if p.z > 0.47 and x > 0.07:
            c = mix(c, INK, step(0.5, 0.56, p.z))
        c = mix(c, INK, hollow(p, 0.088, 0.39, 0.05, 0.03, 0.4) * step(-0.22, -0.26, p.y))
        return soaked(c, INK, p.y + 0.15, p, 0.02)

    clay("Head", head, [
        ball((0, -0.2, 0.37), (0.135, 0.13, 0.13)),
        *both(ball((0.07, -0.25, 0.32), (0.07, 0.085, 0.07)),
              limb((0.08, -0.13, 0.45, 0.045), (0.12, -0.115, 0.525, 0.042), (0.155, -0.105, 0.6, 0.01))),
        limb((0, -0.26, 0.335, 0.098), (0, -0.37, 0.285, 0.068), (0, -0.43, 0.268, 0.06)),
        ball((0, -0.446, 0.27), (0.072, 0.022, 0.062)),
    ], face, M, tris=1350, voxel=0.0085, soften=7)
    for s in (1, -1):
        bead("Nostril", head, (s * 0.024, -0.471, 0.268), (0.011, 0.006, 0.015), "Bead")
        bead("Eye", head, (s * 0.09, -0.302, 0.385), (0.021, 0.012, 0.0095), "RaiderEye", (0.3, -s * 0.42, s * 0.6))
        clay("Tusk", head, [limb((s * 0.05, -0.385, 0.245, 0.02), (s * 0.095, -0.415, 0.255, 0.019), (s * 0.108, -0.425, 0.325, 0.006))], HORN, M, tris=110, voxel=0.007, soften=4, surface="plain")

    bristles("Mane", body, [(-0.17, 0.48, 0.12), (-0.115, 0.51, 0.15), (-0.055, 0.525, 0.165), (0.005, 0.52, 0.15), (0.06, 0.5, 0.11)], 520)
    bristles("Forelock", head, [(-0.265, 0.45, 0.055), (-0.215, 0.475, 0.1)], 240)
    blanket(body, [(0.05, 0.31, 0.205, 0.215, 104), (0.13, 0.3, 0.19, 0.19, 106), (0.21, 0.295, 0.172, 0.166, 106), (0.29, 0.285, 0.155, 0.148, 100)])
    clay("Tail", tail, [limb((0, 0.35, 0.34, 0.018), (0.02, 0.4, 0.32, 0.013), (0.03, 0.42, 0.25, 0.013)), ball((0.03, 0.42, 0.23), (0.02, 0.02, 0.035))], INK, M, tris=130, voxel=0.007, soften=4)

    # Head down, about to charge.
    head.location.z -= 0.03

    return dict(root=root, body=body, head=head, tail=tail, **{f"leg_{k}": v for k, v in legs.items()}), walk_and_charge()


if __name__ == "__main__":
    build_unit("boar", build, size=1.0)
