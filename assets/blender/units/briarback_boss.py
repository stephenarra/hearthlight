"""The Pale Stag: gaunt and faded to bare paper, hawthorn threaded through his crown. (Internal ID: briarback_boss.)"""

from __future__ import annotations

import math
import sys
from pathlib import Path

from mathutils import Vector

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.clay import _spline, ball, bead, both, build_unit, clay, limb, mix, node, rgb, rod, step


BONE, FAWN, ROSE, HOOF = rgb("#EFE3CE"), rgb("#BDA183"), rgb("#8F7874"), rgb("#6E5D57")
HORN, BRIAR = rgb("#A58A6C"), rgb("#7F6259")
HIP, BLOOM, HEART = rgb("#B4483F"), rgb("#EBB9B4"), rgb("#D9A65A")
M = "RaiderPainted"

# One antler, his left: a long beam sweeping out and back, then its branches.
BEAM = [(0.065, -0.50, 1.17, 0.043), (0.16, -0.43, 1.28, 0.038), (0.34, -0.33, 1.36, 0.035), (0.53, -0.26, 1.47, 0.032), (0.63, -0.26, 1.64, 0.026), (0.58, -0.31, 1.82, 0.011)]
TINES = [
    [(0.09, -0.48, 1.21, 0.031), (0.15, -0.63, 1.24, 0.026), (0.17, -0.76, 1.36, 0.011)],
    [(0.26, -0.38, 1.33, 0.031), (0.30, -0.50, 1.45, 0.026), (0.28, -0.56, 1.62, 0.011)],
    [(0.42, -0.30, 1.41, 0.030), (0.40, -0.24, 1.58, 0.026), (0.34, -0.22, 1.76, 0.011)],
    [(0.52, -0.27, 1.46, 0.030), (0.69, -0.18, 1.49, 0.025), (0.81, -0.17, 1.60, 0.011)],
    [(0.62, -0.26, 1.60, 0.028), (0.74, -0.21, 1.71, 0.023), (0.77, -0.22, 1.83, 0.010)],
]


def wind(points, turns, gap, start=0.0, flip=1):
    """A bramble spiralling along a path."""
    path = _spline(points)
    out = []
    for i in range(0, len(path), max(1, len(path) // int(turns * 7))):
        at, r = path[i]
        along = (path[min(i + 1, len(path) - 1)][0] - path[max(0, i - 1)][0]).normalized()
        side = along.cross(Vector((0, 1, 0))).normalized()
        a = start + math.tau * turns * i / len(path)
        p = at + (side * math.cos(a) + along.cross(side) * math.sin(a)) * (r + gap)
        out.append((p.x * flip, p.y, p.z, 0.0135))
    return out


def blossom(parent, at, size, facing):
    """Five petals and a heart."""
    n = Vector(facing).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    at = Vector(at)
    petals = []
    for i in range(5):
        a = math.tau * i / 5
        petals.append(ball(at + (u * math.cos(a) + v * math.sin(a)) * size * 0.62, size * 0.46))
    clay("Bloom", parent, petals, BLOOM, M, tris=110, voxel=0.009, soften=2, surface="garment")
    clay("Heart", parent, [ball(at + n * size * 0.4, size * 0.3)], HEART, M, tris=40, voxel=0.009, soften=1, surface="garment")


def build():
    root = node("ANIM_briarback_boss_root", (0, 0, 0))
    body = node("ANIM_body", (0, 0.05, 0.72), root)
    neck = node("ANIM_neck", (0, -0.22, 0.80), body)
    head = node("ANIM_head", (0, -0.44, 1.07), neck)
    tail = node("ANIM_tail", (0, 0.52, 0.78), body)
    legs = {}
    for key, s, y in (("FL", 1, -0.2), ("FR", -1, -0.2), ("BL", 1, 0.4), ("BR", -1, 0.4)):
        upper = node(f"ANIM_leg_{key}", (s * 0.12, y, 0.68), root)
        legs[key] = (upper, node(f"ANIM_shin_{key}", (s * 0.125, y + (0.0 if y < 0 else 0.07), 0.36 if y < 0 else 0.38), upper), s, y)

    def hide(p, n):
        # Fawn along the spine, bare paper below, a few rib strokes where he has gone thin.
        c = mix(BONE, FAWN, 0.6 * step(-0.1, 0.9, n.z))
        c = mix(c, ROSE, 0.7 * step(0.05, 0.015, abs(p.x)) * step(0.5, 0.9, n.z))
        ribs = step(0.5, 0.95, math.sin((p.y + p.z * 0.25) * 74)) * step(-0.12, -0.06, p.y) * step(0.22, 0.14, p.y) * step(0.85, 0.77, p.z) * step(0.58, 0.64, p.z)
        c = mix(c, ROSE, 0.6 * ribs)
        c = mix(c, ROSE, 0.5 * step(-0.35, -0.9, n.z))
        # Old dapples on the haunch, nearly washed out.
        spot = math.sin(p.y * 58 + 1) * math.sin(p.z * 60 + p.y * 20)
        c = mix(c, BONE, 0.9 * step(0.35, 0.6, spot) * step(0.05, 0.4, n.z) * step(0.0, 0.12, p.y) * step(0.04, 0.06, abs(p.x)))
        return mix(c, BONE, step(0.5, 0.54, p.y))

    clay("Barrel", body, [
        limb((0, -0.24, 0.79, 0.165), (0, -0.05, 0.785, 0.152), (0, 0.18, 0.80, 0.108), (0, 0.38, 0.78, 0.138), (0, 0.48, 0.76, 0.105)),
        ball((0, -0.16, 0.88), (0.075, 0.16, 0.08)),
        *both(ball((0.095, 0.39, 0.74), (0.078, 0.12, 0.155)), ball((0.105, -0.2, 0.74), (0.066, 0.1, 0.15)), ball((0.07, 0.34, 0.89), 0.042)),
    ], hide, M, tris=1060, voxel=0.013, soften=9)

    def shank(p, _n):
        c = mix(ROSE, BONE, 0.45 + 0.55 * step(0.08, 0.34, p.z))
        return mix(HOOF, c, step(0.066, 0.08, p.z))

    for key, (upper, shin, s, y) in legs.items():
        if y < 0:
            clay("Upper", upper, [limb((s * 0.11, y, 0.74, 0.075), (s * 0.12, y + 0.01, 0.55, 0.05), (s * 0.125, y, 0.36, 0.045))], shank, M, tris=230)
            pts = [(s * 0.125, y, 0.37, 0.046), (s * 0.128, y + 0.005, 0.24, 0.034), (s * 0.13, y, 0.1, 0.035)]
        else:
            clay("Upper", upper, [limb((s * 0.11, y, 0.74, 0.1), (s * 0.125, y - 0.02, 0.57, 0.068), (s * 0.128, y + 0.07, 0.38, 0.044))], shank, M, tris=250)
            pts = [(s * 0.128, y + 0.07, 0.39, 0.046), (s * 0.13, y + 0.045, 0.24, 0.034), (s * 0.132, y + 0.03, 0.1, 0.035)]
        hx, hy = pts[-1][0], pts[-1][1]
        clay("Shin", shin, [limb(*pts), limb((hx, hy, 0.1, 0.036), (hx, hy - 0.03, 0.045, 0.045)), ball((hx, hy - 0.035, 0.03), (0.047, 0.062, 0.03))], shank, M, tris=260, voxel=0.0105, soften=7)

    # The mane hangs from jaw to chest in long separate locks.
    clay("Neck", neck, [limb((0, -0.17, 0.80, 0.155), (0, -0.30, 0.92, 0.115), (0, -0.40, 1.04, 0.092), (0, -0.45, 1.10, 0.085))],
         lambda p, n: mix(BONE, FAWN, step(-0.1, 0.8, n.z + n.y * 0.5)), M, tris=380)
    locks = [limb((0, -0.44, 1.0, 0.075), (0, -0.41, 0.85, 0.1), (0, -0.37, 0.72, 0.1), (0, -0.38, 0.55, 0.055), (0, -0.42, 0.40, 0.012))]
    for s in (1, -1):
        locks += [limb((s * 0.05, -0.40, 1.02, 0.055), (s * 0.11, -0.36, 0.86, 0.066), (s * 0.14, -0.37, 0.68, 0.05), (s * 0.13, -0.42, 0.49, 0.012)),
                  limb((s * 0.07, -0.33, 1.0, 0.05), (s * 0.145, -0.25, 0.86, 0.06), (s * 0.195, -0.26, 0.69, 0.044), (s * 0.2, -0.32, 0.54, 0.012)),
                  limb((s * 0.05, -0.27, 0.98, 0.05), (s * 0.14, -0.14, 0.87, 0.052), (s * 0.19, -0.11, 0.76, 0.032), (s * 0.2, -0.13, 0.68, 0.01))]
    clay("Mane", neck, locks, lambda p, n: mix(mix(ROSE, BONE, 0.82 + 0.15 * step(0.78, 0.5, p.z)), ROSE, 0.42 * step(0.3, 0.9, math.sin(p.x * 62 + p.z * 9))), M, tris=900, voxel=0.0115, soften=5)

    def face(p, n):
        x = abs(p.x)
        c = mix(FAWN, BONE, step(0.045, 0.02, x) * step(-0.47, -0.53, p.y))
        c = mix(c, BONE, step(1.09, 1.05, p.z) * step(-0.5, -0.56, p.y))
        # Hollow, sleepless shadow round the eye.
        c = mix(c, ROSE, 0.9 * step(0.06, 0.03, math.hypot(p.y + 0.555, (p.z - 1.115) * 1.3)) * step(0.045, 0.065, x))
        c = mix(c, ROSE, 0.6 * step(-0.73, -0.77, p.y))
        return mix(c, ROSE, 0.7 * step(0.12, 0.15, x) * step(0.3, -0.3, n.z - n.y))

    clay("Head", head, [
        ball((0, -0.49, 1.12), (0.098, 0.115, 0.098)),
        limb((0, -0.54, 1.10, 0.086), (0, -0.65, 1.045, 0.064), (0, -0.75, 0.995, 0.053), (0, -0.785, 0.98, 0.046)),
        *both(limb((0.075, -0.45, 1.15, 0.036), (0.15, -0.42, 1.165, 0.042), (0.215, -0.40, 1.15, 0.028), (0.26, -0.395, 1.125, 0.009))),
    ], face, M, tris=1050, voxel=0.0095, soften=6)
    bead("Nose", head, (0, -0.822, 0.992), (0.038, 0.022, 0.026), "Bead")
    for s in (1, -1):
        bead("Eye", head, (s * 0.079, -0.565, 1.118), (0.014, 0.032, 0.019), "RaiderEye", (0.35, 0, s * 0.28))
        bead("Pupil", head, (s * 0.09, -0.57, 1.117), (0.006, 0.009, 0.012), "Bead", (0.35, 0, s * 0.28))

    clay("Crown", head, both(limb(*BEAM), *[limb(*t) for t in TINES]),
         lambda p, _n: mix(HORN, BONE, 0.75 * step(1.42, 1.72, p.z)), M, tris=1240, voxel=0.0105, soften=4, surface="plain")

    # Hawthorn, wound through both sides and slung between them.
    sling = [(0.18, -0.44, 1.32, 0.0135), (0.09, -0.43, 1.27, 0.0135), (0.0, -0.44, 1.25, 0.0135), (-0.09, -0.43, 1.27, 0.0135), (-0.18, -0.44, 1.32, 0.0135)]
    clay("Briar", head, [limb(*wind(BEAM[1:4], 1.6, 0.01)), limb(*wind(BEAM[1:5], 2.0, 0.01, start=2.0, flip=-1)), limb(*sling),
                         limb((-0.53, -0.24, 1.46, 0.0135), (-0.57, -0.17, 1.38, 0.0135), (-0.55, -0.14, 1.27, 0.012), (-0.57, -0.14, 1.17, 0.009))], BRIAR, M, tris=800, voxel=0.0085, soften=2, surface="plain")
    for at in ((0.4, -0.35, 1.38), (0.52, -0.31, 1.49), (-0.22, -0.43, 1.33), (-0.57, -0.14, 1.15), (-0.55, -0.13, 1.27), (0.07, -0.465, 1.265)):
        clay("Hip", head, [ball(at, (0.028, 0.028, 0.032))], HIP, M, tris=44, voxel=0.0085, soften=2, surface="garment")
    for at, size, facing in (((0.24, -0.43, 1.355), 0.056, (0.1, -1, 0.9)), ((-0.44, -0.34, 1.43), 0.06, (-0.1, -1, 0.9)), ((-0.5, -0.2, 1.47), 0.048, (-0.2, 0.9, 0.7))):
        blossom(head, at, size, facing)

    clay("Tail", tail, [limb((0, 0.52, 0.80, 0.045), (0, 0.60, 0.74, 0.05), (0, 0.62, 0.64, 0.035), (0, 0.61, 0.57, 0.01))], lambda p, n: mix(BONE, FAWN, step(0, 0.7, n.y + n.z)), M, tris=160)

    nodes = dict(root=root, body=body, neck=neck, head=head, tail=tail)
    for key, (upper, shin, _s, _y) in legs.items():
        nodes[f"leg_{key}"], nodes[f"shin_{key}"] = upper, shin
    return nodes, clips()


def clips():
    z = (0.0, 0.0, 0.0)
    end, beats = 49, 12

    def cycle(f):
        return [(1 + (end - 1) * i // beats, *f((i / beats) % 1.0)) for i in range(beats + 1)]

    def leg(offset, reach):
        """Three fifths of the stride on the ground, two fifths swinging through."""
        def f(t):
            t = (t + offset) % 1.0
            swing = reach * (-1 + 2 * t / 0.6) if t < 0.6 else reach * math.cos((t - 0.6) / 0.4 * math.pi)
            return z, (swing, 0, 0)
        return f

    def shin(offset, fold):
        def f(t):
            t = (t + offset) % 1.0
            return z, (fold * math.sin((t - 0.6) / 0.4 * math.pi) if t > 0.6 else 0, 0, 0)
        return f

    walk = {
        "root": cycle(lambda t: ((0, 0, -0.012 + 0.012 * math.cos(t * 2 * math.tau)), (0, 1.6 * math.sin(t * math.tau), 0))),
        "body": cycle(lambda t: (z, (1.2 * math.sin(t * 2 * math.tau), 0, 1.5 * math.cos(t * math.tau)))),
        "neck": cycle(lambda t: (z, (4 + 4 * math.sin(t * 2 * math.tau + 0.6), 0, 0))),
        "head": cycle(lambda t: (z, (-2 - 3 * math.sin(t * 2 * math.tau + 0.2), 0, 3 * math.sin(t * math.tau)))),
        "tail": cycle(lambda t: (z, (4 * math.sin(t * 2 * math.tau), 0, 8 * math.sin(t * math.tau)))),
    }
    for key, off in (("BL", 0.0), ("FL", 0.75), ("BR", 0.5), ("FR", 0.25)):
        walk[f"leg_{key}"] = cycle(leg(off, 17))
        walk[f"shin_{key}"] = cycle(shin(off, 46 if key[0] == "F" else 34))
    return {
        "idle": (73, {
            "body": [(1, z, z), (37, (0, 0, 0.006), (0.6, 0, 0)), (73, z, z)],
            "neck": [(1, z, z), (28, z, (6, 0, 3)), (52, z, (-2, 0, -3)), (73, z, z)],
            "head": [(1, z, z), (24, z, (4, 0, 8)), (40, z, (4, 0, 8)), (58, z, (-3, 0, -7)), (73, z, z)],
            "tail": [(1, z, z), (37, z, (5, 0, 6)), (73, z, z)],
        }),
        "walk": (end, walk),
        # Draws up to his full height, one hoof raised, then brings the whole crown down.
        "attack": (32, {
            "root": [(1, z, z), (10, (0, 0.07, 0), z), (15, (0, -0.16, 0), z), (19, (0, -0.15, 0), z), (32, z, z)],
            "body": [(1, z, z), (10, (0, 0, 0.02), (-7, 0, 0)), (15, (0, 0, -0.03), (6, 0, 0)), (19, (0, 0, -0.03), (5, 0, 0)), (32, z, z)],
            "neck": [(1, z, z), (10, z, (-16, 0, 0)), (15, z, (27, 0, 0)), (19, z, (23, 0, 0)), (32, z, z)],
            "head": [(1, z, z), (10, z, (-6, 0, 8)), (15, z, (15, 0, -10)), (19, z, (10, 0, 8)), (32, z, z)],
            "tail": [(1, z, z), (10, z, (-10, 0, 0)), (15, z, (25, 0, 0)), (32, z, z)],
            "leg_FL": [(1, z, z), (10, z, (-38, 0, 0)), (15, z, (-16, 0, 0)), (19, z, (-14, 0, 0)), (32, z, z)],
            "shin_FL": [(1, z, z), (10, z, (74, 0, 0)), (15, z, (4, 0, 0)), (32, z, z)],
            "leg_FR": [(1, z, z), (10, z, (5, 0, 0)), (15, z, (10, 0, 0)), (32, z, z)],
            "leg_BL": [(1, z, z), (10, z, (5, 0, 0)), (15, z, (14, 0, 0)), (32, z, z)],
            "leg_BR": [(1, z, z), (10, z, (2, 0, 0)), (15, z, (9, 0, 0)), (32, z, z)],
        }),
    }


if __name__ == "__main__":
    build_unit("briarback_boss", build, size=0.95, asset_class="boss")
