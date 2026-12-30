"""
Unfaded Wood articulated rigged 3D critter: Quadruped Weasel Runner (Blender 5.3.1).

Low, sinuous, four-legged night-scout darting along paths with a tattered ash
cloak, ember-gold eyes, and a tiny stolen brass cloak clasp.

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/weasel.py -- [--variant 0] [--skip-preview]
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
from mathutils import Vector

BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    ruffle_organic_meshes,
    smooth_shade,
)

ASSET_ID = "weasel"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Quadruped Weasel Runner GLB.")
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


def _create_uv_sphere(
    name: str,
    scale: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    segments: int = 10,
    ring_count: int = 7,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=ring_count, radius=1.0)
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


def _create_tube_along_points(
    name: str,
    points: Sequence[tuple[Vector, float, float]],
    ring_segs: int = 7,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    cap_start: bool = True,
    cap_end: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n_pts = len(points)
    for i, (pos, rx, rz) in enumerate(points):
        if i == 0:
            tangent = (points[1][0] - pos).normalized()
        elif i == n_pts - 1:
            tangent = (pos - points[-2][0]).normalized()
        else:
            tangent = (points[i + 1][0] - points[i - 1][0]).normalized()
        ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.92 else Vector((1.0, 0.0, 0.0))
        side = tangent.cross(ref).normalized()
        up = side.cross(tangent).normalized()
        ring: list[bmesh.types.BMVert] = []
        for s in range(ring_segs):
            ang = 2.0 * math.pi * s / ring_segs
            v = pos + side * (math.cos(ang) * rx) + up * (math.sin(ang) * rz)
            ring.append(bm.verts.new(v))
        rings.append(ring)

    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for s in range(ring_segs):
            s_next = (s + 1) % ring_segs
            bm.faces.new((r0[s], r0[s_next], r1[s_next], r1[s]))

    if cap_start:
        c0 = bm.verts.new(points[0][0])
        r0 = rings[0]
        for s in range(ring_segs):
            bm.faces.new((c0, r0[(s + 1) % ring_segs], r0[s]))
    if cap_end:
        c1 = bm.verts.new(points[-1][0])
        r_last = rings[-1]
        for s in range(ring_segs):
            bm.faces.new((c1, r_last[s], r_last[(s + 1) % ring_segs]))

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


def _create_bevel_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float],
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.002,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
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
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r1, radius2=r2, depth=depth)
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


def _create_tattered_back_cloak(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Thin tattered ash runner's cape draped cleanly OVER the weasel's arched back (-Y to +Y)."""
    bm = bmesh.new()
    rows = 5
    cols = 6
    grid: list[list[bmesh.types.BMVert]] = []
    thickness = 0.009
    rag_jag = (0.014, -0.010, 0.024, -0.012, 0.020, -0.008)

    for r in range(rows):
        t = r / (rows - 1)
        y = -0.020 + t * 0.210
        # Gently hug the arched spine crest (world offset relative to anim_cloak)
        half_w = 0.068 + t * 0.026
        crest_z = 0.020 + math.sin(t * math.pi) * 0.016 - t * 0.012
        drop = 0.056 + t * 0.018
        row_v: list[bmesh.types.BMVert] = []
        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0
            x = u * half_w
            jag = rag_jag[c] * t * t
            z = crest_z - (u * u) * drop
            row_v.append(bm.verts.new(Vector((x, y + jag, z))))
        grid.append(row_v)

    top_faces = []
    for r in range(rows - 1):
        for c in range(cols - 1):
            f = bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
            top_faces.append(f)

    # Extrude slightly outward along normal/Z for watertight ink outlines
    ext = bmesh.ops.extrude_face_region(bm, geom=top_faces)
    ext_verts = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    for v in ext_verts:
        v.co.z += thickness * 0.65
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("WeaselCloak")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("WeaselCloak", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    obj.parent = parent
    return obj


def _create_pointed_ear(
    name: str,
    side_sign: float,
    mat_outer: bpy.types.Material,
    mat_inner: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Rounded-pointed mustelid ear tilted slightly back and outward."""
    _create_uv_sphere(
        f"{name}_Outer",
        (0.017, 0.011, 0.029),
        loc=(side_sign * 0.036, 0.026, 0.042),
        rot=(math.radians(-18.0), side_sign * math.radians(-22.0), side_sign * math.radians(18.0)),
        segments=7,
        ring_count=5,
        mat=mat_outer,
        parent=parent,
    )
    _create_uv_sphere(
        f"{name}_Inner",
        (0.010, 0.006, 0.019),
        loc=(side_sign * 0.035, 0.018, 0.040),
        rot=(math.radians(-18.0), side_sign * math.radians(-22.0), side_sign * math.radians(18.0)),
        segments=6,
        ring_count=4,
        mat=mat_inner,
        parent=parent,
    )


def _create_quad_leg(
    tag: str,
    parent: bpy.types.Object,
    is_front: bool,
    side_sign: float,
    hip_z: float,
    mat_fur: bpy.types.Material,
    mat_iron: bpy.types.Material,
) -> None:
    """Slim agile quadruped leg reaching down cleanly to z = 0.0."""
    if is_front:
        pts = [
            (Vector((0.0, 0.0, 0.0)), 0.024, 0.025),
            (Vector((side_sign * 0.004, -0.012, -hip_z * 0.45)), 0.018, 0.019),
            (Vector((side_sign * 0.005, -0.026, -hip_z + 0.015)), 0.015, 0.016),
        ]
        paw_y = -0.038
    else:
        # Muscular curved haunch bending back then forward to sprint-ready hind paw
        pts = [
            (Vector((0.0, 0.0, 0.0)), 0.034, 0.036),
            (Vector((side_sign * 0.006, 0.026, -hip_z * 0.46)), 0.022, 0.024),
            (Vector((side_sign * 0.004, -0.004, -hip_z + 0.016)), 0.016, 0.017),
        ]
        paw_y = -0.022

    _create_tube_along_points(f"WeaselLeg_{tag}", pts, ring_segs=6, mat=mat_fur, parent=parent)

    paw_z = -hip_z + 0.012
    _create_uv_sphere(
        f"WeaselPaw_{tag}",
        (0.018, 0.027 if is_front else 0.031, 0.012),
        loc=(side_sign * 0.004, paw_y, paw_z),
        segments=7,
        ring_count=5,
        mat=mat_fur,
        parent=parent,
    )
    for c_idx, cx in enumerate((-0.008, 0.0, 0.008)):
        _create_cone(
            f"WeaselClaw_{tag}_{c_idx}",
            r1=0.0032,
            r2=0.0008,
            depth=0.014,
            verts=4,
            loc=(side_sign * 0.004 + cx, paw_y - (0.026 if is_front else 0.030), paw_z - 0.003),
            rot=(math.radians(95.0), 0.0, 0.0),
            mat=mat_iron,
            parent=parent,
        )


def _build_weasel(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    del variant
    mat_fur = get_mat("WeaselFur")
    mat_cloak = get_mat("WeaselCloak")
    mat_ear_inner = get_mat("WeaselEarInner")
    mat_iron = get_mat("EnemyIron")
    mat_eye = get_mat("EnemyEyeGold")
    mat_brass = get_mat("Brass")  # Single tiny stolen ember-gold accent clasp!

    # ── Rig hierarchy (exact existing animNode names) ──
    # Body floats cleanly at z = 0.125 so all four paws sit right at z = 0.0.
    anim_root = _create_empty("ANIM_weasel_root", (0.0, 0.0, 0.0), display_size=0.06)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.125), parent=anim_root, display_size=0.05)
    anim_head = _create_empty("ANIM_head", (0.0, -0.145, 0.036), parent=anim_body, display_size=0.04)
    anim_cloak = _create_empty("ANIM_cloak", (0.0, -0.072, 0.062), parent=anim_body, display_size=0.04)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.050, -0.095, -0.007), parent=anim_body, display_size=0.03)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.050, -0.095, -0.007), parent=anim_body, display_size=0.03)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.054, 0.092, 0.126), parent=anim_root, display_size=0.03)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.054, 0.092, 0.126), parent=anim_root, display_size=0.03)

    # ── BODY: Long, sinuous arched weasel spine + chest + sleek haunches ──
    spine_pts = [
        (Vector((0.0, -0.148, 0.022)), 0.046, 0.046),  # neck base
        (Vector((0.0, -0.092, 0.012)), 0.060, 0.056),  # deep chest / shoulders
        (Vector((0.0, -0.018, 0.018)), 0.052, 0.048),  # supple waist arching up
        (Vector((0.0, 0.056, 0.024)), 0.058, 0.054),   # crouched rear back
        (Vector((0.0, 0.124, 0.010)), 0.056, 0.052),   # haunches
        (Vector((0.0, 0.158, -0.002)), 0.034, 0.032),  # tail root
    ]
    _create_tube_along_points("WeaselSpine", spine_pts, ring_segs=9, mat=mat_fur, parent=anim_body)

    # Long sleek undulating tail trailing straight back (keeps total footprint < 0.56!)
    tail_pts = [
        (Vector((0.0, 0.148, 0.000)), 0.030, 0.028),
        (Vector((0.008, 0.198, 0.012)), 0.027, 0.024),
        (Vector((-0.008, 0.244, 0.038)), 0.020, 0.019),
        (Vector((0.0, 0.278, 0.068)), 0.009, 0.009),
    ]
    _create_tube_along_points("WeaselTail", tail_pts, ring_segs=7, mat=mat_fur, parent=anim_body)

    # Tattered ash neck wrap + draped back cape + single stolen ember-gold brass clasp
    _create_uv_sphere(
        "WeaselCollar",
        (0.066, 0.050, 0.044),
        loc=(0.0, -0.112, 0.026),
        rot=(math.radians(18.0), 0.0, 0.0),
        segments=9,
        ring_count=6,
        mat=mat_cloak,
        parent=anim_body,
    )
    _create_bevel_box(
        "WeaselCloakClasp",
        (0.026, 0.018, 0.022),
        loc=(0.0, -0.148, 0.006),
        rot=(math.radians(22.0), 0.0, math.radians(45.0)),
        bevel=0.003,
        mat=mat_brass,
        parent=anim_body,
    )
    _create_tattered_back_cloak(mat_cloak, anim_cloak)

    # ── HEAD: Sleek low predatory weasel skull, tapered snout, glowing golden eyes ──
    _create_uv_sphere(
        "WeaselSkull",
        (0.054, 0.064, 0.044),
        loc=(0.0, -0.022, 0.008),
        segments=10,
        ring_count=7,
        mat=mat_fur,
        parent=anim_head,
    )
    snout_pts = [
        (Vector((0.0, -0.046, 0.004)), 0.036, 0.029),
        (Vector((0.0, -0.088, -0.003)), 0.024, 0.020),
        (Vector((0.0, -0.122, -0.009)), 0.015, 0.013),
    ]
    _create_tube_along_points("WeaselSnout", snout_pts, ring_segs=8, mat=mat_fur, parent=anim_head)

    _create_uv_sphere(
        "WeaselNose",
        (0.013, 0.010, 0.010),
        loc=(0.0, -0.127, -0.007),
        segments=7,
        ring_count=5,
        mat=mat_iron,
        parent=anim_head,
    )

    _create_pointed_ear("WeaselEarL", -1.0, mat_fur, mat_ear_inner, anim_head)
    _create_pointed_ear("WeaselEarR", 1.0, mat_fur, mat_ear_inner, anim_head)

    for tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"WeaselEye_{tag}",
            (0.012, 0.011, 0.009),
            loc=(sx * 0.029, -0.062, 0.021),
            rot=(0.0, sx * math.radians(-16.0), sx * math.radians(-18.0)),
            segments=7,
            ring_count=5,
            mat=mat_eye,
            parent=anim_head,
        )
        # Subtle furrowed brow ridge giving a sneaky scowl
        _create_bevel_box(
            f"WeaselBrow_{tag}",
            (0.028, 0.014, 0.009),
            loc=(sx * 0.028, -0.064, 0.032),
            rot=(math.radians(12.0), sx * math.radians(22.0), sx * math.radians(12.0)),
            bevel=0.002,
            mat=mat_fur,
            parent=anim_head,
        )

    # ── FOUR QUADRUPED LEGS ──
    _create_quad_leg("FL", anim_arm_l, True, -1.0, 0.118, mat_fur, mat_iron)
    _create_quad_leg("FR", anim_arm_r, True, 1.0, 0.118, mat_fur, mat_iron)
    _create_quad_leg("BL", anim_leg_l, False, -1.0, 0.126, mat_fur, mat_iron)
    _create_quad_leg("BR", anim_leg_r, False, 1.0, 0.126, mat_fur, mat_iron)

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
    if obj.animation_data is None:
        obj.animation_data_create()
    action = bpy.data.actions.new(name=f"{obj.name}_{clip_name}")
    obj.animation_data.action = action
    obj.rotation_mode = "XYZ"

    for frame, dloc, drot in keyframes:
        obj.location = (rest_loc.x + dloc[0], rest_loc.y + dloc[1], rest_loc.z + dloc[2])
        obj.rotation_euler = (rest_rot[0] + drot[0], rest_rot[1] + drot[1], rest_rot[2] + drot[2])
        obj.scale = (1.0, 1.0, 1.0)
        obj.keyframe_insert(data_path="location", frame=frame)
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)
        obj.keyframe_insert(data_path="scale", frame=frame)

    _apply_smooth_interpolation(action)
    track = obj.animation_data.nla_tracks.new()
    track.name = clip_name
    track.mute = False
    strip = track.strips.new(clip_name, start=1, action=action)
    strip.action_frame_start = 1.0
    strip.action_frame_end = float(end_frame)
    strip.extrapolation = "HOLD"

    obj.animation_data.action = None
    obj.location = rest_loc.copy()
    obj.rotation_euler = rest_rot
    obj.scale = (1.0, 1.0, 1.0)


def _author_animations(nodes: dict[str, bpy.types.Object]) -> None:
    """Author 3 real quadruped NLA clips: idle (49f), bounding gallop walk (25f), lunge bite attack (25f)."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = 49
    z = (0.0, 0.0, 0.0)
    rad = math.radians

    rest = {key: (obj.location.copy(), tuple(obj.rotation_euler)) for key, obj in nodes.items()}

    # 1. IDLE: low alert crouch, head darting sharply sniffing for light
    idle_data = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, z, (rad(-2.0), 0.0, 0.0)),
            (13, (0.0, 0.0, -0.007), (rad(-4.0), 0.0, 0.0)),
            (25, (0.0, 0.0, 0.004), (rad(-1.0), 0.0, 0.0)),
            (37, (0.0, 0.0, -0.007), (rad(-4.0), 0.0, 0.0)),
            (49, z, (rad(-2.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (9, z, (rad(2.0), rad(4.0), rad(18.0))),
            (16, z, (rad(2.0), rad(4.0), rad(15.0))),
            (25, z, (rad(6.0), 0.0, 0.0)),
            (33, z, (rad(2.0), rad(-4.0), rad(-18.0))),
            (40, z, (rad(2.0), rad(-4.0), rad(-15.0))),
            (49, z, (rad(4.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(3.0), 0.0, 0.0)),
            (14, z, (rad(10.0), rad(2.0), 0.0)),
            (27, z, (rad(4.0), 0.0, 0.0)),
            (39, z, (rad(11.0), rad(-2.0), 0.0)),
            (49, z, (rad(3.0), 0.0, 0.0)),
        ],
        "arm_L": [(1, z, z), (25, z, z), (49, z, z)],
        "arm_R": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # 2. WALK: fast bounding weasel gallop! Front pair reaches forward while back pair pushes
    walk_data = {
        "root": [
            (1, z, z),
            (7, (0.0, 0.0, 0.022), z),
            (13, (0.0, 0.0, -0.004), z),
            (19, (0.0, 0.0, 0.018), z),
            (25, z, z),
        ],
        "body": [
            (1, z, (rad(10.0), 0.0, 0.0)),
            (7, z, (rad(-10.0), rad(2.5), rad(4.0))),
            (13, z, (rad(8.0), 0.0, 0.0)),
            (19, z, (rad(-10.0), rad(-2.5), rad(-4.0))),
            (25, z, (rad(10.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(-8.0), 0.0, 0.0)),
            (7, z, (rad(10.0), 0.0, rad(-5.0))),
            (13, z, (rad(-6.0), 0.0, 0.0)),
            (19, z, (rad(10.0), 0.0, rad(5.0))),
            (25, z, (rad(-8.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(16.0), 0.0, 0.0)),
            (7, z, (rad(28.0), rad(5.0), 0.0)),
            (13, z, (rad(14.0), 0.0, 0.0)),
            (19, z, (rad(28.0), rad(-5.0), 0.0)),
            (25, z, (rad(16.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, (rad(36.0), 0.0, 0.0)),
            (7, z, (rad(-28.0), 0.0, 0.0)),
            (13, z, (rad(30.0), 0.0, 0.0)),
            (19, z, (rad(-34.0), 0.0, 0.0)),
            (25, z, (rad(36.0), 0.0, 0.0)),
        ],
        "arm_R": [
            (1, z, (rad(30.0), 0.0, 0.0)),
            (7, z, (rad(-34.0), 0.0, 0.0)),
            (13, z, (rad(36.0), 0.0, 0.0)),
            (19, z, (rad(-28.0), 0.0, 0.0)),
            (25, z, (rad(30.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, (rad(-34.0), 0.0, 0.0)),
            (7, z, (rad(36.0), 0.0, 0.0)),
            (13, z, (rad(-30.0), 0.0, 0.0)),
            (19, z, (rad(32.0), 0.0, 0.0)),
            (25, z, (rad(-34.0), 0.0, 0.0)),
        ],
        "leg_R": [
            (1, z, (rad(-30.0), 0.0, 0.0)),
            (7, z, (rad(32.0), 0.0, 0.0)),
            (13, z, (rad(-34.0), 0.0, 0.0)),
            (19, z, (rad(36.0), 0.0, 0.0)),
            (25, z, (rad(-30.0), 0.0, 0.0)),
        ],
    }

    # 3. ATTACK: crouch coil -> ferocious lunge bite forward (-Y) -> recoil
    attack_data = {
        "root": [
            (1, z, z),
            (7, (0.0, 0.036, -0.022), z),
            (12, (0.0, -0.072, 0.026), z),
            (18, (0.0, -0.024, 0.004), z),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (7, z, (rad(12.0), 0.0, 0.0)),
            (12, z, (rad(-16.0), 0.0, 0.0)),
            (18, z, (rad(-6.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (7, z, (rad(-12.0), 0.0, 0.0)),
            (12, (0.0, -0.018, 0.008), (rad(18.0), 0.0, 0.0)),
            (18, z, (rad(6.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "cloak": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (7, z, (rad(22.0), 0.0, 0.0)),
            (12, z, (rad(42.0), 0.0, 0.0)),
            (18, z, (rad(16.0), 0.0, 0.0)),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (7, z, (rad(-24.0), 0.0, 0.0)),
            (12, z, (rad(46.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (7, z, (rad(-24.0), 0.0, 0.0)),
            (12, z, (rad(46.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (7, z, (rad(24.0), 0.0, 0.0)),
            (12, z, (rad(-42.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (7, z, (rad(24.0), 0.0, 0.0)),
            (12, z, (rad(-42.0), 0.0, 0.0)),
            (25, z, z),
        ],
    }

    for clip_name, end_frame, table in (("idle", 49, idle_data), ("walk", 25, walk_data), ("attack", 25, attack_data)):
        for key, obj in nodes.items():
            rest_loc, rest_rot = rest[key]
            _key_clip_for_object(obj, clip_name, end_frame, rest_loc, rest_rot, table[key])


def _join_anim_children_by_material(nodes: dict[str, bpy.types.Object]) -> None:
    bpy.context.view_layer.update()
    for key, parent in nodes.items():
        groups: dict[str, list[bpy.types.Object]] = defaultdict(list)
        for child in list(parent.children):
            if child.type != "MESH":
                continue
            mat = child.data.materials[0] if child.data.materials and child.data.materials[0] else None
            groups[mat.name if mat is not None else "Default"].append(child)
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
    ruffle_organic_meshes(bpy.context.scene)

    export_asset(asset_id=ASSET_ID, asset_class=ASSET_CLASS, root=root, variant=args.variant)
    render_asset_preview(asset_id=ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
