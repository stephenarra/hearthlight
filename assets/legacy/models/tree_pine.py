"""
Unfaded Wood procedural storybook sculptural Pine / Spruce tree (Blender 5.3.1).

Three distinct silhouette variants:
  --variant 0  -> tree_pine     (tall stately storybook spruce)
  --variant 1  -> tree_pine_v1  (fuller, broad-skirted cedar/fir)
  --variant 2  -> tree_pine_v2  (slender, gracefully curving windswept highland pine)

Run headless:
  Blender --background --python assets/blender/foliage/tree_pine.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path
from typing import Callable

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    create_pebble,
    create_root,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_CLASS = "foliage"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood storybook pine/spruce tree GLB.")
    parser.add_argument(
        "--variant",
        type=int,
        default=0,
        choices=[0, 1, 2],
        help="Silhouette variant: 0=stately spruce, 1=broad cedar/fir, 2=windswept highland pine.",
    )
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _variant_spec(variant: int) -> dict:
    """Return sculptural silhouette & material spec for each tree variant."""
    if variant == 0:
        # Tall stately storybook spruce
        return {
            "asset_id": "tree_pine",
            "seed": 1042,
            "height": 2.84,
            "clear_trunk": 0.48,
            "trunk_r_base": 0.132,
            "trunk_r_top": 0.020,
            "lean_fn": lambda t: Vector((
                0.055 * math.sin(t * math.pi * 1.15),
                -0.032 * math.sin(t * math.pi * 1.65),
                0.0,
            )),
            "root_count": 4,
            "root_len": 0.28,
            "root_spread": 0.06,
            "tiers": [
                # (z_frac, outer_r, thickness, n_lobes, lobe_amp, droop, tip_curl, mat_name, wind_x, wind_y)
                (0.28, 0.62, 0.23, 10, 0.24, 0.25, 0.085, "PineNeedle", 0.00, 0.00),
                (0.41, 0.54, 0.22, 9,  0.25, 0.22, 0.075, "PineNeedleLight", 0.02, -0.01),
                (0.54, 0.46, 0.21, 8,  0.26, 0.20, 0.066, "PineNeedle", -0.01, 0.01),
                (0.66, 0.37, 0.19, 8,  0.25, 0.16, 0.055, "PineNeedleLight", 0.01, -0.01),
                (0.77, 0.27, 0.18, 7,  0.24, 0.13, 0.045, "PineNeedle", 0.00, 0.01),
                (0.87, 0.17, 0.16, 6,  0.22, 0.09, 0.035, "PineNeedleLight", 0.01, 0.00),
            ],
            "leader_height": 0.34,
            "leader_r": 0.105,
            "leader_tilt": (0.20, -0.14),
            "leader_mat": "PineNeedleLight",
            "fern_count": 6,
            "fern_len": 0.33,
            "pebble_count": 2,
            "moss_count": 2,
        }
    if variant == 1:
        # Fuller, slightly shorter broad-skirted cedar / fir
        return {
            "asset_id": "tree_pine_v1",
            "seed": 2087,
            "height": 2.48,
            "clear_trunk": 0.42,
            "trunk_r_base": 0.150,
            "trunk_r_top": 0.024,
            "lean_fn": lambda t: Vector((
                -0.035 * math.sin(t * math.pi * 1.1),
                0.025 * math.sin(t * math.pi * 1.5),
                0.0,
            )),
            "root_count": 4,
            "root_len": 0.32,
            "root_spread": 0.08,
            "tiers": [
                (0.28, 0.65, 0.27, 11, 0.21, 0.27, 0.095, "PineNeedle", 0.00, 0.00),
                (0.43, 0.57, 0.25, 10, 0.22, 0.24, 0.082, "PineNeedleLight", -0.02, 0.01),
                (0.58, 0.47, 0.23, 9,  0.23, 0.20, 0.070, "PineNeedle", 0.01, 0.02),
                (0.72, 0.36, 0.21, 8,  0.22, 0.16, 0.058, "PineNeedleLight", -0.01, -0.01),
                (0.85, 0.23, 0.18, 7,  0.21, 0.12, 0.044, "PineNeedle", 0.01, 0.00),
            ],
            "leader_height": 0.30,
            "leader_r": 0.115,
            "leader_tilt": (-0.16, 0.15),
            "leader_mat": "PineNeedleLight",
            "fern_count": 7,
            "fern_len": 0.36,
            "pebble_count": 3,
            "moss_count": 3,
        }
    # Variant 2: Slender, gracefully curving windswept highland pine
    return {
        "asset_id": "tree_pine_v2",
        "seed": 3191,
        "height": 2.76,
        "clear_trunk": 0.50,
        "trunk_r_base": 0.118,
        "trunk_r_top": 0.019,
        "lean_fn": lambda t: Vector((
            0.22 * (t ** 1.45) - 0.08 * math.sin(t * math.pi),
            0.065 * math.sin(t * math.pi * 1.3),
            0.0,
        )),
        "root_count": 3,
        "root_len": 0.30,
        "root_spread": 0.05,
        "tiers": [
            (0.28, 0.56, 0.21, 9,  0.27, 0.24, 0.080, "PineNeedle", 0.04, 0.01),
            (0.42, 0.49, 0.20, 8,  0.28, 0.21, 0.072, "PineNeedleLight", 0.06, 0.02),
            (0.56, 0.41, 0.19, 8,  0.27, 0.18, 0.064, "PineNeedle", 0.08, 0.01),
            (0.70, 0.32, 0.18, 7,  0.26, 0.14, 0.052, "PineNeedleLight", 0.09, -0.01),
            (0.83, 0.21, 0.16, 6,  0.25, 0.10, 0.040, "PineNeedle", 0.10, 0.01),
        ],
        "leader_height": 0.34,
        "leader_r": 0.095,
        "leader_tilt": (0.36, 0.08),
        "leader_mat": "PineNeedleLight",
        "fern_count": 5,
        "fern_len": 0.31,
        "pebble_count": 2,
        "moss_count": 2,
    }


def _trunk_center(t: float, height: float, lean_fn: Callable[[float], Vector]) -> Vector:
    offset = lean_fn(t)
    return Vector((offset.x, offset.y, t * height))


def _trunk_radius(t: float, r_base: float, r_top: float) -> float:
    # Gentle root flare near bottom, smooth graceful taper upward.
    flare = 1.0 + 0.32 * math.exp(-t * 14.0)
    core = r_base * ((1.0 - t) ** 0.78) + r_top * (t ** 0.85)
    return core * flare


def _build_trunk(
    name: str,
    height: float,
    r_base: float,
    r_top: float,
    lean_fn: Callable[[float], Vector],
    mat: bpy.types.Material,
    rng: random.Random,
    segs: int = 10,
    rings: int = 10,
) -> bpy.types.Object:
    bm = bmesh.new()
    ring_verts: list[list[bmesh.types.BMVert]] = []

    for r_idx in range(rings + 1):
        t = r_idx / rings
        # Extend bottom slightly to z=0.0 cleanly (flat grounded base).
        # Terminate cleanly inside the top whorl so trunk never pokes out of the apex leader.
        center = _trunk_center(t, height * 0.87, lean_fn)
        if r_idx == 0:
            center.z = 0.0
        radius = _trunk_radius(t, r_base, r_top)
        twist = t * 0.45
        verts_row = []
        for s_idx in range(segs):
            a = (s_idx / segs) * math.tau + twist
            bark_ripple = 1.0 + (0.045 if t < 0.35 else 0.02) * math.sin(a * 4.0 + t * 8.0)
            jitter = 1.0 + rng.uniform(-0.025, 0.025) if r_idx > 0 else 1.0
            rx = math.cos(a) * radius * bark_ripple * jitter
            ry = math.sin(a) * radius * bark_ripple * jitter
            verts_row.append(bm.verts.new((center.x + rx, center.y + ry, center.z)))
        ring_verts.append(verts_row)

    for r_idx in range(rings):
        row_a = ring_verts[r_idx]
        row_b = ring_verts[r_idx + 1]
        for s_idx in range(segs):
            ns = (s_idx + 1) % segs
            bm.faces.new((row_a[s_idx], row_a[ns], row_b[ns], row_b[s_idx]))

    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    for s_idx in range(segs):
        ns = (s_idx + 1) % segs
        bm.faces.new((bot_center, ring_verts[0][ns], ring_verts[0][s_idx]))

    top_pos = _trunk_center(1.0, height * 0.87, lean_fn)
    top_center = bm.verts.new((top_pos.x, top_pos.y, top_pos.z + 0.01))
    for s_idx in range(segs):
        ns = (s_idx + 1) % segs
        bm.faces.new((top_center, ring_verts[-1][s_idx], ring_verts[-1][ns]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _build_flaring_roots(
    count: int,
    r_base: float,
    root_len: float,
    root_spread: float,
    mat: bpy.types.Material,
    rng: random.Random,
) -> list[bpy.types.Object]:
    objs: list[bpy.types.Object] = []
    base_angle = rng.uniform(0.0, math.tau)
    segs = 6
    steps = 5

    for idx in range(count):
        ang = base_angle + (idx / count) * math.tau + rng.uniform(-0.26, 0.26)
        r_dir = Vector((math.cos(ang), math.sin(ang), 0.0))
        r_side = Vector((-math.sin(ang), math.cos(ang), 0.0))
        length = root_len * rng.uniform(0.84, 1.18)
        curve = rng.uniform(-root_spread, root_spread)
        arch_h = rng.uniform(0.14, 0.21)
        thick_start = r_base * rng.uniform(0.56, 0.72)

        bm = bmesh.new()
        rings: list[list[bmesh.types.BMVert]] = []
        for s_i in range(steps + 1):
            u = s_i / steps
            dist = r_base * 0.42 + u * length
            lateral = curve * math.sin(u * math.pi)
            z_center = max(0.0, arch_h * ((1.0 - u) ** 1.75))
            pos = r_dir * dist + r_side * lateral + Vector((0.0, 0.0, z_center))
            rad = thick_start * (1.0 - 0.72 * u) + 0.012
            if s_i == steps:
                rad *= 0.45

            # Local cross-section frame
            tangent = (r_dir * length + r_side * (curve * math.pi * math.cos(u * math.pi))).normalized()
            side = Vector((-tangent.y, tangent.x, 0.0)).normalized()
            up = Vector((0.0, 0.0, 1.0))

            row = []
            for v_i in range(segs):
                a = (v_i / segs) * math.tau
                local = side * (math.cos(a) * rad * 0.92) + up * (math.sin(a) * rad * 1.10)
                pt = pos + local
                if pt.z < 0.0:
                    pt.z = 0.0
                row.append(bm.verts.new(pt))
            rings.append(row)

        for s_i in range(steps):
            row_a, row_b = rings[s_i], rings[s_i + 1]
            for v_i in range(segs):
                nv = (v_i + 1) % segs
                bm.faces.new((row_a[v_i], row_a[nv], row_b[nv], row_b[v_i]))

        # Cap tip and inner root end flush inside trunk
        tip_c = bm.verts.new(
            r_dir * (r_base * 0.42 + length + 0.015) + r_side * 0.0 + Vector((0.0, 0.0, 0.008))
        )
        for v_i in range(segs):
            nv = (v_i + 1) % segs
            bm.faces.new((tip_c, rings[-1][v_i], rings[-1][nv]))

        inner_c = bm.verts.new(Vector((0.0, 0.0, arch_h * 0.6)))
        for v_i in range(segs):
            nv = (v_i + 1) % segs
            bm.faces.new((inner_c, rings[0][nv], rings[0][v_i]))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(f"Root_{idx}")
        bm.to_mesh(mesh)
        bm.free()
        smooth_shade(mesh)
        obj = bpy.data.objects.new(f"Root_{idx}", mesh)
        obj.data.materials.append(mat)
        objs.append(link_obj(obj))

    return objs


def _create_bough_whorl(
    name: str,
    center: Vector,
    outer_r: float,
    thickness: float,
    n_lobes: int,
    lobe_amp: float,
    droop: float,
    tip_curl: float,
    phase: float,
    rng: random.Random,
    mat: bpy.types.Material,
    sub_per_lobe: int = 4,
    wind_offset: tuple[float, float] = (0.0, 0.0),
) -> bpy.types.Object:
    """
    Create a closed sculptural 3D drooping scalloped pine bough whorl.

    Profile loops from inner upper collar near trunk -> arched upper shoulder ->
    drooping outer lobe -> softly upturned ruffled outer lip -> cupped shaded
    underside returning into the trunk.
    """
    segs = n_lobes * sub_per_lobe
    # Precompute organic per-lobe variation so no two lobes look identical.
    lobe_scales = [rng.uniform(0.88, 1.12) for _ in range(n_lobes)]
    lobe_droops = [rng.uniform(0.86, 1.15) for _ in range(n_lobes)]
    lobe_tilts = [rng.uniform(-0.04, 0.04) for _ in range(n_lobes)]

    def _lobe_params(theta: float) -> tuple[float, float, float]:
        # Map angle to continuous lobe index
        u = ((theta - phase) % math.tau) / math.tau * n_lobes
        idx = int(u) % n_lobes
        frac = u - int(u)
        # Smoothly interpolate lobe scale/droop across lobe centers
        next_idx = (idx + 1) % n_lobes
        w = 0.5 - 0.5 * math.cos(frac * math.tau)
        # Rounded storybook scallop wave: broad lush lobes, crisp tucked valleys
        wave = math.cos(frac * math.tau)  # +1 at lobe peak, -1 at valley
        lobe_shape = 0.5 + 0.5 * wave
        lobe_round = lobe_shape ** 0.72  # plump, soft storybook shoulders
        # Slight interpolation between neighbors around valleys
        s_scale = lobe_scales[idx] * (1.0 - 0.5 * (1.0 - w)) + lobe_scales[next_idx] * (0.5 * (1.0 - w))
        s_droop = lobe_droops[idx] * (1.0 - 0.5 * (1.0 - w)) + lobe_droops[next_idx] * (0.5 * (1.0 - w))
        return lobe_round, s_scale, s_droop

    # Profile stations: (rad_frac, z_rel, lobe_rad_weight, droop_weight, curl_weight)
    stations = [
        (0.14,  thickness * 0.88, 0.04, 0.00, 0.00),  # 0: top inner collar (hugs trunk)
        (0.56,  thickness * 0.56, 0.45, 0.28, 0.00),  # 1: plush upper shoulder
        (0.92,  thickness * 0.14, 0.92, 0.82, 0.55),  # 2: drooping outer upper ridge
        (1.03, -thickness * 0.08, 1.00, 1.00, 1.00),  # 3: rounded ruffled outer lip (upturned tip!)
        (0.84, -thickness * 0.28, 0.76, 0.72, 0.20),  # 4: shaded outer underside
        (0.24, -thickness * 0.10, 0.12, 0.08, 0.00),  # 5: inner cupped underside returning to trunk
    ]

    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    wx, wy = wind_offset

    for st_i, (r_frac, z_rel, l_rad_w, l_droop_w, curl_w) in enumerate(stations):
        row = []
        for s_i in range(segs):
            a = (s_i / segs) * math.tau
            lobe_val, l_scale, l_droop = _lobe_params(a)
            # Subtle harmonic ripple so silhouettes feel hand-sculpted
            ripple = 1.0 + 0.045 * math.sin(a * 3.0 - phase * 1.7)
            # Radial scallop: valley pulls in, lobe swells outward
            rad_mod = 1.0 + lobe_amp * ((lobe_val - 0.42) * 1.55) * l_rad_w
            r = outer_r * r_frac * rad_mod * (1.0 + (l_scale - 1.0) * l_rad_w) * ripple
            if r < 0.025:
                r = 0.025

            # Vertical sculpture: valleys tuck up, lobes drape heavily downward, outer tips curl softly up
            z_droop = -droop * (0.28 + 0.95 * lobe_val) * l_droop * l_droop_w
            z_curl = tip_curl * (lobe_val ** 1.3) * curl_w
            z_ripple = 0.014 * math.sin(a * 2.0 + phase) * l_rad_w
            # Tiny per-lobe flutter at outer edges
            lobe_idx = int(((a - phase) % math.tau) / math.tau * n_lobes) % n_lobes
            z_tilt = lobe_tilts[lobe_idx] * l_rad_w

            # Slight leeward sweep for windswept character
            wind_push = (r / max(outer_r, 0.1)) ** 1.1
            px = center.x + math.cos(a) * r + wx * wind_push
            py = center.y + math.sin(a) * r + wy * wind_push
            pz = center.z + z_rel + z_droop + z_curl + z_ripple + z_tilt
            row.append(bm.verts.new((px, py, pz)))
        rings.append(row)

    for st_i in range(len(stations) - 1):
        row_a = rings[st_i]
        row_b = rings[st_i + 1]
        for s_i in range(segs):
            ns = (s_i + 1) % segs
            bm.faces.new((row_a[s_i], row_b[s_i], row_b[ns], row_a[ns]))

    # Close top and bottom inner collars cleanly
    top_cap = bm.verts.new((center.x, center.y, center.z + thickness * 0.96))
    bot_cap = bm.verts.new((center.x, center.y, center.z - thickness * 0.06))
    for s_i in range(segs):
        ns = (s_i + 1) % segs
        bm.faces.new((top_cap, rings[0][s_i], rings[0][ns]))
        bm.faces.new((bot_cap, rings[-1][ns], rings[-1][s_i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_apex_leader(
    name: str,
    base: Vector,
    height: float,
    radius: float,
    tilt_xy: tuple[float, float],
    mat: bpy.types.Material,
    phase: float,
) -> bpy.types.Object:
    """Charming slightly drooping scalloped storybook pine apex tuft."""
    bm = bmesh.new()
    segs = 18  # 6 soft mini lobes * 3
    n_lobes = 6
    tx, ty = tilt_xy

    # Profile from flared scalloped base collar curving upward and drooping softly at tip
    layers = [
        (0.00, 0.25, 0.10, 0.00),
        (0.14, 1.00, 0.24, 0.04),
        (0.36, 0.78, 0.16, 0.14),
        (0.62, 0.46, 0.08, 0.34),
        (0.84, 0.22, 0.03, 0.68),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for t_h, r_mul, lobe_amp, bend in layers:
        row = []
        cx = base.x + tx * height * bend
        cy = base.y + ty * height * bend
        cz = base.z + height * t_h - 0.045 * height * (bend ** 1.6)
        for s_i in range(segs):
            a = (s_i / segs) * math.tau
            wave = 0.5 + 0.5 * math.cos((a - phase) * n_lobes)
            r = radius * r_mul * (1.0 + lobe_amp * ((wave - 0.4) * 1.4))
            z_droop = -0.025 * wave * (1.0 - t_h * 0.7)
            row.append(bm.verts.new((cx + math.cos(a) * r, cy + math.sin(a) * r, cz + z_droop)))
        rings.append(row)

    for l_i in range(len(layers) - 1):
        row_a, row_b = rings[l_i], rings[l_i + 1]
        for s_i in range(segs):
            ns = (s_i + 1) % segs
            bm.faces.new((row_a[s_i], row_a[ns], row_b[ns], row_b[s_i]))

    bot_c = bm.verts.new((base.x, base.y, base.z - 0.02))
    tip_c = bm.verts.new((
        base.x + tx * height * 1.05,
        base.y + ty * height * 1.05,
        base.z + height * 0.94 - 0.055 * height,
    ))
    for s_i in range(segs):
        ns = (s_i + 1) % segs
        bm.faces.new((bot_c, rings[0][ns], rings[0][s_i]))
        bm.faces.new((tip_c, rings[-1][s_i], rings[-1][ns]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_fern_clump(
    count: int,
    base_len: float,
    trunk_r_base: float,
    mat: bpy.types.Material,
    rng: random.Random,
) -> list[bpy.types.Object]:
    """Lush basal clump of gracefully arched solid V-folded 3D fern fronds."""
    objs: list[bpy.types.Object] = []
    start_a = rng.uniform(0.0, math.tau)
    steps = 4

    for idx in range(count):
        ang = start_a + (idx / count) * math.tau + rng.uniform(-0.32, 0.32)
        f_dir = Vector((math.cos(ang), math.sin(ang), 0.0))
        f_side = Vector((-math.sin(ang), math.cos(ang), 0.0))
        length = base_len * rng.uniform(0.76, 1.18)
        width = length * rng.uniform(0.24, 0.31)
        arch_h = length * rng.uniform(0.46, 0.62)
        origin = f_dir * (trunk_r_base * rng.uniform(0.95, 1.35)) + Vector((0.0, 0.0, 0.008))

        bm = bmesh.new()
        rows = []
        for s_i in range(steps + 1):
            u = s_i / steps
            dist = u * length
            z = arch_h * math.sin(u * math.pi * 0.88)
            z = max(0.01, z)
            w = width * math.sin(u * math.pi * 0.92 + 0.14) * (1.0 - 0.15 * u)
            v_dip = 0.018 * (1.0 - abs(2.0 * u - 1.0))

            c_pt = origin + f_dir * dist + Vector((0.0, 0.0, z))
            l_pt = c_pt - f_side * w + Vector((0.0, 0.0, v_dip))
            r_pt = c_pt + f_side * w + Vector((0.0, 0.0, v_dip))
            rows.append((bm.verts.new(l_pt), bm.verts.new(c_pt), bm.verts.new(r_pt)))

        for s_i in range(steps):
            l0, c0, r0 = rows[s_i]
            l1, c1, r1 = rows[s_i + 1]
            bm.faces.new((l0, c0, c1, l1))
            bm.faces.new((c0, r0, r1, c1))

        # Subtle thickness so fronds stay crisp from both top and underside views
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.009)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(f"BasalFern_{idx}")
        bm.to_mesh(mesh)
        bm.free()
        smooth_shade(mesh)
        obj = bpy.data.objects.new(f"BasalFern_{idx}", mesh)
        obj.data.materials.append(mat)
        objs.append(link_obj(obj))

    return objs


def _batch_under_parent(
    objs: list[bpy.types.Object],
    parent: bpy.types.Object,
    name_prefix: str = "Canopy_",
) -> list[bpy.types.Object]:
    """Join meshes sharing the same material and parent them cleanly under ANIM_canopy."""
    groups: dict[str, list[bpy.types.Object]] = {}
    for obj in objs:
        mat = obj.data.materials[0] if obj.data.materials else None
        key = mat.name if mat else "Default"
        groups.setdefault(key, []).append(obj)

    batched: list[bpy.types.Object] = []
    for mat_name in sorted(groups.keys()):
        group = groups[mat_name]
        bpy.ops.object.select_all(action="DESELECT")
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = f"{name_prefix}{mat_name}"
        joined.data.name = f"{name_prefix}{mat_name}"

        # Parent while preserving world placement relative to ANIM_canopy pivot.
        world_mat = joined.matrix_world.copy()
        joined.parent = parent
        joined.matrix_parent_inverse = parent.matrix_world.inverted()
        joined.matrix_world = world_mat
        batched.append(joined)

    bpy.ops.object.select_all(action="DESELECT")
    return batched


def _seat_object_on_z0(obj: bpy.types.Object, sink: float = 0.008) -> None:
    """Shift an object vertically so its lowest world vertex rests cleanly on z=0."""
    bpy.context.view_layer.update()
    mw = obj.matrix_world
    min_z = min((mw @ v.co).z for v in obj.data.vertices)
    obj.location.z -= (min_z + sink)


def build_tree_pine(variant: int = 0) -> tuple[str, bpy.types.Object]:
    spec = _variant_spec(variant)
    asset_id = spec["asset_id"]
    rng = random.Random(spec["seed"])

    reset_scene()
    root = create_root(asset_id)

    mat_bark = get_mat("Bark")
    mat_moss = get_mat("Moss")
    mat_stone = get_mat("StoneA")
    mat_fern = get_mat("FernGreen")

    height = spec["height"]
    r_base = spec["trunk_r_base"]
    r_top = spec["trunk_r_top"]
    lean_fn = spec["lean_fn"]

    # 1. Curved tapered trunk & flaring roots (static, grounded on z=0.0)
    trunk = _build_trunk("Trunk", height, r_base, r_top, lean_fn, mat_bark, rng)
    trunk.parent = root

    for r_obj in _build_flaring_roots(
        spec["root_count"], r_base, spec["root_len"], spec["root_spread"], mat_bark, rng
    ):
        r_obj.parent = root

    # 2. Grounding details: mossy pebbles, basal moss tufts, arched fern clump
    pebble_angle = rng.uniform(0.0, math.tau)
    for i in range(spec["pebble_count"]):
        ang = pebble_angle + i * (math.tau / max(1, spec["pebble_count"])) + rng.uniform(-0.35, 0.35)
        dist = r_base * rng.uniform(1.65, 2.35)
        sx = rng.uniform(0.085, 0.13)
        sy = rng.uniform(0.075, 0.115)
        sz = rng.uniform(0.048, 0.072)
        peb = create_pebble(
            f"GroundPebble_{i}",
            (sx, sy, sz),
            loc=(math.cos(ang) * dist, math.sin(ang) * dist, 0.0),
            rot=(0.0, 0.0, rng.uniform(0.0, math.tau)),
            mat=mat_stone,
            subdiv=1,
            jitter=0.14,
            flatten_bottom=0.52,
            rng=rng,
        )
        _seat_object_on_z0(peb, sink=0.004)
        peb.parent = root

    moss_angle = pebble_angle + 0.75
    for i in range(spec["moss_count"]):
        ang = moss_angle + i * (math.tau / max(1, spec["moss_count"])) + rng.uniform(-0.35, 0.35)
        dist = r_base * rng.uniform(1.15, 1.70)
        m_pad = create_pebble(
            f"BasalMoss_{i}",
            (rng.uniform(0.11, 0.16), rng.uniform(0.09, 0.14), rng.uniform(0.042, 0.062)),
            loc=(math.cos(ang) * dist, math.sin(ang) * dist, 0.0),
            rot=(0.0, 0.0, rng.uniform(0.0, math.tau)),
            mat=mat_moss,
            subdiv=1,
            jitter=0.16,
            flatten_bottom=0.45,
            rng=rng,
        )
        _seat_object_on_z0(m_pad, sink=0.004)
        m_pad.parent = root

    for f_obj in _create_fern_clump(spec["fern_count"], spec["fern_len"], r_base, mat_fern, rng):
        f_obj.parent = root

    # 3. Animated canopy hierarchy pivoted near lower-mid trunk / crown base
    pivot_t = spec["clear_trunk"] / height
    pivot_pos = _trunk_center(pivot_t, height * 0.96, lean_fn)
    anim_canopy = bpy.data.objects.new("ANIM_canopy", None)
    anim_canopy.empty_display_type = "PLAIN_AXES"
    anim_canopy.empty_display_size = 0.25
    anim_canopy.location = pivot_pos
    link_obj(anim_canopy)
    anim_canopy.parent = root
    bpy.context.view_layer.update()

    canopy_meshes: list[bpy.types.Object] = []
    phase = rng.uniform(0.0, math.tau)
    for t_idx, (z_frac, outer_r, thickness, n_lobes, lobe_amp, droop, tip_curl, mat_name, wx, wy) in enumerate(
        spec["tiers"]
    ):
        center = _trunk_center(z_frac, height * 0.96, lean_fn)
        # Ensure lowest bough leaves clear trunk band requested (0.35 - 0.55)
        if t_idx == 0:
            center.z = max(center.z, spec["clear_trunk"] + droop * 1.15)
        sub_per_lobe = 4 if t_idx < 3 else 3
        whorl = _create_bough_whorl(
            f"BoughWhorl_{t_idx}",
            center=center,
            outer_r=outer_r,
            thickness=thickness,
            n_lobes=n_lobes,
            lobe_amp=lobe_amp,
            droop=droop,
            tip_curl=tip_curl,
            phase=phase,
            rng=rng,
            mat=get_mat(mat_name),
            sub_per_lobe=sub_per_lobe,
            wind_offset=(wx, wy),
        )
        canopy_meshes.append(whorl)
        # Stagger lobes by roughly half a lobe per tier so silhouettes read richly layered
        phase += math.pi / n_lobes + rng.uniform(-0.22, 0.22)

    # 4. Charming drooping storybook apex leader tuft nested cozily onto top whorl
    leader_base = _trunk_center(0.89, height * 0.96, lean_fn)
    leader = _create_apex_leader(
        "ApexLeader",
        base=leader_base,
        height=spec["leader_height"],
        radius=spec["leader_r"],
        tilt_xy=spec["leader_tilt"],
        mat=get_mat(spec["leader_mat"]),
        phase=phase,
    )
    canopy_meshes.append(leader)

    # Batch canopy meshes by material inside ANIM_canopy to keep draw calls low (~6 total).
    _batch_under_parent(canopy_meshes, anim_canopy, name_prefix="Canopy_")

    return asset_id, root


def main() -> None:
    args = parse_args()
    asset_id, root = build_tree_pine(variant=args.variant)
    export_asset(asset_id=asset_id, asset_class=ASSET_CLASS, root=root, variant=args.variant)
    render_asset_preview(asset_id=asset_id, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
