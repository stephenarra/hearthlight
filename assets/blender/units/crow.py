"""Crow: a berry thief on ragged blue-grey wings. Also home to the feather helpers the two bird bosses share."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import _finish, ball, bead, build_unit, clay, limb, mix, node, rgb, rod, step
from _lib.geometry import link_obj


INK, SLATE, MIST = rgb("#5B5A66"), rgb("#858793"), rgb("#CBC9C6")
HORN, BERRY, TWIG = rgb("#C9AE84"), rgb("#B8584F"), rgb("#94765A")
M = "RaiderPainted"


def along(stations, u: float) -> Vector:
    """Smooth curve through evenly spaced stations."""
    x = max(0.0, min(1.0, u)) * (len(stations) - 1)
    i = min(int(x), len(stations) - 2)
    t = x - i
    p = [Vector(stations[max(0, min(len(stations) - 1, k))]) for k in (i - 1, i, i + 1, i + 2)]
    return 0.5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t**3)


def fan(name, parent, roots, tips, feathers, color, notch=(0.1, 0.1), span=(0.0, 1.0), rows=(0, 0.2, 0.5, 0.78, 1),
        thick=(0.02, 0.006), side=1, lift=0.0, facing=(0, 0, 1), surface="fur", ragged=0.05, center=None):
    """One slab of overlapping feathers with a scalloped edge. Color gets (u, v, f): along the row, down the
    feather, and across it (0 and 1 are the gaps, 0.5 the quill). Facing is the outer side; a ring faces away from
    its center instead."""
    us = [(k + f) / feathers for k in range(feathers) for f in (0, 0.25, 0.5, 0.75)] + [1.0]
    us = [span[0] + (span[1] - span[0]) * u for u in us]
    bm = bmesh.new()
    layers, paints = ([], []), []

    def place(u, v):
        return along(roots, u).lerp(along(tips, u), v)

    for face in (0, 1):
        for c, u in enumerate(us):
            f = (c % 4) / 4
            deep = notch[0] + (notch[1] - notch[0]) * u
            reach = 1 - deep * abs(2 * f - 1) ** 1.7 - ragged * (0.5 + 0.5 * math.sin((c // 4) * 2.4 + 1)) * (f > 0)
            across = place(min(1, u + 0.01), 0.5) - place(max(0, u - 0.01), 0.5)
            normal = across.cross(place(u, 1) - place(u, 0)).normalized()
            ref = Vector(facing) if center is None else place(u, 0.5) - Vector(center)
            if normal.dot(ref) < 0:
                normal.negate()
            line = []
            for v in rows:
                half = thick[0] + (thick[1] - thick[0]) * v ** 0.6
                if v == 0:
                    half *= 0.55
                quill = 0.35 * half * (1 - abs(2 * f - 1)) * min(1, v * 3)
                p = place(u, v * reach) + normal * (lift + quill + (half if face == 0 else -half))
                line.append(bm.verts.new((p.x * side, p.y, p.z)))
                paints.append(color(u, v, f) if face == 0 else mix(color(u, v, f), (0.36, 0.33, 0.38), 0.18))
            layers[face].append(line)
    top, under = layers
    n, r = len(us) - 1, len(rows) - 1
    for c in range(n):
        for k in range(r):
            bm.faces.new((top[c][k], top[c + 1][k], top[c + 1][k + 1], top[c][k + 1]))
            bm.faces.new((under[c][k], under[c][k + 1], under[c + 1][k + 1], under[c + 1][k]))
        bm.faces.new((top[c][0], under[c][0], under[c + 1][0], top[c + 1][0]))
        bm.faces.new((top[c][r], top[c + 1][r], under[c + 1][r], under[c][r]))
    for k in range(r):
        bm.faces.new((top[0][k], top[0][k + 1], under[0][k + 1], under[0][k]))
        bm.faces.new((top[n][k], under[n][k], under[n][k + 1], top[n][k + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    colors = iter(paints)
    return _finish(link_obj(bpy.data.objects.new(name, mesh)), parent, lambda _p, _n: next(colors), M, surface)


def wings(nodes, body, roots, tips, shoulder, wrist, flight, coverts, arm=4, hand=5, split=0.57, fingers=0.5, thick=(0.02, 0.006)):
    """Two-jointed wings: long flight feathers under shorter rows of coverts. Coverts are (reach, color) pairs."""
    for s, k in ((1, "L"), (-1, "R")):
        wing = node(f"ANIM_wing_{k}", (s * shoulder[0], *shoulder[1:]), body)
        tip = node(f"ANIM_tip_{k}", (s * wrist[0], *wrist[1:]), wing)
        for joint, count, span, drop, notch in ((wing, arm, (0, split + 0.03), 0, (0.1, 0.22)), (tip, hand, (split - 0.03, 1), 0.004, (0.1, fingers))):
            fan("Flight", joint, roots, tips, count, flight, notch=notch, span=span, side=s, lift=-drop, thick=thick)
            for i, (reach, color) in enumerate(coverts):
                ends = [Vector(a).lerp(Vector(b), reach) for a, b in zip(roots, tips)]
                fan("Covert", joint, roots, ends, count - (count > 4) * 2, color, span=span, side=s, lift=thick[0] * 0.7 * (i + 1) - drop, rows=(0, 0.35, 0.72, 1), thick=(thick[0] * 0.9, thick[1]))
        nodes[f"wing_{k}"], nodes[f"tip_{k}"] = wing, tip


def feather_paint(gap, vane, edge, tip=0.0):
    """Dark in the gaps, pale down the quill, with a washed hem."""
    def color(_u, v, f):
        c = mix(gap, vane, step(0.0, 0.5, 1 - abs(2 * f - 1)))
        c = mix(c, edge, 0.5 * step(0.4, 1.0, 1 - abs(2 * f - 1)) * step(0.2, 0.7, v))
        return mix(c, edge, tip * step(0.72, 1.0, v))
    return color


def flap_keys(end: int, beats: int, up: float, down: float, tip: float, bob: float, pitch: float = 0.0, bank: float = 0.0, tail: float = 8.0) -> dict:
    """Looping wingbeat: the arm leads, the wingtip trails, and the body rides up on each downstroke."""
    keys: dict[str, list] = {k: [] for k in ("root", "body", "head", "wing_L", "wing_R", "tip_L", "tip_R", "tail", "feet")}
    steps = beats * 4
    for i in range(steps + 1):
        frame, phase = 1 + (end - 1) * i / steps, i * math.tau / 4
        lift, late = math.cos(phase), math.cos(phase - math.pi / 2)
        roll = bank * math.sin(math.tau * i / steps)
        arm = (up - down) / 2 + (up + down) / 2 * lift
        hand = tip * late * -1
        z = (0.0, 0.0, 0.0)
        keys["root"].append((frame, (0, 0, -bob * lift), (0, roll, 0)))
        keys["body"].append((frame, z, (pitch + 2.5 * late, 0, 0)))
        keys["head"].append((frame, (0, 0, 0), (-pitch - 2.5 * late, -roll * 0.7, roll)))
        for s, k in ((1, "L"), (-1, "R")):
            keys[f"wing_{k}"].append((frame, z, (0, -s * arm, 0)))
            keys[f"tip_{k}"].append((frame, z, (0, -s * hand, 0)))
        keys["tail"].append((frame, z, (tail * late, 0, -roll * 0.6)))
        keys["feet"].append((frame, z, (7 * late, roll * 0.8, 0)))
    return keys


def swoop_keys(end: int, back: float, drop: float, reach: float) -> dict:
    """Rear up with wings high, stoop onto the target, then beat back to height."""
    z, hit, wind = (0.0, 0.0, 0.0), round(end * 0.46), round(end * 0.3)
    keys = {
        "root": [(1, z, z), (wind, (0, back, drop * 0.5), (0, 0, 0)), (hit, (0, -reach, -drop), (0, 0, 0)), (end, z, z)],
        "body": [(1, z, z), (wind, z, (-26, 0, 0)), (hit, z, (24, 0, 0)), (end, z, z)],
        "head": [(1, z, z), (wind, z, (12, 0, 0)), (hit, z, (4, 0, 0)), (end, z, z)],
        "tail": [(1, z, z), (wind, z, (16, 0, 0)), (hit, z, (-20, 0, 0)), (end, z, z)],
        "feet": [(1, z, z), (wind, z, (14, 0, 0)), (hit, z, (-30, 0, 0)), (end, z, z)],
    }
    for s, k in ((1, "L"), (-1, "R")):
        keys[f"wing_{k}"] = [(1, z, z), (wind, z, (0, -s * 38, 0)), (hit, z, (0, s * 14, s * -16)), (end, z, z)]
        keys[f"tip_{k}"] = [(1, z, z), (wind, z, (0, -s * 14, 0)), (hit, z, (0, s * 10, s * -12)), (end, z, z)]
    return keys


def build():
    h = 0.95
    root = node("ANIM_crow_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0, h), root)
    head = node("ANIM_head", (0, -0.13, h + 0.04), body)
    tail = node("ANIM_tail", (0, 0.13, h), body)
    feet = node("ANIM_feet", (0, 0.03, h - 0.07), body)
    nodes = dict(root=root, body=body, head=head, tail=tail, feet=feet)

    def coat(p, n):
        # Scalloped rows of small feathers down the back.
        row = math.sin((p.y + 0.05 * abs(math.sin(p.x * 48))) * 95)
        return mix(mix(INK, SLATE, 0.45 + 0.35 * row), MIST, 0.35 * step(-0.2, -0.9, n.z))

    clay("Torso", body, [limb((0, -0.14, h + 0.02, 0.085), (0, -0.05, h, 0.108), (0, 0.07, h - 0.005, 0.09), (0, 0.17, h, 0.045))], coat, M, tris=620)

    wing_roots = [(0.04, -0.09, h + 0.045), (0.15, -0.15, h + 0.075), (0.26, -0.145, h + 0.11), (0.315, -0.10, h + 0.135)]
    wing_tips = [(0.07, 0.15, h + 0.03), (0.19, 0.17, h + 0.06), (0.34, 0.14, h + 0.115), (0.43, -0.045, h + 0.18)]
    flight = feather_paint(INK, SLATE, MIST)
    covert = feather_paint(INK, mix(INK, SLATE, 0.45), MIST, tip=0.75)
    wings(nodes, body, wing_roots, wing_tips, (0.06, 0, h + 0.045), (0.24, 0, h + 0.095), flight, [(0.52, covert)])

    fan("Tail", tail, [(-0.04, 0.13, h + 0.01), (0, 0.13, h + 0.02), (0.04, 0.13, h + 0.01)], [(-0.15, 0.37, h - 0.01), (0, 0.42, h + 0.01), (0.15, 0.37, h - 0.01)], 5, flight, notch=(0.2, 0.2), rows=(0, 0.35, 0.75, 1))

    def face(p, _n):
        c = mix(INK, SLATE, 0.35 + 0.3 * math.sin(p.y * 90 + abs(p.x) * 30))
        return mix(c, MIST, 0.45 * step(h + 0.075, h + 0.03, p.z) * step(-0.16, -0.2, p.y))

    clay("Head", head, [
        ball((0, -0.215, h + 0.095), (0.095, 0.105, 0.088)),
        limb((0, -0.11, h + 0.03, 0.082), (0, -0.19, h + 0.085, 0.08)),
        # Rumpled feathers at the nape.
        *[limb((x, -0.19, h + 0.145, 0.034), (x * 1.5, -0.115, h + 0.155 + z, 0.022), (x * 2.1, -0.07, h + 0.16 + z, 0.007)) for x, z in ((0, 0.012), (0.042, -0.01), (-0.042, -0.018))],
    ], face, M, tris=760, voxel=0.009, soften=7)
    clay("Beak", head, [limb((0, -0.285, h + 0.09, 0.05), (0, -0.36, h + 0.08, 0.036), (0, -0.425, h + 0.045, 0.012))],
         lambda p, _n: mix(HORN, INK, 0.5 * step(0.007, 0.0, abs(p.z - (h + 0.072) - (p.y + 0.3) * 0.25))), M, tris=260, voxel=0.008, soften=5, surface="plain")
    for s in (1, -1):
        bead("Eye", head, (s * 0.078, -0.274, h + 0.12), (0.027, 0.014, 0.016), "RaiderEye", (0.25, s * 0.35, s * 0.75))
        bead("Pupil", head, (s * 0.084, -0.287, h + 0.12), (0.009, 0.007, 0.013), "Bead")

    # The loot: a fat clutch of berries on a snapped twig.
    for s in (1, -1):
        rod("Shin", feet, (s * 0.04, 0.03, h - 0.07), (s * 0.03, 0.03, h - 0.19), 0.014, 0.012, HORN, M, sides=6)
    rod("Twig", feet, (-0.13, 0.03, h - 0.19), (0.13, 0.03, h - 0.2), 0.013, 0.009, TWIG, M, sides=6)
    for i, (x, y, z) in enumerate([(-0.085, 0.0, -0.24), (0.0, -0.02, -0.25), (0.085, 0.01, -0.245), (-0.045, 0.06, -0.3), (0.045, 0.055, -0.305)]):
        clay("Berry", feet, [ball((x, y, h + z), 0.052)], lambda p, n: mix(BERRY, (1, 0.86, 0.72), 0.22 * step(0.5, 1.0, n.z)), M, tris=80, soften=2, surface="garment")

    clips = {
        "idle": (49, flap_keys(49, 3, up=20, down=18, tip=12, bob=0.022, pitch=-6)),
        "walk": (15, flap_keys(15, 1, up=34, down=26, tip=20, bob=0.03, pitch=4, bank=3)),
        "attack": (22, swoop_keys(22, back=0.06, drop=0.14, reach=0.16)),
    }
    return nodes, clips


if __name__ == "__main__":
    build_unit("crow", build)
