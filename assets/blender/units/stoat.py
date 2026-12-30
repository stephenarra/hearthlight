"""
Unfaded Wood articulated rigged 3D critter: Sleek Raccoon Raider (internal ID 'stoat', Blender 5.3.1).

Compact, flowing, sneaky masked lantern-raider with:
- Continuous smooth lofted S-curve ring tail (alternating ink & ash bands — zero spheres!)
- Smooth sculpted torso, tapered snout & continuous cheek tufts
- Route-matching dusty terracotta-crimson scarf & X-harness (#B24232)
- Tarnished tallow-copper chest buckle & glowing copper eyes
- Slim gnarled driftwood spiked club

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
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

ASSET_ID = "stoat"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Sleek Raccoon Raider ('stoat') GLB.")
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
    segments: int = 12,
    ring_count: int = 8,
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
    ring_verts: list[list[bmesh.types.BMVert]] = []
    for i in range(major_seg):
        theta = 2.0 * math.pi * i / major_seg
        ring: list[bmesh.types.BMVert] = []
        for j in range(minor_seg):
            phi = 2.0 * math.pi * j / minor_seg
            r = major_radius + minor_radius * math.cos(phi)
            ring.append(bm.verts.new(Vector((r * math.cos(theta), r * math.sin(theta), minor_radius * math.sin(phi)))))
        ring_verts.append(ring)
    for i in range(major_seg):
        r0 = ring_verts[i]
        r1 = ring_verts[(i + 1) % major_seg]
        for j in range(minor_seg):
            jn = (j + 1) % minor_seg
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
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


def _create_bevel_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float],
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.003,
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
    verts: int = 8,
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


def _create_tube_along_points(
    name: str,
    points: Sequence[tuple[Vector, float, float]],
    ring_segs: int = 12,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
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
        ring = [
            bm.verts.new(pos + side * (math.cos(2.0 * math.pi * s / ring_segs) * rx) + up * (math.sin(2.0 * math.pi * s / ring_segs) * rz))
            for s in range(ring_segs)
        ]
        rings.append(ring)

    for r_idx in range(len(rings) - 1):
        r0, r1 = rings[r_idx], rings[r_idx + 1]
        for s in range(ring_segs):
            sn = (s + 1) % ring_segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    c0 = bm.verts.new(points[0][0])
    c1 = bm.verts.new(points[-1][0])
    for s in range(ring_segs):
        sn = (s + 1) % ring_segs
        bm.faces.new((c0, rings[0][sn], rings[0][s]))
        bm.faces.new((c1, rings[-1][s], rings[-1][sn]))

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


def _create_smooth_ringed_tail(
    parent: bpy.types.Object,
    mat_ash: bpy.types.Material,
    mat_ink: bpy.types.Material,
) -> bpy.types.Object:
    """ONE seamless smooth lofted S-curve tail with alternating ash & ink ring bands (no spheres!)."""
    stations = [
        (Vector((-0.008, 0.000, -0.012)), 0.032, 0.030),
        (Vector((-0.022, 0.032, -0.006)), 0.044, 0.040),
        (Vector((-0.044, 0.068, 0.006)), 0.052, 0.048),
        (Vector((-0.072, 0.104, 0.028)), 0.055, 0.051),
        (Vector((-0.100, 0.132, 0.058)), 0.054, 0.050),
        (Vector((-0.122, 0.150, 0.094)), 0.050, 0.047),
        (Vector((-0.136, 0.158, 0.130)), 0.044, 0.042),
        (Vector((-0.144, 0.156, 0.162)), 0.036, 0.035),
        (Vector((-0.148, 0.148, 0.186)), 0.024, 0.024),
        (Vector((-0.150, 0.140, 0.200)), 0.010, 0.010),
    ]
    ring_segs = 12
    # Band material indices per segment (9 rings -> smooth alternating stripes + dark ink tip!)
    band_mats = [0, 1, 0, 1, 0, 1, 0, 1, 1]

    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n_pts = len(stations)
    prev_up = Vector((0.0, 0.0, 1.0))

    for i, (pos, rx, rz) in enumerate(stations):
        if i == 0:
            tangent = (stations[1][0] - pos).normalized()
        elif i == n_pts - 1:
            tangent = (pos - stations[-2][0]).normalized()
        else:
            tangent = (stations[i + 1][0] - stations[i - 1][0]).normalized()
        # Parallel-transport frame so the loft NEVER twists or pinches
        side = tangent.cross(prev_up)
        if side.length < 1e-4:
            side = tangent.cross(Vector((1.0, 0.0, 0.0)))
        side.normalize()
        up = side.cross(tangent).normalized()
        prev_up = up

        ring = []
        for s in range(ring_segs):
            ang = 2.0 * math.pi * s / ring_segs
            ring.append(bm.verts.new(pos + side * (math.cos(ang) * rx) + up * (math.sin(ang) * rz)))
        rings.append(ring)

    for r_idx in range(n_pts - 1):
        r0, r1 = rings[r_idx], rings[r_idx + 1]
        m_idx = band_mats[r_idx]
        for s in range(ring_segs):
            sn = (s + 1) % ring_segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = m_idx

    c0 = bm.verts.new(stations[0][0])
    c1 = bm.verts.new(stations[-1][0])
    for s in range(ring_segs):
        sn = (s + 1) % ring_segs
        f0 = bm.faces.new((c0, rings[0][sn], rings[0][s]))
        f0.material_index = 0
        f1 = bm.faces.new((c1, rings[-1][s], rings[-1][sn]))
        f1.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("RaccoonTail")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)

    obj = bpy.data.objects.new("RaccoonTail", mesh)
    obj.data.materials.append(mat_ash)
    obj.data.materials.append(mat_ink)
    link_obj(obj)
    obj.parent = parent
    return obj


def _create_flowing_scarf(
    parent: bpy.types.Object,
    mat_route: bpy.types.Material,
) -> None:
    """Draped route-colored scarf wrap + trailing fluttering tail over shoulders."""
    _create_torus(
        "RaccoonScarfCollar",
        major_radius=0.072,
        minor_radius=0.017,
        major_seg=14,
        minor_seg=6,
        loc=(0.0, -0.008, 0.114),
        rot=(math.radians(10.0), 0.0, 0.0),
        scale=(1.04, 0.94, 0.85),
        mat=mat_route,
        parent=parent,
    )
    # Fluttering scarf tail flowing gracefully over the left shoulder & down the back
    tail_pts = [
        (Vector((-0.056, 0.008, 0.110)), 0.022, 0.007),
        (Vector((-0.074, 0.058, 0.092)), 0.026, 0.007),
        (Vector((-0.086, 0.110, 0.064)), 0.030, 0.006),
        (Vector((-0.092, 0.148, 0.032)), 0.024, 0.005),
    ]
    _create_tube_along_points("RaccoonScarfTail", tail_pts, ring_segs=6, mat=mat_route, parent=parent)


def _create_spiked_club(
    parent: bpy.types.Object,
    mat_wood: bpy.types.Material,
    mat_iron: bpy.types.Material,
) -> None:
    """Sleek tapered driftwood spiked club held in right paw."""
    club_root = _create_empty("RaccoonClubPivot", (0.014, -0.030, -0.056), parent=parent, display_size=0.03)
    club_root.rotation_euler = (math.radians(-26.0), math.radians(14.0), math.radians(-8.0))

    club_pts = [
        (Vector((0.0, 0.0, -0.050)), 0.014, 0.014),
        (Vector((0.0, 0.0, 0.045)), 0.016, 0.016),
        (Vector((0.0, 0.0, 0.145)), 0.028, 0.028),
        (Vector((0.0, 0.0, 0.220)), 0.040, 0.040),
        (Vector((0.0, 0.0, 0.262)), 0.022, 0.022),
    ]
    _create_tube_along_points("RaccoonClubShaft", club_pts, ring_segs=9, mat=mat_wood, parent=club_root)

    for b_idx, (bz, br) in enumerate(((0.150, 0.030), (0.218, 0.041))):
        _create_torus(
            f"RaccoonClubBand_{b_idx}",
            major_radius=br,
            minor_radius=0.0055,
            major_seg=10,
            minor_seg=4,
            loc=(0.0, 0.0, bz),
            mat=mat_iron,
            parent=club_root,
        )
        n_spikes = 4
        for s_idx in range(n_spikes):
            ang = (2.0 * math.pi * s_idx / n_spikes) + b_idx * 0.65
            sx = math.cos(ang) * (br + 0.012)
            sy = math.sin(ang) * (br + 0.012)
            _create_cone(
                f"RaccoonClubSpike_{b_idx}_{s_idx}",
                r1=0.0085,
                r2=0.0016,
                depth=0.030,
                verts=4,
                loc=(sx, sy, bz),
                rot=(0.0, math.pi * 0.5, ang),
                mat=mat_iron,
                parent=club_root,
            )


def _build_stoat(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    del variant
    mat_fur = get_mat("StoatFur")               # Rich smoky pewter-ash fur
    mat_ink = get_mat("EnemyCharcoal")          # Deep charcoal mask, ears, tail rings, paws
    mat_belly = get_mat("StoatBelly")           # Warm chalk-bone cheeks, snout & belly
    mat_route = get_mat("StoatHarness")         # Route-matching dusty terracotta-crimson scarf & harness!
    mat_iron = get_mat("EnemyIron")             # Belt buckle & club spikes
    mat_wood = get_mat("EnemyWood")             # Slim driftwood club
    mat_copper = get_mat("StoatStolenCopper")   # Unique minimal stolen accent (chest buckle!)
    mat_eye = get_mat("EnemyEyeCopper")         # Unique tallow-copper glowing eyes!

    # ── Trimmer, sleeker proportions (~18% smaller & less blocky!) ──
    anim_root = _create_empty("ANIM_stoat_root", (0.0, 0.0, 0.0), display_size=0.07)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.195), parent=anim_root, display_size=0.05)
    anim_head = _create_empty("ANIM_head", (0.0, -0.034, 0.128), parent=anim_body, display_size=0.045)
    anim_scarf = _create_empty("ANIM_scarf", (0.0, 0.078, -0.042), parent=anim_body, display_size=0.045)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.098, -0.012, 0.076), parent=anim_body, display_size=0.04)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.098, -0.012, 0.076), parent=anim_body, display_size=0.04)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.056, -0.004, 0.105), parent=anim_root, display_size=0.035)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.056, -0.004, 0.105), parent=anim_root, display_size=0.035)

    # ── BODY: sleek smooth pear-shaped bandit torso (14 segs for silky silhouette) ──
    torso_pts = [
        (Vector((0.0, 0.010, -0.088)), 0.074, 0.068),
        (Vector((0.0, 0.002, -0.022)), 0.096, 0.086),
        (Vector((0.0, -0.008, 0.048)), 0.086, 0.078),
        (Vector((0.0, -0.018, 0.108)), 0.058, 0.054),
    ]
    _create_tube_along_points("RaccoonTorso", torso_pts, ring_segs=14, mat=mat_fur, parent=anim_body)

    # Smooth chalk-bone belly wash
    _create_uv_sphere(
        "RaccoonBelly",
        (0.062, 0.034, 0.080),
        loc=(0.0, -0.068, 0.008),
        segments=12,
        ring_count=8,
        mat=mat_belly,
        parent=anim_body,
    )

    # Route-colored scarf wrap + trailing flap + chest X-harness
    _create_flowing_scarf(anim_body, mat_route)

    _create_torus(
        "RaccoonBelt",
        major_radius=0.092,
        minor_radius=0.011,
        major_seg=14,
        minor_seg=5,
        loc=(0.0, 0.0, -0.042),
        scale=(1.02, 0.88, 1.18),
        mat=mat_ink,
        parent=anim_body,
    )
    _create_bevel_box(
        "RaccoonBeltBuckle",
        (0.032, 0.014, 0.028),
        loc=(0.0, -0.088, -0.042),
        mat=mat_iron,
        parent=anim_body,
        bevel=0.003,
    )

    for tag, sx in (("L", -1.0), ("R", 1.0)):
        strap_pts = [
            (Vector((sx * 0.064, -0.048, 0.098)), 0.013, 0.006),
            (Vector((sx * 0.028, -0.098, 0.048)), 0.013, 0.006),
            (Vector((-sx * 0.010, -0.104, 0.004)), 0.013, 0.006),
            (Vector((-sx * 0.056, -0.082, -0.036)), 0.013, 0.006),
        ]
        _create_tube_along_points(f"RaccoonStrap_{tag}", strap_pts, ring_segs=6, mat=mat_route, parent=anim_body)

    _create_bevel_box(
        "RaccoonChestBuckle",
        (0.028, 0.014, 0.026),
        loc=(0.0, -0.104, 0.028),
        mat=mat_copper,
        parent=anim_body,
        bevel=0.003,
    )

    # ── SEAMLESS SMOOTH LOFTED S-CURVE RING TAIL (NO separate spheres!) ──
    _create_smooth_ringed_tail(anim_scarf, mat_fur, mat_ink)

    # ── HEAD: sleek smooth fox-like raccoon silhouette, flowing cheek tufts & bandit mask ──
    _create_uv_sphere(
        "RaccoonCranium",
        (0.094, 0.084, 0.076),
        loc=(0.0, 0.0, 0.042),
        segments=14,
        ring_count=10,
        mat=mat_fur,
        parent=anim_head,
    )
    # Flowing tapered cheek ruffs blended tightly into the skull (no stuck-on side balls!)
    for tag, sx in (("L", -1.0), ("R", 1.0)):
        cheek_pts = [
            (Vector((sx * 0.022, -0.048, 0.018)), 0.032, 0.028),
            (Vector((sx * 0.068, -0.028, 0.016)), 0.030, 0.025),
            (Vector((sx * 0.112, -0.008, 0.014)), 0.016, 0.014),
            (Vector((sx * 0.130, 0.006, 0.012)), 0.004, 0.004),
        ]
        _create_tube_along_points(f"RaccoonCheekRuff_{tag}", cheek_pts, ring_segs=8, mat=mat_belly, parent=anim_head)

    # Smooth sweeping bandit mask wrap across eyes
    mask_pts = [
        (Vector((-0.074, -0.042, 0.046)), 0.014, 0.016),
        (Vector((-0.038, -0.070, 0.048)), 0.026, 0.026),
        (Vector((0.0, -0.078, 0.050)), 0.020, 0.020),
        (Vector((0.038, -0.070, 0.048)), 0.026, 0.026),
        (Vector((0.074, -0.042, 0.046)), 0.014, 0.016),
    ]
    _create_tube_along_points("RaccoonBanditMask", mask_pts, ring_segs=10, mat=mat_ink, parent=anim_head)

    for tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"RaccoonEye_{tag}",
            (0.013, 0.010, 0.011),
            loc=(sx * 0.035, -0.088, 0.048),
            rot=(0.0, sx * math.radians(-14.0), sx * math.radians(-18.0)),
            segments=8,
            ring_count=6,
            mat=mat_eye,
            parent=anim_head,
        )

    # Smooth tapered pale snout & nose
    snout_pts = [
        (Vector((0.0, -0.054, 0.020)), 0.038, 0.030),
        (Vector((0.0, -0.098, 0.013)), 0.026, 0.021),
        (Vector((0.0, -0.128, 0.008)), 0.015, 0.013),
    ]
    _create_tube_along_points("RaccoonSnout", snout_pts, ring_segs=10, mat=mat_belly, parent=anim_head)
    _create_uv_sphere(
        "RaccoonNose",
        (0.014, 0.011, 0.010),
        loc=(0.0, -0.132, 0.010),
        segments=8,
        ring_count=6,
        mat=mat_ink,
        parent=anim_head,
    )

    # Neat triangular dark ears with pale inner trim
    for tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_cone(
            f"RaccoonEar_{tag}",
            r1=0.030,
            r2=0.007,
            depth=0.062,
            verts=8,
            loc=(sx * 0.064, 0.004, 0.112),
            rot=(math.radians(-10.0), sx * math.radians(22.0), sx * math.radians(-10.0)),
            mat=mat_ink,
            parent=anim_head,
        )
        _create_cone(
            f"RaccoonEarInner_{tag}",
            r1=0.018,
            r2=0.004,
            depth=0.044,
            verts=7,
            loc=(sx * 0.062, -0.008, 0.109),
            rot=(math.radians(-10.0), sx * math.radians(22.0), sx * math.radians(-10.0)),
            mat=mat_belly,
            parent=anim_head,
        )

    # ── SLIM, FLOWING ARMS & LEGS ──
    for tag, sx, arm_empty in (("L", -1.0, anim_arm_l), ("R", 1.0, anim_arm_r)):
        arm_pts = [
            (Vector((0.0, 0.0, 0.0)), 0.030, 0.028),
            (Vector((sx * 0.022, -0.018, -0.048)), 0.024, 0.023),
            (Vector((sx * 0.020, -0.040, -0.088)), 0.020, 0.020),
        ]
        _create_tube_along_points(f"RaccoonArm_{tag}", arm_pts, ring_segs=9, mat=mat_fur, parent=arm_empty)
        _create_uv_sphere(
            f"RaccoonHand_{tag}",
            (0.024, 0.024, 0.022),
            loc=(sx * 0.018, -0.042, -0.094),
            segments=9,
            ring_count=6,
            mat=mat_ink,
            parent=arm_empty,
        )
    _create_spiked_club(anim_arm_r, mat_wood, mat_iron)

    for tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        leg_pts = [
            (Vector((0.0, 0.0, 0.0)), 0.036, 0.035),
            (Vector((0.0, 0.004, -0.050)), 0.028, 0.027),
            (Vector((0.0, -0.006, -0.088)), 0.022, 0.022),
        ]
        _create_tube_along_points(f"RaccoonLeg_{tag}", leg_pts, ring_segs=9, mat=mat_fur, parent=leg_empty)
        foot = _create_uv_sphere(
            f"RaccoonFoot_{tag}",
            (0.028, 0.044, 0.020),
            loc=(0.0, -0.018, -0.088),
            rot=(0.0, 0.0, sx * math.radians(-8.0)),
            segments=9,
            ring_count=6,
            mat=mat_ink,
            parent=leg_empty,
        )
        mw = foot.matrix_local
        inv_mw = mw.inverted()
        for v in foot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.105:
                lp.z = -0.105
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
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = 49
    z = (0.0, 0.0, 0.0)
    rad = math.radians

    rest = {key: (obj.location.copy(), tuple(obj.rotation_euler)) for key, obj in nodes.items()}

    idle_data = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, z, (rad(-3.0), 0.0, 0.0)),
            (14, (0.0, 0.0, 0.007), (rad(-5.0), rad(2.0), rad(3.0))),
            (26, z, (rad(-3.0), 0.0, 0.0)),
            (38, (0.0, 0.0, 0.007), (rad(-5.0), rad(-2.0), rad(-3.0))),
            (49, z, (rad(-3.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(3.0), 0.0, 0.0)),
            (14, z, (rad(5.0), rad(2.5), rad(8.0))),
            (26, z, (rad(3.0), 0.0, 0.0)),
            (38, z, (rad(5.0), rad(-2.5), rad(-8.0))),
            (49, z, (rad(3.0), 0.0, 0.0)),
        ],
        "scarf": [
            (1, z, (0.0, 0.0, rad(-6.0))),
            (18, z, (rad(4.0), 0.0, rad(8.0))),
            (34, z, (rad(-3.0), 0.0, rad(-8.0))),
            (49, z, (0.0, 0.0, rad(-6.0))),
        ],
        "arm_L": [(1, z, z), (15, z, (rad(5.0), 0.0, 0.0)), (33, z, (rad(-4.0), 0.0, 0.0)), (49, z, z)],
        "arm_R": [(1, z, z), (16, z, (rad(-6.0), rad(3.0), 0.0)), (32, z, (rad(4.0), rad(-2.0), 0.0)), (49, z, z)],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    walk_data = {
        "root": [
            (1, z, z),
            (7, (0.0, 0.0, 0.015), (0.0, rad(-5.0), 0.0)),
            (13, (0.0, 0.0, -0.003), z),
            (19, (0.0, 0.0, 0.015), (0.0, rad(5.0), 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, (rad(-9.0), 0.0, 0.0)),
            (7, z, (rad(-12.0), rad(3.5), rad(8.5))),
            (13, z, (rad(-9.0), 0.0, 0.0)),
            (19, z, (rad(-12.0), rad(-3.5), rad(-8.5))),
            (25, z, (rad(-9.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(7.0), 0.0, 0.0)),
            (7, z, (rad(9.0), rad(-3.5), rad(-6.0))),
            (13, z, (rad(7.0), 0.0, 0.0)),
            (19, z, (rad(9.0), rad(3.5), rad(6.0))),
            (25, z, (rad(7.0), 0.0, 0.0)),
        ],
        "scarf": [
            (1, z, (rad(4.0), 0.0, rad(-12.0))),
            (7, z, (rad(8.0), 0.0, rad(14.0))),
            (13, z, (rad(4.0), 0.0, rad(-12.0))),
            (19, z, (rad(8.0), 0.0, rad(14.0))),
            (25, z, (rad(4.0), 0.0, rad(-12.0))),
        ],
        "leg_L": [(1, z, z), (7, (0.0, -0.010, 0.016), (rad(32.0), 0.0, 0.0)), (13, z, z), (19, z, (rad(-26.0), 0.0, 0.0)), (25, z, z)],
        "leg_R": [(1, z, z), (7, z, (rad(-26.0), 0.0, 0.0)), (13, z, z), (19, (0.0, -0.010, 0.016), (rad(32.0), 0.0, 0.0)), (25, z, z)],
        "arm_L": [(1, z, z), (7, z, (rad(-24.0), 0.0, 0.0)), (13, z, z), (19, z, (rad(24.0), 0.0, 0.0)), (25, z, z)],
        "arm_R": [(1, z, z), (7, z, (rad(16.0), 0.0, 0.0)), (13, z, z), (19, z, (rad(-16.0), 0.0, 0.0)), (25, z, z)],
    }

    attack_data = {
        "root": [
            (1, z, z),
            (8, (0.0, 0.022, 0.010), (rad(8.0), 0.0, 0.0)),
            (13, (0.0, -0.048, -0.016), (rad(-12.0), 0.0, 0.0)),
            (18, (0.0, -0.022, -0.008), (rad(-5.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (8, z, (rad(14.0), rad(-3.0), rad(-12.0))),
            (13, z, (rad(-22.0), rad(4.0), rad(16.0))),
            (18, z, (rad(-9.0), rad(2.0), rad(6.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (8, z, (rad(-10.0), 0.0, rad(10.0))),
            (13, z, (rad(16.0), 0.0, rad(-12.0))),
            (25, z, z),
        ],
        "scarf": [
            (1, z, z),
            (8, z, (rad(-10.0), 0.0, rad(-12.0))),
            (13, z, (rad(18.0), 0.0, rad(16.0))),
            (25, z, z),
        ],
        "arm_L": [
            (1, z, z),
            (8, z, (rad(34.0), rad(-8.0), rad(-10.0))),
            (13, z, (rad(-28.0), rad(-12.0), rad(-14.0))),
            (25, z, z),
        ],
        "arm_R": [
            (1, z, z),
            (8, (0.0, 0.020, 0.032), (rad(94.0), rad(-8.0), rad(-8.0))),
            (13, (-0.014, -0.030, -0.018), (rad(-86.0), rad(12.0), rad(16.0))),
            (18, (-0.008, -0.014, -0.008), (rad(-42.0), rad(6.0), rad(8.0))),
            (25, z, z),
        ],
        "leg_L": [(1, z, z), (8, z, (rad(12.0), 0.0, 0.0)), (13, z, (rad(22.0), 0.0, 0.0)), (25, z, z)],
        "leg_R": [(1, z, z), (8, z, (rad(-14.0), 0.0, 0.0)), (13, z, (rad(-22.0), 0.0, 0.0)), (25, z, z)],
    }

    for clip_name, end_frame, table in (("idle", 49, idle_data), ("walk", 25, walk_data), ("attack", 25, attack_data)):
        for key, obj in nodes.items():
            rest_loc, rest_rot = rest[key]
            _key_clip_for_object(obj, clip_name, end_frame, rest_loc, rest_rot, table[key])


def _join_anim_children_by_material(nodes: dict[str, bpy.types.Object]) -> None:
    """Join single-material children per ANIM_* node (skip multi-material RaccoonTail!)."""
    bpy.context.view_layer.update()
    for key, parent in nodes.items():
        groups: dict[str, list[bpy.types.Object]] = defaultdict(list)
        for child in list(parent.children):
            if child.type != "MESH" or len(child.data.materials) > 1:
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
    root, nodes = _build_stoat(variant=args.variant)
    _join_anim_children_by_material(nodes)
    _author_animations(nodes)

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    ruffle_organic_meshes(bpy.context.scene, amp_ratio=0.016, max_amp=0.0045)

    export_asset(asset_id=ASSET_ID, asset_class=ASSET_CLASS, root=root, variant=args.variant)
    render_asset_preview(asset_id=ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
