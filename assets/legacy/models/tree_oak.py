"""
Unfaded Wood procedural Storybook Oak Tree generator (Blender 5.3.1).

Builds 3 distinct silhouette variants:
  --variant 0 -> tree_oak     (classic wide-crowned grandfather oak)
  --variant 1 -> tree_oak_v1  (leaning, asymmetric windswept oak)
  --variant 2 -> tree_oak_v2  (taller, tiered double-crown woodland oak)

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python assets/blender/foliage/tree_oak.py -- [--variant 0|1|2] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_CLASS = "foliage"

VARIANT_IDS = {
    0: "tree_oak",
    1: "tree_oak_v1",
    2: "tree_oak_v2",
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Storybook Oak Tree GLB.")
    parser.add_argument(
        "--variant",
        type=int,
        default=0,
        choices=[0, 1, 2],
        help="Silhouette variant: 0=grandfather, 1=windswept, 2=tiered double-crown.",
    )
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _eval_bezier(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    return (
        p0 * (u * u * u)
        + p1 * (3.0 * u * u * t)
        + p2 * (3.0 * u * t * t)
        + p3 * (t * t * t)
    )


def _create_tube(
    name: str,
    points: list[tuple[Vector, float]],
    radial_segs: int,
    mat: bpy.types.Material,
    fluting: float = 0.0,
    flute_freq: int = 5,
    twist: float = 0.0,
    cap_start: bool = True,
    cap_end: bool = True,
    clamp_z_min: float | None = 0.0,
) -> bpy.types.Object:
    """Lofted organic tapered tube with optional bark fluting and helical twist."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(points)
    for idx, (pt, rad) in enumerate(points):
        t = idx / max(1, n - 1)
        if idx == 0:
            tangent = (points[1][0] - points[0][0]).normalized()
        elif idx == n - 1:
            tangent = (points[-1][0] - points[-2][0]).normalized()
        else:
            tangent = (points[idx + 1][0] - points[idx - 1][0]).normalized()

        ref = Vector((0.0, 1.0, 0.0)) if abs(tangent.y) < 0.85 else Vector((1.0, 0.0, 0.0))
        side_a = tangent.cross(ref).normalized()
        side_b = tangent.cross(side_a).normalized()

        ring: list[bmesh.types.BMVert] = []
        for s in range(radial_segs):
            ang = (s / radial_segs) * math.tau
            ridge = 1.0
            if fluting > 0.0:
                fade = 1.0 - t * 0.55
                ridge += fluting * fade * math.sin(ang * flute_freq + t * twist)
                ridge += (fluting * 0.35) * fade * math.cos(ang * (flute_freq + 2) - t * twist * 0.65)
            offset = (side_a * math.cos(ang) + side_b * math.sin(ang)) * (rad * ridge)
            pos = pt + offset
            if clamp_z_min is not None and pos.z < clamp_z_min:
                pos.z = clamp_z_min
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    for idx in range(n - 1):
        for s in range(radial_segs):
            sn = (s + 1) % radial_segs
            bm.faces.new((rings[idx][s], rings[idx][sn], rings[idx + 1][sn], rings[idx + 1][s]))
    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_root_flare(
    name: str,
    angle: float,
    start_r: float,
    end_r: float,
    arch_h: float,
    base_rad: float,
    mat: bpy.types.Material,
    rng: random.Random,
    origin_xy: tuple[float, float] = (0.0, 0.0),
    curve_yaw: float = 0.0,
) -> bpy.types.Object:
    """Sculpted oak buttress root arcing gently from the lower trunk flush onto z = 0.0."""
    ox, oy = origin_xy
    steps = 6
    pts: list[tuple[Vector, float]] = []
    for i in range(steps):
        t = i / (steps - 1)
        a = angle + curve_yaw * (t * t)
        dist = start_r + (end_r - start_r) * t
        # Smooth organic flare emerging from inside the trunk flutes down onto z = 0.0.
        z = arch_h * ((1.0 - t) ** 1.85)
        if i == steps - 1:
            z = 0.0
        else:
            z = max(0.012, z + math.sin(t * math.pi) * rng.uniform(0.0, 0.018))
        rad = base_rad * (1.0 - 0.72 * (t ** 1.05))
        pts.append((Vector((ox + math.cos(a) * dist, oy + math.sin(a) * dist, z)), max(0.024, rad)))
    return _create_tube(
        name,
        pts,
        radial_segs=7,
        mat=mat,
        fluting=0.06,
        flute_freq=3,
        clamp_z_min=0.0,
    )


def _create_canopy_lobe(
    name: str,
    center: Vector,
    scale: tuple[float, float, float],
    mat: bpy.types.Material,
    rng: random.Random,
    subdiv: int = 3,
    flatten_bottom: float = 0.56,
    lobe_amp: float = 0.14,
    phase: float = 0.0,
) -> bpy.types.Object:
    """
    Sculpted scalloped foliage cloud lobe (smooth lumpy icosphere flattened underneath).
    Reads like layered Beatrix Potter / Studio Ghibli gouache clusters from 3/4 view.
    """
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    floor_z = -sz * flatten_bottom

    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        theta = math.atan2(ny, nx)
        # Soft organic scalloping around azimuth + gentle vertical puffiness.
        scallop = (
            1.0
            + lobe_amp * math.sin(theta * 3.0 + phase)
            + lobe_amp * 0.62 * math.cos(theta * 5.0 - phase * 0.8 + nz * 1.9)
            + lobe_amp * 0.32 * math.sin(nz * 4.2 + phase * 1.3)
        )
        # Slight upward dome puff on top, softer wider skirt near equator.
        top_puff = 1.0 + (0.08 * nz if nz > 0.0 else -0.06 * abs(nz))
        jitter = 1.0 + rng.uniform(-0.032, 0.032)
        x = nx * sx * scallop * jitter
        y = ny * sy * scallop * jitter
        z = nz * sz * top_puff * (0.94 + 0.06 * scallop) * jitter
        # Softly cushion the underside rather than slicing a razor-flat plane.
        if z < floor_z:
            z = floor_z + (z - floor_z) * 0.24
        v.co = Vector((x, y, z))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_root_stone(
    name: str,
    loc: Vector,
    scale: tuple[float, float, float],
    rot_z: float,
    mat: bpy.types.Material,
    rng: random.Random,
) -> bpy.types.Object:
    """Grounded mossy woodland boulder tucked cleanly between buttress roots."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    sx, sy, sz = scale
    for v in bm.verts:
        d = 1.0 + rng.uniform(-0.14, 0.14)
        v.co.x *= sx * d
        v.co.y *= sy * d
        v.co.z *= sz * d
        if v.co.z < -sz * 0.42:
            v.co.z = -sz * 0.42
    # Shift vertically so the flattened underside rests flush on z = 0.0.
    min_z = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= min_z
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector((loc.x, loc.y, 0.0))
    obj.rotation_euler = Euler((0.0, 0.0, rot_z))
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_fern_cluster(
    name: str,
    origin: Vector,
    count: int,
    base_yaw: float,
    scale_mul: float,
    mat: bpy.types.Material,
    rng: random.Random,
) -> bpy.types.Object:
    """Compact arching woodland fern tuft built as a single low-poly mesh on z = 0.0."""
    bm = bmesh.new()
    segs = 3
    for i in range(count):
        yaw = base_yaw + (i / max(1, count)) * math.tau + rng.uniform(-0.28, 0.28)
        length = rng.uniform(0.18, 0.27) * scale_mul
        height = rng.uniform(0.11, 0.18) * scale_mul
        half_w = rng.uniform(0.030, 0.044) * scale_mul
        dir_v = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        side_v = Vector((-math.sin(yaw), math.cos(yaw), 0.0))

        # Ribbed V-folded frond so light catches both halves softly.
        left_vs = []
        mid_vs = []
        right_vs = []
        for s in range(segs + 1):
            t = s / segs
            reach = length * t
            z = max(0.0, height * math.sin(t * math.pi * 0.78) * (1.0 - 0.18 * t))
            w = half_w * math.sin(max(0.08, t) * math.pi * 0.92) * (1.0 - 0.15 * t)
            if s == segs:
                w = 0.0
            center = origin + dir_v * reach + Vector((0.0, 0.0, z))
            mid_vs.append(bm.verts.new(center + Vector((0.0, 0.0, w * 0.22))))
            if s < segs:
                left_vs.append(bm.verts.new(center - side_v * w))
                right_vs.append(bm.verts.new(center + side_v * w))

        for s in range(segs - 1):
            bm.faces.new((mid_vs[s], left_vs[s], left_vs[s + 1], mid_vs[s + 1]))
            bm.faces.new((mid_vs[s], mid_vs[s + 1], right_vs[s + 1], right_vs[s]))
        # Pointed tip
        tip = mid_vs[segs]
        bm.faces.new((mid_vs[segs - 1], left_vs[segs - 1], tip))
        bm.faces.new((mid_vs[segs - 1], tip, right_vs[segs - 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_shelf_fungi(
    name: str,
    attach: Vector,
    normal_xy: Vector,
    mat: bpy.types.Material,
    rng: random.Random,
) -> bpy.types.Object:
    """Tiny layered bracket mushrooms clinging to lower oak bark."""
    bm = bmesh.new()
    base_yaw = math.atan2(normal_xy.y, normal_xy.x)
    tiers = [
        (0.0, 0.0, 0.072, 0.056, 0.018),
        (0.042, 0.038, 0.052, 0.042, 0.015),
        (-0.036, -0.032, 0.044, 0.036, 0.014),
    ]
    for z_off, side_off, rx, ry, thickness in tiers:
        rot_z = base_yaw + rng.uniform(-0.22, 0.22)
        side_dir = Vector((-math.sin(base_yaw), math.cos(base_yaw), 0.0))
        out_dir = Vector((math.cos(rot_z), math.sin(rot_z), 0.0))
        center = attach + Vector((0.0, 0.0, z_off)) + side_dir * side_off + out_dir * (rx * 0.25)

        segs = 6
        top_c = bm.verts.new(center + Vector((0.0, 0.0, thickness * 0.65)))
        bot_c = bm.verts.new(center - Vector((0.0, 0.0, thickness * 0.35)))
        top_ring = []
        bot_ring = []
        for s in range(segs + 1):
            a = -math.pi * 0.52 + (s / segs) * math.pi * 1.04
            local = Vector((math.cos(a) * rx, math.sin(a) * ry, 0.0))
            world = Matrix.Rotation(rot_z, 3, "Z") @ local
            edge_wave = 0.004 * math.sin(s * 2.1)
            top_ring.append(bm.verts.new(center + world + Vector((0.0, 0.0, thickness * 0.35 + edge_wave))))
            bot_ring.append(bm.verts.new(center + world - Vector((0.0, 0.0, thickness * 0.25))))
        for s in range(segs):
            bm.faces.new((top_c, top_ring[s], top_ring[s + 1]))
            bm.faces.new((bot_c, bot_ring[s + 1], bot_ring[s]))
            bm.faces.new((top_ring[s], bot_ring[s], bot_ring[s + 1], top_ring[s + 1]))
        bm.faces.new((top_c, top_ring[-1], bot_ring[-1], bot_c))
        bm.faces.new((top_c, bot_c, bot_ring[0], top_ring[0]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _batch_children_by_material(
    parent_empty: bpy.types.Object,
    objs: list[bpy.types.Object],
    prefix: str,
) -> list[bpy.types.Object]:
    """Join objects sharing a material into one mesh per material under parent_empty."""
    groups: dict[str, list[bpy.types.Object]] = {}
    for obj in objs:
        mat = obj.data.materials[0] if obj.data.materials else None
        key = mat.name if mat is not None else "Default"
        groups.setdefault(key, []).append(obj)

    joined_list: list[bpy.types.Object] = []
    for mat_name in sorted(groups.keys()):
        group = groups[mat_name]
        bpy.ops.object.select_all(action="DESELECT")
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = f"{prefix}_{mat_name}"
        joined.data.name = f"{prefix}_{mat_name}"

        # Parent to ANIM_canopy keeping world transform, then localize pivot cleanly.
        mw = joined.matrix_world.copy()
        joined.parent = parent_empty
        joined.matrix_world = mw
        mat = bpy.data.materials.get(mat_name)
        if mat is not None:
            joined.data.materials.clear()
            joined.data.materials.append(mat)
        joined.data.update()
        joined_list.append(joined)

    bpy.ops.object.select_all(action="DESELECT")
    return joined_list


def _make_bough(
    name: str,
    p0: Vector,
    p1: Vector,
    p2: Vector,
    p3: Vector,
    r0: float,
    r1: float,
    mat: bpy.types.Material,
    steps: int = 5,
    segs: int = 7,
) -> bpy.types.Object:
    pts = []
    for i in range(steps):
        t = i / (steps - 1)
        pos = _eval_bezier(p0, p1, p2, p3, t)
        rad = r0 + (r1 - r0) * (t ** 0.92)
        pts.append((pos, rad))
    return _create_tube(name, pts, radial_segs=segs, mat=mat, fluting=0.05, flute_freq=3, clamp_z_min=0.05)


def _build_grandfather_oak(rng: random.Random, mats: dict[str, bpy.types.Material]) -> tuple[Vector, list[bpy.types.Object]]:
    """Variant 0: Classic wide-crowned grandfather oak (~2.26 tall, ~2.12 wide)."""
    bark = mats["Bark"]
    canopy = mats["CanopyOak"]
    canopy_light = mats["CanopyOakLight"]

    # Stout, softly S-curved fluted trunk.
    trunk_pts = [
        (Vector((0.00, 0.00, 0.00)), 0.28),
        (Vector((0.02, -0.01, 0.26)), 0.21),
        (Vector((0.04, 0.02, 0.56)), 0.18),
        (Vector((0.02, 0.03, 0.86)), 0.165),
        (Vector((0.00, 0.01, 1.14)), 0.13),
    ]
    _create_tube("Trunk", trunk_pts, radial_segs=10, mat=bark, fluting=0.14, flute_freq=5, twist=0.85, clamp_z_min=0.0)

    # 5 sculpted buttress roots fanning flush onto z = 0.0.
    root_angles = [-2.42, -1.22, -0.08, 1.18, 2.30]
    for idx, ang in enumerate(root_angles):
        _create_root_flare(
            f"Root_{idx}",
            ang + rng.uniform(-0.07, 0.07),
            start_r=0.08,
            end_r=rng.uniform(0.46, 0.56),
            arch_h=rng.uniform(0.18, 0.25),
            base_rad=rng.uniform(0.092, 0.115),
            mat=bark,
            rng=rng,
            curve_yaw=rng.uniform(-0.14, 0.14),
        )

    # 5 wide spreading forked boughs clearly visible beneath the scalloped cloud crown.
    fork = Vector((0.02, 0.02, 0.90))
    bough_specs = [
        (Vector((0.03, 0.00, 0.86)), Vector((0.28, -0.14, 1.06)), Vector((0.50, -0.26, 1.30)), Vector((0.62, -0.32, 1.54)), 0.102, 0.046),
        (Vector((-0.02, 0.02, 0.88)), Vector((-0.28, 0.18, 1.10)), Vector((-0.48, 0.30, 1.34)), Vector((-0.60, 0.38, 1.56)), 0.098, 0.044),
        (Vector((0.01, -0.02, 0.84)), Vector((0.08, -0.30, 1.04)), Vector((0.12, -0.50, 1.30)), Vector((0.14, -0.60, 1.54)), 0.094, 0.042),
        (Vector((-0.02, 0.02, 0.90)), Vector((-0.26, -0.20, 1.12)), Vector((-0.46, -0.32, 1.36)), Vector((-0.56, -0.38, 1.58)), 0.090, 0.040),
        (Vector((0.02, 0.04, 0.94)), Vector((0.20, 0.28, 1.18)), Vector((0.30, 0.46, 1.42)), Vector((0.36, 0.56, 1.62)), 0.090, 0.040),
    ]
    for i, (p0, p1, p2, p3, r0, r1) in enumerate(bough_specs):
        _make_bough(f"Bough_{i}", p0, p1, p2, p3, r0, r1, bark)

    # Central leader stub rising into the upper crown pillow.
    _make_bough(
        "Leader",
        Vector((0.00, 0.01, 1.06)),
        Vector((-0.04, 0.02, 1.30)),
        Vector((0.02, -0.02, 1.54)),
        Vector((0.03, 0.00, 1.72)),
        0.100,
        0.044,
        bark,
        steps=4,
        segs=7,
    )

    # Grounding details tucked cleanly between buttress root pockets.
    _create_root_stone("RootStone_0", Vector((0.26, -0.26, 0.0)), (0.14, 0.11, 0.095), 0.5, mats["StoneA"], rng)
    _create_fern_cluster("Fern_0", Vector((-0.24, -0.30, 0.0)), 6, -2.1, 1.10, mats["FernGreen"], rng)
    _create_fern_cluster("Fern_1", Vector((0.32, 0.24, 0.0)), 5, 0.7, 0.96, mats["FernGreen"], rng)
    _create_shelf_fungi("ShelfFungi", Vector((0.15, -0.14, 0.40)), Vector((0.72, -0.68, 0.0)), mats["ThatchC"], rng)

    # Layered sculpted cloud lobes (mid CanopyOak + sunlit crown CanopyOakLight).
    lobes: list[bpy.types.Object] = []
    main_lobes = [
        # Wide lower/mid crown cushions perched above the visible bough forks.
        (Vector((0.56, -0.28, 1.58)), (0.48, 0.43, 0.30), canopy, 0.3),
        (Vector((-0.56, 0.30, 1.60)), (0.49, 0.44, 0.31), canopy, 1.4),
        (Vector((0.12, -0.54, 1.58)), (0.45, 0.41, 0.29), canopy, 2.2),
        (Vector((-0.48, -0.30, 1.64)), (0.44, 0.40, 0.29), canopy, 3.1),
        (Vector((0.32, 0.46, 1.66)), (0.45, 0.41, 0.30), canopy, 4.0),
        # Rich central heart & sunlit upper gouache pillows.
        (Vector((0.02, 0.02, 1.80)), (0.55, 0.50, 0.35), canopy, 5.1),
        (Vector((-0.22, -0.14, 1.96)), (0.40, 0.37, 0.28), canopy_light, 0.9),
        (Vector((0.26, -0.10, 1.90)), (0.38, 0.35, 0.26), canopy_light, 2.5),
        (Vector((0.04, 0.16, 2.02)), (0.35, 0.33, 0.25), canopy_light, 4.3),
    ]
    for i, (pos, scl, mat, phase) in enumerate(main_lobes):
        lobes.append(
            _create_canopy_lobe(
                f"Lobe_{i}",
                pos,
                scl,
                mat,
                rng,
                subdiv=3,
                flatten_bottom=0.46,
                lobe_amp=0.14,
                phase=phase,
            )
        )
    return fork, lobes


def _build_windswept_oak(rng: random.Random, mats: dict[str, bpy.types.Material]) -> tuple[Vector, list[bpy.types.Object]]:
    """Variant 1: Leaning, asymmetric windswept oak (~2.24 tall, ~2.12 wide)."""
    bark = mats["Bark"]
    canopy = mats["CanopyOak"]
    canopy_light = mats["CanopyOakLight"]

    # Expressive leaning trunk sweeping toward +X, -Y.
    trunk_pts = [
        (Vector((-0.20, 0.04, 0.00)), 0.27),
        (Vector((-0.11, 0.02, 0.28)), 0.205),
        (Vector((0.04, -0.02, 0.58)), 0.175),
        (Vector((0.18, -0.06, 0.88)), 0.155),
        (Vector((0.28, -0.08, 1.14)), 0.12),
    ]
    _create_tube("Trunk", trunk_pts, radial_segs=10, mat=bark, fluting=0.15, flute_freq=5, twist=1.05, clamp_z_min=0.0)

    # Asymmetric tension roots on windward (-X) side, shorter brace roots on leeward (+X).
    root_specs = [
        (2.75, 0.08, 0.60, 0.26, 0.112, -0.14),
        (-2.35, 0.08, 0.54, 0.24, 0.105, 0.12),
        (1.85, 0.08, 0.46, 0.20, 0.090, -0.10),
        (-0.35, 0.07, 0.36, 0.18, 0.092, 0.14),
        (0.68, 0.07, 0.38, 0.18, 0.088, -0.12),
    ]
    for i, (ang, sr, er, ah, br, yaw) in enumerate(root_specs):
        _create_root_flare(
            f"Root_{i}",
            ang,
            start_r=sr,
            end_r=er,
            arch_h=ah,
            base_rad=br,
            mat=bark,
            rng=rng,
            origin_xy=(-0.20, 0.04),
            curve_yaw=yaw,
        )

    fork = Vector((0.20, -0.06, 0.92))
    bough_specs = [
        # Long sweeping leeward boughs reaching right/forward, clearly visible below the cloud shelf.
        (Vector((0.18, -0.06, 0.90)), Vector((0.46, -0.14, 1.08)), Vector((0.70, -0.22, 1.28)), Vector((0.82, -0.26, 1.48)), 0.098, 0.044),
        (Vector((0.22, -0.04, 0.96)), Vector((0.44, 0.18, 1.16)), Vector((0.60, 0.34, 1.38)), Vector((0.70, 0.44, 1.56)), 0.088, 0.040),
        # Mid-forward bough arching into the windswept belly.
        (Vector((0.16, -0.08, 0.88)), Vector((0.24, -0.34, 1.08)), Vector((0.30, -0.52, 1.30)), Vector((0.34, -0.60, 1.50)), 0.088, 0.040),
        # Shorter gnarled counter-bough balancing the windward side.
        (Vector((0.10, -0.02, 0.94)), Vector((-0.16, 0.06, 1.16)), Vector((-0.36, 0.12, 1.36)), Vector((-0.46, 0.14, 1.54)), 0.086, 0.038),
    ]
    for i, (p0, p1, p2, p3, r0, r1) in enumerate(bough_specs):
        _make_bough(f"Bough_{i}", p0, p1, p2, p3, r0, r1, bark)

    _make_bough(
        "Leader",
        Vector((0.24, -0.06, 1.08)),
        Vector((0.34, -0.10, 1.32)),
        Vector((0.40, -0.12, 1.56)),
        Vector((0.46, -0.10, 1.74)),
        0.094,
        0.042,
        bark,
        steps=4,
        segs=7,
    )

    # Grounding details tucked cleanly between roots (no overlap with windward root).
    _create_root_stone("RootStone_0", Vector((-0.34, -0.34, 0.0)), (0.14, 0.11, 0.10), 1.1, mats["StoneA"], rng)
    _create_fern_cluster("Fern_0", Vector((0.06, -0.28, 0.0)), 6, -1.6, 1.08, mats["FernGreen"], rng)
    _create_fern_cluster("Fern_1", Vector((-0.40, 0.30, 0.0)), 5, 2.1, 0.95, mats["FernGreen"], rng)
    _create_shelf_fungi("ShelfFungi", Vector((0.09, -0.19, 0.46)), Vector((0.50, -0.86, 0.0)), mats["ThatchC"], rng)

    lobes: list[bpy.types.Object] = []
    main_lobes = [
        # Windswept shelf drifting strongly to +X, lifted to reveal curved boughs.
        (Vector((0.74, -0.24, 1.52)), (0.45, 0.39, 0.27), canopy, 0.7),
        (Vector((0.60, 0.36, 1.62)), (0.44, 0.40, 0.28), canopy, 1.9),
        (Vector((0.28, -0.52, 1.54)), (0.42, 0.37, 0.27), canopy, 2.8),
        (Vector((-0.36, 0.10, 1.60)), (0.41, 0.37, 0.27), canopy, 3.6),
        (Vector((0.28, -0.04, 1.76)), (0.53, 0.47, 0.33), canopy, 4.7),
        # Sculpted upper windswept crest.
        (Vector((0.54, -0.10, 1.86)), (0.40, 0.36, 0.26), canopy_light, 0.4),
        (Vector((0.18, 0.08, 1.96)), (0.38, 0.35, 0.26), canopy_light, 2.2),
        (Vector((-0.14, 0.02, 1.82)), (0.32, 0.30, 0.23), canopy_light, 3.9),
    ]
    for i, (pos, scl, mat, phase) in enumerate(main_lobes):
        lobes.append(
            _create_canopy_lobe(
                f"Lobe_{i}",
                pos,
                scl,
                mat,
                rng,
                subdiv=3,
                flatten_bottom=0.45,
                lobe_amp=0.14,
                phase=phase,
            )
        )
    return fork, lobes


def _build_tiered_oak(rng: random.Random, mats: dict[str, bpy.types.Material]) -> tuple[Vector, list[bpy.types.Object]]:
    """Variant 2: Taller, tiered double-crown woodland oak (~2.44 tall, ~1.84 wide)."""
    bark = mats["Bark"]
    canopy = mats["CanopyOak"]
    canopy_light = mats["CanopyOakLight"]

    # Stately taller curving trunk rising through the lower tier up to the upper crown.
    trunk_pts = [
        (Vector((0.00, 0.00, 0.00)), 0.25),
        (Vector((0.01, 0.01, 0.30)), 0.195),
        (Vector((-0.03, 0.02, 0.64)), 0.165),
        (Vector((-0.02, -0.02, 0.98)), 0.145),
        (Vector((0.02, -0.01, 1.36)), 0.12),
        (Vector((0.00, 0.01, 1.70)), 0.092),
        (Vector((-0.02, 0.00, 1.94)), 0.058),
    ]
    _create_tube("Trunk", trunk_pts, radial_segs=10, mat=bark, fluting=0.13, flute_freq=5, twist=0.75, clamp_z_min=0.0)

    # 5 graceful roots flaring smoothly onto z = 0.0.
    root_angles = [-2.60, -1.35, -0.25, 1.00, 2.20]
    for idx, ang in enumerate(root_angles):
        _create_root_flare(
            f"Root_{idx}",
            ang + rng.uniform(-0.07, 0.07),
            start_r=0.07,
            end_r=rng.uniform(0.42, 0.50),
            arch_h=rng.uniform(0.18, 0.24),
            base_rad=rng.uniform(0.082, 0.100),
            mat=bark,
            rng=rng,
            curve_yaw=rng.uniform(-0.14, 0.14),
        )

    fork = Vector((0.00, 0.00, 0.98))
    # Lower tier boughs framing an open woodland waist beneath the upper crown.
    bough_specs = [
        (Vector((-0.01, -0.02, 0.92)), Vector((0.24, -0.14, 1.04)), Vector((0.42, -0.22, 1.18)), Vector((0.52, -0.26, 1.32)), 0.086, 0.038),
        (Vector((-0.02, 0.01, 0.94)), Vector((-0.26, -0.10, 1.06)), Vector((-0.44, -0.18, 1.20)), Vector((-0.54, -0.22, 1.34)), 0.084, 0.038),
        (Vector((0.00, 0.01, 0.98)), Vector((0.08, 0.26, 1.12)), Vector((0.14, 0.44, 1.26)), Vector((0.18, 0.52, 1.40)), 0.080, 0.036),
        # Upper tier forks supporting the proud double-crown crest.
        (Vector((0.01, 0.00, 1.62)), Vector((-0.18, 0.12, 1.78)), Vector((-0.28, 0.18, 1.90)), Vector((-0.34, 0.22, 2.00)), 0.068, 0.032),
        (Vector((0.01, 0.00, 1.64)), Vector((0.20, -0.10, 1.80)), Vector((0.30, -0.14, 1.92)), Vector((0.36, -0.16, 2.02)), 0.066, 0.030),
    ]
    for i, (p0, p1, p2, p3, r0, r1) in enumerate(bough_specs):
        _make_bough(f"Bough_{i}", p0, p1, p2, p3, r0, r1, bark)

    # Grounding details tucked cleanly between roots.
    _create_root_stone("RootStone_0", Vector((-0.28, -0.24, 0.0)), (0.13, 0.10, 0.085), -0.6, mats["StoneA"], rng)
    _create_fern_cluster("Fern_0", Vector((0.26, -0.24, 0.0)), 6, -0.8, 1.04, mats["FernGreen"], rng)
    _create_fern_cluster("Fern_1", Vector((-0.20, 0.30, 0.0)), 5, 2.3, 0.94, mats["FernGreen"], rng)
    _create_shelf_fungi("ShelfFungi", Vector((0.12, -0.12, 0.42)), Vector((0.71, -0.71, 0.0)), mats["ThatchC"], rng)

    lobes: list[bpy.types.Object] = []
    main_lobes = [
        # Lower skirt tier with distinct scalloped perimeter.
        (Vector((0.48, -0.22, 1.38)), (0.42, 0.38, 0.24), canopy, 0.5),
        (Vector((-0.48, -0.18, 1.40)), (0.41, 0.37, 0.24), canopy, 1.7),
        (Vector((0.12, 0.44, 1.42)), (0.41, 0.38, 0.25), canopy, 2.9),
        (Vector((-0.06, -0.32, 1.40)), (0.38, 0.35, 0.23), canopy, 4.1),
        (Vector((0.02, 0.02, 1.50)), (0.40, 0.37, 0.22), canopy_light, 5.2),
        # Upper crown tier rising clearly above the open waist.
        (Vector((-0.24, 0.14, 2.04)), (0.35, 0.33, 0.25), canopy, 1.1),
        (Vector((0.26, -0.12, 2.02)), (0.35, 0.32, 0.24), canopy, 2.6),
        (Vector((0.00, 0.02, 2.18)), (0.38, 0.35, 0.26), canopy_light, 3.8),
    ]
    for i, (pos, scl, mat, phase) in enumerate(main_lobes):
        lobes.append(
            _create_canopy_lobe(
                f"Lobe_{i}",
                pos,
                scl,
                mat,
                rng,
                subdiv=3,
                flatten_bottom=0.46,
                lobe_amp=0.14,
                phase=phase,
            )
        )
    return fork, lobes


def build_tree_oak(variant: int = 0) -> str:
    asset_id = VARIANT_IDS[variant]
    rng = random.Random(2026 + variant * 137)
    reset_scene()

    mats = {
        "Bark": get_mat("Bark"),
        "CanopyOak": get_mat("CanopyOak"),
        "CanopyOakLight": get_mat("CanopyOakLight"),
        "StoneA": get_mat("StoneA"),
        "FernGreen": get_mat("FernGreen"),
        "ThatchC": get_mat("ThatchC"),
    }

    if variant == 0:
        fork, lobes = _build_grandfather_oak(rng, mats)
    elif variant == 1:
        fork, lobes = _build_windswept_oak(rng, mats)
    else:
        fork, lobes = _build_tiered_oak(rng, mats)

    # Group canopy lobes under ANIM_canopy Empty pivoted near the crown fork for gentle sway.
    anim_canopy = bpy.data.objects.new("ANIM_canopy", None)
    anim_canopy.empty_display_type = "PLAIN_AXES"
    anim_canopy.empty_display_size = 0.22
    anim_canopy.location = fork
    link_obj(anim_canopy)
    bpy.context.view_layer.update()

    _batch_children_by_material(anim_canopy, lobes, prefix="Canopy")
    bpy.context.view_layer.update()

    return asset_id


def main() -> None:
    args = parse_args()
    asset_id = build_tree_oak(args.variant)
    export_asset(asset_id=asset_id, asset_class=ASSET_CLASS, variant=args.variant)
    render_asset_preview(asset_id=asset_id, skip_preview=args.skip_preview, ground_mat_name="GrassBase")


if __name__ == "__main__":
    main()
