"""
Unfaded Wood articulated rigged 3D critter: Badger Warden (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/badger.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
from mathutils import Vector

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
    ruffle_organic_meshes,
    smooth_shade,
)

ASSET_ID = "badger"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Badger Warden unit GLB.")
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
    segments: int = 14,
    ring_count: int = 10,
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
    major_seg: int = 16,
    minor_seg: int = 8,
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
    ring_segs: int = 8,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    flatten_normal: Vector | None = None,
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

        if flatten_normal is not None:
            normal = (flatten_normal - tangent * flatten_normal.dot(tangent))
            if normal.length < 1e-5:
                normal = Vector((0.0, 0.0, 1.0))
            else:
                normal.normalize()
        else:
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


def _create_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a cozy pear-shaped badger torso centered around local (0, 0, 0.01)."""
    bm = bmesh.new()
    segs = 12
    rings_spec = [
        (-0.080, 0.045, 0.040, 0.005),
        (-0.055, 0.092, 0.082, 0.003),
        (-0.015, 0.106, 0.094, 0.000),
        (0.030, 0.100, 0.089, -0.004),
        (0.072, 0.084, 0.076, -0.007),
        (0.108, 0.048, 0.044, -0.008),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, rx, ry, y_off in rings_spec:
        ring: list[bmesh.types.BMVert] = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            x = math.cos(ang) * rx
            y = math.sin(ang) * ry + y_off
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    mesh = bpy.data.meshes.new("BadgerTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("BadgerTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_cloak_shell(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a solid-thickness draped wool cape hanging behind ANIM_cloak."""
    bm = bmesh.new()
    # Buckler rivets & claws now trimmed; also keep cloak clean & light.
    cols = 7
    rows = 5
    thickness = 0.011

    outer_grid: list[list[bmesh.types.BMVert]] = []
    inner_grid: list[list[bmesh.types.BMVert]] = []

    for r in range(rows):
        t = r / (rows - 1)  # 0 at shoulders, 1 at hem
        z = 0.016 - t * 0.175
        # Cozy heavy wool drape: gentle backward flare toward bottom hem
        y_center = -0.010 + t * 0.044 + (t * t) * 0.014
        arc_span = math.radians(64.0 + t * 14.0)
        width_r = 0.088 + t * 0.042
        row_out: list[bmesh.types.BMVert] = []
        row_in: list[bmesh.types.BMVert] = []

        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0  # -1..+1
            ang = u * arc_span
            ripple = math.cos(u * math.pi * 2.0) * 0.008 * t
            # Slight downward curve in center hem
            z_hem = z - (1.0 - u * u) * 0.014 * t
            x = math.sin(ang) * width_r
            y = y_center + math.cos(ang) * (0.032 + t * 0.016) + ripple

            # Approximate outward normal in XY plane
            nx = math.sin(ang) * 0.65
            ny = math.cos(ang) * 0.76
            n_len = math.hypot(nx, ny)
            nx /= n_len
            ny /= n_len

            row_out.append(bm.verts.new((x + nx * (thickness * 0.5), y + ny * (thickness * 0.5), z_hem)))
            row_in.append(bm.verts.new((x - nx * (thickness * 0.5), y - ny * (thickness * 0.5), z_hem)))

        outer_grid.append(row_out)
        inner_grid.append(row_in)

    # Outer and inner faces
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

    # Stitch border edges
    for c in range(cols - 1):
        bm.faces.new((outer_grid[0][c], outer_grid[0][c + 1], inner_grid[0][c + 1], inner_grid[0][c]))
        bm.faces.new((outer_grid[-1][c], inner_grid[-1][c], inner_grid[-1][c + 1], outer_grid[-1][c + 1]))
    for r in range(rows - 1):
        bm.faces.new((outer_grid[r][0], inner_grid[r][0], inner_grid[r + 1][0], outer_grid[r + 1][0]))
        bm.faces.new((outer_grid[r][-1], outer_grid[r + 1][-1], inner_grid[r + 1][-1], inner_grid[r][-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("BadgerCloak")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("BadgerCloak", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_leaf_blade(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a storybook woodland leaf-shaped short sword blade extending along +Z."""
    bm = bmesh.new()
    # (z, half_width, half_thick)
    stations = [
        (0.000, 0.015, 0.0045),
        (0.032, 0.018, 0.0048),
        (0.075, 0.025, 0.0052),
        (0.118, 0.022, 0.0044),
        (0.152, 0.012, 0.0030),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, hw, ht in stations:
        # Diamond cross-section for crisp specular central ridge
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
    tip = bm.verts.new((0.0, 0.0, 0.180))
    last = rings[-1]
    for s in range(4):
        ns = (s + 1) % 4
        bm.faces.new((last[s], last[ns], tip))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("BadgerSwordBlade")
    bm.to_mesh(mesh)
    bm.free()
    # Keep blade faceted so the central fuller/ridge catches warm daylight crisply.
    obj = bpy.data.objects.new("BadgerSwordBlade", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_buckle_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float],
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    bevel: float = 0.005,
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
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _build_badger(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    mat_fur_dark = get_mat("BadgerDark")
    mat_fur_light = get_mat("FurLight")
    mat_cloak = get_mat("ScarfRust" if variant == 1 else "CloakBlue")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_brass = get_mat("Brass")
    mat_shield_iron = get_mat("ShieldIron")
    mat_steel = get_mat("Steel")
    mat_recess = get_mat("RecessDark")

    # ── Rig hierarchy (exact requested names & pivots) ──
    anim_root = _create_empty("ANIM_badger_root", (0.0, 0.0, 0.0), display_size=0.08)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.14), parent=anim_root, display_size=0.06)
    anim_head = _create_empty("ANIM_head", (0.0, -0.02, 0.15), parent=anim_body, display_size=0.05)
    anim_cloak = _create_empty("ANIM_cloak", (0.0, 0.08, 0.09), parent=anim_body, display_size=0.05)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.11, -0.02, 0.04), parent=anim_body, display_size=0.04)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.11, -0.02, 0.04), parent=anim_body, display_size=0.04)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.055, -0.01, 0.075), parent=anim_root, display_size=0.04)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.055, -0.01, 0.075), parent=anim_root, display_size=0.04)

    # ── BODY (ANIM_body) ──
    _create_torso(mat_fur_dark, anim_body)

    # Cream chest/belly patch for warm front readability
    _create_uv_sphere(
        "BadgerBellyPatch",
        (0.062, 0.032, 0.068),
        loc=(0.0, -0.074, 0.008),
        segments=8,
        ring_count=6,
        mat=mat_fur_light,
        parent=anim_body,
    )

    # Draped blue-slate wool shoulder mantle wrapping over chest & arms (no heavy gold belt)
    _create_torus(
        "BadgerCollar",
        major_radius=0.088,
        minor_radius=0.028,
        major_seg=12,
        minor_seg=6,
        loc=(0.0, -0.002, 0.086),
        rot=(math.radians(8.0), 0.0, 0.0),
        scale=(1.12, 1.04, 0.92),
        mat=mat_cloak,
        parent=anim_body,
    )
    # Shoulder cape drape curving slightly down the upper chest under the pin
    _create_torus(
        "BadgerShoulderDrape",
        major_radius=0.098,
        minor_radius=0.020,
        major_seg=12,
        minor_seg=5,
        loc=(0.0, 0.004, 0.058),
        rot=(math.radians(10.0), 0.0, 0.0),
        scale=(1.12, 1.04, 0.95),
        mat=mat_cloak,
        parent=anim_body,
    )
    # Slender brass cloak pin brooch sitting cleanly in front of the collar
    clasp = create_cyl(
        "BadgerClasp",
        r1=0.017,
        r2=0.016,
        depth=0.010,
        verts=10,
        loc=(0.014, -0.120, 0.082),
        rot=(math.radians(78.0), 0.0, 0.0),
        mat=mat_brass,
    )
    _parent_mesh(clasp, anim_body)
    clasp_pin = create_cyl(
        "BadgerClaspPin",
        r1=0.0044,
        r2=0.0026,
        depth=0.072,
        verts=6,
        loc=(-0.012, -0.124, 0.079),
        rot=(math.radians(8.0), math.radians(82.0), math.radians(-8.0)),
        mat=mat_brass,
    )
    _parent_mesh(clasp_pin, anim_body)

    # Tiny cozy tail puff peeking at the rear
    _create_uv_sphere(
        "BadgerTail",
        (0.028, 0.036, 0.026),
        loc=(0.0, 0.094, -0.044),
        rot=(math.radians(-22.0), 0.0, 0.0),
        segments=8,
        ring_count=5,
        mat=mat_fur_dark,
        parent=anim_body,
    )

    # ── HEAD (ANIM_head) ──
    _create_uv_sphere(
        "BadgerHeadDome",
        (0.096, 0.090, 0.084),
        loc=(0.0, -0.004, 0.060),
        segments=12,
        ring_count=8,
        mat=mat_fur_light,
        parent=anim_head,
    )
    # Slightly sleeker cream cheeks so the mask stripes frame the face cleanly
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"BadgerCheek_{side_tag}",
            (0.036, 0.044, 0.032),
            loc=(sx * 0.064, -0.014, 0.034),
            segments=8,
            ring_count=5,
            mat=mat_fur_light,
            parent=anim_head,
        )

    # Cozy dark nape fur at back of head
    _create_uv_sphere(
        "BadgerHeadNape",
        (0.084, 0.062, 0.068),
        loc=(0.0, 0.032, 0.056),
        segments=8,
        ring_count=5,
        mat=mat_fur_dark,
        parent=anim_head,
    )

    # Bold wide dark vertical badger face stripes sweeping over each eye and behind ears
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        stripe_pts = [
            (Vector((sx * 0.025, -0.095, 0.044)), 0.017, 0.011),
            (Vector((sx * 0.039, -0.080, 0.068)), 0.028, 0.018),
            (Vector((sx * 0.046, -0.055, 0.098)), 0.032, 0.018),
            (Vector((sx * 0.050, -0.014, 0.120)), 0.032, 0.017),
            (Vector((sx * 0.054, 0.028, 0.114)), 0.028, 0.015),
            (Vector((sx * 0.052, 0.058, 0.084)), 0.022, 0.013),
        ]
        _create_tube_along_points(
            f"BadgerStripe_{side_tag}",
            stripe_pts,
            ring_segs=6,
            mat=mat_fur_dark,
            parent=anim_head,
        )

        # Rounded dark ears with soft cream inner cups
        _create_uv_sphere(
            f"BadgerEar_{side_tag}",
            (0.025, 0.015, 0.026),
            loc=(sx * 0.064, 0.008, 0.125),
            rot=(math.radians(8.0), math.radians(-sx * 24.0), math.radians(-sx * 16.0)),
            segments=8,
            ring_count=5,
            mat=mat_fur_dark,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"BadgerEarInner_{side_tag}",
            (0.013, 0.008, 0.015),
            loc=(sx * 0.065, -0.003, 0.124),
            rot=(math.radians(8.0), math.radians(-sx * 24.0), math.radians(-sx * 16.0)),
            segments=6,
            ring_count=4,
            mat=mat_fur_light,
            parent=anim_head,
        )

        # Glossy dark eye + delicate warm cream catchlight
        _create_uv_sphere(
            f"BadgerEye_{side_tag}",
            (0.015, 0.012, 0.015),
            loc=(sx * 0.042, -0.086, 0.069),
            segments=8,
            ring_count=5,
            mat=mat_recess,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"BadgerEyeGlint_{side_tag}",
            (0.0038, 0.0030, 0.0038),
            loc=(sx * 0.046, -0.096, 0.075),
            segments=6,
            ring_count=4,
            mat=mat_fur_light,
            parent=anim_head,
        )

    # Gentle tapered cream snout + dark button nose
    snout = create_cyl(
        "BadgerSnout",
        r1=0.042,
        r2=0.025,
        depth=0.068,
        verts=8,
        loc=(0.0, -0.096, 0.036),
        rot=(math.radians(96.0), 0.0, 0.0),
        mat=mat_fur_light,
    )
    _parent_mesh(snout, anim_head)
    _create_uv_sphere(
        "BadgerSnoutTip",
        (0.025, 0.020, 0.022),
        loc=(0.0, -0.126, 0.039),
        segments=8,
        ring_count=5,
        mat=mat_fur_light,
        parent=anim_head,
    )
    _create_uv_sphere(
        "BadgerNose",
        (0.016, 0.012, 0.012),
        loc=(0.0, -0.141, 0.046),
        segments=8,
        ring_count=5,
        mat=mat_recess,
        parent=anim_head,
    )

    # ── CLOAK (ANIM_cloak) ──
    _create_cloak_shell(mat_cloak, anim_cloak)

    # ── LEFT ARM + ROUND RIVETED OAK BUCKLER SHIELD (ANIM_arm_L) ──
    arm_l = create_cyl(
        "BadgerArm_L",
        r1=0.027,
        r2=0.022,
        depth=0.088,
        verts=8,
        loc=(-0.014, -0.024, -0.026),
        rot=(math.radians(42.0), math.radians(-18.0), math.radians(12.0)),
        mat=mat_fur_dark,
    )
    _parent_mesh(arm_l, anim_arm_l)
    _create_uv_sphere(
        "BadgerPaw_L",
        (0.025, 0.025, 0.023),
        loc=(-0.026, -0.052, -0.052),
        segments=8,
        ring_count=5,
        mat=mat_fur_dark,
        parent=anim_arm_l,
    )

    # Weathered oak plank buckler shield with iron rim, boss dome & rivets (matches portrait!)
    shield_center = Vector((-0.044, -0.066, -0.034))
    shield_rot = (math.radians(82.0), math.radians(-6.0), math.radians(-28.0))
    shield_face = create_cyl(
        "BadgerShieldFace",
        r1=0.078,
        r2=0.074,
        depth=0.018,
        verts=14,
        loc=shield_center,
        rot=shield_rot,
        mat=mat_oak_light,
    )
    _parent_mesh(shield_face, anim_arm_l)
    shield_rim = _create_torus(
        "BadgerShieldRim",
        major_radius=0.077,
        minor_radius=0.0095,
        major_seg=14,
        minor_seg=4,
        loc=shield_center,
        rot=shield_rot,
        mat=mat_shield_iron,
        parent=anim_arm_l,
    )
    # Transform helper for shield-front boss & rivets
    shield_mat = shield_face.rotation_euler.to_matrix()
    shield_front_dir = shield_mat @ Vector((0.0, 0.0, 1.0))  # cyl +Z axis faces outward-front? Check below!
    # With rot=(82, -6, -28), local +Z points toward -Y (forward) and -X (left).
    if shield_front_dir.y > 0.0:
        shield_front_dir = -shield_front_dir
    _create_uv_sphere(
        "BadgerShieldBoss",
        (0.025, 0.025, 0.017),
        loc=shield_center + shield_front_dir * 0.008,
        rot=shield_rot,
        segments=8,
        ring_count=5,
        mat=mat_shield_iron,
        parent=anim_arm_l,
    )
    for r_idx in range(6):
        ang = (2.0 * math.pi * r_idx) / 6.0
        local_pt = Vector((math.cos(ang) * 0.062, math.sin(ang) * 0.062, 0.0))
        rivet_pos = shield_center + (shield_mat @ local_pt) + shield_front_dir * 0.009
        _create_uv_sphere(
            f"BadgerShieldRivet_{r_idx}",
            (0.0055, 0.0055, 0.0045),
            loc=rivet_pos,
            rot=shield_rot,
            segments=4,
            ring_count=3,
            mat=mat_shield_iron,
            parent=anim_arm_l,
        )
    del shield_rim

    # ── RIGHT ARM + CARVED WOODLAND SHORT SWORD (ANIM_arm_R) ──
    arm_r = create_cyl(
        "BadgerArm_R",
        r1=0.027,
        r2=0.022,
        depth=0.088,
        verts=8,
        loc=(0.014, -0.026, -0.024),
        rot=(math.radians(48.0), math.radians(16.0), math.radians(-10.0)),
        mat=mat_fur_dark,
    )
    _parent_mesh(arm_r, anim_arm_r)
    paw_r_loc = Vector((0.026, -0.058, -0.044))
    _create_uv_sphere(
        "BadgerPaw_R",
        (0.025, 0.025, 0.023),
        loc=paw_r_loc,
        segments=8,
        ring_count=5,
        mat=mat_fur_dark,
        parent=anim_arm_r,
    )

    # Sword assembly held heroically upright-forward so the leaf-blade silhouettes clearly
    sword_rot = (math.radians(20.0), math.radians(6.0), math.radians(-18.0))
    from mathutils import Euler
    sword_mat = Euler(sword_rot, "XYZ").to_matrix()
    sword_up = sword_mat @ Vector((0.0, 0.0, 1.0))

    grip = create_cyl(
        "BadgerSwordGrip",
        r1=0.009,
        r2=0.010,
        depth=0.068,
        verts=6,
        loc=paw_r_loc + sword_up * 0.006,
        rot=sword_rot,
        mat=mat_oak,
    )
    _parent_mesh(grip, anim_arm_r)
    _create_uv_sphere(
        "BadgerSwordPommel",
        (0.014, 0.014, 0.013),
        loc=paw_r_loc - sword_up * 0.032,
        rot=sword_rot,
        segments=6,
        ring_count=4,
        mat=mat_brass,
        parent=anim_arm_r,
    )
    guard_pos = paw_r_loc + sword_up * 0.040
    guard = _create_buckle_box(
        "BadgerSwordGuard",
        (0.068, 0.016, 0.012),
        guard_pos,
        mat=mat_brass,
        parent=anim_arm_r,
        bevel=0.003,
    )
    guard.rotation_euler = sword_rot
    for g_side in (-1.0, 1.0):
        cap_off = sword_mat @ Vector((g_side * 0.035, 0.0, 0.0))
        _create_uv_sphere(
            f"BadgerSwordGuardCap_{'L' if g_side < 0 else 'R'}",
            (0.008, 0.008, 0.008),
            loc=guard_pos + cap_off,
            segments=5,
            ring_count=4,
            mat=mat_brass,
            parent=anim_arm_r,
        )
    blade = _create_leaf_blade(mat_steel, anim_arm_r)
    blade.location = guard_pos + sword_up * 0.004
    blade.rotation_euler = sword_rot

    # ── LEGS + FLAT CLAWED BOOTS (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot is at z = 0.075 world, so foot sole MUST sit at local z = -0.075!
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        leg = create_cyl(
            f"BadgerLeg_{side_tag}",
            r1=0.030,
            r2=0.035,
            depth=0.076,
            verts=8,
            loc=(0.0, 0.0, -0.022),
            mat=mat_fur_dark,
        )
        _parent_mesh(leg, leg_empty)

        toe_yaw = math.radians(-sx * 8.0)
        # Flat-bottomed sturdy boot seated cleanly at local z = -0.075 (world z = 0.000)
        foot = _create_uv_sphere(
            f"BadgerFoot_{side_tag}",
            (0.034, 0.048, 0.022),
            loc=(0.0, -0.016, -0.056),
            rot=(0.0, 0.0, toe_yaw),
            segments=8,
            ring_count=6,
            mat=mat_fur_dark,
            parent=leg_empty,
        )
        # Flatten bottom vertices strictly to local z = -0.075
        mw = foot.matrix_local
        inv_mw = mw.inverted()
        for v in foot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.075:
                lp.z = -0.075
                v.co = inv_mw @ lp
        foot.data.update()

        # 3 charming cream claws peeking forward from each paw
        for c_idx, cx in enumerate((-0.014, 0.0, 0.014)):
            claw_x = cx * math.cos(toe_yaw) + (-0.056) * (-math.sin(toe_yaw))
            claw_y = cx * math.sin(toe_yaw) + (-0.056) * math.cos(toe_yaw)
            _create_uv_sphere(
                f"BadgerClaw_{side_tag}_{c_idx}",
                (0.006, 0.012, 0.006),
                loc=(claw_x, claw_y - 0.004, -0.068),
                rot=(math.radians(10.0), 0.0, toe_yaw),
                segments=4,
                ring_count=3,
                mat=mat_fur_light,
                parent=leg_empty,
            )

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
    """Author 3 real NLA clips: idle (48f loop), walk (24f loop), attack (24f strike)."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = 49

    z = (0.0, 0.0, 0.0)
    rad = math.radians

    # Snapshot exact rest transforms for every animated Empty
    rest: dict[str, tuple[Vector, tuple[float, float, float]]] = {
        key: (obj.location.copy(), tuple(obj.rotation_euler))
        for key, obj in nodes.items()
    }

    # ── 1. IDLE (frames 1..49, seamless 2.0s breathing & curious look) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (25, z, z),
            (49, z, z),
        ],
        "body": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (13, (0.0, 0.0, 0.006), (rad(-1.5), 0.0, rad(1.0))),
            (25, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (37, (0.0, 0.0, 0.006), (rad(-1.5), 0.0, rad(-1.0))),
            (49, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "head": [
            (1, z, (0.0, 0.0, 0.0)),
            (13, (0.0, 0.0, 0.002), (rad(2.0), rad(4.5), rad(6.0))),
            (25, z, (rad(-1.5), 0.0, 0.0)),
            (37, (0.0, 0.0, 0.002), (rad(2.0), rad(-4.5), rad(-6.0))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(2.0), 0.0, 0.0)),
            (16, z, (rad(7.0), rad(2.0), 0.0)),
            (33, z, (rad(5.0), rad(-2.0), 0.0)),
            (49, z, (rad(2.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (15, (0.0, 0.0, -0.002), (rad(3.0), rad(-2.0), 0.0)),
            (31, (0.0, 0.0, 0.002), (rad(-2.0), rad(1.5), 0.0)),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "arm_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (17, (0.0, 0.0, 0.002), (rad(-3.5), rad(2.0), 0.0)),
            (34, (0.0, 0.0, -0.002), (rad(2.5), rad(-1.5), 0.0)),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (frames 1..25, seamless 1.0s stout waddle march) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (0.0, rad(0.0), 0.0)),
            (7, (0.0, 0.0, 0.018), (0.0, rad(-6.0), 0.0)),
            (13, (0.0, 0.0, 0.0), (0.0, rad(0.0), 0.0)),
            (19, (0.0, 0.0, 0.018), (0.0, rad(6.0), 0.0)),
            (25, (0.0, 0.0, 0.0), (0.0, rad(0.0), 0.0)),
        ],
        "body": [
            (1, z, (rad(-6.0), 0.0, rad(0.0))),
            (7, (0.0, 0.0, 0.004), (rad(-9.0), rad(3.0), rad(7.5))),
            (13, z, (rad(-6.0), 0.0, rad(0.0))),
            (19, (0.0, 0.0, 0.004), (rad(-9.0), rad(-3.0), rad(-7.5))),
            (25, z, (rad(-6.0), 0.0, rad(0.0))),
        ],
        "head": [
            (1, z, (rad(5.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.004), (rad(8.0), rad(-4.0), rad(-5.0))),
            (13, z, (rad(5.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.004), (rad(8.0), rad(4.0), rad(5.0))),
            (25, z, (rad(5.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(16.0), 0.0, 0.0)),
            (7, z, (rad(26.0), rad(5.0), rad(-4.0))),
            (13, z, (rad(16.0), 0.0, 0.0)),
            (19, z, (rad(26.0), rad(-5.0), rad(4.0))),
            (25, z, (rad(16.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, (0.0, -0.008, 0.014), (rad(32.0), 0.0, 0.0)),
            (13, z, (0.0, 0.0, 0.0)),
            (19, (0.0, 0.006, 0.002), (rad(-26.0), 0.0, 0.0)),
            (25, z, (0.0, 0.0, 0.0)),
        ],
        "leg_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, (0.0, 0.006, 0.002), (rad(-26.0), 0.0, 0.0)),
            (13, z, (0.0, 0.0, 0.0)),
            (19, (0.0, -0.008, 0.014), (rad(32.0), 0.0, 0.0)),
            (25, z, (0.0, 0.0, 0.0)),
        ],
        # Arms counter-swing opposite the matching leg
        "arm_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, z, (rad(-18.0), rad(-4.0), rad(-4.0))),
            (13, z, (0.0, 0.0, 0.0)),
            (19, z, (rad(20.0), rad(3.0), rad(5.0))),
            (25, z, (0.0, 0.0, 0.0)),
        ],
        "arm_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, z, (rad(24.0), rad(-3.0), rad(-5.0))),
            (13, z, (0.0, 0.0, 0.0)),
            (19, z, (rad(-20.0), rad(4.0), rad(4.0))),
            (25, z, (0.0, 0.0, 0.0)),
        ],
    }

    # ── 3. ATTACK (frames 1..25, punchy melee wind-up → slash → follow-through → recover) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (7, (0.0, 0.022, -0.018), (rad(6.0), 0.0, 0.0)),
            (12, (0.0, -0.048, 0.008), (rad(-8.0), 0.0, 0.0)),
            (17, (0.0, -0.036, -0.006), (rad(-5.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (7, z, (rad(8.0), rad(-4.0), rad(-24.0))),
            (12, z, (rad(-14.0), rad(6.0), rad(26.0))),
            (17, z, (rad(-10.0), rad(4.0), rad(18.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (7, z, (rad(-4.0), rad(3.0), rad(18.0))),
            (12, z, (rad(10.0), rad(-4.0), rad(-18.0))),
            (17, z, (rad(6.0), rad(-2.0), rad(-12.0))),
            (25, z, z),
        ],
        "cloak": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (7, z, (rad(22.0), rad(-8.0), 0.0)),
            (12, z, (rad(42.0), rad(10.0), 0.0)),
            (17, z, (rad(30.0), rad(6.0), 0.0)),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        # Shield arm braces tightly inward on wind-up, pushes wide on slash
        "arm_L": [
            (1, z, z),
            (7, (0.015, -0.010, 0.008), (rad(14.0), rad(14.0), rad(18.0))),
            (12, (-0.018, 0.008, -0.006), (rad(-24.0), rad(-14.0), rad(-22.0))),
            (17, (-0.012, 0.004, -0.004), (rad(-16.0), rad(-10.0), rad(-14.0))),
            (25, z, z),
        ],
        # Sword arm cocks high-back on frames 1-7, snaps diagonally down-forward on 8-12!
        "arm_R": [
            (1, z, z),
            (7, (0.012, 0.018, 0.024), (rad(62.0), rad(-24.0), rad(-26.0))),
            (12, (-0.012, -0.032, -0.014), (rad(-68.0), rad(22.0), rad(34.0))),
            (17, (-0.010, -0.026, -0.010), (rad(-54.0), rad(16.0), rad(24.0))),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (7, (0.0, -0.014, 0.004), (rad(12.0), 0.0, 0.0)),
            (12, (0.0, -0.018, 0.006), (rad(22.0), 0.0, 0.0)),
            (17, (0.0, -0.010, 0.003), (rad(12.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (7, (0.0, 0.016, 0.004), (rad(-14.0), 0.0, 0.0)),
            (12, (0.0, 0.020, 0.006), (rad(-24.0), 0.0, 0.0)),
            (17, (0.0, 0.012, 0.003), (rad(-14.0), 0.0, 0.0)),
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
    from collections import defaultdict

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
    root, nodes = _build_badger(variant=args.variant)
    _join_anim_children_by_material(nodes)
    _author_animations(nodes)

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    ruffle_organic_meshes(bpy.context.scene)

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
