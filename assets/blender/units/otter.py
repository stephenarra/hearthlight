"""
Hearthlight articulated rigged 3D critter: Otter Skirmisher (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Hearthlight's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/otter.py -- [--variant 0] [--skip-preview]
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

ASSET_ID = "otter"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Hearthlight Otter Skirmisher unit GLB.")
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


def _create_buckle_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float],
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    bevel: float = 0.004,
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
    closed: bool = False,
) -> bpy.types.Object:
    """Create a lofted tube along a sequence of (pos, rx, rz) stations."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(points)
    for idx, (pos, rx, rz) in enumerate(points):
        if closed:
            tangent = (points[(idx + 1) % n][0] - points[(idx - 1) % n][0]).normalized()
        elif idx == 0:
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

    ring_count = n if closed else n - 1
    for i in range(ring_count):
        ni = (i + 1) % n
        for s in range(ring_segs):
            ns = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[ni][ns], rings[ni][s]))

    if not closed:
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


def _create_otter_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a sleek, slightly arched river-otter torso centered inside ANIM_body."""
    bm = bmesh.new()
    segs = 10
    # (z, rx, ry, y_off) — lithe teardrop curve arching forward at chest
    rings_spec = [
        (-0.072, 0.038, 0.040, 0.014),
        (-0.048, 0.068, 0.072, 0.011),
        (-0.012, 0.075, 0.074, 0.005),
        (0.028, 0.072, 0.070, -0.004),
        (0.068, 0.064, 0.062, -0.012),
        (0.100, 0.050, 0.050, -0.017),
        (0.122, 0.038, 0.038, -0.020),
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

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("OtterTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("OtterTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_otter_tail(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a thick muscular tapering rudder otter tail sweeping back along +Y."""
    pts = [
        (Vector((0.0, -0.016, 0.008)), 0.044, 0.038),
        (Vector((0.0, 0.028, -0.012)), 0.042, 0.032),
        (Vector((0.0, 0.080, -0.032)), 0.035, 0.024),
        (Vector((0.0, 0.132, -0.046)), 0.025, 0.017),
        (Vector((0.0, 0.174, -0.050)), 0.015, 0.011),
        (Vector((0.0, 0.200, -0.046)), 0.007, 0.006),
    ]
    return _create_tube_along_points(
        "OtterTail",
        pts,
        ring_segs=8,
        mat=mat,
        parent=parent,
        closed=False,
    )


def _create_river_cap(
    mat_cap: bpy.types.Material,
    mat_band: bpy.types.Material,
    mat_brass: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a cute flat leather river cap/bandana sitting snugly tilted on the head."""
    # Slightly tilted crown hugging the upper-back skull so ears & friendly face read clearly
    cap_rot = (math.radians(-16.0), math.radians(-5.0), math.radians(4.0))
    _create_uv_sphere(
        "OtterCapDome",
        (0.084, 0.082, 0.038),
        loc=(0.0, 0.009, 0.098),
        rot=cap_rot,
        segments=10,
        ring_count=5,
        mat=mat_cap,
        parent=parent,
    )
    # Soft bandana rolled brow rim
    _create_torus(
        "OtterCapBand",
        major_radius=0.075,
        minor_radius=0.012,
        major_seg=12,
        minor_seg=4,
        loc=(0.0, 0.008, 0.087),
        rot=cap_rot,
        scale=(1.04, 1.01, 0.90),
        mat=mat_cap,
        parent=parent,
    )
    # Subtle woven river-rope cord accent around the cap brow
    _create_torus(
        "OtterCapCord",
        major_radius=0.079,
        minor_radius=0.005,
        major_seg=12,
        minor_seg=4,
        loc=(0.0, 0.006, 0.094),
        rot=cap_rot,
        scale=(1.02, 1.0, 1.0),
        mat=mat_band,
        parent=parent,
    )
    # Small brass river badge on the left-front brow
    badge = create_cyl(
        "OtterCapBadge",
        r1=0.011,
        r2=0.009,
        depth=0.006,
        verts=6,
        loc=(-0.034, -0.068, 0.098),
        rot=(math.radians(74.0), math.radians(8.0), math.radians(24.0)),
        mat=mat_brass,
    )
    _parent_mesh(badge, parent)

    # Cute knotted bandana tails peeking from the back of the cap
    _create_uv_sphere(
        "OtterBandanaKnot",
        (0.018, 0.016, 0.015),
        loc=(0.0, 0.085, 0.066),
        segments=6,
        ring_count=4,
        mat=mat_cap,
        parent=parent,
    )
    for side_tag, sx, spread in (("L", -1.0, -0.024), ("R", 1.0, 0.026)):
        tail_pts = [
            (Vector((sx * 0.006, 0.088, 0.066)), 0.011, 0.006),
            (Vector((spread, 0.112, 0.056)), 0.012, 0.005),
            (Vector((spread * 1.45, 0.130, 0.044)), 0.007, 0.004),
        ]
        _create_tube_along_points(
            f"OtterBandanaTail_{side_tag}",
            tail_pts,
            ring_segs=5,
            mat=mat_cap,
            parent=parent,
        )


def _create_spear_head(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a crisp faceted leaf-shaped river spear / harpoon head extending along +Z."""
    bm = bmesh.new()
    # (z, half_width, half_thick) — subtle flared base & long elegant leaf point
    stations = [
        (0.000, 0.011, 0.0050),
        (0.020, 0.024, 0.0058),
        (0.046, 0.021, 0.0050),
        (0.080, 0.014, 0.0038),
        (0.112, 0.006, 0.0024),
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
    tip = bm.verts.new((0.0, 0.0, 0.136))
    last = rings[-1]
    for s in range(4):
        ns = (s + 1) % 4
        bm.faces.new((last[s], last[ns], tip))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("OtterSpearTip")
    bm.to_mesh(mesh)
    bm.free()
    # Faceted shading keeps the central ridge gleaming in golden-hour light.
    obj = bpy.data.objects.new("OtterSpearTip", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_webbed_foot(
    side_tag: str,
    sx: float,
    foot_floor_z: float,
    mat_main: bpy.types.Material,
    mat_dark: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a short sturdy webbed otter hind foot seated cleanly at local foot_floor_z."""
    toe_yaw = math.radians(-sx * 12.0)

    # Broad flat webbed paddle base
    foot = _create_uv_sphere(
        f"OtterFoot_{side_tag}",
        (0.032, 0.048, 0.017),
        loc=(0.0, -0.020, foot_floor_z + 0.015),
        rot=(0.0, 0.0, toe_yaw),
        segments=8,
        ring_count=5,
        mat=mat_main,
        parent=parent,
    )
    mw = foot.matrix_local
    inv_mw = mw.inverted()
    for v in foot.data.vertices:
        lp = mw @ v.co
        if lp.z < foot_floor_z:
            lp.z = foot_floor_z
            v.co = inv_mw @ lp
    foot.data.update()

    # 3 slightly splayed webbed toe lobes extending forward
    ct, st = math.cos(toe_yaw), math.sin(toe_yaw)
    for t_idx, (tx_local, ty_local, t_ang) in enumerate(
        (
            (-0.018, -0.054, math.radians(16.0)),
            (0.0, -0.062, 0.0),
            (0.018, -0.054, math.radians(-16.0)),
        )
    ):
        rx = tx_local * ct - ty_local * st
        ry = tx_local * st + ty_local * ct
        toe = _create_uv_sphere(
            f"OtterToe_{side_tag}_{t_idx}",
            (0.011, 0.020, 0.010),
            loc=(rx, ry, foot_floor_z + 0.008),
            rot=(0.0, 0.0, toe_yaw + t_ang),
            segments=5,
            ring_count=3,
            mat=mat_dark,
            parent=parent,
        )
        tmw = toe.matrix_local
        tinv = tmw.inverted()
        for v in toe.data.vertices:
            lp = tmw @ v.co
            if lp.z < foot_floor_z:
                lp.z = foot_floor_z
                v.co = tinv @ lp
        toe.data.update()


def _build_otter(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    # Palette materials ONLY (zero hardcoded colors)
    mat_fur = get_mat("FurOtter")
    mat_light = get_mat("FurLight")
    mat_dark = get_mat("FurDark")
    mat_cap = get_mat("Oak" if variant == 1 else "CloakBlue")
    mat_rope = get_mat("ThatchB")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_brass = get_mat("Brass")
    mat_steel = get_mat("Steel")
    mat_recess = get_mat("RecessDark")

    # ── Rig hierarchy (exact requested names & clean pivots) ──
    anim_root = _create_empty("ANIM_otter_root", (0.0, 0.0, 0.0), display_size=0.08)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.132), parent=anim_root, display_size=0.06)
    anim_head = _create_empty("ANIM_head", (0.0, -0.022, 0.128), parent=anim_body, display_size=0.05)
    anim_tail = _create_empty("ANIM_tail", (0.0, 0.064, -0.036), parent=anim_body, display_size=0.05)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.072, -0.018, 0.048), parent=anim_body, display_size=0.04)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.072, -0.018, 0.048), parent=anim_body, display_size=0.04)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.046, -0.004, 0.068), parent=anim_root, display_size=0.04)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.046, -0.004, 0.068), parent=anim_root, display_size=0.04)

    # ── BODY (ANIM_body) ──
    _create_otter_torso(mat_fur, anim_body)

    # Smooth single warm cream chest/belly bib curving up front of torso
    _create_uv_sphere(
        "OtterBelly",
        (0.052, 0.030, 0.086),
        loc=(0.0, -0.049, 0.014),
        rot=(math.radians(6.0), 0.0, 0.0),
        segments=10,
        ring_count=6,
        mat=mat_light,
        parent=anim_body,
    )

    # Diagonal river-rope crossbody strap (ThatchB) riding cleanly over the cream belly bib
    strap_pts = [
        (Vector((0.044, -0.036, 0.094)), 0.010, 0.007),
        (Vector((0.022, -0.074, 0.058)), 0.010, 0.007),
        (Vector((-0.014, -0.083, 0.016)), 0.010, 0.007),
        (Vector((-0.054, -0.058, -0.018)), 0.010, 0.007),
        (Vector((-0.070, 0.004, -0.028)), 0.010, 0.007),
        (Vector((-0.034, 0.064, -0.004)), 0.010, 0.007),
        (Vector((0.016, 0.062, 0.042)), 0.010, 0.007),
        (Vector((0.046, 0.024, 0.086)), 0.010, 0.007),
    ]
    _create_tube_along_points(
        "OtterRopeStrap",
        strap_pts,
        ring_segs=5,
        mat=mat_rope,
        parent=anim_body,
        closed=True,
    )
    # Brass chest buckle seated flush on the front diagonal strap
    buckle_rot = (math.radians(-6.0), math.radians(-38.0), math.radians(-10.0))
    _create_buckle_box(
        "OtterStrapBuckle",
        (0.028, 0.011, 0.024),
        (-0.004, -0.085, 0.028),
        rot=buckle_rot,
        mat=mat_brass,
        parent=anim_body,
        bevel=0.003,
    )
    _create_buckle_box(
        "OtterStrapBuckleInner",
        (0.014, 0.008, 0.011),
        (-0.004, -0.088, 0.028),
        rot=buckle_rot,
        mat=mat_recess,
        parent=anim_body,
        bevel=0.001,
    )

    # Snug waist river-rope cord + tiny skirmisher hip pouch on the left
    _create_torus(
        "OtterWaistRope",
        major_radius=0.074,
        minor_radius=0.008,
        major_seg=12,
        minor_seg=4,
        loc=(0.0, 0.006, -0.028),
        scale=(1.02, 0.98, 1.0),
        mat=mat_rope,
        parent=anim_body,
    )
    _create_buckle_box(
        "OtterHipPouch",
        (0.032, 0.040, 0.038),
        (-0.076, -0.002, -0.038),
        rot=(math.radians(6.0), math.radians(-10.0), math.radians(8.0)),
        mat=mat_oak,
        parent=anim_body,
        bevel=0.007,
    )
    _create_uv_sphere(
        "OtterPouchButton",
        (0.006, 0.006, 0.005),
        loc=(-0.092, -0.004, -0.030),
        segments=5,
        ring_count=3,
        mat=mat_brass,
        parent=anim_body,
    )

    # ── TAIL (ANIM_tail) ──
    _create_otter_tail(mat_fur, anim_tail)
    # Soft cream underside highlight near tail base
    _create_uv_sphere(
        "OtterTailUnderside",
        (0.026, 0.048, 0.014),
        loc=(0.0, 0.022, -0.026),
        rot=(math.radians(-20.0), 0.0, 0.0),
        segments=6,
        ring_count=4,
        mat=mat_light,
        parent=anim_tail,
    )

    # ── HEAD (ANIM_head) ──
    _create_uv_sphere(
        "OtterHeadDome",
        (0.082, 0.078, 0.068),
        loc=(0.0, -0.004, 0.056),
        segments=10,
        ring_count=7,
        mat=mat_fur,
        parent=anim_head,
    )
    # Warm cream lower face / throat patch connecting smoothly to the cream chest
    _create_uv_sphere(
        "OtterChinPatch",
        (0.054, 0.048, 0.036),
        loc=(0.0, -0.038, 0.022),
        segments=8,
        ring_count=5,
        mat=mat_light,
        parent=anim_head,
    )
    # Broad friendly cream muzzle / whisker pads
    _create_uv_sphere(
        "OtterMuzzleBridge",
        (0.036, 0.036, 0.024),
        loc=(0.0, -0.074, 0.042),
        segments=7,
        ring_count=4,
        mat=mat_light,
        parent=anim_head,
    )
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"OtterWhiskerPad_{side_tag}",
            (0.026, 0.025, 0.020),
            loc=(sx * 0.024, -0.082, 0.036),
            rot=(0.0, 0.0, math.radians(-sx * 16.0)),
            segments=7,
            ring_count=4,
            mat=mat_light,
            parent=anim_head,
        )
        # Tiny rounded side ears (classic low-set otter silhouette, peeking below cap brim)
        _create_uv_sphere(
            f"OtterEar_{side_tag}",
            (0.018, 0.013, 0.019),
            loc=(sx * 0.077, 0.008, 0.068),
            rot=(math.radians(6.0), math.radians(-sx * 32.0), math.radians(-sx * 14.0)),
            segments=6,
            ring_count=4,
            mat=mat_fur,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"OtterEarInner_{side_tag}",
            (0.009, 0.007, 0.010),
            loc=(sx * 0.079, -0.001, 0.068),
            rot=(math.radians(6.0), math.radians(-sx * 32.0), math.radians(-sx * 14.0)),
            segments=5,
            ring_count=3,
            mat=mat_light,
            parent=anim_head,
        )
        # Glossy dark eyes + bright cream catchlight
        _create_uv_sphere(
            f"OtterEye_{side_tag}",
            (0.013, 0.011, 0.013),
            loc=(sx * 0.038, -0.070, 0.064),
            segments=7,
            ring_count=4,
            mat=mat_recess,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"OtterEyeGlint_{side_tag}",
            (0.0036, 0.0028, 0.0036),
            loc=(sx * 0.041, -0.079, 0.069),
            segments=5,
            ring_count=3,
            mat=mat_light,
            parent=anim_head,
        )

    # Charming dark button nose
    _create_uv_sphere(
        "OtterNose",
        (0.015, 0.012, 0.011),
        loc=(0.0, -0.104, 0.046),
        segments=7,
        ring_count=4,
        mat=mat_recess,
        parent=anim_head,
    )

    # Cute flat leather river cap/bandana (CloakBlue)
    _create_river_cap(mat_cap, mat_rope, mat_brass, anim_head)

    # ── LEFT ARM (ANIM_arm_L — nimble paw bracing forward, exact vector-aligned) ──
    _create_uv_sphere(
        "OtterShoulder_L",
        (0.025, 0.024, 0.024),
        loc=(0.0, 0.0, 0.0),
        segments=6,
        ring_count=4,
        mat=mat_fur,
        parent=anim_arm_l,
    )
    paw_l_loc = Vector((-0.028, -0.056, -0.044))
    arm_l_vec = paw_l_loc
    arm_l_rot = arm_l_vec.normalized().to_track_quat("Z", "Y").to_euler()
    arm_l = create_cyl(
        "OtterArm_L",
        r1=0.024,
        r2=0.018,
        depth=arm_l_vec.length * 1.06,
        verts=8,
        loc=arm_l_vec * 0.48,
        rot=arm_l_rot,
        mat=mat_fur,
    )
    _parent_mesh(arm_l, anim_arm_l)
    _create_torus(
        "OtterWristWrap_L",
        major_radius=0.019,
        minor_radius=0.005,
        major_seg=8,
        minor_seg=4,
        loc=arm_l_vec * 0.80,
        rot=arm_l_rot,
        mat=mat_rope,
        parent=anim_arm_l,
    )
    _create_uv_sphere(
        "OtterPaw_L",
        (0.020, 0.022, 0.018),
        loc=paw_l_loc,
        segments=6,
        ring_count=4,
        mat=mat_dark,
        parent=anim_arm_l,
    )

    # ── RIGHT ARM + POLISHED OAK RIVER SPEAR / HARPOON (ANIM_arm_R) ──
    _create_uv_sphere(
        "OtterShoulder_R",
        (0.025, 0.024, 0.024),
        loc=(0.0, 0.0, 0.0),
        segments=6,
        ring_count=4,
        mat=mat_fur,
        parent=anim_arm_r,
    )
    paw_r_loc = Vector((0.036, -0.054, -0.040))
    arm_r_vec = paw_r_loc
    arm_r_rot = arm_r_vec.normalized().to_track_quat("Z", "Y").to_euler()
    arm_r = create_cyl(
        "OtterArm_R",
        r1=0.024,
        r2=0.018,
        depth=arm_r_vec.length * 1.06,
        verts=8,
        loc=arm_r_vec * 0.48,
        rot=arm_r_rot,
        mat=mat_fur,
    )
    _parent_mesh(arm_r, anim_arm_r)
    _create_torus(
        "OtterWristWrap_R",
        major_radius=0.019,
        minor_radius=0.005,
        major_seg=8,
        minor_seg=4,
        loc=arm_r_vec * 0.80,
        rot=arm_r_rot,
        mat=mat_rope,
        parent=anim_arm_r,
    )
    _create_uv_sphere(
        "OtterPaw_R",
        (0.020, 0.022, 0.018),
        loc=paw_r_loc,
        segments=6,
        ring_count=4,
        mat=mat_dark,
        parent=anim_arm_r,
    )

    # River spear angled outward-upward-forward so the leaf blade silhouettes beside the head
    spear_rot = (math.radians(18.0), math.radians(18.0), math.radians(-16.0))
    spear_mat = Euler(spear_rot, "XYZ").to_matrix()
    spear_up = spear_mat @ Vector((0.0, 0.0, 1.0))

    # Polished oak shaft (OakLight)
    shaft = create_cyl(
        "OtterSpearShaft",
        r1=0.0085,
        r2=0.0095,
        depth=0.290,
        verts=8,
        loc=paw_r_loc + spear_up * 0.036,
        rot=spear_rot,
        mat=mat_oak_light,
    )
    _parent_mesh(shaft, anim_arm_r)

    # Dark oak grip wrapping right at the paw
    grip = create_cyl(
        "OtterSpearGrip",
        r1=0.0110,
        r2=0.0110,
        depth=0.056,
        verts=8,
        loc=paw_r_loc,
        rot=spear_rot,
        mat=mat_oak,
    )
    _parent_mesh(grip, anim_arm_r)

    # Brass butt-cap pommel on the rear tip of the shaft (clears the ground cleanly)
    butt_pos = paw_r_loc - spear_up * 0.110
    butt = create_cyl(
        "OtterSpearButt",
        r1=0.006,
        r2=0.011,
        depth=0.022,
        verts=8,
        loc=butt_pos,
        rot=spear_rot,
        mat=mat_brass,
    )
    _parent_mesh(butt, anim_arm_r)

    # Brass stepped ferrule collar + small cross-guard ring where blade meets shaft
    ferrule_pos = paw_r_loc + spear_up * 0.178
    ferrule = create_cyl(
        "OtterSpearFerrule",
        r1=0.0125,
        r2=0.0105,
        depth=0.030,
        verts=8,
        loc=ferrule_pos,
        rot=spear_rot,
        mat=mat_brass,
    )
    _parent_mesh(ferrule, anim_arm_r)
    _create_torus(
        "OtterSpearRing",
        major_radius=0.013,
        minor_radius=0.0035,
        major_seg=8,
        minor_seg=4,
        loc=ferrule_pos - spear_up * 0.012,
        rot=spear_rot,
        mat=mat_brass,
        parent=anim_arm_r,
    )

    # Faceted steel leaf spearhead
    spear_tip = _create_spear_head(mat_steel, anim_arm_r)
    spear_tip.location = ferrule_pos + spear_up * 0.012
    spear_tip.rotation_euler = spear_rot

    # ── LEGS + FLAT WEBBED HIND FEET (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot sits at z = 0.068 world, so foot soles MUST sit strictly at local z = -0.068.
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        leg = create_cyl(
            f"OtterLeg_{side_tag}",
            r1=0.026,
            r2=0.031,
            depth=0.068,
            verts=8,
            loc=(0.0, 0.0, -0.020),
            mat=mat_fur,
        )
        _parent_mesh(leg, leg_empty)
        _create_webbed_foot(side_tag, sx, -0.068, mat_fur, mat_dark, leg_empty)

    nodes = {
        "root": anim_root,
        "body": anim_body,
        "head": anim_head,
        "tail": anim_tail,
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
    """Author 3 real NLA clips: idle (48f loop), walk (22f loop), attack (24f one-shot)."""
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

    # ── 1. IDLE (48f loop: 1..49 — relaxed upright sway, gentle tail swish, curious head bob) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (25, z, z),
            (49, z, z),
        ],
        "body": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (13, (0.0, 0.0, 0.007), (rad(-2.0), rad(1.5), rad(3.0))),
            (25, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (37, (0.0, 0.0, 0.007), (rad(-2.0), rad(-1.5), rad(-3.0))),
            (49, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "head": [
            (1, z, (0.0, 0.0, 0.0)),
            (13, (0.0, 0.0, 0.003), (rad(3.5), rad(5.0), rad(8.0))),
            (25, z, (rad(-2.5), 0.0, 0.0)),
            (37, (0.0, 0.0, 0.003), (rad(3.5), rad(-5.0), rad(-8.0))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "tail": [
            (1, z, (0.0, 0.0, 0.0)),
            (13, z, (rad(3.0), 0.0, rad(14.0))),
            (25, z, (rad(-2.0), 0.0, 0.0)),
            (37, z, (rad(3.0), 0.0, rad(-14.0))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (16, (0.0, 0.0, -0.002), (rad(4.0), rad(-2.0), rad(3.0))),
            (32, (0.0, 0.0, 0.002), (rad(-3.0), rad(2.0), rad(-2.0))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "arm_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (16, (0.0, 0.0, 0.003), (rad(-4.0), rad(2.0), rad(-2.0))),
            (32, (0.0, 0.0, -0.002), (rad(3.0), rad(-1.5), rad(2.0))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (22f loop: 1..23 — lively sliding otter waddle, strong lateral tail sweep, spear bounce) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (6, (0.0, 0.0, 0.018), (0.0, rad(-8.5), 0.0)),
            (12, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (17, (0.0, 0.0, 0.018), (0.0, rad(8.5), 0.0)),
            (23, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "body": [
            (1, z, (rad(-8.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.005), (rad(-11.0), rad(4.0), rad(11.0))),
            (12, z, (rad(-8.0), 0.0, 0.0)),
            (17, (0.0, 0.0, 0.005), (rad(-11.0), rad(-4.0), rad(-11.0))),
            (23, z, (rad(-8.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(7.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.004), (rad(10.0), rad(-4.0), rad(-9.0))),
            (12, z, (rad(7.0), 0.0, 0.0)),
            (17, (0.0, 0.0, 0.004), (rad(10.0), rad(4.0), rad(9.0))),
            (23, z, (rad(7.0), 0.0, 0.0)),
        ],
        "tail": [
            (1, z, (rad(8.0), 0.0, 0.0)),
            (6, z, (rad(12.0), rad(-6.0), rad(-32.0))),
            (12, z, (rad(8.0), 0.0, 0.0)),
            (17, z, (rad(12.0), rad(6.0), rad(32.0))),
            (23, z, (rad(8.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (6, (0.0, -0.009, 0.015), (rad(36.0), 0.0, 0.0)),
            (12, z, (0.0, 0.0, 0.0)),
            (17, (0.0, 0.007, 0.002), (rad(-28.0), 0.0, 0.0)),
            (23, z, (0.0, 0.0, 0.0)),
        ],
        "leg_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (6, (0.0, 0.007, 0.002), (rad(-28.0), 0.0, 0.0)),
            (12, z, (0.0, 0.0, 0.0)),
            (17, (0.0, -0.009, 0.015), (rad(36.0), 0.0, 0.0)),
            (23, z, (0.0, 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (6, z, (rad(-22.0), rad(-5.0), rad(-6.0))),
            (12, z, (0.0, 0.0, 0.0)),
            (17, z, (rad(24.0), rad(4.0), rad(6.0))),
            (23, z, (0.0, 0.0, 0.0)),
        ],
        # Spear arm bobs rhythmically in counter-phase
        "arm_R": [
            (1, (0.0, 0.0, 0.0), (rad(-4.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.006), (rad(12.0), rad(-4.0), rad(-6.0))),
            (12, (0.0, 0.0, -0.003), (rad(-8.0), 0.0, 0.0)),
            (17, (0.0, 0.0, 0.006), (rad(-18.0), rad(4.0), rad(6.0))),
            (23, (0.0, 0.0, 0.0), (rad(-4.0), 0.0, 0.0)),
        ],
    }

    # ── 3. ATTACK (24f one-shot: 1..25 — wind-up f1-7 → snappy forward spear thrust + tail whip f8-13 → recover f14-24) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (7, (0.0, 0.026, -0.014), (rad(8.0), 0.0, 0.0)),
            (11, (0.0, -0.056, 0.010), (rad(-10.0), 0.0, 0.0)),
            (14, (0.0, -0.048, 0.004), (rad(-8.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (7, z, (rad(10.0), rad(-5.0), rad(-28.0))),
            (11, z, (rad(-18.0), rad(6.0), rad(24.0))),
            (14, z, (rad(-14.0), rad(4.0), rad(18.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (7, z, (rad(-6.0), rad(4.0), rad(20.0))),
            (11, z, (rad(14.0), rad(-4.0), rad(-18.0))),
            (14, z, (rad(10.0), rad(-3.0), rad(-12.0))),
            (25, z, z),
        ],
        "tail": [
            (1, z, z),
            (7, z, (rad(-10.0), rad(-6.0), rad(28.0))),
            (11, z, (rad(18.0), rad(10.0), rad(-42.0))),
            (14, z, (rad(12.0), rad(6.0), rad(-28.0))),
            (25, z, z),
        ],
        # Off-hand braces back tightly on wind-up, spreads wide for thrust balance
        "arm_L": [
            (1, z, z),
            (7, (0.014, -0.012, 0.008), (rad(-18.0), rad(10.0), rad(14.0))),
            (11, (-0.018, 0.014, 0.004), (rad(28.0), rad(-12.0), rad(-24.0))),
            (14, (-0.012, 0.010, 0.002), (rad(20.0), rad(-8.0), rad(-16.0))),
            (25, z, z),
        ],
        # Spear arm coils back (f1-7), snaps sharply forward into a horizontal thrust (f8-13), recovers (f14-24)
        "arm_R": [
            (1, z, z),
            (7, (0.014, 0.032, 0.018), (rad(36.0), rad(-12.0), rad(-20.0))),
            (11, (-0.016, -0.064, -0.006), (rad(-54.0), rad(8.0), rad(18.0))),
            (14, (-0.012, -0.052, -0.004), (rad(-46.0), rad(6.0), rad(14.0))),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (7, (0.0, 0.010, 0.003), (rad(-10.0), 0.0, 0.0)),
            (11, (0.0, -0.022, 0.006), (rad(26.0), 0.0, 0.0)),
            (14, (0.0, -0.016, 0.004), (rad(18.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (7, (0.0, -0.012, 0.004), (rad(12.0), 0.0, 0.0)),
            (11, (0.0, 0.022, 0.006), (rad(-24.0), 0.0, 0.0)),
            (14, (0.0, 0.016, 0.004), (rad(-16.0), 0.0, 0.0)),
            (25, z, z),
        ],
    }

    for clip_name, end_frame, table in (
        ("idle", 49, idle_data),
        ("walk", 23, walk_data),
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
    root, nodes = _build_otter(variant=args.variant)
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
