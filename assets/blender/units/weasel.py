"""
Hearthlight articulated rigged 3D enemy: Weasel Raider (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Hearthlight's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/weasel.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import math
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
from mathutils import Euler, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    create_cyl,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_ID = "weasel"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Hearthlight Weasel Raider enemy GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Visual variant index.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_empty(
    name: str,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    parent: bpy.types.Object | None = None,
    display_size: float = 0.04,
) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = display_size
    empty.location = tuple(loc)
    empty.rotation_mode = "XYZ"
    if parent is not None:
        empty.parent = parent
    return link_obj(empty)


def _parent_mesh(obj: bpy.types.Object, parent: bpy.types.Object) -> bpy.types.Object:
    obj.parent = parent
    return obj


def _create_uv_sphere(
    name: str,
    scale: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    segments: int = 10,
    ring_count: int = 6,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm,
        u_segments=segments,
        v_segments=ring_count,
        radius=1.0,
    )
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_limb_between(
    name: str,
    p_start: Vector,
    p_end: Vector,
    r_start: float,
    r_end: float,
    verts: int,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Create a tapered cylinder connecting p_start exactly to p_end in parent local space."""
    delta = p_end - p_start
    length = delta.length
    mid = (p_start + p_end) * 0.5
    rot = Vector((0.0, 0.0, 1.0)).rotation_difference(delta.normalized()).to_euler("XYZ")
    obj = create_cyl(
        name,
        r1=r_start,
        r2=r_end,
        depth=length,
        verts=verts,
        loc=mid,
        rot=tuple(rot),
        mat=mat,
    )
    return _parent_mesh(obj, parent)


def _create_bevel_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float],
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.003,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=bevel,
        segments=1,
        affect="EDGES",
        clamp_overlap=True,
    )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    major_seg: int = 12,
    minor_seg: int = 5,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    scale: Sequence[float] = (1.0, 1.0, 1.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(major_seg):
        theta = (2.0 * math.pi * i) / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring: list[bmesh.types.BMVert] = []
        for j in range(minor_seg):
            phi = (2.0 * math.pi * j) / minor_seg
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_radius + minor_radius * cp
            x = r * ct * scale[0]
            y = r * st * scale[1]
            z = minor_radius * sp * scale[2]
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_tube_along_points(
    name: str,
    points: Sequence[tuple[Vector, float, float]],
    ring_segs: int = 7,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    cap_tip: bool = True,
    smooth: bool = True,
) -> bpy.types.Object:
    """Create a closed lofted tube along a sequence of (pos, rx, rz) points."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(points)
    for idx, (pos, rx, rz) in enumerate(points):
        if idx == 0:
            tangent = (points[1][0] - pos).normalized()
        elif idx == n - 1:
            tangent = (pos - points[-2][0]).normalized()
        else:
            tangent = (points[idx + 1][0] - points[idx - 1][0]).normalized()

        ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        normal = (ref - tangent * ref.dot(tangent)).normalized()
        side = tangent.cross(normal).normalized()

        ring: list[bmesh.types.BMVert] = []
        for s in range(ring_segs):
            ang = (2.0 * math.pi * s) / ring_segs
            offset = side * (math.cos(ang) * rx) + normal * (math.sin(ang) * rz)
            ring.append(bm.verts.new(pos + offset))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(ring_segs):
            ns = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    if cap_tip:
        last_pos = points[-1][0]
        last_tan = (points[-1][0] - points[-2][0]).normalized()
        tip = bm.verts.new(last_pos + last_tan * (points[-1][1] * 1.4))
        last = rings[-1]
        for s in range(ring_segs):
            ns = (s + 1) % ring_segs
            bm.faces.new((last[s], last[ns], tip))
    else:
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a sleek, hunched-forward weasel torso with narrow waist and curved spine."""
    bm = bmesh.new()
    segs = 10
    # (z, rx, ry, y_off) — leans forward toward -Y at top for sneaky predator posture
    rings_spec = [
        (-0.088, 0.036, 0.038, 0.036),
        (-0.055, 0.068, 0.068, 0.028),
        (-0.012, 0.072, 0.068, 0.014),
        (0.030, 0.058, 0.056, -0.008),
        (0.074, 0.068, 0.064, -0.032),
        (0.106, 0.048, 0.046, -0.048),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, rx, ry, y_off in rings_spec:
        ring: list[bmesh.types.BMVert] = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            x = math.cos(ang) * rx
            # Slight angular spine pinch along +Y for leaner silhouette
            spine_bump = 0.007 * max(0.0, math.sin(ang)) ** 3
            y = math.sin(ang) * ry + y_off + spine_bump
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("WeaselTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("WeaselTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_tattered_collar(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a jagged bandit hood-trim collar draped over the hunched shoulders."""
    bm = bmesh.new()
    segs = 12
    thickness = 0.011
    top_out: list[bmesh.types.BMVert] = []
    top_in: list[bmesh.types.BMVert] = []
    bot_out: list[bmesh.types.BMVert] = []
    bot_in: list[bmesh.types.BMVert] = []

    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        rx_top, ry_top = 0.068, 0.062
        jag = 0.022 if i % 2 == 0 else 0.002
        # Slightly higher cowl at back (+Y) for hunched raider look
        back_lift = max(0.0, sa) * 0.026
        z_top = 0.104 + back_lift
        z_bot = 0.060 - jag - max(0.0, -sa) * 0.012
        flare = 1.24 + (0.14 if i % 2 == 0 else -0.02)

        y_off_top = -0.036
        y_off_bot = -0.024

        nx, ny = ca, sa
        top_out.append(bm.verts.new((ca * rx_top + nx * thickness * 0.5, sa * ry_top + y_off_top + ny * thickness * 0.5, z_top)))
        top_in.append(bm.verts.new((ca * rx_top - nx * thickness * 0.5, sa * ry_top + y_off_top - ny * thickness * 0.5, z_top)))
        bot_out.append(bm.verts.new((ca * rx_top * flare + nx * thickness * 0.5, sa * ry_top * flare + y_off_bot + ny * thickness * 0.5, z_bot)))
        bot_in.append(bm.verts.new((ca * rx_top * flare - nx * thickness * 0.5, sa * ry_top * flare + y_off_bot - ny * thickness * 0.5, z_bot)))

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_out[i], bot_out[i], bot_out[ni], top_out[ni]))
        bm.faces.new((top_in[i], top_in[ni], bot_in[ni], bot_in[i]))
        bm.faces.new((top_out[i], top_out[ni], top_in[ni], top_in[i]))
        bm.faces.new((bot_out[i], bot_in[i], bot_in[ni], bot_out[ni]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("WeaselCollar")
    bm.to_mesh(mesh)
    bm.free()
    # Keep faceted so the jagged bandit hood trim reads sharply
    obj = bpy.data.objects.new("WeaselCollar", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_tattered_cloak(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a solid-thickness ragged bandit cape with sharp angular notched hem."""
    bm = bmesh.new()
    cols = 9
    rows = 5
    thickness = 0.010

    outer_grid: list[list[bmesh.types.BMVert]] = []
    inner_grid: list[list[bmesh.types.BMVert]] = []

    # Angular jagged hem drops per column (alternating long points & torn notches)
    hem_jag = (0.018, -0.022, 0.036, -0.026, 0.044, -0.024, 0.032, -0.020, 0.016)

    for r in range(rows):
        t = r / (rows - 1)  # 0 at shoulders, 1 at hem
        z_base = 0.012 - t * 0.168
        # Sweeps sharply back (+Y) as if fluttering in a prowl
        y_center = -0.016 + t * 0.072 + (t * t) * 0.024
        arc_span = math.radians(66.0 + t * 18.0)
        width_r = 0.076 + t * 0.056

        row_out: list[bmesh.types.BMVert] = []
        row_in: list[bmesh.types.BMVert] = []
        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0  # -1..+1
            ang = u * arc_span
            ripple = math.cos(u * math.pi * 2.0) * 0.010 * t
            z_hem = z_base - (hem_jag[c] * (t ** 1.3))
            x = math.sin(ang) * width_r
            y = y_center + math.cos(ang) * (0.026 + t * 0.020) + ripple

            nx = math.sin(ang) * 0.68
            ny = math.cos(ang) * 0.73
            n_len = math.hypot(nx, ny)
            nx /= n_len
            ny /= n_len

            row_out.append(bm.verts.new((x + nx * (thickness * 0.5), y + ny * (thickness * 0.5), z_hem)))
            row_in.append(bm.verts.new((x - nx * (thickness * 0.5), y - ny * (thickness * 0.5), z_hem)))

        outer_grid.append(row_out)
        inner_grid.append(row_in)

    for r in range(rows - 1):
        for c in range(cols - 1):
            bm.faces.new((
                outer_grid[r][c],
                outer_grid[r + 1][c],
                outer_grid[r + 1][c + 1],
                outer_grid[r][c + 1],
            ))
            bm.faces.new((
                inner_grid[r][c],
                inner_grid[r][c + 1],
                inner_grid[r + 1][c + 1],
                inner_grid[r + 1][c],
            ))

    for c in range(cols - 1):
        bm.faces.new((outer_grid[0][c], outer_grid[0][c + 1], inner_grid[0][c + 1], inner_grid[0][c]))
        bm.faces.new((outer_grid[-1][c], inner_grid[-1][c], inner_grid[-1][c + 1], outer_grid[-1][c + 1]))
    for r in range(rows - 1):
        bm.faces.new((outer_grid[r][0], inner_grid[r][0], inner_grid[r + 1][0], outer_grid[r + 1][0]))
        bm.faces.new((outer_grid[r][-1], outer_grid[r + 1][-1], inner_grid[r + 1][-1], inner_grid[r][-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("WeaselCloak")
    bm.to_mesh(mesh)
    bm.free()
    # Faceted angular cloak planes give a sharp tattered raider silhouette
    obj = bpy.data.objects.new("WeaselCloak", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_pointed_ear(
    name: str,
    sx: float,
    mat_outer: bpy.types.Material,
    mat_inner: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a tall, sharp, cocked weasel ear with violet inner face."""
    # Outer charcoal shell — sharp triangular cone flattened along Y
    bm = bmesh.new()
    base_pts = [
        (-0.022, 0.008, 0.0),
        (0.022, 0.008, 0.0),
        (0.016, -0.008, 0.0),
        (-0.016, -0.008, 0.0),
    ]
    mid_pts = [
        (-0.016, 0.006, 0.048),
        (0.016, 0.006, 0.048),
        (0.011, -0.006, 0.048),
        (-0.011, -0.006, 0.048),
    ]
    r0 = [bm.verts.new(p) for p in base_pts]
    r1 = [bm.verts.new(p) for p in mid_pts]
    tip = bm.verts.new((sx * 0.008, -0.004, 0.102))

    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
        bm.faces.new((r1[i], r1[ni], tip))
    bm.faces.new(list(reversed(r0)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (sx * 0.048, 0.006, 0.070)
    obj.rotation_euler = (math.radians(10.0), math.radians(-sx * 28.0), math.radians(-sx * 18.0))
    obj.data.materials.append(mat_outer)
    link_obj(obj)
    _parent_mesh(obj, parent)

    # Violet inner ear lining peeking menacingly toward -Y
    bm_in = bmesh.new()
    v0 = bm_in.verts.new((-0.012, -0.009, 0.008))
    v1 = bm_in.verts.new((0.012, -0.009, 0.008))
    v2 = bm_in.verts.new((0.004, -0.008, 0.076))
    v3 = bm_in.verts.new((-0.004, -0.008, 0.076))
    v4 = bm_in.verts.new((-0.010, -0.002, 0.008))
    v5 = bm_in.verts.new((0.010, -0.002, 0.008))
    v6 = bm_in.verts.new((0.0, -0.002, 0.076))
    bm_in.faces.new((v0, v1, v2, v3))
    bm_in.faces.new((v4, v6, v5))
    bm_in.faces.new((v0, v4, v5, v1))
    bm_in.faces.new((v1, v5, v6, v2))
    bm_in.faces.new((v2, v6, v3))
    bm_in.faces.new((v3, v6, v4, v0))
    bmesh.ops.recalc_face_normals(bm_in, faces=bm_in.faces)

    mesh_in = bpy.data.meshes.new(f"{name}Inner")
    bm_in.to_mesh(mesh_in)
    bm_in.free()
    obj_in = bpy.data.objects.new(f"{name}Inner", mesh_in)
    obj_in.location = obj.location.copy()
    obj_in.rotation_euler = obj.rotation_euler.copy()
    obj_in.data.materials.append(mat_inner)
    link_obj(obj_in)
    _parent_mesh(obj_in, parent)


def _create_spear(
    mat_wood: bpy.types.Material,
    mat_iron: bpy.types.Material,
    parent: bpy.types.Object,
    grip_pos: Vector,
    spear_rot: tuple[float, float, float],
) -> None:
    """Create a crooked briar-twig spear with a jagged dark iron spearhead."""
    spear_mat = Euler(spear_rot, "XYZ").to_matrix()

    def _to_arm(local_pt: Vector) -> Vector:
        return grip_pos + (spear_mat @ local_pt)

    # Crooked briar shaft spanning z = -0.14 (butt) to z = +0.20 (socket)
    shaft_pts = [
        (_to_arm(Vector((0.002, 0.000, -0.140))), 0.007, 0.007),
        (_to_arm(Vector((-0.004, 0.003, -0.055))), 0.0085, 0.0085),
        (_to_arm(Vector((0.005, -0.003, 0.025))), 0.009, 0.009),
        (_to_arm(Vector((-0.006, 0.004, 0.110))), 0.0095, 0.0095),
        (_to_arm(Vector((0.003, -0.002, 0.185))), 0.010, 0.010),
        (_to_arm(Vector((0.000, 0.000, 0.210))), 0.012, 0.012),
    ]
    _create_tube_along_points(
        "WeaselSpearShaft",
        shaft_pts,
        ring_segs=6,
        mat=mat_wood,
        parent=parent,
        cap_tip=False,
        smooth=False,
    )

    # Two gnarly briar thorns jutting off the crooked twig shaft
    for t_idx, (z_off, side_x, side_y) in enumerate(((0.070, 0.020, 0.006), (0.145, -0.022, -0.006))):
        thorn_pts = [
            (_to_arm(Vector((0.0, 0.0, z_off))), 0.005, 0.005),
            (_to_arm(Vector((side_x, side_y, z_off + 0.020))), 0.002, 0.002),
        ]
        _create_tube_along_points(
            f"WeaselSpearThorn_{t_idx}",
            thorn_pts,
            ring_segs=4,
            mat=mat_wood,
            parent=parent,
            cap_tip=True,
            smooth=False,
        )

    # Iron binding ferrule collar at the socket
    ferrule = create_cyl(
        "WeaselSpearFerrule",
        r1=0.014,
        r2=0.012,
        depth=0.024,
        verts=6,
        loc=_to_arm(Vector((0.0, 0.0, 0.210))),
        rot=spear_rot,
        mat=mat_iron,
    )
    _parent_mesh(ferrule, parent)

    # Jagged barbed iron spearhead extending along local +Z
    bm = bmesh.new()
    # (z, half_width, half_thick)
    stations = [
        (0.218, 0.010, 0.005),
        (0.232, 0.028, 0.007),  # wide jagged barb shoulder
        (0.246, 0.018, 0.006),  # notch
        (0.268, 0.023, 0.006),  # upper serrated flare
        (0.298, 0.012, 0.004),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, hw, ht in stations:
        rings.append([
            bm.verts.new((hw, 0.0, z)),
            bm.verts.new((0.0, ht, z)),
            bm.verts.new((-hw, 0.0, z)),
            bm.verts.new((0.0, -ht, z)),
        ])
    for i in range(len(rings) - 1):
        for s in range(4):
            ns = (s + 1) % 4
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    tip = bm.verts.new((0.0, 0.0, 0.332))
    last = rings[-1]
    for s in range(4):
        ns = (s + 1) % 4
        bm.faces.new((last[s], last[ns], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("WeaselSpearHead")
    bm.to_mesh(mesh)
    bm.free()
    head_obj = bpy.data.objects.new("WeaselSpearHead", mesh)
    head_obj.location = grip_pos
    head_obj.rotation_euler = spear_rot
    head_obj.data.materials.append(mat_iron)
    link_obj(head_obj)
    _parent_mesh(head_obj, parent)


def _build_weasel(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    del variant
    mat_charcoal = get_mat("EnemyCharcoal")
    mat_violet = get_mat("EnemyViolet")
    mat_wood = get_mat("EnemyWood")
    mat_iron = get_mat("EnemyIron")
    mat_eye = get_mat("EnemyEyeRed")

    # ── Rig hierarchy (exact requested names & pivots) ──
    anim_root = _create_empty("ANIM_weasel_root", (0.0, 0.0, 0.0), display_size=0.07)
    anim_body = _create_empty("ANIM_body", (0.0, 0.01, 0.165), parent=anim_root, display_size=0.05)
    anim_head = _create_empty("ANIM_head", (0.0, -0.055, 0.112), parent=anim_body, display_size=0.04)
    anim_cloak = _create_empty("ANIM_cloak", (0.0, 0.030, 0.082), parent=anim_body, display_size=0.04)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.074, -0.034, 0.052), parent=anim_body, display_size=0.035)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.074, -0.034, 0.052), parent=anim_body, display_size=0.035)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.046, 0.022, 0.095), parent=anim_root, display_size=0.035)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.046, 0.022, 0.095), parent=anim_root, display_size=0.035)

    # ── BODY (ANIM_body) ──
    _create_torso(mat_charcoal, anim_body)

    # Tattered violet bandit collar / hood trim
    _create_tattered_collar(mat_violet, anim_body)

    # Dark crooked belt + angular iron clasp
    _create_torus(
        "WeaselBelt",
        major_radius=0.072,
        minor_radius=0.0085,
        major_seg=10,
        minor_seg=4,
        loc=(0.0, 0.012, -0.020),
        rot=(math.radians(10.0), 0.0, 0.0),
        scale=(1.0, 0.94, 1.25),
        mat=mat_wood,
        parent=anim_body,
    )
    _create_bevel_box(
        "WeaselBeltClasp",
        (0.026, 0.012, 0.024),
        (0.0, -0.058, -0.028),
        mat=mat_iron,
        parent=anim_body,
        rot=(math.radians(10.0), 0.0, math.radians(6.0)),
        bevel=0.002,
    )
    # Violet scarf tail strap hanging diagonally at front-left waist
    _create_bevel_box(
        "WeaselSashStrap",
        (0.020, 0.008, 0.054),
        (-0.024, -0.056, -0.048),
        mat=mat_violet,
        parent=anim_body,
        rot=(math.radians(14.0), math.radians(-16.0), math.radians(10.0)),
        bevel=0.002,
    )

    # Slightly thicker sleek whip tail curving back (+Y) and curling slightly right for strong side silhouette
    tail_pts = [
        (Vector((0.0, 0.054, -0.068)), 0.026, 0.024),
        (Vector((0.010, 0.112, -0.086)), 0.021, 0.020),
        (Vector((0.036, 0.168, -0.066)), 0.016, 0.015),
        (Vector((0.062, 0.204, -0.020)), 0.012, 0.012),
        (Vector((0.072, 0.218, 0.034)), 0.008, 0.008),
    ]
    _create_tube_along_points(
        "WeaselTail",
        tail_pts,
        ring_segs=6,
        mat=mat_charcoal,
        parent=anim_body,
        cap_tip=True,
        smooth=True,
    )

    # ── HEAD (ANIM_head) ──
    # Sleek low-slung angular skull
    _create_uv_sphere(
        "WeaselSkull",
        (0.068, 0.076, 0.056),
        loc=(0.0, -0.010, 0.042),
        rot=(math.radians(12.0), 0.0, 0.0),
        segments=14,
        ring_count=8,
        mat=mat_charcoal,
        parent=anim_head,
    )
    # Sharp cheek tufts sweeping backward for predator silhouette
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"WeaselCheek_{side_tag}",
            (0.026, 0.044, 0.024),
            loc=(sx * 0.054, 0.004, 0.026),
            rot=(math.radians(12.0), 0.0, math.radians(-sx * 24.0)),
            segments=8,
            ring_count=5,
            mat=mat_charcoal,
            parent=anim_head,
        )

    # Long sharp pointed snout projecting toward -Y
    snout = create_cyl(
        "WeaselSnout",
        r1=0.037,
        r2=0.013,
        depth=0.100,
        verts=10,
        loc=(0.0, -0.088, 0.024),
        rot=(math.radians(102.0), 0.0, 0.0),
        mat=mat_charcoal,
    )
    _parent_mesh(snout, anim_head)
    # Crisp angular nose tip
    _create_uv_sphere(
        "WeaselNose",
        (0.012, 0.011, 0.010),
        loc=(0.0, -0.138, 0.020),
        segments=8,
        ring_count=5,
        mat=mat_iron,
        parent=anim_head,
    )

    # Tall cocked pointed ears with violet inner accents
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_pointed_ear(f"WeaselEar_{side_tag}", sx, mat_charcoal, mat_violet, anim_head)

        # Menacing angular brow ridge overhanging each glowing eye
        _create_bevel_box(
            f"WeaselBrow_{side_tag}",
            (0.030, 0.020, 0.011),
            (sx * 0.029, -0.064, 0.058),
            mat=mat_charcoal,
            parent=anim_head,
            rot=(math.radians(16.0), math.radians(sx * 24.0), math.radians(-sx * 22.0)),
            bevel=0.002,
        )

        # Fierce glowing coral-red eyes seated firmly in sockets, angled menacingly toward -Y
        _create_uv_sphere(
            f"WeaselEye_{side_tag}",
            (0.013, 0.009, 0.0075),
            loc=(sx * 0.029, -0.069, 0.047),
            rot=(math.radians(8.0), math.radians(sx * 20.0), math.radians(-sx * 22.0)),
            segments=8,
            ring_count=5,
            mat=mat_eye,
            parent=anim_head,
        )

    # ── CLOAK (ANIM_cloak) ──
    _create_tattered_cloak(mat_violet, anim_cloak)

    # ── LEFT ARM (ANIM_arm_L) — Clawed forepaw tucked menacingly ready ──
    paw_l = Vector((-0.024, -0.056, -0.048))
    _create_limb_between(
        "WeaselArm_L",
        Vector((0.012, 0.010, 0.008)),
        paw_l,
        r_start=0.022,
        r_end=0.017,
        verts=8,
        mat=mat_charcoal,
        parent=anim_arm_l,
    )
    _create_uv_sphere(
        "WeaselPaw_L",
        (0.021, 0.024, 0.019),
        loc=paw_l,
        segments=8,
        ring_count=5,
        mat=mat_charcoal,
        parent=anim_arm_l,
    )
    # 3 sharp iron claws extending menacingly forward
    for c_idx, cx in enumerate((-0.010, 0.0, 0.010)):
        claw = create_cyl(
            f"WeaselClaw_L_{c_idx}",
            r1=0.004,
            r2=0.001,
            depth=0.024,
            verts=4,
            loc=(paw_l.x + cx, paw_l.y - 0.022, paw_l.z - 0.006),
            rot=(math.radians(104.0), 0.0, math.radians(-cx * 400.0)),
            mat=mat_iron,
        )
        _parent_mesh(claw, anim_arm_l)

    # ── RIGHT ARM + CROOKED BRIAR SPEAR (ANIM_arm_R) ──
    paw_r = Vector((0.044, -0.056, -0.042))
    _create_limb_between(
        "WeaselArm_R",
        Vector((-0.012, 0.010, 0.008)),
        paw_r,
        r_start=0.022,
        r_end=0.017,
        verts=8,
        mat=mat_charcoal,
        parent=anim_arm_r,
    )
    _create_uv_sphere(
        "WeaselPaw_R",
        (0.021, 0.024, 0.019),
        loc=paw_r,
        segments=8,
        ring_count=5,
        mat=mat_charcoal,
        parent=anim_arm_r,
    )

    # Spear angled outward-right & forward-upward so the jagged iron spearhead silhouettes cleanly in open air
    spear_rot = (math.radians(18.0), math.radians(34.0), math.radians(-16.0))
    _create_spear(mat_wood, mat_iron, anim_arm_r, paw_r, spear_rot)

    # ── NIMBLE DIGITIGRADE LEGS (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot is at z = 0.095 world, so foot soles MUST sit flat at local z = -0.095 (world z = 0.000).
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        knee = Vector((0.0, -0.022, -0.036))
        ankle = Vector((0.0, -0.004, -0.072))
        # Upper haunch angled forward to knee
        _create_limb_between(
            f"WeaselThigh_{side_tag}",
            Vector((0.0, 0.008, 0.010)),
            knee,
            r_start=0.028,
            r_end=0.020,
            verts=8,
            mat=mat_charcoal,
            parent=leg_empty,
        )
        # Slim ankle/shin bent back in digitigrade zig-zag
        _create_limb_between(
            f"WeaselShin_{side_tag}",
            knee,
            ankle,
            r_start=0.019,
            r_end=0.015,
            verts=8,
            mat=mat_charcoal,
            parent=leg_empty,
        )

        toe_yaw = math.radians(-sx * 8.0)
        foot = _create_uv_sphere(
            f"WeaselFoot_{side_tag}",
            (0.024, 0.042, 0.018),
            loc=(0.0, -0.026, -0.080),
            rot=(0.0, 0.0, toe_yaw),
            segments=7,
            ring_count=5,
            mat=mat_charcoal,
            parent=leg_empty,
        )
        # Flatten bottom strictly to local z = -0.095 (world z = 0.000)
        mw = foot.matrix_local
        inv_mw = mw.inverted()
        for v in foot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.095:
                lp.z = -0.095
                v.co = inv_mw @ lp
        foot.data.update()

        # Subtle iron toe-claws
        for c_idx, cx in enumerate((-0.010, 0.0, 0.010)):
            claw_x = cx * math.cos(toe_yaw) + (-0.062) * (-math.sin(toe_yaw))
            claw_y = cx * math.sin(toe_yaw) + (-0.062) * math.cos(toe_yaw)
            claw = create_cyl(
                f"WeaselFootClaw_{side_tag}_{c_idx}",
                r1=0.004,
                r2=0.001,
                depth=0.018,
                verts=4,
                loc=(claw_x, claw_y, -0.089),
                rot=(math.radians(96.0), 0.0, toe_yaw),
                mat=mat_iron,
            )
            _parent_mesh(claw, leg_empty)

    nodes = {
        "root": anim_root,
        "body": anim_body,
        "head": anim_head,
        "cloak": anim_cloak,
        "arm_L": anim_arm_l,
        "arm_R": anim_arm_r,
        "leg_L": anim_leg_l,
        "leg_R": anim_leg_r,
    }
    return anim_root, nodes


def _iter_action_fcurves(action: bpy.types.Action):
    """Yield FCurves in both legacy Blender 4.x and slotted/layered Blender 5.x Actions."""
    if hasattr(action, "fcurves") and action.fcurves:
        yield from action.fcurves
        return
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", ()):
                for bag in getattr(strip, "channelbags", ()):
                    for fc in getattr(bag, "fcurves", ()):
                        yield fc


def _apply_smooth_interpolation(action: bpy.types.Action) -> None:
    for fc in _iter_action_fcurves(action):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()


def _key_clip_for_object(
    obj: bpy.types.Object,
    clip_name: str,
    end_frame: int,
    rest_loc: Vector,
    rest_rot: tuple[float, float, float],
    keyframes: Sequence[tuple[int, tuple[float, float, float], tuple[float, float, float]]],
) -> None:
    """Create an Action with delta (dloc, drot) keyframes, smooth it, and push to an NLA track."""
    if obj.animation_data is None:
        obj.animation_data_create()

    action_name = f"{obj.name}_{clip_name}"
    action = bpy.data.actions.new(name=action_name)
    obj.animation_data.action = action
    obj.rotation_mode = "XYZ"

    for frame, dloc, drot in keyframes:
        obj.location = (
            rest_loc.x + dloc[0],
            rest_loc.y + dloc[1],
            rest_loc.z + dloc[2],
        )
        obj.rotation_euler = (
            rest_rot[0] + drot[0],
            rest_rot[1] + drot[1],
            rest_rot[2] + drot[2],
        )
        obj.scale = (1.0, 1.0, 1.0)
        obj.keyframe_insert(data_path="location", frame=frame)
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)
        obj.keyframe_insert(data_path="scale", frame=frame)

    _apply_smooth_interpolation(action)

    # Push onto a non-muted NLA track named EXACTLY clip_name so glTF groups all objects together.
    track = obj.animation_data.nla_tracks.new()
    track.name = clip_name
    track.mute = False
    strip = track.strips.new(clip_name, start=1, action=action)
    strip.action_frame_start = 1.0
    strip.action_frame_end = float(end_frame)
    strip.extrapolation = "HOLD"

    # Detach active action and restore rest pose
    obj.animation_data.action = None
    obj.location = rest_loc.copy()
    obj.rotation_euler = rest_rot
    obj.scale = (1.0, 1.0, 1.0)


def _author_animations(nodes: dict[str, bpy.types.Object]) -> None:
    """Author 3 real NLA clips: idle (49f loop), walk (25f loop), attack (25f jab)."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = 49

    z = (0.0, 0.0, 0.0)
    rad = math.radians

    rest: dict[str, tuple[Vector, tuple[float, float, float]]] = {
        key: (obj.location.copy(), tuple(obj.rotation_euler))
        for key, obj in nodes.items()
    }

    # ── 1. IDLE (frames 1..49, seamless shifty bob, head darting left/right, cloak breathing) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, (0.0, 0.0, 0.0), (rad(-3.0), 0.0, 0.0)),
            (11, (0.0, -0.004, -0.008), (rad(-6.0), rad(2.0), rad(3.5))),
            (25, (0.0, 0.0, 0.004), (rad(-2.0), 0.0, 0.0)),
            (37, (0.0, -0.004, -0.008), (rad(-6.0), rad(-2.0), rad(-3.5))),
            (49, (0.0, 0.0, 0.0), (rad(-3.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(3.0), 0.0, 0.0)),
            (8, z, (rad(2.0), rad(3.0), rad(18.0))),   # quick dart left
            (15, z, (rad(2.0), rad(3.0), rad(16.0))),  # hold stare
            (25, z, (rad(4.0), 0.0, 0.0)),
            (32, z, (rad(2.0), rad(-3.0), rad(-18.0))),  # quick dart right
            (39, z, (rad(2.0), rad(-3.0), rad(-16.0))),
            (49, z, (rad(3.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (14, z, (rad(11.0), rad(2.5), rad(-2.0))),
            (27, z, (rad(6.0), 0.0, 0.0)),
            (38, z, (rad(12.0), rad(-2.5), rad(2.0))),
            (49, z, (rad(4.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (13, (0.0, -0.004, -0.004), (rad(-8.0), rad(-3.0), rad(-4.0))),
            (25, z, (rad(2.0), 0.0, 0.0)),
            (37, (0.0, -0.004, 0.003), (rad(6.0), rad(2.0), rad(3.0))),
            (49, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (14, (0.0, 0.004, 0.003), (rad(6.0), rad(2.0), 0.0)),
            (26, z, (rad(-4.0), 0.0, 0.0)),
            (38, (0.0, -0.004, -0.003), (rad(-7.0), rad(-2.0), 0.0)),
            (49, z, z),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (frames 1..25, quick sneaky prowling scuttle, forward lean, cloak whipping) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (7, (0.0, 0.0, 0.015), (0.0, rad(-5.0), 0.0)),
            (13, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (19, (0.0, 0.0, 0.015), (0.0, rad(5.0), 0.0)),
            (25, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "body": [
            (1, z, (rad(-11.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.004), (rad(-15.0), rad(4.0), rad(9.0))),
            (13, z, (rad(-11.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.004), (rad(-15.0), rad(-4.0), rad(-9.0))),
            (25, z, (rad(-11.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(10.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.003), (rad(13.0), rad(-3.0), rad(-7.0))),
            (13, z, (rad(10.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.003), (rad(13.0), rad(3.0), rad(7.0))),
            (25, z, (rad(10.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(24.0), 0.0, 0.0)),
            (7, z, (rad(36.0), rad(7.0), rad(-5.0))),
            (13, z, (rad(24.0), 0.0, 0.0)),
            (19, z, (rad(36.0), rad(-7.0), rad(5.0))),
            (25, z, (rad(24.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, z),
            (7, (0.0, -0.012, 0.016), (rad(38.0), 0.0, 0.0)),
            (13, z, z),
            (19, (0.0, 0.010, 0.002), (rad(-32.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (7, (0.0, 0.010, 0.002), (rad(-32.0), 0.0, 0.0)),
            (13, z, z),
            (19, (0.0, -0.012, 0.016), (rad(38.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "arm_L": [
            (1, z, z),
            (7, z, (rad(-22.0), rad(-4.0), rad(-5.0))),
            (13, z, z),
            (19, z, (rad(24.0), rad(4.0), rad(5.0))),
            (25, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (7, z, (rad(18.0), rad(-3.0), rad(-4.0))),
            (13, z, z),
            (19, z, (rad(-16.0), rad(3.0), rad(4.0))),
            (25, z, z),
        ],
    }

    # ── 3. ATTACK (frames 1..25, coil back f1-7 -> snap spear thrust f8-12 -> recover) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (7, (0.0, 0.028, -0.018), (rad(7.0), 0.0, 0.0)),
            (12, (0.0, -0.062, 0.006), (rad(-10.0), 0.0, 0.0)),
            (17, (0.0, -0.044, -0.004), (rad(-6.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (7, z, (rad(12.0), rad(-4.0), rad(-24.0))),
            (12, z, (rad(-20.0), rad(6.0), rad(20.0))),
            (17, z, (rad(-14.0), rad(4.0), rad(14.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (7, z, (rad(-8.0), rad(3.0), rad(18.0))),
            (12, z, (rad(14.0), rad(-4.0), rad(-16.0))),
            (17, z, (rad(9.0), rad(-2.0), rad(-10.0))),
            (25, z, z),
        ],
        "cloak": [
            (1, z, (rad(6.0), 0.0, 0.0)),
            (7, z, (rad(26.0), rad(-8.0), 0.0)),
            (12, z, (rad(48.0), rad(10.0), 0.0)),
            (17, z, (rad(34.0), rad(6.0), 0.0)),
            (25, z, (rad(6.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (7, (0.010, -0.010, 0.008), (rad(-14.0), rad(8.0), rad(10.0))),
            (12, (-0.016, 0.020, -0.008), (rad(30.0), rad(-12.0), rad(-16.0))),
            (17, (-0.010, 0.012, -0.004), (rad(20.0), rad(-8.0), rad(-10.0))),
            (25, z, z),
        ],
        # Spear arm coils back right on f1-7, thrusts straight forward toward -Y on f8-12
        "arm_R": [
            (1, z, z),
            (7, (0.016, 0.036, 0.018), (rad(34.0), rad(-12.0), rad(-14.0))),
            (12, (-0.018, -0.056, -0.006), (rad(-58.0), rad(8.0), rad(18.0))),
            (17, (-0.014, -0.042, -0.004), (rad(-44.0), rad(6.0), rad(12.0))),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (7, (0.0, 0.008, 0.002), (rad(-12.0), 0.0, 0.0)),
            (12, (0.0, -0.022, 0.006), (rad(28.0), 0.0, 0.0)),
            (17, (0.0, -0.014, 0.003), (rad(18.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (7, (0.0, -0.010, 0.004), (rad(16.0), 0.0, 0.0)),
            (12, (0.0, 0.024, 0.006), (rad(-28.0), 0.0, 0.0)),
            (17, (0.0, 0.016, 0.003), (rad(-18.0), 0.0, 0.0)),
            (25, z, z),
        ],
    }

    for clip_name, end_frame, table in (
        ("idle", 49, idle_data),
        ("walk", 25, walk_data),
        ("attack", 25, attack_data),
    ):
        for key, obj in nodes.items():
            rest_loc, rest_rot = rest[key]
            _key_clip_for_object(
                obj=obj,
                clip_name=clip_name,
                end_frame=end_frame,
                rest_loc=rest_loc,
                rest_rot=rest_rot,
                keyframes=table[key],
            )


def _join_anim_children_by_material(nodes: dict[str, bpy.types.Object]) -> None:
    """Batch direct mesh children per ANIM_* node by material to slash draw calls & GLB size."""
    bpy.context.view_layer.update()
    for key, parent in nodes.items():
        groups: dict[str, list[bpy.types.Object]] = defaultdict(list)
        for child in list(parent.children):
            if child.type != "MESH":
                continue
            mat = child.data.materials[0] if child.data.materials and child.data.materials[0] else None
            mat_name = mat.name if mat is not None else "Default"
            groups[mat_name].append(child)

        for mat_name in sorted(groups.keys()):
            objs = groups[mat_name]
            if len(objs) <= 1:
                objs[0].name = f"Part_{key}_{mat_name}"
                continue
            bpy.ops.object.select_all(action="DESELECT")
            for o in objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            bpy.ops.object.join()
            joined = bpy.context.view_layer.objects.active
            joined.name = f"Part_{key}_{mat_name}"
            joined.data.name = f"Part_{key}_{mat_name}"
            joined.data.update()

    bpy.ops.object.select_all(action="DESELECT")


def main() -> None:
    args = _parse_args()
    reset_scene()
    root, nodes = _build_weasel(variant=args.variant)
    _join_anim_children_by_material(nodes)
    _author_animations(nodes)

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    export_asset(
        asset_id=ASSET_ID,
        asset_class=ASSET_CLASS,
        root=root,
        variant=args.variant,
    )
    render_asset_preview(
        asset_id=ASSET_ID,
        skip_preview=args.skip_preview,
    )


if __name__ == "__main__":
    main()
