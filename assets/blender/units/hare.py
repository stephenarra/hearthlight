"""
Unfaded Wood articulated rigged 3D critter: Hare Scout (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/hare.py -- [--variant 0] [--skip-preview]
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

ASSET_ID = "hare"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Hare Scout unit GLB.")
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
    segments: int = 10,
    ring_count: int = 7,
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
    major_seg: int = 12,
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
    loc: Sequence[float] = (0.0, 0.0, 0.0),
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


def _create_hare_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a slender, upright, slightly forward-leaning woodland hare torso."""
    bm = bmesh.new()
    segs = 10
    rings_spec = [
        (-0.072, 0.036, 0.034, 0.010),
        (-0.044, 0.068, 0.062, 0.008),
        (-0.004, 0.072, 0.064, 0.004),
        (0.038, 0.064, 0.056, -0.002),
        (0.076, 0.054, 0.048, -0.007),
        (0.112, 0.036, 0.034, -0.010),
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
    mesh = bpy.data.meshes.new("HareTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("HareTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_hare_ear(
    side_tag: str,
    sx: float,
    tilt_roll: float,
    tilt_pitch: float,
    mat_outer: bpy.types.Material,
    mat_inner: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a tall sculpted tawny hare ear with soft pinkish-cream inner cup (no black tip)."""
    base_pos = Vector((sx * 0.030, 0.004, 0.092))
    # Build ear in a local tilted frame so outer shell and inner cup align cleanly.
    rot_e = Euler((tilt_pitch, tilt_roll, math.radians(-sx * 14.0)), "XYZ")
    rot_m = rot_e.to_matrix()

    def _ear_pt(x: float, y: float, z: float) -> Vector:
        return base_pos + (rot_m @ Vector((x, y, z)))

    outer_pts = [
        (_ear_pt(0.0, 0.0, 0.000), 0.017, 0.011),
        (_ear_pt(0.0, -0.002, 0.042), 0.024, 0.011),
        (_ear_pt(0.0, -0.001, 0.094), 0.025, 0.010),
        (_ear_pt(0.0, 0.004, 0.138), 0.018, 0.008),
        (_ear_pt(0.0, 0.008, 0.162), 0.009, 0.005),
    ]
    _create_tube_along_points(
        f"HareEarOuter_{side_tag}",
        outer_pts,
        ring_segs=6,
        mat=mat_outer,
        parent=parent,
        flatten_normal=rot_m @ Vector((0.0, 1.0, 0.0)),
    )

    inner_pts = [
        (_ear_pt(0.0, -0.007, 0.018), 0.011, 0.005),
        (_ear_pt(0.0, -0.009, 0.064), 0.015, 0.005),
        (_ear_pt(0.0, -0.007, 0.112), 0.014, 0.005),
        (_ear_pt(0.0, -0.002, 0.144), 0.008, 0.004),
    ]
    _create_tube_along_points(
        f"HareEarInner_{side_tag}",
        inner_pts,
        ring_segs=5,
        mat=mat_inner,
        parent=parent,
        flatten_normal=rot_m @ Vector((0.0, 1.0, 0.0)),
    )


def _create_scarf_tails(mat: bpy.types.Material, parent: bpy.types.Object) -> None:
    """Create two cozy billowing terracotta scarf tails streaming behind ANIM_scarf."""
    # Main longer waving tail (wider cozy wool ribbon)
    main_pts = [
        (Vector((-0.012, -0.006, 0.004)), 0.028, 0.010),
        (Vector((-0.022, 0.044, -0.008)), 0.036, 0.010),
        (Vector((-0.014, 0.092, -0.034)), 0.040, 0.009),
        (Vector((0.004, 0.136, -0.062)), 0.034, 0.008),
        (Vector((0.018, 0.168, -0.082)), 0.022, 0.006),
    ]
    _create_tube_along_points(
        "HareScarfTailMain",
        main_pts,
        ring_segs=6,
        mat=mat,
        parent=parent,
        flatten_normal=Vector((0.0, 0.35, 0.94)),
    )

    # Secondary shorter fluttering tail tucked alongside
    sub_pts = [
        (Vector((0.018, -0.004, -0.002)), 0.022, 0.009),
        (Vector((0.034, 0.040, -0.026)), 0.028, 0.008),
        (Vector((0.040, 0.080, -0.062)), 0.026, 0.007),
        (Vector((0.032, 0.112, -0.090)), 0.016, 0.005),
    ]
    _create_tube_along_points(
        "HareScarfTailSub",
        sub_pts,
        ring_segs=6,
        mat=mat,
        parent=parent,
        flatten_normal=Vector((0.0, 0.38, 0.92)),
    )


def _create_shortbow(
    paw_pos: Vector,
    mat_wood: bpy.types.Material,
    mat_grip: bpy.types.Material,
    mat_brass: bpy.types.Material,
    mat_string: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a carved wooden recurve shortbow held in ANIM_arm_L facing forward (-Y)."""
    # Slight hero tilt so the curved silhouette reads cleanly from 3/4 isometric camera.
    bow_rot = Euler((math.radians(10.0), math.radians(-12.0), math.radians(14.0)), "XYZ")
    bow_mat = bow_rot.to_matrix()

    def _bp(x: float, y: float, z: float) -> Vector:
        return paw_pos + (bow_mat @ Vector((x, y, z)))

    # Recurve stave points curving back (+Y) toward tips with outward flick at ends (-Y).
    stave_local = [
        (Vector((0.0, 0.040, -0.122)), 0.0068, 0.0055),
        (Vector((0.0, 0.048, -0.090)), 0.0092, 0.0072),
        (Vector((0.0, 0.020, -0.045)), 0.0115, 0.0088),
        (Vector((0.0, 0.000, 0.000)), 0.0132, 0.0102),
        (Vector((0.0, 0.020, 0.045)), 0.0115, 0.0088),
        (Vector((0.0, 0.048, 0.090)), 0.0092, 0.0072),
        (Vector((0.0, 0.040, 0.122)), 0.0068, 0.0055),
    ]
    stave_world = [(_bp(p.x, p.y, p.z), rx, ry) for p, rx, ry in stave_local]
    _create_tube_along_points(
        "HareBowStave",
        stave_world,
        ring_segs=6,
        mat=mat_wood,
        parent=parent,
    )

    # Leather-wrapped grip at center
    grip = create_cyl(
        "HareBowGrip",
        r1=0.0145,
        r2=0.0145,
        depth=0.048,
        verts=6,
        loc=_bp(0.0, 0.0, 0.0),
        rot=tuple(bow_rot),
        mat=mat_grip,
    )
    _parent_mesh(grip, parent)

    # Brass tip nock caps
    for tag, z_sign in (("Bot", -1.0), ("Top", 1.0)):
        _create_uv_sphere(
            f"HareBowCap_{tag}",
            (0.0082, 0.0082, 0.0095),
            loc=_bp(0.0, 0.040, z_sign * 0.122),
            segments=5,
            ring_count=4,
            mat=mat_brass,
            parent=parent,
        )

    # Taut iron bowstring between the two recurved tips
    p_bot = _bp(0.0, 0.040, -0.118)
    p_top = _bp(0.0, 0.040, 0.118)
    string_pts = [
        (p_bot, 0.0022, 0.0022),
        (p_top, 0.0022, 0.0022),
    ]
    _create_tube_along_points(
        "HareBowString",
        string_pts,
        ring_segs=4,
        mat=mat_string,
        parent=parent,
    )


def _create_scout_arrow(
    paw_pos: Vector,
    mat_shaft: bpy.types.Material,
    mat_tip: bpy.types.Material,
    mat_fletch: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Create a slender scout arrow held in ANIM_arm_R pointing forward (-Y)."""
    arrow_rot = Euler((math.radians(82.0), math.radians(6.0), math.radians(-16.0)), "XYZ")
    arrow_mat = arrow_rot.to_matrix()
    fwd = arrow_mat @ Vector((0.0, 0.0, -1.0))  # cyl -Z -> forward (-Y) after +82° X rot
    if fwd.y > 0.0:
        fwd = -fwd

    shaft = create_cyl(
        "HareArrowShaft",
        r1=0.0038,
        r2=0.0038,
        depth=0.175,
        verts=5,
        loc=paw_pos + fwd * 0.032,
        rot=tuple(arrow_rot),
        mat=mat_shaft,
    )
    _parent_mesh(shaft, parent)

    head = create_cyl(
        "HareArrowHead",
        r1=0.0095,
        r2=0.0012,
        depth=0.032,
        verts=4,
        loc=paw_pos + fwd * 0.128,
        rot=arrow_rot.to_matrix().to_euler("XYZ"),
        mat=mat_tip,
    )
    # Orient cone tip along +fwd
    head.rotation_euler = fwd.to_track_quat("Z", "Y").to_euler()
    _parent_mesh(head, parent)

    # Small terracotta fletching feather fin
    fletch = _create_bevel_box(
        "HareArrowFletch",
        (0.003, 0.018, 0.034),
        loc=paw_pos - fwd * 0.042,
        mat=mat_fletch,
        parent=parent,
        bevel=0.001,
    )
    fletch.rotation_euler = fwd.to_track_quat("Z", "Y").to_euler()


def _create_hare_lantern(
    paw_pos: Vector,
    mat_iron: bpy.types.Material,
    mat_glow: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Create the glowing antique iron camping lantern held aloft by the Hare (matches portrait!)."""
    # Handle hoop sits right at the raised paw; lantern body hangs straight down beneath it.
    _create_torus(
        "HareLanternHandle",
        major_radius=0.020,
        minor_radius=0.0035,
        major_seg=10,
        minor_seg=4,
        loc=paw_pos + Vector((0.0, -0.006, -0.012)),
        rot=(math.radians(90.0), 0.0, math.radians(15.0)),
        mat=mat_iron,
        parent=parent,
    )
    center = paw_pos + Vector((0.0, -0.008, -0.072))
    # Cap dome + rim
    cap = create_cyl(
        "HareLanternCap",
        r1=0.036,
        r2=0.016,
        depth=0.026,
        verts=6,
        loc=center + Vector((0.0, 0.0, 0.044)),
        mat=mat_iron,
    )
    _parent_mesh(cap, parent)
    finial = _create_uv_sphere(
        "HareLanternFinial",
        (0.010, 0.010, 0.010),
        loc=center + Vector((0.0, 0.0, 0.058)),
        segments=6,
        ring_count=4,
        mat=mat_iron,
        parent=parent,
    )
    del finial
    # Base plate
    base = create_cyl(
        "HareLanternBase",
        r1=0.034,
        r2=0.030,
        depth=0.016,
        verts=6,
        loc=center + Vector((0.0, 0.0, -0.040)),
        mat=mat_iron,
    )
    _parent_mesh(base, parent)
    # 4 corner cage bars framing the warm glowing glass
    for i in range(4):
        ang = math.radians(45.0 + i * 90.0)
        bar = create_cyl(
            f"HareLanternBar_{i}",
            r1=0.0038,
            r2=0.0038,
            depth=0.076,
            verts=4,
            loc=center + Vector((math.cos(ang) * 0.027, math.sin(ang) * 0.027, 0.002)),
            mat=mat_iron,
        )
        _parent_mesh(bar, parent)
    # Glowing lantern core
    core = create_cyl(
        "HareLanternCore",
        r1=0.021,
        r2=0.021,
        depth=0.062,
        verts=6,
        loc=center + Vector((0.0, 0.0, 0.001)),
        mat=mat_glow,
    )
    _parent_mesh(core, parent)
    return _create_empty("SOCKET_halo_lantern", loc=center + Vector((0.0, 0.0, 0.002)), parent=parent, display_size=0.03)


def _build_hare(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    mat_tawny = get_mat("FurTawny")
    mat_light = get_mat("FurLight")
    mat_ear_pink = get_mat("EarPink")
    mat_tunic = get_mat("CloakBlue" if variant == 1 else "TunicSage")
    mat_oak = get_mat("Oak")
    mat_brass = get_mat("Brass")
    mat_iron = get_mat("Iron")
    mat_glow = get_mat("LanternGlow")
    mat_recess = get_mat("RecessDark")

    # ── Rig hierarchy (exact requested names & pivots) ──
    anim_root = _create_empty("ANIM_hare_root", (0.0, 0.0, 0.0), display_size=0.08)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.140), parent=anim_root, display_size=0.06)
    anim_head = _create_empty("ANIM_head", (0.0, -0.012, 0.126), parent=anim_body, display_size=0.05)
    anim_scarf = _create_empty("ANIM_scarf", (0.0, 0.046, 0.104), parent=anim_body, display_size=0.05)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.066, -0.012, 0.056), parent=anim_body, display_size=0.04)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.066, -0.012, 0.056), parent=anim_body, display_size=0.04)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.046, 0.008, 0.095), parent=anim_root, display_size=0.04)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.046, 0.008, 0.095), parent=anim_root, display_size=0.04)

    # ── BODY (ANIM_body) — sage-green stitched woodland tunic (matches portrait!) ──
    _create_hare_torso(mat_tunic, anim_body)

    # Gentle warm cream chest V-neck peek under the open tunic collar
    _create_uv_sphere(
        "HareBellyPatch",
        (0.032, 0.022, 0.038),
        loc=(0.0, -0.048, 0.072),
        segments=8,
        ring_count=6,
        mat=mat_light,
        parent=anim_body,
    )

    # Flared tunic skirt hem around lower torso
    tunic_hem = create_cyl(
        "HareTunicHem",
        r1=0.078,
        r2=0.068,
        depth=0.042,
        verts=10,
        loc=(0.0, 0.006, -0.058),
        mat=mat_tunic,
    )
    _parent_mesh(tunic_hem, anim_body)

    # Diagonal leather satchel strap crossing cleanly over the sage tunic
    strap_pts = [
        (Vector((-0.038, -0.038, 0.088)), 0.011, 0.0052),
        (Vector((-0.012, -0.074, 0.042)), 0.012, 0.0052),
        (Vector((0.028, -0.074, -0.008)), 0.012, 0.0052),
        (Vector((0.068, -0.018, -0.032)), 0.012, 0.0052),
        (Vector((0.056, 0.046, -0.006)), 0.012, 0.0052),
        (Vector((0.014, 0.062, 0.044)), 0.012, 0.0052),
        (Vector((-0.028, 0.034, 0.088)), 0.011, 0.0052),
    ]
    _create_tube_along_points(
        "HareSatchelStrap",
        strap_pts,
        ring_segs=5,
        mat=mat_oak,
        parent=anim_body,
    )

    # Brass buckle on the chest strap
    _create_bevel_box(
        "HareStrapBuckle",
        (0.022, 0.010, 0.020),
        loc=(-0.006, -0.078, 0.030),
        rot=(math.radians(8.0), math.radians(-38.0), 0.0),
        mat=mat_brass,
        parent=anim_body,
        bevel=0.002,
    )

    # Small leather scout pouch at the right hip
    _create_bevel_box(
        "HareHipPouch",
        (0.030, 0.042, 0.040),
        loc=(0.072, 0.008, -0.028),
        rot=(math.radians(-6.0), math.radians(10.0), math.radians(-12.0)),
        mat=mat_oak,
        parent=anim_body,
        bevel=0.006,
    )
    _create_uv_sphere(
        "HareHipPouchClasp",
        (0.006, 0.006, 0.005),
        loc=(0.088, 0.006, -0.024),
        segments=5,
        ring_count=4,
        mat=mat_brass,
        parent=anim_body,
    )

    # Fluffy cream cottontail peeking cheerfully at the rear
    _create_uv_sphere(
        "HareTailMain",
        (0.030, 0.032, 0.030),
        loc=(0.0, 0.074, -0.038),
        segments=8,
        ring_count=6,
        mat=mat_light,
        parent=anim_body,
    )
    _create_uv_sphere(
        "HareTailPuff",
        (0.018, 0.020, 0.018),
        loc=(0.0, 0.092, -0.026),
        segments=6,
        ring_count=4,
        mat=mat_light,
        parent=anim_body,
    )

    # Soft folded sage tunic collar around neck (no red scarf!)
    _create_torus(
        "HareTunicCollar",
        major_radius=0.048,
        minor_radius=0.012,
        major_seg=10,
        minor_seg=5,
        loc=(0.0, -0.004, 0.102),
        rot=(math.radians(8.0), 0.0, 0.0),
        scale=(1.04, 0.96, 0.85),
        mat=mat_tunic,
        parent=anim_body,
    )

    # ── HEAD (ANIM_head) ──
    # Alert narrow hare cranium
    _create_uv_sphere(
        "HareHeadDome",
        (0.062, 0.074, 0.064),
        loc=(0.0, -0.006, 0.052),
        segments=10,
        ring_count=7,
        mat=mat_tawny,
        parent=anim_head,
    )
    # Tapered narrow cream muzzle + cheek tufts
    snout = create_cyl(
        "HareMuzzle",
        r1=0.036,
        r2=0.020,
        depth=0.066,
        verts=8,
        loc=(0.0, -0.068, 0.034),
        rot=(math.radians(94.0), 0.0, 0.0),
        mat=mat_light,
    )
    _parent_mesh(snout, anim_head)
    _create_uv_sphere(
        "HareMuzzleTip",
        (0.021, 0.018, 0.020),
        loc=(0.0, -0.098, 0.036),
        segments=8,
        ring_count=5,
        mat=mat_light,
        parent=anim_head,
    )
    _create_uv_sphere(
        "HareNose",
        (0.011, 0.009, 0.0085),
        loc=(0.0, -0.112, 0.043),
        segments=6,
        ring_count=5,
        mat=mat_recess,
        parent=anim_head,
    )

    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"HareCheek_{side_tag}",
            (0.022, 0.032, 0.022),
            loc=(sx * 0.038, -0.022, 0.028),
            segments=7,
            ring_count=5,
            mat=mat_light,
            parent=anim_head,
        )
        # Alert glossy eyes + warm cream catchlight glint
        _create_uv_sphere(
            f"HareEye_{side_tag}",
            (0.013, 0.011, 0.014),
            loc=(sx * 0.040, -0.058, 0.062),
            rot=(0.0, 0.0, math.radians(-sx * 18.0)),
            segments=8,
            ring_count=5,
            mat=mat_recess,
            parent=anim_head,
        )
        _create_uv_sphere(
            f"HareEyeGlint_{side_tag}",
            (0.0036, 0.0030, 0.0040),
            loc=(sx * 0.043, -0.067, 0.068),
            segments=5,
            ring_count=4,
            mat=mat_light,
            parent=anim_head,
        )

    # Tall upright warm-tawny ears with soft pink inner cups (no black tips!)
    _create_hare_ear(
        side_tag="L",
        sx=-1.0,
        tilt_roll=math.radians(-14.0),
        tilt_pitch=math.radians(10.0),
        mat_outer=mat_tawny,
        mat_inner=mat_ear_pink,
        parent=anim_head,
    )
    _create_hare_ear(
        side_tag="R",
        sx=1.0,
        tilt_roll=math.radians(18.0),
        tilt_pitch=math.radians(12.0),
        mat_outer=mat_tawny,
        mat_inner=mat_ear_pink,
        parent=anim_head,
    )

    # ── LEFT ARM (ANIM_arm_L — sage sleeve, poised naturally forward) ──
    sh_l = Vector((0.008, 0.004, 0.002))
    paw_l_loc = Vector((-0.024, -0.058, -0.036))
    arm_l_vec = paw_l_loc - sh_l
    arm_l = create_cyl(
        "HareArm_L",
        r1=0.020,
        r2=0.015,
        depth=arm_l_vec.length + 0.014,
        verts=7,
        loc=(sh_l + paw_l_loc) * 0.5,
        rot=arm_l_vec.to_track_quat("Z", "Y").to_euler(),
        mat=mat_tunic,
    )
    _parent_mesh(arm_l, anim_arm_l)
    _create_uv_sphere(
        "HarePaw_L",
        (0.018, 0.018, 0.016),
        loc=paw_l_loc,
        segments=7,
        ring_count=5,
        mat=mat_tawny,
        parent=anim_arm_l,
    )

    # ── RIGHT ARM + GLOWING LANTERN (ANIM_arm_R — matches portrait & Lantern Dash!) ──
    sh_r = Vector((-0.008, 0.004, 0.002))
    paw_r_loc = Vector((0.068, -0.062, 0.064))
    arm_r_vec = paw_r_loc - sh_r
    arm_r = create_cyl(
        "HareArm_R",
        r1=0.020,
        r2=0.015,
        depth=arm_r_vec.length + 0.014,
        verts=7,
        loc=(sh_r + paw_r_loc) * 0.5,
        rot=arm_r_vec.to_track_quat("Z", "Y").to_euler(),
        mat=mat_tunic,
    )
    _parent_mesh(arm_r, anim_arm_r)
    _create_uv_sphere(
        "HarePaw_R",
        (0.019, 0.019, 0.017),
        loc=paw_r_loc,
        segments=7,
        ring_count=5,
        mat=mat_tawny,
        parent=anim_arm_r,
    )
    _create_hare_lantern(
        paw_pos=paw_r_loc + Vector((0.008, -0.010, -0.004)),
        mat_iron=mat_iron,
        mat_glow=mat_glow,
        parent=anim_arm_r,
    )

    # ── STRONG BENT HIND LEGS + LONG AGILE FEET (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot sits at world z = 0.095 -> foot sole MUST rest flush at local z = -0.095!
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        # Strong muscular hare thigh/haunch
        _create_uv_sphere(
            f"HareThigh_{side_tag}",
            (0.034, 0.044, 0.046),
            loc=(sx * 0.008, 0.010, -0.010),
            rot=(math.radians(-20.0), 0.0, math.radians(-sx * 8.0)),
            segments=8,
            ring_count=6,
            mat=mat_tawny,
            parent=leg_empty,
        )
        # Bent lower shin angling forward from hock to ankle
        shin = create_cyl(
            f"HareShin_{side_tag}",
            r1=0.018,
            r2=0.023,
            depth=0.068,
            verts=7,
            loc=(sx * 0.006, 0.002, -0.056),
            rot=(math.radians(-18.0), 0.0, 0.0),
            mat=mat_tawny,
        )
        _parent_mesh(shin, leg_empty)

        toe_yaw = math.radians(-sx * 10.0)
        # Long agile hare foot flat-clamped strictly to local z = -0.095 (world z = 0.000)
        foot = _create_uv_sphere(
            f"HareFoot_{side_tag}",
            (0.026, 0.064, 0.020),
            loc=(sx * 0.008, -0.032, -0.078),
            rot=(0.0, 0.0, toe_yaw),
            segments=8,
            ring_count=6,
            mat=mat_tawny,
            parent=leg_empty,
        )
        mw = foot.matrix_local
        inv_mw = mw.inverted()
        for v in foot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.095:
                lp.z = -0.095
                v.co = inv_mw @ lp
        foot.data.update()

        # Soft cream toe tuft capping the front of each agile hare foot
        _create_uv_sphere(
            f"HareFootTip_{side_tag}",
            (0.021, 0.022, 0.012),
            loc=(sx * 0.014, -0.082, -0.085),
            rot=(0.0, 0.0, toe_yaw),
            segments=6,
            ring_count=4,
            mat=mat_light,
            parent=leg_empty,
        )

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

    # ── 1. IDLE (frames 1..49, 48f @ 24fps seamless breathing, curious ear tilt, waving scarf) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, z, z),
            (13, (0.0, 0.0, 0.008), (rad(-2.0), 0.0, rad(1.5))),
            (25, z, z),
            (37, (0.0, 0.0, 0.008), (rad(-2.0), 0.0, rad(-1.5))),
            (49, z, z),
        ],
        "head": [
            (1, z, z),
            (10, (0.0, 0.0, 0.002), (rad(4.0), rad(7.0), rad(8.0))),
            (22, z, (rad(-2.0), rad(2.0), rad(2.0))),
            (36, (0.0, 0.0, 0.002), (rad(3.5), rad(-6.5), rad(-7.0))),
            (49, z, z),
        ],
        "scarf": [
            (1, z, (rad(3.0), 0.0, 0.0)),
            (14, z, (rad(11.0), rad(4.0), rad(3.0))),
            (28, z, (rad(6.0), rad(-4.0), rad(-2.0))),
            (40, z, (rad(12.0), rad(3.0), rad(2.0))),
            (49, z, (rad(3.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (16, (0.0, 0.0, 0.003), (rad(4.0), rad(-2.0), 0.0)),
            (33, (0.0, 0.0, -0.002), (rad(-2.5), rad(2.0), 0.0)),
            (49, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (15, (0.0, 0.0, 0.002), (rad(-4.0), rad(2.5), rad(-2.0))),
            (32, (0.0, 0.0, -0.002), (rad(3.0), rad(-1.5), rad(1.5))),
            (49, z, z),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (frames 1..21, 20f @ 24fps sprightly bouncy hare stride/hop) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (rad(-3.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.042), (rad(-8.0), rad(-4.0), 0.0)),
            (11, (0.0, 0.0, 0.002), (rad(-2.0), 0.0, 0.0)),
            (16, (0.0, 0.0, 0.042), (rad(-8.0), rad(4.0), 0.0)),
            (21, (0.0, 0.0, 0.0), (rad(-3.0), 0.0, 0.0)),
        ],
        "body": [
            (1, z, (rad(-8.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.006), (rad(-14.0), rad(3.0), rad(6.0))),
            (11, z, (rad(-8.0), 0.0, 0.0)),
            (16, (0.0, 0.0, 0.006), (rad(-14.0), rad(-3.0), rad(-6.0))),
            (21, z, (rad(-8.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(6.0), 0.0, 0.0)),
            (6, (0.0, 0.0, 0.004), (rad(16.0), rad(-3.0), rad(-4.0))),
            (11, z, (rad(6.0), 0.0, 0.0)),
            (16, (0.0, 0.0, 0.004), (rad(16.0), rad(3.0), rad(4.0))),
            (21, z, (rad(6.0), 0.0, 0.0)),
        ],
        "scarf": [
            (1, z, (rad(18.0), 0.0, 0.0)),
            (6, z, (rad(36.0), rad(6.0), rad(-5.0))),
            (11, z, (rad(20.0), 0.0, 0.0)),
            (16, z, (rad(36.0), rad(-6.0), rad(5.0))),
            (21, z, (rad(18.0), 0.0, 0.0)),
        ],
        "leg_L": [
            (1, z, (rad(-6.0), 0.0, 0.0)),
            (6, (0.0, -0.012, 0.018), (rad(40.0), 0.0, 0.0)),
            (11, z, (rad(-6.0), 0.0, 0.0)),
            (16, (0.0, 0.010, 0.006), (rad(-32.0), 0.0, 0.0)),
            (21, z, (rad(-6.0), 0.0, 0.0)),
        ],
        "leg_R": [
            (1, z, (rad(-6.0), 0.0, 0.0)),
            (6, (0.0, 0.010, 0.006), (rad(-32.0), 0.0, 0.0)),
            (11, z, (rad(-6.0), 0.0, 0.0)),
            (16, (0.0, -0.012, 0.018), (rad(40.0), 0.0, 0.0)),
            (21, z, (rad(-6.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (6, z, (rad(-22.0), rad(-4.0), rad(-4.0))),
            (11, z, z),
            (16, z, (rad(20.0), rad(4.0), rad(4.0))),
            (21, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (6, z, (rad(24.0), rad(-4.0), rad(-4.0))),
            (11, z, z),
            (16, z, (rad(-22.0), rad(4.0), rad(4.0))),
            (21, z, z),
        ],
    }

    # ── 3. ATTACK (frames 1..25, agile draw f1-8 -> crisp bow loose f9-13 -> springy recover f14-24) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (8, (0.0, 0.028, -0.016), (rad(7.0), 0.0, 0.0)),
            (13, (0.0, -0.024, 0.014), (rad(-6.0), 0.0, 0.0)),
            (18, (0.0, -0.012, 0.006), (rad(-3.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (8, z, (rad(10.0), rad(-3.0), rad(-24.0))),
            (13, z, (rad(-10.0), rad(4.0), rad(14.0))),
            (18, z, (rad(-4.0), rad(2.0), rad(6.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (8, z, (rad(-6.0), rad(4.0), rad(20.0))),
            (13, z, (rad(8.0), rad(-3.0), rad(-10.0))),
            (18, z, (rad(3.0), rad(-1.0), rad(-4.0))),
            (25, z, z),
        ],
        "scarf": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (8, z, (rad(28.0), rad(-8.0), rad(6.0))),
            (13, z, (rad(46.0), rad(10.0), rad(-6.0))),
            (18, z, (rad(26.0), rad(4.0), rad(-2.0))),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        # Bow arm raises briskly forward on draw, kicks back slightly on loose
        "arm_L": [
            (1, z, z),
            (8, (0.008, -0.024, 0.020), (rad(-24.0), rad(10.0), rad(20.0))),
            (13, (-0.010, 0.006, 0.012), (rad(-12.0), rad(-8.0), rad(-10.0))),
            (18, (-0.004, -0.006, 0.006), (rad(-6.0), rad(-4.0), rad(-4.0))),
            (25, z, z),
        ],
        # Draw arm pulls back tautly to cheek f1-8, snaps open on loose f9-13!
        "arm_R": [
            (1, z, z),
            (8, (-0.014, 0.032, 0.026), (rad(38.0), rad(-18.0), rad(-22.0))),
            (13, (0.020, 0.044, 0.018), (rad(52.0), rad(20.0), rad(28.0))),
            (18, (0.010, 0.018, 0.008), (rad(22.0), rad(8.0), rad(10.0))),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (8, (0.0, -0.010, 0.004), (rad(12.0), 0.0, 0.0)),
            (13, (0.0, -0.012, 0.004), (rad(16.0), 0.0, 0.0)),
            (18, (0.0, -0.006, 0.002), (rad(8.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (8, (0.0, 0.012, 0.004), (rad(-14.0), 0.0, 0.0)),
            (13, (0.0, 0.014, 0.004), (rad(-18.0), 0.0, 0.0)),
            (18, (0.0, 0.006, 0.002), (rad(-8.0), 0.0, 0.0)),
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
    root, nodes = _build_hare(variant=args.variant)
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
