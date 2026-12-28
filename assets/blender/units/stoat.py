"""
Hearthlight articulated rigged 3D enemy: Stoat Brute (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Hearthlight's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/stoat.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import sys
from collections import defaultdict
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

ASSET_ID = "stoat"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Hearthlight Stoat Brute enemy GLB.")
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


def _parent_mesh(
    obj: bpy.types.Object,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    obj.parent = parent
    return obj


def _create_uv_sphere(
    name: str,
    scale: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    segments: int = 12,
    ring_count: int = 8,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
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


def _create_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    major_seg: int = 14,
    minor_seg: int = 6,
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


def _create_beveled_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    bevel: float = 0.006,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )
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


def _create_cone(
    name: str,
    r1: float,
    r2: float,
    depth: float,
    verts: int = 6,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    flat: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if not flat:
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
    ring_segs: int = 8,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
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
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_barrel_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a heavy, barrel-chested inverted-trapezoid brute torso."""
    bm = bmesh.new()
    segs = 10
    # (z, rx, ry, y_off) — broad muscular upper chest tapering to stout hips
    rings_spec = [
        (-0.125, 0.072, 0.062, 0.008),
        (-0.088, 0.126, 0.104, 0.006),
        (-0.032, 0.138, 0.112, 0.000),
        (0.032, 0.162, 0.126, -0.010),
        (0.095, 0.168, 0.128, -0.018),
        (0.145, 0.132, 0.104, -0.022),
        (0.175, 0.078, 0.068, -0.020),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, rx, ry, y_off in rings_spec:
        ring: list[bmesh.types.BMVert] = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            # Slightly flatten the back & push out broad pectoral ridge
            chest_bulge = 1.0 + (0.08 if math.sin(ang) < -0.2 and z > 0.0 else 0.0)
            x = math.cos(ang) * rx
            y = math.sin(ang) * ry * chest_bulge + y_off
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("StoatTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("StoatTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_tattered_scarf_tail(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a thick, ragged trailing scarf tail hanging behind ANIM_scarf (+Y)."""
    bm = bmesh.new()
    cols = 5
    rows = 4
    thickness = 0.015

    outer_grid: list[list[bmesh.types.BMVert]] = []
    inner_grid: list[list[bmesh.types.BMVert]] = []

    for r in range(rows):
        t = r / (rows - 1)  # 0 at shoulders, 1 at ragged hem
        z = 0.010 - t * 0.215
        y_center = 0.004 + t * 0.056 + (t * t) * 0.022
        half_w = 0.068 + t * 0.028
        row_out: list[bmesh.types.BMVert] = []
        row_in: list[bmesh.types.BMVert] = []

        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0  # -1..+1
            x = u * half_w + math.sin(t * math.pi) * 0.012
            # Dramatic ragged notch pattern along bottom edge
            jag = ((c % 2) * 0.028 - 0.010) * (t ** 1.4)
            curl_y = math.cos(u * math.pi) * 0.012 * t
            z_hem = z - jag

            row_out.append(bm.verts.new((x, y_center + curl_y + thickness * 0.5, z_hem)))
            row_in.append(bm.verts.new((x, y_center + curl_y - thickness * 0.5, z_hem)))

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
    mesh = bpy.data.meshes.new("StoatScarfTail")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("StoatScarfTail", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_club_body(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a chunky, knobbly wooden war club along local +Z (grip at z=0)."""
    bm = bmesh.new()
    segs = 8
    # (z, radius, knot_amp, phase)
    stations = [
        (-0.075, 0.024, 0.002, 0.0),  # pommel flare
        (-0.045, 0.017, 0.001, 0.6),  # lower grip
        (0.020, 0.018, 0.001, 1.2),   # upper grip in fist
        (0.095, 0.032, 0.003, 1.9),   # swelling neck
        (0.175, 0.056, 0.006, 2.5),   # lower club head
        (0.245, 0.070, 0.008, 0.4),   # thickest smash head
        (0.305, 0.062, 0.006, 1.5),   # upper taper
        (0.342, 0.034, 0.003, 2.2),   # blunt crown
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, rad, knot, phase in stations:
        ring: list[bmesh.types.BMVert] = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            wobble = math.sin(ang * 3.0 + phase) * knot + math.cos(ang * 2.0 - phase) * (knot * 0.5)
            r = rad + wobble
            ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("StoatClubBody")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("StoatClubBody", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_spiked_club(
    parent: bpy.types.Object,
    grip_pos: Vector,
    club_rot: tuple[float, float, float],
    mat_wood: bpy.types.Material,
    mat_iron: bpy.types.Material,
    mat_violet: bpy.types.Material,
) -> None:
    """Assemble the heavy knobbly war club with iron bands and iron/violet spikes."""
    rot_m = Euler(club_rot, "XYZ").to_matrix()

    club = _create_club_body(mat_wood, parent)
    club.location = grip_pos
    club.rotation_euler = club_rot

    # Iron pommel cap
    pommel_pos = grip_pos + (rot_m @ Vector((0.0, 0.0, -0.072)))
    _create_uv_sphere(
        "StoatClubPommel",
        (0.025, 0.025, 0.018),
        loc=pommel_pos,
        rot=club_rot,
        segments=6,
        ring_count=4,
        mat=mat_iron,
        parent=parent,
    )

    # Two chunky iron bands wrapping the club head
    for b_idx, (bz, br, minor) in enumerate(((0.168, 0.055, 0.010), (0.282, 0.066, 0.010))):
        band_pos = grip_pos + (rot_m @ Vector((0.0, 0.0, bz)))
        _create_torus(
            f"StoatClubBand_{b_idx}",
            major_radius=br,
            minor_radius=minor,
            major_seg=10,
            minor_seg=4,
            loc=band_pos,
            rot=club_rot,
            mat=mat_iron,
            parent=parent,
        )

    # Two rings of menacing spikes (alternating iron & violet accents)
    spike_rings = [
        (0.205, 0.058, 5, 0.0, 0.054),
        (0.268, 0.064, 5, math.pi / 5.0, 0.058),
    ]
    for ring_idx, (sz, sr, count, phase, length) in enumerate(spike_rings):
        for i in range(count):
            ang = phase + (2.0 * math.pi * i) / count
            local_dir = Vector((math.cos(ang), math.sin(ang), 0.14)).normalized()
            local_base = Vector((math.cos(ang) * sr, math.sin(ang) * sr, sz))
            world_pos = grip_pos + (rot_m @ (local_base + local_dir * (length * 0.42)))
            world_dir = (rot_m @ local_dir).normalized()
            quat = world_dir.to_track_quat("Z", "Y")
            use_violet = (i + ring_idx) % 2 == 1
            _create_cone(
                f"StoatClubSpike_{ring_idx}_{i}",
                r1=0.017,
                r2=0.002,
                depth=length,
                verts=4,
                loc=world_pos,
                rot=quat.to_euler("XYZ"),
                mat=mat_violet if use_violet else mat_iron,
                parent=parent,
                flat=True,
            )

    # Top crown spike on the tip of the club
    tip_dir = (rot_m @ Vector((0.0, 0.0, 1.0))).normalized()
    tip_pos = grip_pos + (rot_m @ Vector((0.0, 0.0, 0.352)))
    _create_cone(
        "StoatClubSpikeTop",
        r1=0.019,
        r2=0.002,
        depth=0.055,
        verts=4,
        loc=tip_pos,
        rot=tip_dir.to_track_quat("Z", "Y").to_euler("XYZ"),
        mat=mat_iron,
        parent=parent,
        flat=True,
    )


def _build_stoat(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    mat_charcoal = get_mat("EnemyCharcoal")
    mat_violet = get_mat("EnemyViolet")
    mat_wood = get_mat("EnemyWood")
    mat_iron = get_mat("EnemyIron")
    mat_eye_red = get_mat("EnemyEyeRed")

    # ── Rig hierarchy (exact requested names & pivots) ──
    anim_root = _create_empty("ANIM_stoat_root", (0.0, 0.0, 0.0), display_size=0.08)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.258), parent=anim_root, display_size=0.06)
    anim_head = _create_empty("ANIM_head", (0.0, -0.036, 0.172), parent=anim_body, display_size=0.05)
    anim_scarf = _create_empty("ANIM_scarf", (0.0, 0.105, 0.132), parent=anim_body, display_size=0.05)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.150, -0.020, 0.112), parent=anim_body, display_size=0.05)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.150, -0.020, 0.112), parent=anim_body, display_size=0.05)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.088, -0.005, 0.118), parent=anim_root, display_size=0.04)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.088, -0.005, 0.118), parent=anim_root, display_size=0.04)

    # ── BODY (ANIM_body) ──
    _create_barrel_torso(mat_charcoal, anim_body)

    # Heavy belt wrap + chunky iron buckle at waist
    _create_torus(
        "StoatBelt",
        major_radius=0.134,
        minor_radius=0.017,
        major_seg=10,
        minor_seg=4,
        loc=(0.0, 0.002, -0.042),
        scale=(1.02, 0.85, 1.35),
        mat=mat_violet,
        parent=anim_body,
    )
    _create_beveled_box(
        "StoatBeltBuckle",
        (0.062, 0.022, 0.052),
        loc=(0.0, -0.122, -0.042),
        mat=mat_iron,
        parent=anim_body,
        bevel=0.006,
    )
    _create_beveled_box(
        "StoatBeltBuckleInner",
        (0.032, 0.016, 0.026),
        loc=(0.0, -0.128, -0.042),
        mat=mat_charcoal,
        parent=anim_body,
        bevel=0.003,
    )
    # Iron belt studs flanking the buckle
    for sx in (-1.0, 1.0):
        _create_uv_sphere(
            f"StoatBeltStud_{'L' if sx < 0 else 'R'}",
            (0.012, 0.010, 0.012),
            loc=(sx * 0.068, -0.106, -0.042),
            segments=6,
            ring_count=4,
            mat=mat_iron,
            parent=anim_body,
        )

    # Thick tattered violet scarf collar wrapping broad neck & upper chest
    _create_torus(
        "StoatScarfCollarLower",
        major_radius=0.118,
        minor_radius=0.036,
        major_seg=10,
        minor_seg=5,
        loc=(0.0, -0.014, 0.132),
        rot=(math.radians(10.0), 0.0, 0.0),
        scale=(1.12, 0.96, 0.90),
        mat=mat_violet,
        parent=anim_body,
    )
    _create_torus(
        "StoatScarfCollarUpper",
        major_radius=0.100,
        minor_radius=0.028,
        major_seg=10,
        minor_seg=4,
        loc=(0.0, -0.018, 0.160),
        rot=(math.radians(14.0), 0.0, 0.0),
        scale=(1.08, 0.94, 0.85),
        mat=mat_violet,
        parent=anim_body,
    )
    # Front scarf tuck/drape flap sitting cleanly over upper chest
    _create_beveled_box(
        "StoatScarfFrontFlap",
        (0.066, 0.022, 0.082),
        loc=(0.016, -0.142, 0.102),
        rot=(math.radians(-6.0), math.radians(6.0), math.radians(8.0)),
        mat=mat_violet,
        parent=anim_body,
        bevel=0.008,
    )

    # Short thick stubby stoat tail curling slightly up at rear (+Y)
    tail_pts = [
        (Vector((0.0, 0.092, -0.078)), 0.042, 0.038),
        (Vector((0.0, 0.145, -0.064)), 0.036, 0.032),
        (Vector((0.0, 0.188, -0.030)), 0.022, 0.020),
    ]
    _create_tube_along_points(
        "StoatStubTail",
        tail_pts,
        ring_segs=6,
        mat=mat_charcoal,
        parent=anim_body,
    )

    # ── HEAD (ANIM_head) ──
    # Heavy skull dome tucked slightly low between massive brute shoulders
    _create_uv_sphere(
        "StoatHeadDome",
        (0.110, 0.104, 0.096),
        loc=(0.0, -0.004, 0.072),
        segments=10,
        ring_count=6,
        mat=mat_charcoal,
        parent=anim_head,
    )
    # Thick jowls / heavy lower jaw
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"StoatJowl_{side_tag}",
            (0.056, 0.062, 0.046),
            loc=(sx * 0.068, -0.028, 0.038),
            segments=6,
            ring_count=4,
            mat=mat_charcoal,
            parent=anim_head,
        )

    # Blunt menacing snout + iron nose tip
    snout = _create_beveled_box(
        "StoatSnout",
        (0.082, 0.082, 0.058),
        loc=(0.0, -0.102, 0.040),
        rot=(math.radians(8.0), 0.0, 0.0),
        mat=mat_charcoal,
        parent=anim_head,
        bevel=0.016,
    )
    del snout
    _create_uv_sphere(
        "StoatNose",
        (0.022, 0.016, 0.016),
        loc=(0.0, -0.144, 0.050),
        segments=6,
        ring_count=4,
        mat=mat_iron,
        parent=anim_head,
    )

    # Heavy scowling violet brow ridge overhanging recessed coral-red eyes
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        brow_pts = [
            (Vector((sx * 0.008, -0.114, 0.076)), 0.019, 0.014),
            (Vector((sx * 0.046, -0.108, 0.092)), 0.023, 0.016),
            (Vector((sx * 0.082, -0.072, 0.106)), 0.018, 0.013),
        ]
        _create_tube_along_points(
            f"StoatBrow_{side_tag}",
            brow_pts,
            ring_segs=5,
            mat=mat_violet,
            parent=anim_head,
        )

        # Fierce glowing coral-red eye tucked right underneath the brow
        _create_uv_sphere(
            f"StoatEye_{side_tag}",
            (0.022, 0.015, 0.016),
            loc=(sx * 0.045, -0.103, 0.068),
            rot=(0.0, math.radians(-sx * 20.0), math.radians(sx * 14.0)),
            segments=6,
            ring_count=4,
            mat=mat_eye_red,
            parent=anim_head,
        )

        # Rounded menacing ears angled outward
        _create_uv_sphere(
            f"StoatEar_{side_tag}",
            (0.034, 0.020, 0.038),
            loc=(sx * 0.088, 0.014, 0.150),
            rot=(math.radians(10.0), math.radians(-sx * 32.0), math.radians(-sx * 18.0)),
            segments=6,
            ring_count=4,
            mat=mat_charcoal,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"StoatEarInner_{side_tag}",
            (0.018, 0.010, 0.022),
            loc=(sx * 0.088, 0.000, 0.148),
            rot=(math.radians(10.0), math.radians(-sx * 32.0), math.radians(-sx * 18.0)),
            segments=5,
            ring_count=3,
            mat=mat_violet,
            parent=anim_head,
        )

    # ── SCARF TAIL (ANIM_scarf) ──
    _create_tattered_scarf_tail(mat_violet, anim_scarf)

    # ── LEFT ARM + PAULDRON + IRON BRACER & FIST (ANIM_arm_L) ──
    # Ragged violet shoulder pauldron wrap over left brute shoulder
    _create_uv_sphere(
        "StoatPauldron_L",
        (0.068, 0.072, 0.052),
        loc=(-0.018, 0.0, 0.022),
        rot=(0.0, math.radians(-24.0), 0.0),
        segments=8,
        ring_count=5,
        mat=mat_violet,
        parent=anim_arm_l,
    )
    for sp_idx, sy in enumerate((-0.026, 0.018)):
        _create_cone(
            f"StoatPauldronSpike_L_{sp_idx}",
            r1=0.015,
            r2=0.002,
            depth=0.036,
            verts=4,
            loc=(-0.058, sy, 0.054),
            rot=(math.radians(sy * 350.0), math.radians(-52.0), 0.0),
            mat=mat_iron,
            parent=anim_arm_l,
        )

    upper_arm_l = create_cyl(
        "StoatUpperArm_L",
        r1=0.044,
        r2=0.050,
        depth=0.105,
        verts=8,
        loc=(-0.024, -0.014, -0.032),
        rot=(math.radians(24.0), math.radians(-18.0), math.radians(10.0)),
        mat=mat_charcoal,
    )
    _parent_mesh(upper_arm_l, anim_arm_l)

    forearm_l = create_cyl(
        "StoatForearm_L",
        r1=0.046,
        r2=0.040,
        depth=0.095,
        verts=8,
        loc=(-0.042, -0.046, -0.098),
        rot=(math.radians(48.0), math.radians(-6.0), math.radians(12.0)),
        mat=mat_charcoal,
    )
    _parent_mesh(forearm_l, anim_arm_l)

    # Heavy iron bracer band on left forearm
    bracer_l = create_cyl(
        "StoatBracer_L",
        r1=0.052,
        r2=0.049,
        depth=0.044,
        verts=8,
        loc=(-0.044, -0.056, -0.108),
        rot=(math.radians(48.0), math.radians(-6.0), math.radians(12.0)),
        mat=mat_iron,
    )
    _parent_mesh(bracer_l, anim_arm_l)

    # Clenched heavy brute fist
    _create_beveled_box(
        "StoatFist_L",
        (0.072, 0.068, 0.064),
        loc=(-0.048, -0.088, -0.138),
        rot=(math.radians(18.0), math.radians(-8.0), math.radians(18.0)),
        mat=mat_charcoal,
        parent=anim_arm_l,
        bevel=0.018,
    )

    # ── RIGHT ARM + SPIKED WOODEN WAR CLUB (ANIM_arm_R) ──
    # Smaller ragged violet shoulder wrap on right shoulder
    _create_uv_sphere(
        "StoatPauldron_R",
        (0.058, 0.064, 0.044),
        loc=(0.012, 0.0, 0.020),
        rot=(0.0, math.radians(22.0), 0.0),
        segments=8,
        ring_count=5,
        mat=mat_violet,
        parent=anim_arm_r,
    )

    upper_arm_r = create_cyl(
        "StoatUpperArm_R",
        r1=0.044,
        r2=0.050,
        depth=0.105,
        verts=8,
        loc=(0.022, -0.018, -0.028),
        rot=(math.radians(32.0), math.radians(16.0), math.radians(-10.0)),
        mat=mat_charcoal,
    )
    _parent_mesh(upper_arm_r, anim_arm_r)

    forearm_r = create_cyl(
        "StoatForearm_R",
        r1=0.046,
        r2=0.040,
        depth=0.095,
        verts=8,
        loc=(0.036, -0.058, -0.082),
        rot=(math.radians(66.0), math.radians(6.0), math.radians(-10.0)),
        mat=mat_charcoal,
    )
    _parent_mesh(forearm_r, anim_arm_r)

    bracer_r = create_cyl(
        "StoatBracer_R",
        r1=0.052,
        r2=0.049,
        depth=0.044,
        verts=8,
        loc=(0.038, -0.068, -0.088),
        rot=(math.radians(66.0), math.radians(6.0), math.radians(-10.0)),
        mat=mat_iron,
    )
    _parent_mesh(bracer_r, anim_arm_r)

    fist_r_pos = Vector((0.044, -0.072, -0.094))
    _create_beveled_box(
        "StoatFist_R",
        (0.070, 0.066, 0.064),
        loc=fist_r_pos,
        rot=(math.radians(22.0), math.radians(8.0), math.radians(-16.0)),
        mat=mat_charcoal,
        parent=anim_arm_r,
        bevel=0.018,
    )

    # Hoist the chunky spiked club outward & slightly back so the face and glowing eyes read clearly!
    grip_pos = Vector((0.044, -0.072, -0.094))
    club_rot = (math.radians(-16.0), math.radians(8.0), math.radians(-10.0))
    _create_spiked_club(
        parent=anim_arm_r,
        grip_pos=grip_pos,
        club_rot=club_rot,
        mat_wood=mat_wood,
        mat_iron=mat_iron,
        mat_violet=mat_violet,
    )

    # ── LEGS + WIDE STURDY BOOTS (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot is at z = 0.118 world, so foot sole MUST sit strictly at local z = -0.118!
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        leg = create_cyl(
            f"StoatLeg_{side_tag}",
            r1=0.044,
            r2=0.052,
            depth=0.112,
            verts=8,
            loc=(0.0, 0.0, -0.036),
            mat=mat_charcoal,
        )
        _parent_mesh(leg, leg_empty)

        toe_yaw = math.radians(-sx * 12.0)
        # Iron boot cuff wrap
        cuff = _create_torus(
            f"StoatBootCuff_{side_tag}",
            major_radius=0.044,
            minor_radius=0.011,
            major_seg=8,
            minor_seg=4,
            loc=(0.0, -0.004, -0.068),
            mat=mat_iron,
            parent=leg_empty,
        )
        del cuff

        # Flat-bottomed wide sturdy boot seated at local z = -0.118 (world z = 0.000)
        foot = _create_uv_sphere(
            f"StoatFoot_{side_tag}",
            (0.052, 0.072, 0.034),
            loc=(0.0, -0.022, -0.088),
            rot=(0.0, 0.0, toe_yaw),
            segments=8,
            ring_count=5,
            mat=mat_charcoal,
            parent=leg_empty,
        )
        mw = foot.matrix_local
        inv_mw = mw.inverted()
        for v in foot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.118:
                lp.z = -0.118
                v.co = inv_mw @ lp
        foot.data.update()

    nodes = {
        "root": anim_root,
        "body": anim_body,
        "head": anim_head,
        "scarf": anim_scarf,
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
    """Author 3 real NLA clips: idle (1..49), walk (1..25), attack (1..25)."""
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

    # ── 1. IDLE (frames 1..49, slow heavy breathing, subtle weight shift, flexing club arm) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (25, z, z),
            (49, z, z),
        ],
        "body": [
            (1, (0.0, 0.0, 0.0), (rad(-2.0), 0.0, 0.0)),
            (14, (0.0, 0.0, 0.011), (rad(-4.0), rad(1.5), rad(2.0))),
            (26, (0.0, 0.0, 0.0), (rad(-2.0), 0.0, 0.0)),
            (38, (0.0, 0.0, 0.010), (rad(-4.0), rad(-1.5), rad(-2.0))),
            (49, (0.0, 0.0, 0.0), (rad(-2.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(3.0), 0.0, 0.0)),
            (14, (0.0, 0.0, 0.002), (rad(5.5), rad(2.5), rad(4.5))),
            (26, z, (rad(2.5), 0.0, 0.0)),
            (38, (0.0, 0.0, 0.002), (rad(5.0), rad(-2.5), rad(-4.5))),
            (49, z, (rad(3.0), 0.0, 0.0)),
        ],
        "scarf": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (18, z, (rad(9.0), rad(3.0), 0.0)),
            (34, z, (rad(6.0), rad(-3.0), 0.0)),
            (49, z, (rad(4.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (15, (0.0, 0.0, -0.003), (rad(4.0), rad(-3.0), 0.0)),
            (33, (0.0, 0.0, 0.003), (rad(-2.5), rad(2.0), 0.0)),
            (49, z, z),
        ],
        # Heavy club arm flexes slightly with breathing
        "arm_R": [
            (1, z, z),
            (16, (0.0, 0.0, 0.004), (rad(-6.0), rad(3.0), rad(2.0))),
            (32, (0.0, 0.0, -0.003), (rad(4.0), rad(-2.0), rad(-2.0))),
            (49, z, z),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (frames 1..25, lumbering stomp march with side-to-side shoulder roll) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (7, (0.0, 0.0, 0.022), (0.0, rad(-7.5), 0.0)),
            (13, (0.0, 0.0, -0.004), (0.0, 0.0, 0.0)),
            (19, (0.0, 0.0, 0.022), (0.0, rad(7.5), 0.0)),
            (25, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "body": [
            (1, z, (rad(-8.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.005), (rad(-11.0), rad(4.0), rad(9.5))),
            (13, z, (rad(-8.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.005), (rad(-11.0), rad(-4.0), rad(-9.5))),
            (25, z, (rad(-8.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(6.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.004), (rad(9.0), rad(-4.5), rad(-6.5))),
            (13, z, (rad(6.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.004), (rad(9.0), rad(4.5), rad(6.5))),
            (25, z, (rad(6.0), 0.0, 0.0)),
        ],
        "scarf": [
            (1, z, (rad(16.0), 0.0, 0.0)),
            (7, z, (rad(28.0), rad(6.0), rad(-5.0))),
            (13, z, (rad(16.0), 0.0, 0.0)),
            (19, z, (rad(28.0), rad(-6.0), rad(5.0))),
            (25, z, (rad(16.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, z),
            (7, (0.0, -0.010, 0.020), (rad(34.0), 0.0, 0.0)),
            (13, z, z),
            (19, (0.0, 0.008, 0.002), (rad(-26.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (7, (0.0, 0.008, 0.002), (rad(-26.0), 0.0, 0.0)),
            (13, z, z),
            (19, (0.0, -0.010, 0.020), (rad(34.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "arm_L": [
            (1, z, z),
            (7, z, (rad(-22.0), rad(-4.0), rad(-4.0))),
            (13, z, z),
            (19, z, (rad(24.0), rad(3.0), rad(5.0))),
            (25, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (7, z, (rad(18.0), rad(-2.0), rad(-5.0))),
            (13, z, z),
            (19, z, (rad(-18.0), rad(4.0), rad(4.0))),
            (25, z, z),
        ],
    }

    # ── 3. ATTACK (frames 1..25, heavy overhead club smash: wind-up f1..8, slam f9..13, bounce & recover) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (8, (0.0, 0.028, 0.014), (rad(10.0), 0.0, 0.0)),
            (13, (0.0, -0.056, -0.022), (rad(-14.0), 0.0, 0.0)),
            (16, (0.0, -0.044, -0.008), (rad(-9.0), 0.0, 0.0)),
            (19, (0.0, -0.028, -0.012), (rad(-6.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (8, z, (rad(16.0), rad(-3.0), rad(-14.0))),
            (13, z, (rad(-24.0), rad(5.0), rad(18.0))),
            (16, z, (rad(-16.0), rad(3.0), rad(12.0))),
            (19, z, (rad(-11.0), rad(2.0), rad(7.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (8, z, (rad(-10.0), 0.0, rad(10.0))),
            (13, z, (rad(16.0), 0.0, rad(-12.0))),
            (16, z, (rad(10.0), 0.0, rad(-8.0))),
            (25, z, z),
        ],
        "scarf": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (8, z, (rad(14.0), rad(-6.0), 0.0)),
            (13, z, (rad(52.0), rad(8.0), 0.0)),
            (16, z, (rad(36.0), rad(4.0), 0.0)),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        # Left arm pulls back to counterbalance overhead wind-up, then braces on slam
        "arm_L": [
            (1, z, z),
            (8, (0.0, 0.014, 0.016), (rad(38.0), rad(-10.0), rad(-12.0))),
            (13, (-0.010, 0.022, -0.008), (rad(-32.0), rad(-16.0), rad(-18.0))),
            (17, (-0.006, 0.012, -0.004), (rad(-18.0), rad(-8.0), rad(-10.0))),
            (25, z, z),
        ],
        # Right arm hoists club WAY overhead on f1..8, slams brutally downward on f9..13, bounces on f16
        "arm_R": [
            (1, z, z),
            (8, (0.0, 0.024, 0.042), (rad(98.0), rad(-10.0), rad(-10.0))),
            (13, (-0.018, -0.036, -0.024), (rad(-88.0), rad(14.0), rad(18.0))),
            (16, (-0.012, -0.024, -0.010), (rad(-66.0), rad(10.0), rad(12.0))),
            (19, (-0.008, -0.016, -0.008), (rad(-46.0), rad(6.0), rad(8.0))),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (8, (0.0, -0.014, 0.004), (rad(12.0), 0.0, 0.0)),
            (13, (0.0, -0.022, 0.008), (rad(24.0), 0.0, 0.0)),
            (19, (0.0, -0.010, 0.004), (rad(10.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (8, (0.0, 0.014, 0.004), (rad(-14.0), 0.0, 0.0)),
            (13, (0.0, 0.022, 0.008), (rad(-24.0), 0.0, 0.0)),
            (19, (0.0, 0.010, 0.004), (rad(-10.0), 0.0, 0.0)),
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
    root, nodes = _build_stoat(variant=args.variant)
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
