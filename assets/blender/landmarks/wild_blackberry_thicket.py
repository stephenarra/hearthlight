"""
Hearthlight procedural Wild Blackberry Thicket sanctuary landmark (Blender 5.3.1).

Run headless:
  Blender --background --python-exit-code 1 --python assets/blender/landmarks/wild_blackberry_thicket.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    add_socket,
    create_pebble,
    create_root,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_ID = "wild_blackberry_thicket"
ASSET_CLASS = "landmark"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight Wild Blackberry Thicket landmark GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_mound(
    name: str,
    rx: float,
    ry: float,
    h: float,
    mat: bpy.types.Material,
    rng: random.Random,
    segs: int = 24,
) -> bpy.types.Object:
    """Organic mossy woodland mound resting strictly flush on z = 0.0."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, h))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    phase = rng.uniform(0.0, math.tau)

    rings = []
    profiles = [
        (0.42, 0.90),
        (0.72, 0.66),
        (0.91, 0.30),
        (1.00, 0.00),
    ]
    for ri, (rf, zf) in enumerate(profiles):
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            wobble = (
                1.0
                + 0.055 * math.sin(ang * 3.0 + phase)
                + 0.035 * math.cos(ang * 5.0 - phase * 0.7)
            )
            if ri < 3:
                wobble += rng.uniform(-0.02, 0.02)
            # Slightly softer welcoming front edge facing -Y
            front_dip = 0.0
            if math.sin(ang) < -0.55 and ri < 3:
                front_dip = 0.012 * (-math.sin(ang) - 0.55) / 0.45
            z = max(0.0, h * zf - front_dip)
            if ri < 3:
                z = max(0.0, z + rng.uniform(-0.004, 0.004))
            ring.append(
                bm.verts.new((
                    math.cos(ang) * rx * rf * wobble,
                    math.sin(ang) * ry * rf * wobble,
                    z,
                ))
            )
        rings.append(ring)

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_center, rings[0][i], rings[0][ni]))
    for ri in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[ri][i], rings[ri + 1][i], rings[ri + 1][ni], rings[ri][ni]))
    last = rings[-1]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((bot_center, last[ni], last[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_monolith(
    name: str,
    width: float,
    depth: float,
    height: float,
    loc: tuple[float, float, float],
    rot: tuple[float, float, float],
    mat: bpy.types.Material,
    rng: random.Random,
) -> bpy.types.Object:
    """Weathered storybook standing stone with tapered facets and rounded crown."""
    bm = bmesh.new()
    sides = 8
    profiles = [
        (0.00, 1.12, 1.10, 0.00),
        (0.18, 1.05, 1.02, 0.01),
        (0.45, 0.96, 0.94, -0.01),
        (0.74, 0.80, 0.78, 0.01),
        (0.92, 0.56, 0.54, 0.00),
        (1.00, 0.24, 0.22, -0.01),
    ]
    rings = []
    phase = rng.uniform(0.0, math.tau)
    for zi, (zf, sx_f, sy_f, lean_f) in enumerate(profiles):
        ring = []
        for s in range(sides):
            ang = (s / sides) * math.tau + (math.pi / sides)
            chisel = (
                1.0
                + 0.09 * math.sin(ang * 2.0 + phase)
                + 0.06 * math.cos(ang * 3.0 - zi * 0.6)
                + rng.uniform(-0.04, 0.04)
            )
            px = math.cos(ang) * width * 0.5 * sx_f * chisel + lean_f * width
            py = math.sin(ang) * depth * 0.5 * sy_f * chisel
            pz = zf * height
            # Natural slanted weathered top edge
            if zi >= 4:
                pz += math.cos(ang + phase) * height * 0.045
            ring.append(bm.verts.new((px, py, max(0.0, pz))))
        rings.append(ring)

    bot_c = bm.verts.new((0.0, 0.0, 0.0))
    top_c = bm.verts.new((0.0, 0.0, height * 1.03))

    for s in range(sides):
        sn = (s + 1) % sides
        bm.faces.new((bot_c, rings[0][sn], rings[0][s]))
    for zi in range(len(rings) - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((rings[zi][s], rings[zi][sn], rings[zi + 1][sn], rings[zi + 1][s]))
    last = rings[-1]
    for s in range(sides):
        sn = (s + 1) % sides
        bm.faces.new((top_c, last[s], last[sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    return link_obj(obj)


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
    flute_freq: int = 4,
    twist: float = 0.0,
    clamp_z_min: float | None = 0.0,
) -> bpy.types.Object:
    """Lofted organic tapered bramble cane or root tendril."""
    bm = bmesh.new()
    rings = []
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

        ring = []
        for s in range(radial_segs):
            ang = (s / radial_segs) * math.tau
            ridge = 1.0
            if fluting > 0.0:
                ridge += fluting * math.sin(ang * flute_freq + t * twist)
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
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _add_thorn_to_bm(
    bm: bmesh.types.BMesh,
    base_pos: Vector,
    direction: Vector,
    length: float,
    base_rad: float,
) -> None:
    """Compact 4-sided curved bramble thorn."""
    fwd = direction.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(fwd.z) < 0.85 else Vector((1.0, 0.0, 0.0))
    u = fwd.cross(ref).normalized()
    v = fwd.cross(u).normalized()

    ring = [
        bm.verts.new(base_pos + u * base_rad),
        bm.verts.new(base_pos + v * base_rad * 0.78),
        bm.verts.new(base_pos - u * base_rad),
        bm.verts.new(base_pos - v * base_rad * 0.78),
    ]
    tip = bm.verts.new(base_pos + fwd * length + Vector((0.0, 0.0, length * 0.22)))
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((ring[i], ring[ni], tip))
    bm.faces.new(list(reversed(ring)))


def _add_lobe_to_bm(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    scale: tuple[float, float, float],
    subdiv: int,
    jitter: float,
    rng: random.Random,
    flatten_bottom: float | None = 0.72,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    """Append a soft sculpted organic foliage lobe directly into a batched BMesh."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = res["verts"]
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    floor_z = -sz * flatten_bottom if flatten_bottom is not None else None
    rot_mat = Euler(rot_euler, "XYZ").to_matrix()
    ctr = Vector(center)
    for v in verts:
        d = 1.0 + rng.uniform(-jitter, jitter) if jitter > 0.0 else 1.0
        lumpy = (
            1.0
            + 0.075 * math.sin(v.co.x * 3.8 + v.co.y * 2.5)
            + 0.055 * math.cos(v.co.z * 3.2 - v.co.x * 2.1)
        )
        lx = v.co.x * sx * d * lumpy
        ly = v.co.y * sy * d * lumpy
        lz = v.co.z * sz * d * lumpy
        if floor_z is not None and lz < floor_z:
            lz = floor_z
        v.co = ctr + (rot_mat @ Vector((lx, ly, lz)))


def _add_leaf_sprig_to_bm(
    bm: bmesh.types.BMesh,
    origin: tuple[float, float, float],
    normal: Vector,
    count: int,
    scale: float,
    rng: random.Random,
) -> None:
    """Small radiating fan of crisp diamond bramble leaves."""
    nrm = normal.normalized()
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(nrm)
    rot_base = quat.to_matrix()
    ctr = Vector(origin)

    for i in range(count):
        ang = (i / max(1, count)) * math.tau + rng.uniform(-0.28, 0.28)
        pitch = rng.uniform(0.32, 0.68)
        leaf_rot = rot_base @ Euler((pitch, 0.0, ang), "XYZ").to_matrix()
        w = scale * rng.uniform(0.56, 0.72)
        ln = scale * rng.uniform(1.15, 1.48)
        th = scale * 0.24
        offset = leaf_rot @ Vector((0.0, ln * 0.58, 0.0))
        lc = ctr + offset

        pts_local = [
            Vector((w, 0.0, 0.0)),
            Vector((-w, 0.0, 0.0)),
            Vector((0.0, ln * 0.78, 0.0)),
            Vector((0.0, -ln * 0.62, 0.0)),
            Vector((0.0, 0.0, th)),
            Vector((0.0, 0.0, -th * 0.85)),
        ]
        vs = [bm.verts.new(lc + (leaf_rot @ p)) for p in pts_local]
        bm.faces.new((vs[0], vs[2], vs[4]))
        bm.faces.new((vs[2], vs[1], vs[4]))
        bm.faces.new((vs[1], vs[3], vs[4]))
        bm.faces.new((vs[3], vs[0], vs[4]))
        bm.faces.new((vs[2], vs[0], vs[5]))
        bm.faces.new((vs[1], vs[2], vs[5]))
        bm.faces.new((vs[3], vs[1], vs[5]))
        bm.faces.new((vs[0], vs[3], vs[5]))


def _add_berry_cluster_to_bm(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    normal: Vector,
    berry_count: int,
    berry_radius: float,
    rng: random.Random,
    subdiv: int = 1,
) -> None:
    """Plump tight cluster of 3–4 glowing blackberries oriented outward."""
    nrm = normal.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(nrm.z) < 0.85 else Vector((1.0, 0.0, 0.0))
    tu = nrm.cross(ref).normalized()
    tv = nrm.cross(tu).normalized()
    ctr = Vector(center)

    phase = rng.uniform(0.0, math.tau)
    for i in range(berry_count):
        if i == 0 and berry_count == 4:
            # Slightly proud center berry for plump pyramidal grape silhouette
            pos = ctr + nrm * (berry_radius * 0.42)
            rad = berry_radius * rng.uniform(1.00, 1.12)
        else:
            ang = phase + (i / max(1, berry_count - (1 if berry_count == 4 else 0))) * math.tau
            spread = berry_radius * (0.98 if berry_count == 3 else 1.06)
            pos = ctr + tu * (math.cos(ang) * spread) + tv * (math.sin(ang) * spread)
            rad = berry_radius * rng.uniform(0.88, 1.06)

        res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=rad)
        for v in res["verts"]:
            # Slight berry drupelet elongation & gentle organic facet variation
            v.co.z *= 1.08
            v.co *= 1.0 + rng.uniform(-0.04, 0.04)
            v.co += pos


def _add_blossom_to_bm(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    normal: Vector,
    scale: float,
    rng: random.Random,
) -> None:
    """Delicate 5-petal cupped wild rose / blackberry blossom (closed center, no gap)."""
    nrm = normal.normalized()
    rot_base = Vector((0.0, 0.0, 1.0)).rotation_difference(nrm).to_matrix()
    ctr = Vector(center)
    phase = rng.uniform(0.0, math.tau)

    for i in range(5):
        ang = phase + (i / 5.0) * math.tau
        pw = 0.017 * scale
        pl = 0.025 * scale
        pth = 0.007 * scale
        # Place petal inner tip tightly near center so blossoms read as complete flowers.
        p_ctr = ctr + (rot_base @ Vector((math.cos(ang) * 0.015 * scale, math.sin(ang) * 0.015 * scale, 0.005 * scale)))
        petal_dir = rot_base @ Euler((0.0, -0.20, ang), "XYZ").to_matrix()
        pts_local = [
            Vector((pl * 0.95, 0.0, 0.0)),
            Vector((-pl * 0.72, 0.0, 0.0)),
            Vector((0.0, pw, 0.0)),
            Vector((0.0, -pw, 0.0)),
            Vector((0.0, 0.0, pth)),
            Vector((0.0, 0.0, -pth * 0.65)),
        ]
        vs = [bm.verts.new(p_ctr + (petal_dir @ p)) for p in pts_local]
        bm.faces.new((vs[0], vs[2], vs[4]))
        bm.faces.new((vs[2], vs[1], vs[4]))
        bm.faces.new((vs[1], vs[3], vs[4]))
        bm.faces.new((vs[3], vs[0], vs[4]))
        bm.faces.new((vs[2], vs[0], vs[5]))
        bm.faces.new((vs[1], vs[2], vs[5]))
        bm.faces.new((vs[3], vs[1], vs[5]))
        bm.faces.new((vs[0], vs[3], vs[5]))


def _surface_point(
    lobe_ctr: tuple[float, float, float],
    lobe_sc: tuple[float, float, float],
    direction: Vector,
    push: float = 1.0,
) -> tuple[Vector, Vector]:
    """Return (world_point, unit_normal) on an ellipsoid lobe surface."""
    d = direction.normalized()
    # Point on ellipsoid in direction d
    sx, sy, sz = lobe_sc
    pt = Vector((
        lobe_ctr[0] + d.x * sx * push,
        lobe_ctr[1] + d.y * sy * push,
        lobe_ctr[2] + d.z * sz * push,
    ))
    nrm = Vector((d.x / max(1e-4, sx), d.y / max(1e-4, sy), d.z / max(1e-4, sz))).normalized()
    return pt, nrm


def _finalize_bm_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.parent = parent
    obj.data.materials.append(mat)
    return link_obj(obj)


def build_wild_blackberry_thicket(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(6200 + variant * 53)
    reset_scene()

    # Strictly palette-driven materials via _lib.materials.get_mat (zero hardcoded colors!).
    mat_grass = get_mat("GrassBase")
    mat_moss = get_mat("Moss")
    mat_moss_light = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_bark = get_mat("Bark")
    mat_oak = get_mat("Oak")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_blackberry = get_mat("BlackberryGlow")
    mat_blossom = get_mat("BlossomPink")

    root = create_root("WildBlackberryThicketRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # Subtle variant mirror/offset for organic uniqueness across instances
    var_flip = 1.0 if variant % 2 == 0 else -1.0
    var_yaw = rng.uniform(-0.08, 0.08) if variant > 0 else 0.0

    # ------------------------------------------------------------------
    # 1. Wide lush mossy base pad flush on z = 0.0 (footprint ~0.89–0.93)
    # ------------------------------------------------------------------
    add(_create_mound("MossMound", 0.435, 0.425, 0.068, mat_grass, rng, segs=24))

    # Inner soft moss cushions creating a cozy fairytale floor inside the stone circle
    for i, (cx, cy, sx, sy, sz) in enumerate([
        (0.0, 0.02, 0.24, 0.22, 0.048),
        (-0.15, -0.10, 0.14, 0.13, 0.036),
        (0.16, -0.09, 0.14, 0.12, 0.034),
        (-0.10, 0.16, 0.15, 0.13, 0.038),
        (0.12, 0.15, 0.14, 0.13, 0.038),
    ]):
        add(
            create_pebble(
                f"InnerMoss_{i}",
                (sx, sy, sz),
                (cx, cy, 0.046),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_light,
                subdiv=1,
                jitter=0.14,
                flatten_bottom=0.65,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 2. 5 weathered standing monolith/cairn stones ringing the thicket
    #    with a slightly lower welcoming opening facing front (-Y)
    # ------------------------------------------------------------------
    stone_specs = [
        # (name, x, y, w, d, h, rot_x, rot_y, rot_z, mat)
        # Rear hero monolith (tallest storybook keystone)
        ("Stone_RearHero", 0.02 * var_flip, 0.295, 0.21, 0.13, 0.48, 0.09, -0.05 * var_flip, 0.12 + var_yaw, mat_stone_b),
        # Back-left standing stone
        ("Stone_BackLeft", -0.255, 0.145, 0.18, 0.125, 0.40, 0.06, -0.11, -0.62 + var_yaw, mat_stone_a),
        # Back-right standing stone
        ("Stone_BackRight", 0.265, 0.135, 0.175, 0.12, 0.37, 0.05, 0.10, 0.58 + var_yaw, mat_stone_c),
        # Front-left lower portal stone
        ("Stone_FrontLeft", -0.255, -0.155, 0.16, 0.115, 0.285, -0.07, -0.09, -1.08 + var_yaw, mat_stone_c),
        # Front-right lower portal stone
        ("Stone_FrontRight", 0.250, -0.165, 0.155, 0.11, 0.255, -0.06, 0.08, 1.05 + var_yaw, mat_stone_b),
    ]
    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]

    for s_name, sx, sy, sw, sd, sh, rx, ry, rz, smat in stone_specs:
        add(
            _create_monolith(
                s_name,
                width=sw,
                depth=sd,
                height=sh,
                loc=(sx, sy, 0.016),
                rot=(rx, ry, rz),
                mat=smat,
                rng=rng,
            )
        )
        # Mossy footing cushion wedged solidly around each monolith base
        add(
            create_pebble(
                f"{s_name}_FootMoss",
                (sw * 0.62, sd * 0.70, 0.042),
                (sx * 1.03, sy * 1.03, 0.036),
                (0.0, 0.0, rz),
                mat=mat_moss_light if s_name.endswith("Hero") or "Front" in s_name else mat_moss,
                subdiv=0,
                jitter=0.18,
                flatten_bottom=0.65,
                rng=rng,
            )
        )
        # Little moss cap perched on the shoulders of selected stones
        if s_name in ("Stone_RearHero", "Stone_BackLeft", "Stone_FrontRight"):
            add(
                create_pebble(
                    f"{s_name}_CapMoss",
                    (sw * 0.36, sd * 0.42, 0.024),
                    (sx + rng.uniform(-0.015, 0.015), sy + rng.uniform(-0.015, 0.015), sh * 0.90),
                    (0.0, 0.0, rz + 0.3),
                    mat=mat_moss_light,
                    subdiv=0,
                    jitter=0.20,
                    flatten_bottom=0.6,
                    rng=rng,
                )
            )

    # Tiny stacked cairn stones beside rear-right & front-left monoliths
    cairn_specs = [
        (-0.34, -0.02, 0.038, (0.064, 0.052, 0.038), mat_stone_a),
        (-0.34, -0.02, 0.072, (0.042, 0.036, 0.024), mat_stone_b),
        (0.33, -0.04, 0.034, (0.058, 0.048, 0.032), mat_stone_c),
        # Welcoming low stepping stones leading into the front -Y opening
        (0.00, -0.32, 0.018, (0.095, 0.066, 0.026), mat_stone_b),
        (-0.08, -0.25, 0.026, (0.068, 0.052, 0.024), mat_stone_a),
        (0.10, -0.26, 0.025, (0.062, 0.048, 0.024), mat_stone_c),
        # Perimeter grounding pebbles
        (-0.14, 0.33, 0.030, (0.056, 0.046, 0.030), mat_stone_c),
        (0.16, 0.31, 0.030, (0.058, 0.044, 0.032), mat_stone_a),
    ]
    for ci, (px, py, pz, psc, pmat) in enumerate(cairn_specs):
        add(
            create_pebble(
                f"CairnPebble_{ci}",
                psc,
                (px, py, pz),
                (rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), rng.uniform(0.0, math.tau)),
                mat=pmat,
                subdiv=0,
                jitter=0.14,
                flatten_bottom=0.68,
                rng=rng,
            )
        )

    # Extra outer moss puffs hugging the mound rim
    for mi, (mx, my, mz) in enumerate([
        (-0.22, -0.30, 0.032),
        (0.21, -0.31, 0.030),
        (-0.37, 0.08, 0.028),
        (0.36, 0.06, 0.028),
        (-0.11, 0.36, 0.028),
        (0.11, 0.36, 0.028),
    ]):
        add(
            create_pebble(
                f"RimMoss_{mi}",
                (rng.uniform(0.044, 0.060), rng.uniform(0.038, 0.052), rng.uniform(0.022, 0.030)),
                (mx, my, mz),
                mat=mat_moss if mi % 2 == 0 else mat_moss_light,
                subdiv=0,
                jitter=0.18,
                flatten_bottom=0.68,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 3. 4 sweeping gnarled thorny bramble vine arches & winding tendrils
    #    (static so export.py batches them cleanly with mound and stones)
    # ------------------------------------------------------------------
    arch_curves = [
        # Grand diagonal hero arch: front-left stone -> high crown -> back-right stone
        (
            Vector((-0.265, -0.185, 0.04)),
            Vector((-0.315, -0.10, 0.60)),
            Vector((0.20, 0.14, 0.68)),
            Vector((0.285, 0.165, 0.05)),
            0.036,
            0.023,
        ),
        # Crossing arch: front-right stone -> high crown -> back-left stone
        (
            Vector((0.265, -0.185, 0.04)),
            Vector((0.305, -0.04, 0.56)),
            Vector((-0.20, 0.15, 0.64)),
            Vector((-0.28, 0.175, 0.05)),
            0.034,
            0.022,
        ),
        # Rear weaving crown arch linking the back stones behind the hero monolith
        (
            Vector((-0.28, 0.125, 0.05)),
            Vector((-0.19, 0.36, 0.58)),
            Vector((0.19, 0.36, 0.58)),
            Vector((0.28, 0.115, 0.05)),
            0.030,
            0.021,
        ),
        # Lower cradling front bramble vine framing the welcoming opening
        (
            Vector((-0.245, -0.195, 0.05)),
            Vector((-0.18, -0.34, 0.29)),
            Vector((0.16, -0.32, 0.26)),
            Vector((0.235, -0.205, 0.05)),
            0.023,
            0.016,
        ),
    ]

    bm_thorns = bmesh.new()
    for ai, (p0, p1, p2, p3, r_start, r_end) in enumerate(arch_curves):
        steps = 12
        main_pts: list[tuple[Vector, float]] = []
        tendril_pts: list[tuple[Vector, float]] = []

        for si in range(steps):
            t = si / (steps - 1)
            pt = _eval_bezier(p0, p1, p2, p3, t)
            # Thickest near roots, subtly swelling across crown
            rad = r_start * (1.0 - t * 0.22) + (r_end - r_start * 0.78) * (t * t)
            main_pts.append((pt, max(0.014, rad)))

            # Spiraling lighter Oak companion tendril hugging the main cane
            ang = t * math.tau * 1.45 + ai * 1.1
            off_r = rad * 0.92
            t_off = Vector((math.cos(ang) * off_r, math.sin(ang) * off_r, math.sin(ang * 0.5) * off_r * 0.45))
            tendril_pts.append((pt + t_off, max(0.008, rad * 0.42)))

            # Add outward-pointing thorns along exposed middle segments
            if 1 < si < steps - 2 and si % 2 == 0:
                out_dir = Vector((pt.x, pt.y, max(0.18, pt.z * 0.6)))
                if out_dir.length < 1e-4:
                    out_dir = Vector((1.0, 0.0, 0.5))
                side_jitter = Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), rng.uniform(0.1, 0.4)))
                thorn_dir = (out_dir.normalized() + side_jitter).normalized()
                _add_thorn_to_bm(
                    bm_thorns,
                    pt + thorn_dir * (rad * 0.72),
                    thorn_dir,
                    length=rng.uniform(0.026, 0.038),
                    base_rad=0.009,
                )

        add(
            _create_tube(
                f"BrambleArch_{ai}",
                main_pts,
                radial_segs=7,
                mat=mat_bark,
                fluting=0.10,
                flute_freq=4,
                twist=1.4,
                clamp_z_min=0.0,
            )
        )
        add(
            _create_tube(
                f"BrambleTendril_{ai}",
                tendril_pts,
                radial_segs=5,
                mat=mat_oak,
                fluting=0.04,
                flute_freq=3,
                twist=0.8,
                clamp_z_min=0.0,
            )
        )

    # Extra grounding root tendrils gripping down from the stone circle to z = 0.0
    root_angles = [-155, -25, 138, 42, 92]
    for ri, deg in enumerate(root_angles):
        ang = math.radians(deg + rng.uniform(-8.0, 8.0))
        ca, sa = math.cos(ang), math.sin(ang)
        r_pts = [
            (Vector((ca * 0.21, sa * 0.21, 0.14)), 0.026),
            (Vector((ca * 0.30, sa * 0.30, 0.072)), 0.020),
            (Vector((ca * 0.38, sa * 0.38, 0.016)), 0.012),
        ]
        add(_create_tube(f"BrambleRoot_{ri}", r_pts, radial_segs=5, mat=mat_bark, clamp_z_min=0.0))

    _finalize_bm_obj("BrambleThorns", bm_thorns, mat_oak, root)

    # ------------------------------------------------------------------
    # 4. ANIM_canopy Empty holding layered bramble canopy, glowing
    #    blackberries, leaf sprigs, and blush wild-rose blossoms
    # ------------------------------------------------------------------
    canopy_pivot = Vector((0.0, 0.0, 0.25))
    anim_canopy = bpy.data.objects.new("ANIM_canopy", None)
    anim_canopy.empty_display_type = "PLAIN_AXES"
    anim_canopy.empty_display_size = 0.08
    anim_canopy.location = canopy_pivot
    link_obj(anim_canopy)

    bm_leaf = bmesh.new()
    bm_moss = bmesh.new()
    bm_moss_lt = bmesh.new()
    bm_berries = bmesh.new()
    bm_blossoms = bmesh.new()

    def rel(wx: float, wy: float, wz: float) -> tuple[float, float, float]:
        return (wx - canopy_pivot.x, wy - canopy_pivot.y, wz - canopy_pivot.z)

    # Deep shaded lower bramble bowl (Leaf) — nestled INSIDE the stone ring
    leaf_lobes = [
        ((0.00, 0.03, 0.25), (0.19, 0.175, 0.115), 2),
        ((-0.16, 0.03, 0.24), (0.125, 0.115, 0.092), 2),
        ((0.16, 0.02, 0.23), (0.125, 0.115, 0.088), 2),
        ((-0.10, -0.10, 0.22), (0.10, 0.095, 0.075), 1),
        ((0.10, -0.11, 0.21), (0.095, 0.09, 0.072), 1),
        ((-0.10, 0.16, 0.30), (0.115, 0.11, 0.088), 1),
        ((0.11, 0.15, 0.29), (0.115, 0.11, 0.085), 1),
    ]
    for ctr, sc, sd in leaf_lobes:
        _add_lobe_to_bm(bm_leaf, rel(*ctr), sc, subdiv=sd, jitter=0.07, rng=rng, flatten_bottom=0.68)

    # Mid-tier lush bramble cushions hugging the arches (Moss)
    moss_lobes = [
        ((-0.02, 0.01, 0.35), (0.175, 0.16, 0.12), 2),
        ((-0.165, -0.02, 0.31), (0.105, 0.10, 0.082), 2),
        ((0.165, -0.01, 0.30), (0.105, 0.098, 0.080), 2),
        ((-0.08, -0.12, 0.28), (0.092, 0.085, 0.070), 2),
        ((0.09, -0.11, 0.27), (0.090, 0.082, 0.068), 2),
        ((-0.03, 0.16, 0.39), (0.115, 0.11, 0.088), 1),
        ((0.12, 0.13, 0.36), (0.10, 0.095, 0.078), 1),
    ]
    for ctr, sc, sd in moss_lobes:
        _add_lobe_to_bm(bm_moss, rel(*ctr), sc, subdiv=sd, jitter=0.07, rng=rng, flatten_bottom=0.72)

    # Sunlit upper rounded crown puffs (MossLight)
    moss_lt_lobes = [
        ((-0.02, -0.01, 0.43), (0.135, 0.125, 0.095), 2),
        ((0.10, 0.04, 0.41), (0.098, 0.092, 0.074), 2),
        ((-0.13, 0.05, 0.40), (0.095, 0.090, 0.072), 2),
        ((0.01, -0.11, 0.34), (0.086, 0.078, 0.064), 2),
        ((0.03, 0.14, 0.44), (0.092, 0.088, 0.070), 1),
    ]
    for ctr, sc, sd in moss_lt_lobes:
        _add_lobe_to_bm(bm_moss_lt, rel(*ctr), sc, subdiv=sd, jitter=0.06, rng=rng, flatten_bottom=0.75)

    # Crisp bramble leaf sprigs anchored solidly onto stones and lobes (zero floating!)
    sprig_specs = [
        ((-0.24, -0.13, 0.27), Vector((-0.55, -0.65, 0.52)), 4, mat_moss_light),
        ((0.23, -0.13, 0.25), Vector((0.55, -0.65, 0.52)), 4, mat_moss),
        ((-0.22, 0.09, 0.33), Vector((-0.7, 0.2, 0.65)), 3, mat_leaf),
        ((0.22, 0.10, 0.32), Vector((0.7, 0.2, 0.65)), 3, mat_moss_light),
        ((0.02, 0.25, 0.46), Vector((0.0, 0.5, 0.85)), 4, mat_moss_light),
        ((-0.12, -0.17, 0.24), Vector((-0.4, -0.82, 0.4)), 3, mat_moss),
        ((0.12, -0.17, 0.23), Vector((0.4, -0.82, 0.4)), 3, mat_moss_light),
        ((0.00, -0.16, 0.35), Vector((0.0, -0.72, 0.68)), 3, mat_leaf),
    ]
    for (sx, sy, sz), nrm, cnt, smat in sprig_specs:
        target_bm = bm_moss_lt if smat == mat_moss_light else (bm_moss if smat == mat_moss else bm_leaf)
        _add_leaf_sprig_to_bm(target_bm, rel(sx, sy, sz), nrm, cnt, scale=0.038, rng=rng)

    # Generous glowing blackberry clusters anchored PROUDLY outside the lobe surfaces
    # Format: (lobe_tuple, direction, count, radius, push_factor)
    lobe_berry_specs = [
        # Front hero cluster right near SOCKET_halo_thicket
        ((moss_lt_lobes[3][0], moss_lt_lobes[3][1]), Vector((0.0, -0.92, 0.38)), 4, 0.028, 1.08),
        ((moss_lobes[3][0], moss_lobes[3][1]), Vector((-0.42, -0.86, 0.28)), 3, 0.026, 1.08),
        ((moss_lobes[4][0], moss_lobes[4][1]), Vector((0.42, -0.86, 0.28)), 3, 0.026, 1.08),
        # Lower welcoming front-left & front-right clusters
        ((leaf_lobes[3][0], leaf_lobes[3][1]), Vector((-0.55, -0.80, 0.25)), 3, 0.024, 1.06),
        ((leaf_lobes[4][0], leaf_lobes[4][1]), Vector((0.55, -0.80, 0.25)), 3, 0.024, 1.06),
        # Sunlit top crown jewel clusters
        ((moss_lt_lobes[0][0], moss_lt_lobes[0][1]), Vector((-0.18, -0.35, 0.92)), 4, 0.027, 1.06),
        ((moss_lt_lobes[1][0], moss_lt_lobes[1][1]), Vector((0.42, -0.22, 0.88)), 3, 0.025, 1.06),
        ((moss_lt_lobes[2][0], moss_lt_lobes[2][1]), Vector((-0.58, -0.18, 0.79)), 3, 0.025, 1.06),
        # Left & right flank clusters for full 360 readability
        ((moss_lobes[1][0], moss_lobes[1][1]), Vector((-0.88, -0.28, 0.38)), 3, 0.026, 1.06),
        ((moss_lobes[2][0], moss_lobes[2][1]), Vector((0.88, -0.28, 0.38)), 3, 0.026, 1.06),
        ((moss_lobes[5][0], moss_lobes[5][1]), Vector((-0.52, 0.76, 0.38)), 3, 0.024, 1.06),
        ((moss_lobes[6][0], moss_lobes[6][1]), Vector((0.52, 0.76, 0.38)), 3, 0.024, 1.06),
        # Rear crown clusters peeking around the hero monolith
        ((moss_lt_lobes[4][0], moss_lt_lobes[4][1]), Vector((0.15, 0.82, 0.55)), 3, 0.024, 1.06),
    ]
    for (l_ctr, l_sc), b_dir, cnt, rad, push in lobe_berry_specs:
        pt, nrm = _surface_point(l_ctr, l_sc, b_dir, push=push)
        _add_berry_cluster_to_bm(bm_berries, rel(pt.x, pt.y, pt.z), nrm, cnt, rad, rng=rng, subdiv=1)

    # Extra hero cluster perched right on the lower front arch rim!
    _add_berry_cluster_to_bm(
        bm_berries,
        rel(-0.02, -0.265, 0.255),
        Vector((0.0, -0.94, 0.34)),
        3,
        0.024,
        rng=rng,
        subdiv=1,
    )

    # Delicate blush-pink wild rose / blackberry blossoms anchored cleanly on surface
    lobe_blossom_specs = [
        ((moss_lt_lobes[3][0], moss_lt_lobes[3][1]), Vector((-0.52, -0.68, 0.52)), 1.18),
        ((moss_lt_lobes[3][0], moss_lt_lobes[3][1]), Vector((0.58, -0.65, 0.48)), 1.12),
        ((moss_lobes[1][0], moss_lobes[1][1]), Vector((-0.68, -0.68, 0.28)), 1.08),
        ((moss_lobes[2][0], moss_lobes[2][1]), Vector((0.68, -0.68, 0.28)), 1.06),
        ((moss_lt_lobes[0][0], moss_lt_lobes[0][1]), Vector((0.12, -0.62, 0.78)), 1.22),
        ((moss_lt_lobes[2][0], moss_lt_lobes[2][1]), Vector((-0.25, -0.45, 0.86)), 1.04),
        ((moss_lt_lobes[1][0], moss_lt_lobes[1][1]), Vector((0.68, -0.42, 0.60)), 1.08),
        ((moss_lobes[1][0], moss_lobes[1][1]), Vector((-0.82, 0.22, 0.52)), 1.02),
        ((moss_lobes[2][0], moss_lobes[2][1]), Vector((0.82, 0.22, 0.52)), 1.00),
        ((moss_lt_lobes[4][0], moss_lt_lobes[4][1]), Vector((-0.35, 0.62, 0.70)), 1.10),
        ((moss_lobes[6][0], moss_lobes[6][1]), Vector((0.55, 0.65, 0.52)), 1.04),
    ]
    for (l_ctr, l_sc), f_dir, fsc in lobe_blossom_specs:
        pt, nrm = _surface_point(l_ctr, l_sc, f_dir, push=1.07)
        _add_blossom_to_bm(bm_blossoms, rel(pt.x, pt.y, pt.z), nrm, fsc, rng=rng)

    _finalize_bm_obj("Canopy_Leaf", bm_leaf, mat_leaf, anim_canopy)
    _finalize_bm_obj("Canopy_Moss", bm_moss, mat_moss, anim_canopy)
    _finalize_bm_obj("Canopy_MossLight", bm_moss_lt, mat_moss_light, anim_canopy)
    _finalize_bm_obj("Canopy_Blackberries", bm_berries, mat_blackberry, anim_canopy)
    _finalize_bm_obj("Canopy_Blossoms", bm_blossoms, mat_blossom, anim_canopy)

    # Socket at exact center of the glowing berry crown
    add_socket("halo_thicket", (0.0, -0.04, 0.34), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_wild_blackberry_thicket(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
