"""
Unfaded Wood articulated rigged 3D critter: Squirrel Ranger (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/squirrel.py -- [--variant 0] [--skip-preview]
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
    ruffle_organic_meshes,
    smooth_shade,
)

ASSET_ID = "squirrel"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Squirrel Ranger unit GLB.")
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


def _create_bevel_box(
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
            normal = flatten_normal - tangent * flatten_normal.dot(tangent)
            if normal.length < 1e-5:
                normal = Vector((0.0, 0.0, 1.0))
            else:
                normal.normalize()
        else:
            ref = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.85 else Vector((0.0, 0.0, 1.0))
            normal = (ref - tangent * ref.dot(tangent)).normalized()
        side = tangent.cross(normal).normalized()

        ring: list[bmesh.types.BMVert] = []
        for s in range(ring_segs):
            ang = (2.0 * math.pi * s) / ring_segs
            offset = normal * (math.cos(ang) * rx) + side * (math.sin(ang) * rz)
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


def _create_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a compact nimble pear-shaped squirrel torso centered in ANIM_body."""
    bm = bmesh.new()
    segs = 12
    rings_spec = [
        (-0.068, 0.036, 0.032, 0.008),
        (-0.044, 0.072, 0.064, 0.006),
        (-0.008, 0.080, 0.070, 0.001),
        (0.030, 0.074, 0.066, -0.004),
        (0.068, 0.058, 0.054, -0.007),
        (0.098, 0.036, 0.034, -0.008),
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

    mesh = bpy.data.meshes.new("SquirrelTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("SquirrelTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_acorn_beret(
    mat_cap: bpy.types.Material,
    mat_rim: bpy.types.Material,
    mat_stem: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a cute tilted acorn-cap ranger beret with rolled rim and tiny curved stem."""
    hat_rot = (math.radians(8.0), math.radians(-14.0), math.radians(10.0))
    hat_mat = Euler(hat_rot, "XYZ").to_matrix()
    hat_origin = Vector((0.010, 0.002, 0.120))

    # Rolled rim ring of the acorn cap
    _create_torus(
        "SquirrelHatRim",
        major_radius=0.064,
        minor_radius=0.014,
        major_seg=12,
        minor_seg=5,
        loc=hat_origin + hat_mat @ Vector((0.0, 0.0, -0.006)),
        rot=hat_rot,
        scale=(1.04, 1.0, 0.85),
        mat=mat_rim,
        parent=parent,
    )

    # Domed beret crown
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=6, radius=1.0)
    for v in bm.verts:
        if v.co.z < -0.15:
            v.co.z = -0.15
        v.co.x *= 0.072
        v.co.y *= 0.069
        # Plump flat-topped beret silhouette
        v.co.z *= 0.048
        if v.co.z > 0.0:
            v.co.z *= 0.90
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("SquirrelHatCrown")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    crown = bpy.data.objects.new("SquirrelHatCrown", mesh)
    crown.location = hat_origin + hat_mat @ Vector((0.0, 0.0, 0.002))
    crown.rotation_euler = hat_rot
    crown.data.materials.append(mat_cap)
    link_obj(crown)
    _parent_mesh(crown, parent)

    # Little curved acorn stem at the crown peak
    stem_pts = [
        (hat_origin + hat_mat @ Vector((0.0, 0.0, 0.040)), 0.010, 0.010),
        (hat_origin + hat_mat @ Vector((0.004, 0.004, 0.056)), 0.007, 0.007),
        (hat_origin + hat_mat @ Vector((0.015, 0.010, 0.067)), 0.0055, 0.0055),
    ]
    _create_tube_along_points(
        "SquirrelHatStem",
        stem_pts,
        ring_segs=6,
        mat=mat_stem,
        parent=parent,
    )


def _create_fluffy_tail(
    mat_russet: bpy.types.Material,
    mat_light: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create the signature grand curled S-shaped fluffy squirrel tail behind ANIM_tail."""
    # Main lush russet tail curve sweeping out, grandly up behind the body, and curling forward at tip.
    tail_points = [
        (Vector((0.0, -0.012, 0.000)), 0.028, 0.026),
        (Vector((0.0, 0.036, 0.018)), 0.044, 0.040),
        (Vector((0.0, 0.086, 0.070)), 0.060, 0.056),
        (Vector((0.0, 0.104, 0.140)), 0.072, 0.068),
        (Vector((0.0, 0.088, 0.216)), 0.070, 0.066),
        (Vector((0.0, 0.062, 0.274)), 0.054, 0.050),
        (Vector((0.0, 0.098, 0.308)), 0.040, 0.038),
        (Vector((0.0, 0.136, 0.296)), 0.024, 0.024),
    ]
    _create_tube_along_points(
        "SquirrelTailMain",
        tail_points,
        ring_segs=9,
        mat=mat_russet,
        parent=parent,
    )

    # Warm cream underside / inner curve highlight plume (NO white tip ball — matches portrait!)
    cream_under_points = [
        (Vector((0.0, 0.018, 0.024)), 0.020, 0.016),
        (Vector((0.0, 0.056, 0.078)), 0.034, 0.024),
        (Vector((0.0, 0.068, 0.146)), 0.042, 0.028),
        (Vector((0.0, 0.050, 0.214)), 0.040, 0.026),
        (Vector((0.0, 0.034, 0.262)), 0.030, 0.022),
    ]
    _create_tube_along_points(
        "SquirrelTailCreamUnder",
        cream_under_points,
        ring_segs=6,
        mat=mat_light,
        parent=parent,
    )


def _create_acorn(
    loc: Vector,
    rot: tuple[float, float, float],
    mat_nut: bpy.types.Material,
    mat_cap: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a charming golden acorn held in the squirrel's left paw."""
    acorn_mat = Euler(rot, "XYZ").to_matrix()
    acorn_up = acorn_mat @ Vector((0.0, 0.0, 1.0))

    # Plump golden nut body
    _create_uv_sphere(
        "SquirrelAcornNut",
        (0.020, 0.020, 0.024),
        loc=loc,
        rot=rot,
        segments=8,
        ring_count=6,
        mat=mat_nut,
        parent=parent,
    )
    # Dark oak acorn cap
    _create_uv_sphere(
        "SquirrelAcornCap",
        (0.024, 0.024, 0.014),
        loc=loc + acorn_up * 0.014,
        rot=rot,
        segments=8,
        ring_count=5,
        mat=mat_cap,
        parent=parent,
    )
    # Tiny stem
    stem = create_cyl(
        "SquirrelAcornStem",
        r1=0.004,
        r2=0.003,
        depth=0.014,
        verts=5,
        loc=loc + acorn_up * 0.029,
        rot=rot,
        mat=mat_cap,
    )
    _parent_mesh(stem, parent)


def _create_slingshot(
    paw_loc: Vector,
    mat_wood: bpy.types.Material,
    mat_strap: bpy.types.Material,
    mat_pouch: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a carved forked wooden slingshot with elastic band & pouch in ANIM_arm_R."""
    sling_rot = (math.radians(24.0), math.radians(14.0), math.radians(-18.0))
    sling_mat = Euler(sling_rot, "XYZ").to_matrix()
    origin = paw_loc + Vector((0.024, -0.022, 0.008))

    # Handle shaft
    handle = create_cyl(
        "SquirrelSlingHandle",
        r1=0.009,
        r2=0.010,
        depth=0.072,
        verts=6,
        loc=origin + sling_mat @ Vector((0.0, 0.0, 0.012)),
        rot=sling_rot,
        mat=mat_wood,
    )
    _parent_mesh(handle, parent)

    # Pommel base knob
    _create_uv_sphere(
        "SquirrelSlingPommel",
        (0.012, 0.012, 0.010),
        loc=origin + sling_mat @ Vector((0.0, 0.0, -0.025)),
        rot=sling_rot,
        segments=5,
        ring_count=3,
        mat=mat_pouch,
        parent=parent,
    )

    # Left and right curved wooden Y-fork prongs
    tip_l = origin + sling_mat @ Vector((-0.036, -0.004, 0.118))
    tip_r = origin + sling_mat @ Vector((0.036, -0.004, 0.118))
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        prong_pts = [
            (origin + sling_mat @ Vector((0.0, 0.0, 0.044)), 0.0095, 0.0095),
            (origin + sling_mat @ Vector((sx * 0.022, -0.002, 0.068)), 0.0085, 0.0085),
            (origin + sling_mat @ Vector((sx * 0.034, -0.003, 0.095)), 0.0075, 0.0075),
            (origin + sling_mat @ Vector((sx * 0.036, -0.004, 0.118)), 0.0068, 0.0068),
        ]
        _create_tube_along_points(
            f"SquirrelSlingProng_{side_tag}",
            prong_pts,
            ring_segs=5,
            mat=mat_wood,
            parent=parent,
        )
        # Wrapped strap binding near fork tip
        _create_uv_sphere(
            f"SquirrelSlingTie_{side_tag}",
            (0.0095, 0.0095, 0.008),
            loc=origin + sling_mat @ Vector((sx * 0.036, -0.004, 0.112)),
            segments=5,
            ring_count=3,
            mat=mat_strap,
            parent=parent,
        )

    # ScarfRust elastic bands pulled slightly back to a tiny leather pouch
    pouch_loc = origin + sling_mat @ Vector((0.0, 0.030, 0.106))
    for side_tag, tip in (("L", tip_l), ("R", tip_r)):
        band_pts = [
            (tip, 0.0045, 0.0045),
            ((tip + pouch_loc) * 0.5, 0.0040, 0.0040),
            (pouch_loc, 0.0042, 0.0042),
        ]
        _create_tube_along_points(
            f"SquirrelSlingBand_{side_tag}",
            band_pts,
            ring_segs=5,
            mat=mat_strap,
            parent=parent,
        )

    _create_bevel_box(
        "SquirrelSlingPouch",
        (0.020, 0.009, 0.016),
        pouch_loc,
        rot=sling_rot,
        mat=mat_pouch,
        parent=parent,
        bevel=0.003,
    )


def _create_ranger_cloak(
    mat_cloak: bpy.types.Material,
    mat_brass: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create the forest-green draped hooded ranger cloak with small brass clasp (matches portrait!)."""
    # Folded hood/mantle ring around neck and upper shoulders
    _create_torus(
        "SquirrelCloakHoodCollar",
        major_radius=0.066,
        minor_radius=0.022,
        major_seg=12,
        minor_seg=6,
        loc=(0.0, 0.002, 0.088),
        rot=(math.radians(10.0), 0.0, 0.0),
        scale=(1.10, 1.04, 0.92),
        mat=mat_cloak,
        parent=parent,
    )
    # Soft cowl fold resting behind neck
    _create_uv_sphere(
        "SquirrelCloakHoodFold",
        (0.068, 0.044, 0.034),
        loc=(0.0, 0.046, 0.098),
        rot=(math.radians(-20.0), 0.0, 0.0),
        segments=8,
        ring_count=5,
        mat=mat_cloak,
        parent=parent,
    )
    # Draped cape wings curving cleanly around left and right shoulders
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        cape_pts = [
            (Vector((sx * 0.032, -0.020, 0.088)), 0.024, 0.011),
            (Vector((sx * 0.068, 0.010, 0.048)), 0.034, 0.012),
            (Vector((sx * 0.082, 0.026, -0.008)), 0.038, 0.012),
            (Vector((sx * 0.084, 0.038, -0.066)), 0.036, 0.011),
        ]
        _create_tube_along_points(
            f"SquirrelCloakWing_{side_tag}",
            cape_pts,
            ring_segs=6,
            mat=mat_cloak,
            parent=parent,
        )
    # Small brass clasp pin at throat
    _create_uv_sphere(
        "SquirrelCloakClasp",
        (0.012, 0.010, 0.011),
        loc=(0.0, -0.066, 0.084),
        segments=6,
        ring_count=4,
        mat=mat_brass,
        parent=parent,
    )


def _create_ranger_bow(
    paw_pos: Vector,
    mat_wood: bpy.types.Material,
    mat_grip: bpy.types.Material,
    mat_string: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create the curved wooden longbow held forward by the Squirrel Archer (matches portrait!)."""
    bow_rot = Euler((math.radians(8.0), math.radians(-10.0), math.radians(10.0)), "XYZ")
    bow_mat = bow_rot.to_matrix()

    def _bp(x: float, y: float, z: float) -> Vector:
        return paw_pos + (bow_mat @ Vector((x, y, z)))

    stave_local = [
        (Vector((0.0, 0.046, -0.155)), 0.0065, 0.0055),
        (Vector((0.0, 0.050, -0.112)), 0.0090, 0.0072),
        (Vector((0.0, 0.022, -0.056)), 0.0118, 0.0088),
        (Vector((0.0, 0.000, 0.000)), 0.0135, 0.0102),
        (Vector((0.0, 0.022, 0.056)), 0.0118, 0.0088),
        (Vector((0.0, 0.050, 0.112)), 0.0090, 0.0072),
        (Vector((0.0, 0.046, 0.155)), 0.0065, 0.0055),
    ]
    _create_tube_along_points(
        "SquirrelBowStave",
        [(_bp(p.x, p.y, p.z), rx, ry) for p, rx, ry in stave_local],
        ring_segs=6,
        mat=mat_wood,
        parent=parent,
    )
    grip = create_cyl(
        "SquirrelBowGrip",
        r1=0.015,
        r2=0.015,
        depth=0.052,
        verts=6,
        loc=_bp(0.0, 0.0, 0.0),
        rot=tuple(bow_rot),
        mat=mat_grip,
    )
    _parent_mesh(grip, parent)
    p_bot = _bp(0.0, 0.046, -0.150)
    p_top = _bp(0.0, 0.046, 0.150)
    _create_tube_along_points(
        "SquirrelBowString",
        [(p_bot, 0.0024, 0.0024), (p_top, 0.0024, 0.0024)],
        ring_segs=4,
        mat=mat_string,
        parent=parent,
    )


def _create_acorn_arrow(
    paw_pos: Vector,
    mat_shaft: bpy.types.Material,
    mat_nut: bpy.types.Material,
    mat_cap: bpy.types.Material,
    mat_fletch: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create the golden acorn-tipped arrow drawn horizontally across the bow (matches portrait!)."""
    origin = paw_pos + Vector((-0.026, -0.018, 0.032))
    fwd = Vector((-0.34, -0.92, 0.14)).normalized()
    quat = fwd.to_track_quat("Z", "Y")
    rot_e = quat.to_euler()

    shaft = create_cyl(
        "SquirrelArrowShaft",
        r1=0.0045,
        r2=0.0045,
        depth=0.22,
        verts=5,
        loc=origin + fwd * 0.054,
        rot=rot_e,
        mat=mat_shaft,
    )
    _parent_mesh(shaft, parent)

    # Golden acorn arrowhead
    tip_pos = origin + fwd * 0.170
    _create_uv_sphere(
        "SquirrelArrowAcornNut",
        (0.016, 0.016, 0.022),
        loc=tip_pos + fwd * 0.006,
        rot=rot_e,
        segments=7,
        ring_count=5,
        mat=mat_nut,
        parent=parent,
    )
    _create_uv_sphere(
        "SquirrelArrowAcornCap",
        (0.019, 0.019, 0.011),
        loc=tip_pos - fwd * 0.008,
        rot=rot_e,
        segments=7,
        ring_count=4,
        mat=mat_cap,
        parent=parent,
    )
    # Feather fletching at nock
    fletch = _create_bevel_box(
        "SquirrelArrowFletch",
        (0.003, 0.020, 0.036),
        loc=origin - fwd * 0.044,
        rot=rot_e,
        mat=mat_fletch,
        parent=parent,
        bevel=0.001,
    )
    del fletch


def _build_squirrel(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    mat_russet = get_mat("FurRusset")
    mat_light = get_mat("FurLight")
    mat_dark = get_mat("FurDark")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_thatch = get_mat("ThatchC")
    mat_brass = get_mat("Brass")
    mat_recess = get_mat("RecessDark")
    mat_cloak = get_mat("ThatchC" if variant == 1 else "CloakForest")

    # ── Rig hierarchy (exact ANIM_* rigid node names & pivots) ──
    anim_root = _create_empty("ANIM_squirrel_root", (0.0, 0.0, 0.0), display_size=0.07)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.132), parent=anim_root, display_size=0.05)
    anim_head = _create_empty("ANIM_head", (0.0, -0.014, 0.130), parent=anim_body, display_size=0.045)
    anim_tail = _create_empty("ANIM_tail", (0.0, 0.064, -0.032), parent=anim_body, display_size=0.05)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.084, -0.018, 0.040), parent=anim_body, display_size=0.035)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.084, -0.018, 0.040), parent=anim_body, display_size=0.035)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.048, 0.0, 0.072), parent=anim_root, display_size=0.035)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.048, 0.0, 0.072), parent=anim_root, display_size=0.035)

    # ── BODY (ANIM_body) ──
    _create_torso(mat_russet, anim_body)

    # Soft cream chest/belly oval
    _create_uv_sphere(
        "SquirrelBelly",
        (0.050, 0.026, 0.064),
        loc=(0.0, -0.056, 0.004),
        segments=8,
        ring_count=6,
        mat=mat_light,
        parent=anim_body,
    )

    # Forest-green draped hooded ranger cloak (NO salmon scarf — matches portrait!)
    _create_ranger_cloak(mat_cloak=mat_cloak, mat_brass=mat_brass, parent=anim_body)

    # Crossbody leather strap (from left shoulder to right hip pouch)
    _create_torus(
        "SquirrelCrossStrap",
        major_radius=0.076,
        minor_radius=0.0085,
        major_seg=12,
        minor_seg=4,
        loc=(0.0, -0.002, 0.018),
        rot=(math.radians(8.0), math.radians(42.0), math.radians(6.0)),
        scale=(1.02, 0.94, 1.05),
        mat=mat_oak,
        parent=anim_body,
    )
    # Small brass buckle on the chest strap
    _create_bevel_box(
        "SquirrelStrapBuckle",
        (0.020, 0.010, 0.018),
        (-0.014, -0.073, 0.032),
        rot=(math.radians(-6.0), math.radians(40.0), 0.0),
        mat=mat_brass,
        parent=anim_body,
        bevel=0.002,
    )

    # Tiny leather acorn pouch at right hip
    pouch_loc = Vector((0.068, -0.026, -0.024))
    pouch_rot = (math.radians(10.0), math.radians(18.0), math.radians(-22.0))
    _create_bevel_box(
        "SquirrelPouchBody",
        (0.030, 0.040, 0.042),
        pouch_loc,
        rot=pouch_rot,
        mat=mat_oak,
        parent=anim_body,
        bevel=0.006,
    )
    _create_bevel_box(
        "SquirrelPouchFlap",
        (0.032, 0.042, 0.016),
        pouch_loc + Vector((0.002, -0.002, 0.016)),
        rot=pouch_rot,
        mat=mat_oak_light,
        parent=anim_body,
        bevel=0.004,
    )
    _create_uv_sphere(
        "SquirrelPouchClasp",
        (0.007, 0.007, 0.006),
        loc=pouch_loc + Vector((0.015, -0.008, 0.006)),
        segments=6,
        ring_count=4,
        mat=mat_brass,
        parent=anim_body,
    )

    # ── HEAD (ANIM_head) ──
    _create_uv_sphere(
        "SquirrelHeadDome",
        (0.082, 0.078, 0.074),
        loc=(0.0, -0.002, 0.056),
        segments=12,
        ring_count=8,
        mat=mat_russet,
        parent=anim_head,
    )

    # Cream muzzle & perky lower cheeks
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"SquirrelCheek_{side_tag}",
            (0.040, 0.042, 0.034),
            loc=(sx * 0.050, -0.032, 0.036),
            segments=8,
            ring_count=5,
            mat=mat_light,
            parent=anim_head,
        )

        # Tufted pointy ears (russet outer + cream inner + snug ear tuft)
        ear_rot = (math.radians(-6.0), math.radians(-sx * 22.0), math.radians(-sx * 12.0))
        ear_x = sx * 0.062
        ear_z = 0.122 if sx < 0 else 0.118
        ear = create_cyl(
            f"SquirrelEar_{side_tag}",
            r1=0.022,
            r2=0.006,
            depth=0.058,
            verts=7,
            loc=(ear_x, 0.006, ear_z),
            rot=ear_rot,
            mat=mat_russet,
        )
        _parent_mesh(ear, anim_head)
        ear_in = create_cyl(
            f"SquirrelEarInner_{side_tag}",
            r1=0.013,
            r2=0.004,
            depth=0.038,
            verts=6,
            loc=(ear_x - sx * 0.001, -0.005, ear_z - 0.002),
            rot=ear_rot,
            mat=mat_light,
        )
        _parent_mesh(ear_in, anim_head)
        # Signature squirrel ear tuft seated firmly at the ear apex
        ear_up = Euler(ear_rot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))
        tuft_pos = Vector((ear_x, 0.006, ear_z)) + ear_up * 0.028
        tuft = create_cyl(
            f"SquirrelEarTuft_{side_tag}",
            r1=0.0075,
            r2=0.0015,
            depth=0.022,
            verts=5,
            loc=tuft_pos,
            rot=(math.radians(-10.0), math.radians(-sx * 26.0), 0.0),
            mat=mat_dark,
        )
        _parent_mesh(tuft, anim_head)

        # Bright dark eyes with warm cream glint
        _create_uv_sphere(
            f"SquirrelEye_{side_tag}",
            (0.016, 0.013, 0.017),
            loc=(sx * 0.036, -0.072, 0.066),
            segments=7,
            ring_count=5,
            mat=mat_recess,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"SquirrelEyeGlint_{side_tag}",
            (0.0045, 0.0032, 0.0045),
            loc=(sx * 0.040, -0.083, 0.072),
            segments=5,
            ring_count=3,
            mat=mat_light,
            parent=anim_head,
        )

    # Cream snout & cute dark nose
    _create_uv_sphere(
        "SquirrelMuzzle",
        (0.032, 0.032, 0.024),
        loc=(0.0, -0.074, 0.040),
        segments=8,
        ring_count=5,
        mat=mat_light,
        parent=anim_head,
    )
    _create_uv_sphere(
        "SquirrelNose",
        (0.013, 0.010, 0.010),
        loc=(0.0, -0.102, 0.047),
        segments=7,
        ring_count=5,
        mat=mat_recess,
        parent=anim_head,
    )

    # Sleek bare tufted ears — NO acorn beret hat (matches public/art/keepers/squirrel.jpg!)

    # ── BIG FLUFFY S-CURVED TAIL (ANIM_tail) ──
    _create_fluffy_tail(
        mat_russet=mat_russet,
        mat_light=mat_light,
        parent=anim_tail,
    )

    # ── LEFT ARM + CURVED WOODEN LONGBOW (ANIM_arm_L — matches portrait & Archer role!) ──
    arm_l = create_cyl(
        "SquirrelArm_L",
        r1=0.021,
        r2=0.017,
        depth=0.082,
        verts=8,
        loc=(-0.012, -0.028, -0.012),
        rot=(math.radians(60.0), math.radians(-14.0), math.radians(10.0)),
        mat=mat_russet,
    )
    _parent_mesh(arm_l, anim_arm_l)
    paw_l_loc = Vector((-0.022, -0.062, -0.026))
    _create_uv_sphere(
        "SquirrelPaw_L",
        (0.020, 0.020, 0.018),
        loc=paw_l_loc,
        segments=8,
        ring_count=5,
        mat=mat_light,
        parent=anim_arm_l,
    )
    _create_ranger_bow(
        paw_pos=paw_l_loc + Vector((-0.004, -0.012, 0.004)),
        mat_wood=mat_oak_light,
        mat_grip=mat_oak,
        mat_string=mat_light,
        parent=anim_arm_l,
    )

    # ── RIGHT ARM + GOLDEN ACORN-TIPPED ARROW (ANIM_arm_R) ──
    arm_r = create_cyl(
        "SquirrelArm_R",
        r1=0.021,
        r2=0.017,
        depth=0.076,
        verts=8,
        loc=(0.012, -0.024, -0.014),
        rot=(math.radians(58.0), math.radians(16.0), math.radians(-10.0)),
        mat=mat_russet,
    )
    _parent_mesh(arm_r, anim_arm_r)
    paw_r_loc = Vector((0.016, -0.056, -0.024))
    _create_uv_sphere(
        "SquirrelPaw_R",
        (0.020, 0.020, 0.018),
        loc=paw_r_loc,
        segments=8,
        ring_count=5,
        mat=mat_light,
        parent=anim_arm_r,
    )
    _create_acorn_arrow(
        paw_pos=paw_r_loc + Vector((-0.006, -0.006, 0.002)),
        mat_shaft=mat_oak_light,
        mat_nut=mat_thatch,
        mat_cap=mat_oak,
        mat_fletch=mat_light,
        parent=anim_arm_r,
    )

    # ── HIND LEGS + FLAT PAWS (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot is at world z = 0.072, so sole sits strictly at local z = -0.072 (world z = 0.000).
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        # Cute plump squirrel haunch/thigh
        _create_uv_sphere(
            f"SquirrelThigh_{side_tag}",
            (0.030, 0.036, 0.038),
            loc=(sx * 0.004, 0.006, -0.012),
            segments=8,
            ring_count=6,
            mat=mat_russet,
            parent=leg_empty,
        )
        # Lower leg
        leg = create_cyl(
            f"SquirrelLeg_{side_tag}",
            r1=0.020,
            r2=0.024,
            depth=0.052,
            verts=7,
            loc=(0.0, 0.0, -0.034),
            mat=mat_russet,
        )
        _parent_mesh(leg, leg_empty)

        toe_yaw = math.radians(-sx * 10.0)
        foot = _create_uv_sphere(
            f"SquirrelFoot_{side_tag}",
            (0.026, 0.044, 0.019),
            loc=(0.0, -0.018, -0.055),
            rot=(0.0, 0.0, toe_yaw),
            segments=8,
            ring_count=5,
            mat=mat_light,
            parent=leg_empty,
        )
        # Flatten bottom strictly to local z = -0.072
        mw = foot.matrix_local
        inv_mw = mw.inverted()
        for v in foot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.072:
                lp.z = -0.072
                v.co = inv_mw @ lp
        foot.data.update()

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
    """Author 3 real NLA clips: idle (48f loop), walk (20f loop), attack (24f one-shot)."""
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

    # ── 1. IDLE (48f @ 24fps → frames 1..49, seamless twitchy breathing + tail bob + head turn) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, z, z),
            (10, (0.0, 0.0, 0.008), (rad(-2.5), 0.0, rad(1.5))),
            (20, (0.0, 0.0, 0.001), (rad(0.5), 0.0, rad(-0.5))),
            (31, (0.0, 0.0, 0.009), (rad(-3.0), 0.0, rad(-1.5))),
            (41, (0.0, 0.0, 0.002), (rad(0.5), 0.0, rad(1.0))),
            (49, z, z),
        ],
        "head": [
            (1, z, z),
            (9, (0.0, 0.0, 0.002), (rad(3.0), rad(4.0), rad(14.0))),
            (15, (0.0, 0.0, 0.002), (rad(2.0), rad(5.0), rad(16.0))),
            (24, z, (rad(-2.0), 0.0, 0.0)),
            (33, (0.0, 0.0, 0.002), (rad(3.5), rad(-4.5), rad(-15.0))),
            (39, (0.0, 0.0, 0.002), (rad(2.0), rad(-3.5), rad(-12.0))),
            (49, z, z),
        ],
        "tail": [
            (1, z, (rad(0.0), 0.0, rad(0.0))),
            (12, z, (rad(8.0), rad(4.0), rad(5.0))),
            (25, z, (rad(-5.0), rad(-2.0), rad(-3.0))),
            (37, z, (rad(9.0), rad(-4.0), rad(-5.0))),
            (49, z, (rad(0.0), 0.0, rad(0.0))),
        ],
        "arm_L": [
            (1, z, z),
            (13, (0.0, 0.0, 0.004), (rad(-6.0), rad(-3.0), 0.0)),
            (27, (0.0, 0.0, -0.002), (rad(4.0), rad(2.0), 0.0)),
            (49, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (16, (0.0, 0.0, 0.004), (rad(-5.0), rad(2.0), rad(2.0))),
            (33, (0.0, 0.0, -0.002), (rad(4.0), rad(-2.0), rad(-2.0))),
            (49, z, z),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (20f @ 24fps → frames 1..21, nimble quick scamper hop + lively tail bounce) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (6, (0.0, 0.0, 0.026), (0.0, rad(-5.0), 0.0)),
            (11, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (16, (0.0, 0.0, 0.026), (0.0, rad(5.0), 0.0)),
            (21, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "body": [
            (1, z, (rad(-8.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.006), (rad(-13.0), rad(3.0), rad(8.0))),
            (11, z, (rad(-8.0), 0.0, 0.0)),
            (16, (0.0, 0.0, 0.006), (rad(-13.0), rad(-3.0), rad(-8.0))),
            (21, z, (rad(-8.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(6.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.005), (rad(12.0), rad(-4.0), rad(-6.0))),
            (11, z, (rad(6.0), 0.0, 0.0)),
            (16, (0.0, 0.0, 0.005), (rad(12.0), rad(4.0), rad(6.0))),
            (21, z, (rad(6.0), 0.0, 0.0)),
        ],
        "tail": [
            (1, z, (rad(14.0), 0.0, 0.0)),
            (6, z, (rad(28.0), rad(6.0), rad(5.0))),
            (11, z, (rad(12.0), 0.0, 0.0)),
            (16, z, (rad(28.0), rad(-6.0), rad(-5.0))),
            (21, z, (rad(14.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, z),
            (6, (0.0, -0.010, 0.016), (rad(36.0), 0.0, 0.0)),
            (11, z, z),
            (16, (0.0, 0.008, 0.002), (rad(-30.0), 0.0, 0.0)),
            (21, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (6, (0.0, 0.008, 0.002), (rad(-30.0), 0.0, 0.0)),
            (11, z, z),
            (16, (0.0, -0.010, 0.016), (rad(36.0), 0.0, 0.0)),
            (21, z, z),
        ],
        "arm_L": [
            (1, z, z),
            (6, z, (rad(-24.0), rad(-4.0), rad(-4.0))),
            (11, z, z),
            (16, z, (rad(24.0), rad(4.0), rad(5.0))),
            (21, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (6, z, (rad(22.0), rad(-3.0), rad(-4.0))),
            (11, z, z),
            (16, z, (rad(-24.0), rad(3.0), rad(4.0))),
            (21, z, z),
        ],
    }

    # ── 3. ATTACK (24f @ 24fps → frames 1..25, slingshot wind-up f1-8 → snap recoil f9-13 → recover f14-24) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (8, (0.0, 0.020, -0.014), (rad(4.0), 0.0, 0.0)),
            (10, (0.0, 0.032, 0.010), (rad(8.0), 0.0, 0.0)),
            (13, (0.0, -0.016, 0.004), (rad(-4.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (8, z, (rad(-6.0), rad(-3.0), rad(-18.0))),
            (11, z, (rad(12.0), rad(4.0), rad(14.0))),
            (14, z, (rad(4.0), rad(2.0), rad(6.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (8, z, (rad(6.0), rad(2.0), rad(16.0))),
            (11, z, (rad(-10.0), rad(-3.0), rad(-12.0))),
            (15, z, (rad(-2.0), 0.0, rad(-4.0))),
            (25, z, z),
        ],
        "tail": [
            (1, z, z),
            (8, z, (rad(-16.0), rad(-4.0), rad(-6.0))),
            (11, z, (rad(36.0), rad(8.0), rad(10.0))),
            (14, z, (rad(18.0), rad(3.0), rad(4.0))),
            (25, z, z),
        ],
        # Left acorn hand draws back to aim (f1-8), snaps away on release (f9-13)
        "arm_L": [
            (1, z, z),
            (8, (0.048, 0.034, 0.022), (rad(28.0), rad(24.0), rad(-34.0))),
            (11, (-0.024, 0.046, 0.032), (rad(52.0), rad(-14.0), rad(18.0))),
            (15, (-0.012, 0.016, 0.012), (rad(20.0), rad(-6.0), rad(8.0))),
            (25, z, z),
        ],
        # Right slingshot arm aims squarely forward (f1-8), kicks upward on recoil (f9-13)
        "arm_R": [
            (1, z, z),
            (8, (-0.022, -0.042, 0.020), (rad(-32.0), rad(-8.0), rad(14.0))),
            (11, (-0.010, -0.018, 0.038), (rad(-62.0), rad(10.0), rad(6.0))),
            (15, (-0.004, -0.010, 0.016), (rad(-22.0), rad(4.0), rad(2.0))),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (8, (0.0, -0.012, 0.003), (rad(12.0), 0.0, 0.0)),
            (11, (0.0, -0.006, 0.006), (rad(18.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (8, (0.0, 0.014, 0.003), (rad(-14.0), 0.0, 0.0)),
            (11, (0.0, 0.010, 0.006), (rad(-20.0), 0.0, 0.0)),
            (25, z, z),
        ],
    }

    for clip_name, end_frame, table in (
        ("idle", 49, idle_data),
        ("walk", 21, walk_data),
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
    root, nodes = _build_squirrel(variant=args.variant)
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
