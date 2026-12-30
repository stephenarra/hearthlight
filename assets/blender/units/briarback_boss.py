"""
Unfaded Wood articulated rigged 3D boss unit: Briarback Hollow Stag (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/briarback_boss.py -- [--variant 0] [--skip-preview]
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
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    ruffle_organic_meshes,
    smooth_shade,
)

ASSET_ID = "briarback_boss"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Briarback Hollow Stag boss GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Visual variant index.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_empty(
    name: str,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    parent: bpy.types.Object | None = None,
    display_size: float = 0.05,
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
    segments: int = 8,
    ring_count: int = 5,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=ring_count, radius=1.0)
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


def _create_tube_along_points(
    name: str,
    points: Sequence[tuple[Vector, float, float]],
    ring_segs: int = 6,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    cap_start: bool = True,
    cap_end: bool = True,
    tip_point: Vector | None = None,
    smooth: bool = True,
    twist_per_step: float = 0.0,
) -> bpy.types.Object:
    """Create a lofted tube along a sequence of (pos, rx, rz) stations."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(points)
    prev_normal: Vector | None = None

    for idx, (pos, rx, rz) in enumerate(points):
        if idx == 0:
            tangent = (points[1][0] - pos).normalized()
        elif idx == n - 1:
            tangent = (pos - points[-2][0]).normalized()
        else:
            tangent = (points[idx + 1][0] - points[idx - 1][0]).normalized()

        if prev_normal is None:
            ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.9 else Vector((1.0, 0.0, 0.0))
            normal = (ref - tangent * ref.dot(tangent)).normalized()
        else:
            normal = prev_normal - tangent * prev_normal.dot(tangent)
            if normal.length < 1e-5:
                ref = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.9 else Vector((0.0, 1.0, 0.0))
                normal = (ref - tangent * ref.dot(tangent)).normalized()
            else:
                normal.normalize()
        prev_normal = normal
        side = tangent.cross(normal).normalized()

        twist = twist_per_step * idx
        ring: list[bmesh.types.BMVert] = []
        for s in range(ring_segs):
            ang = (2.0 * math.pi * s) / ring_segs + twist
            offset = side * (math.cos(ang) * rx) + normal * (math.sin(ang) * rz)
            ring.append(bm.verts.new(pos + offset))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(ring_segs):
            ns = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    if cap_start:
        bm.faces.new(list(reversed(rings[0])))

    if tip_point is not None:
        tip = bm.verts.new(tip_point)
        last = rings[-1]
        for s in range(ring_segs):
            ns = (s + 1) % ring_segs
            bm.faces.new((last[s], last[ns], tip))
    elif cap_end:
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


def _create_diamond_gem(
    name: str,
    width: float,
    depth: float,
    height: float,
    loc: Sequence[float],
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    """Create a crisp faceted octahedral diamond gem for glowing runes & eyes."""
    bm = bmesh.new()
    top = bm.verts.new((0.0, 0.0, height))
    bot = bm.verts.new((0.0, 0.0, -height))
    ring = [
        bm.verts.new((width, 0.0, 0.0)),
        bm.verts.new((0.0, -depth, 0.0)),
        bm.verts.new((-width, 0.0, 0.0)),
        bm.verts.new((0.0, depth, 0.0)),
    ]
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((ring[i], ring[ni], top))
        bm.faces.new((ring[ni], ring[i], bot))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_thorn(
    name: str,
    base: Vector,
    tip: Vector,
    radius: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Create a sharp 4-sided briar thorn cone from base to tip."""
    direction = tip - base
    length = direction.length
    if length < 1e-5:
        direction = Vector((0.0, 0.0, 1.0))
        length = 0.01
    tangent = direction.normalized()
    ref = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.85 else Vector((0.0, 1.0, 0.0))
    u = tangent.cross(ref).normalized()
    v = tangent.cross(u).normalized()

    bm = bmesh.new()
    segs = 4
    base_ring = []
    for s in range(segs):
        ang = (2.0 * math.pi * s) / segs
        base_ring.append(bm.verts.new(base + (u * math.cos(ang) + v * math.sin(ang)) * radius))
    v_tip = bm.verts.new(tip)
    for s in range(segs):
        ns = (s + 1) % segs
        bm.faces.new((base_ring[s], base_ring[ns], v_tip))
    bm.faces.new(list(reversed(base_ring)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_mane_tuft(
    name: str,
    base: Vector,
    tip: Vector,
    width: float,
    thick: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Create a sweeping faceted moss/mane tuft leaf from base to tip."""
    mid1 = base.lerp(tip, 0.35) + Vector((0.0, 0.0, 0.012))
    mid2 = base.lerp(tip, 0.72) + Vector((0.0, 0.008, 0.004))
    return _create_tube_along_points(
        name,
        [
            (base, width * 0.75, thick * 0.70),
            (mid1, width, thick),
            (mid2, width * 0.62, thick * 0.58),
        ],
        ring_segs=4,
        mat=mat,
        parent=parent,
        tip_point=tip,
        smooth=False,
    )


def _create_stag_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Build a deep-chested, slender-waisted ancient stag torso along Y (-Y front, +Y back)."""
    # (y, rx, rz, z_center)
    stations = [
        (-0.184, 0.048, 0.056, 0.032),  # sternum tip
        (-0.150, 0.088, 0.098, 0.028),  # deep vaulted chest front
        (-0.098, 0.104, 0.114, 0.024),  # withers / powerful shoulders
        (-0.028, 0.096, 0.102, 0.022),  # ribcage core
        (0.046, 0.078, 0.082, 0.030),   # sleek tucked flank/waist
        (0.112, 0.092, 0.096, 0.028),   # rounded muscular haunches
        (0.162, 0.080, 0.080, 0.024),   # smoother croup curve
        (0.194, 0.056, 0.058, 0.016),   # rounded rump slope
        (0.210, 0.026, 0.028, 0.006),   # soft rump cap
    ]
    pts = [(Vector((0.0, y, zc)), rx, rz) for (y, rx, rz, zc) in stations]
    return _create_tube_along_points(
        "StagTorso",
        pts,
        ring_segs=10,
        mat=mat,
        parent=parent,
        smooth=True,
    )


def _create_stag_leg(
    tag: str,
    is_front: bool,
    pivot_world_z: float,
    mat_body: bpy.types.Material,
    mat_briar: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Build a sleek articulated stag leg whose hoof sits strictly flat on local z = -pivot_world_z."""
    sole_z = -pivot_world_z

    if is_front:
        stations = [
            (Vector((0.0, 0.000, 0.025)), 0.042, 0.052),     # shoulder ball tucked in torso
            (Vector((0.0, 0.006, -0.075)), 0.034, 0.042),    # muscular forearm
            (Vector((0.0, 0.012, -0.175)), 0.024, 0.028),    # knee taper
            (Vector((0.0, 0.006, -0.220)), 0.026, 0.030),    # carpus joint knob
            (Vector((0.0, 0.008, -0.315)), 0.017, 0.019),    # slender cannon bone
            (Vector((0.0, 0.004, -0.388)), 0.019, 0.021),    # fetlock knob
            (Vector((0.0, -0.010, -0.418)), 0.022, 0.024),   # pastern slope forward
            (Vector((0.0, -0.018, sole_z)), 0.027, 0.026),   # flat cloven hoof sole
        ]
        # Subtle briar ankle wrap on front legs for boss detail
        vine_z = -0.300
    else:
        stations = [
            (Vector((0.0, -0.008, 0.046)), 0.052, 0.068),    # thick haunch thigh blended into torso
            (Vector((0.0, 0.012, -0.078)), 0.040, 0.050),    # mid thigh
            (Vector((0.0, 0.036, -0.188)), 0.025, 0.031),    # hock approach
            (Vector((0.0, 0.046, -0.225)), 0.027, 0.032),    # sharp backward hock point
            (Vector((0.0, 0.028, -0.320)), 0.017, 0.019),    # slender metatarsal
            (Vector((0.0, 0.016, -0.394)), 0.019, 0.021),    # fetlock
            (Vector((0.0, 0.002, -0.426)), 0.022, 0.024),    # pastern forward
            (Vector((0.0, -0.008, sole_z)), 0.027, 0.026),   # flat cloven hoof sole
        ]
        vine_z = -0.310

    leg = _create_tube_along_points(
        f"StagLeg_{tag}",
        stations,
        ring_segs=8,
        mat=mat_body,
        parent=parent,
        smooth=True,
    )

    # Strictly clamp bottom vertices onto exact ground plane z = sole_z
    for v in leg.data.vertices:
        if v.co.z < sole_z:
            v.co.z = sole_z
    leg.data.update()

    # Tiny sculpted dewclaw / hoof heel bevel at fetlock rear for crisp silhouette
    heel_y = 0.018 if is_front else 0.028
    _create_uv_sphere(
        f"StagDewclaw_{tag}",
        (0.014, 0.015, 0.013),
        loc=(0.0, heel_y, sole_z + 0.056),
        segments=6,
        ring_count=4,
        mat=mat_briar,
        parent=parent,
    )

    # Coiled briar band near shin/cannon
    cy = 0.008 if is_front else 0.028
    band_pts = []
    for i in range(7):
        ang = (2.0 * math.pi * i) / 6.0
        px = math.cos(ang) * 0.023
        py = cy + math.sin(ang) * 0.025
        pz = vine_z + (i - 3) * 0.006
        band_pts.append((Vector((px, py, pz)), 0.0055, 0.0055))
    _create_tube_along_points(
        f"StagLegBriar_{tag}",
        band_pts,
        ring_segs=4,
        mat=mat_briar,
        parent=parent,
        smooth=False,
    )


def _create_stag_skull_and_antlers(
    anim_head: bpy.types.Object,
    mat_charcoal: bpy.types.Material,
    mat_violet: bpy.types.Material,
    mat_briar: bpy.types.Material,
    mat_bone: bpy.types.Material,
    mat_amber: bpy.types.Material,
) -> None:
    """Build the haunting bleached stag skull mask, amber eye sockets, and towering branching antlers."""
    # Dark spectral inner head / lower jaw backing behind the bleached mask
    _create_uv_sphere(
        "StagHeadShadowCore",
        (0.050, 0.068, 0.056),
        loc=(0.0, 0.006, 0.018),
        segments=8,
        ring_count=5,
        mat=mat_charcoal,
        parent=anim_head,
    )

    # Pale bleached stag skull cranium & sloping nasal bridge facing -Y
    skull_pts = [
        (Vector((0.0, 0.052, 0.044)), 0.048, 0.038),   # occiput back
        (Vector((0.0, 0.014, 0.054)), 0.058, 0.046),   # cranial dome
        (Vector((0.0, -0.024, 0.040)), 0.054, 0.036),  # brow ridge plate
        (Vector((0.0, -0.058, 0.016)), 0.036, 0.026),  # upper snout bridge
        (Vector((0.0, -0.088, -0.004)), 0.024, 0.018), # narrow muzzle
        (Vector((0.0, -0.104, -0.014)), 0.014, 0.012), # sharp skull snout tip
    ]
    _create_tube_along_points(
        "StagSkullMask",
        skull_pts,
        ring_segs=8,
        mat=mat_bone,
        parent=anim_head,
        smooth=True,
    )

    # Dark lower jaw peeking subtly underneath snout for crisp skull-mask silhouette
    jaw_pts = [
        (Vector((0.0, -0.004, -0.008)), 0.032, 0.018),
        (Vector((0.0, -0.046, -0.022)), 0.022, 0.014),
        (Vector((0.0, -0.082, -0.030)), 0.012, 0.010),
    ]
    _create_tube_along_points(
        "StagJaw",
        jaw_pts,
        ring_segs=6,
        mat=mat_charcoal,
        parent=anim_head,
        smooth=True,
    )

    # Muted crimson forehead spirit rune diamond between the antlers (matches enemies.jpg!)
    _create_diamond_gem(
        "StagForeheadRune",
        width=0.015,
        depth=0.009,
        height=0.026,
        loc=(0.0, -0.039, 0.070),
        rot=(math.radians(32.0), 0.0, 0.0),
        mat=get_mat("BriarMarkRed"),
        parent=anim_head,
    )

    # Symmetrical cheekbone ridges, fierce glowing amber eyes, swept ears, and towering antlers
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        # Sculpted bone cheekbone zygomatic arch framing the eye socket
        cheek_pts = [
            (Vector((sx * 0.048, 0.010, 0.024)), 0.012, 0.010),
            (Vector((sx * 0.056, -0.018, 0.016)), 0.013, 0.011),
            (Vector((sx * 0.040, -0.048, 0.010)), 0.010, 0.009),
        ]
        _create_tube_along_points(
            f"StagCheekRidge_{side_tag}",
            cheek_pts,
            ring_segs=5,
            mat=mat_bone,
            parent=anim_head,
            smooth=False,
        )

        # Heavy dark orbital recess pocket behind the glowing eye
        _create_uv_sphere(
            f"StagEyeSocket_{side_tag}",
            (0.016, 0.016, 0.015),
            loc=(sx * 0.042, -0.028, 0.030),
            rot=(0.0, 0.0, math.radians(-sx * 24.0)),
            segments=6,
            ring_count=4,
            mat=mat_charcoal,
            parent=anim_head,
        )

        # Fierce glowing amber spirit eye gem peeking out fiercely forward-side
        _create_diamond_gem(
            f"StagEye_{side_tag}",
            width=0.013,
            depth=0.017,
            height=0.011,
            loc=(sx * 0.047, -0.039, 0.030),
            rot=(math.radians(8.0), math.radians(sx * 16.0), math.radians(-sx * 28.0)),
            mat=mat_amber,
            parent=anim_head,
        )

        # Sleek swept-back stag ears tucked below the antler pedicles
        _create_mane_tuft(
            f"StagEar_{side_tag}",
            base=Vector((sx * 0.050, 0.032, 0.044)),
            tip=Vector((sx * 0.112, 0.072, 0.078)),
            width=0.020,
            thick=0.011,
            mat=mat_charcoal,
            parent=anim_head,
        )
        _create_mane_tuft(
            f"StagEarInner_{side_tag}",
            base=Vector((sx * 0.052, 0.024, 0.042)),
            tip=Vector((sx * 0.098, 0.056, 0.068)),
            width=0.010,
            thick=0.006,
            mat=mat_violet,
            parent=anim_head,
        )

        # ── TOWERING CATHEDRAL BONE ANTLERS (tight laterally <= 0.245 X, tall up to +0.49 Z!) ──
        # Pedicle collar ring at skull crown
        _create_uv_sphere(
            f"StagAntlerPedicle_{side_tag}",
            (0.022, 0.022, 0.016),
            loc=(sx * 0.032, 0.018, 0.074),
            segments=6,
            ring_count=4,
            mat=mat_bone,
            parent=anim_head,
        )

        # Main sweeping beam: rises tall & majestic, curving gently out, back, then forward at tip
        beam_pts = [
            (Vector((sx * 0.032, 0.018, 0.072)), 0.019, 0.019),
            (Vector((sx * 0.078, 0.030, 0.132)), 0.017, 0.017),
            (Vector((sx * 0.132, 0.052, 0.205)), 0.015, 0.015),
            (Vector((sx * 0.178, 0.066, 0.285)), 0.013, 0.013),
            (Vector((sx * 0.208, 0.058, 0.365)), 0.011, 0.011),
            (Vector((sx * 0.214, 0.034, 0.435)), 0.0085, 0.0085),
        ]
        _create_tube_along_points(
            f"StagAntlerBeam_{side_tag}",
            beam_pts,
            ring_segs=6,
            mat=mat_bone,
            parent=anim_head,
            tip_point=Vector((sx * 0.194, 0.002, 0.492)),
            smooth=True,
        )

        # 1. Forward brow tine guarding the bleached skull
        brow_pts = [
            (Vector((sx * 0.066, 0.026, 0.118)), 0.012, 0.012),
            (Vector((sx * 0.092, -0.024, 0.156)), 0.0095, 0.0095),
            (Vector((sx * 0.096, -0.068, 0.196)), 0.0065, 0.0065),
        ]
        _create_tube_along_points(
            f"StagAntlerBrowTine_{side_tag}",
            brow_pts,
            ring_segs=5,
            mat=mat_bone,
            parent=anim_head,
            tip_point=Vector((sx * 0.088, -0.092, 0.236)),
            smooth=True,
        )

        # 2. Mid (trez) forward-up tine
        mid_pts = [
            (Vector((sx * 0.146, 0.056, 0.228)), 0.0115, 0.0115),
            (Vector((sx * 0.184, 0.024, 0.278)), 0.0085, 0.0085),
        ]
        _create_tube_along_points(
            f"StagAntlerMidTine_{side_tag}",
            mid_pts,
            ring_segs=5,
            mat=mat_bone,
            parent=anim_head,
            tip_point=Vector((sx * 0.204, -0.016, 0.340)),
            smooth=True,
        )

        # 3. Outer sweeping back crown tine (kept cleanly within ±0.245 X!)
        back_pts = [
            (Vector((sx * 0.186, 0.064, 0.305)), 0.0105, 0.0105),
            (Vector((sx * 0.226, 0.096, 0.365)), 0.0075, 0.0075),
        ]
        _create_tube_along_points(
            f"StagAntlerBackTine_{side_tag}",
            back_pts,
            ring_segs=5,
            mat=mat_bone,
            parent=anim_head,
            tip_point=Vector((sx * 0.240, 0.118, 0.428)),
            smooth=True,
        )

        # 4. Inner gothic halo crown tine arching delicately inward toward the center axis
        inner_pts = [
            (Vector((sx * 0.204, 0.058, 0.362)), 0.0095, 0.0095),
            (Vector((sx * 0.160, 0.044, 0.422)), 0.0070, 0.0070),
        ]
        _create_tube_along_points(
            f"StagAntlerInnerTine_{side_tag}",
            inner_pts,
            ring_segs=5,
            mat=mat_bone,
            parent=anim_head,
            tip_point=Vector((sx * 0.114, 0.028, 0.474)),
            smooth=True,
        )

        # Green thorny briar vine spiraling clearly up the pale antler beam (matches enemies.jpg!)
        vine_pts = [
            (Vector((sx * 0.042, 0.004, 0.088)), 0.0110, 0.0110),
            (Vector((sx * 0.084, 0.048, 0.136)), 0.0100, 0.0100),
            (Vector((sx * 0.114, 0.028, 0.190)), 0.0095, 0.0095),
            (Vector((sx * 0.158, 0.078, 0.244)), 0.0085, 0.0085),
            (Vector((sx * 0.172, 0.042, 0.308)), 0.0078, 0.0078),
            (Vector((sx * 0.214, 0.070, 0.358)), 0.0068, 0.0068),
        ]
        _create_tube_along_points(
            f"StagAntlerBriar_{side_tag}",
            vine_pts,
            ring_segs=5,
            mat=mat_briar,
            parent=anim_head,
            smooth=False,
        )


def _build_briarback_boss(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    mat_charcoal = get_mat("BriarFur")
    mat_briar = get_mat("BriarVine")
    mat_violet = get_mat("BriarVine")
    mat_bone = get_mat("EnemyBone")
    mat_amber = get_mat("EnemyEyeRed")
    del variant

    # ── Exact required rig hierarchy ──
    # Body sits at world z = 0.450.
    # Front legs pivot at world z = 0.440 (local z = -0.010 inside ANIM_body).
    # Back legs pivot at world z = 0.450 (local z =  0.000 inside ANIM_body).
    anim_root = _create_empty("ANIM_briarback_boss_root", (0.0, 0.0, 0.0), display_size=0.09)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.450), parent=anim_root, display_size=0.07)
    anim_neck = _create_empty("ANIM_neck", (0.0, -0.115, 0.095), parent=anim_body, display_size=0.06)
    anim_head = _create_empty("ANIM_head", (0.0, -0.048, 0.255), parent=anim_neck, display_size=0.05)

    anim_leg_fl = _create_empty("ANIM_leg_FL", (-0.078, -0.110, -0.010), parent=anim_body, display_size=0.04)
    anim_leg_fr = _create_empty("ANIM_leg_FR", (0.078, -0.110, -0.010), parent=anim_body, display_size=0.04)
    anim_leg_bl = _create_empty("ANIM_leg_BL", (-0.078, 0.122, 0.000), parent=anim_body, display_size=0.04)
    anim_leg_br = _create_empty("ANIM_leg_BR", (0.078, 0.122, 0.000), parent=anim_body, display_size=0.04)

    # ── BODY (ANIM_body) ──
    _create_stag_torso(mat_charcoal, anim_body)

    # Carved pale bone diamond embedded on the sternum chest (keeps forehead sigil as the sole crimson mark)
    _create_diamond_gem(
        "StagChestRune",
        width=0.026,
        depth=0.015,
        height=0.044,
        loc=(0.0, -0.188, 0.032),
        rot=(math.radians(16.0), 0.0, 0.0),
        mat=mat_bone,
        parent=anim_body,
    )

    # Twisted briar-vine collar framing the chest rune crystal
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        chest_vine = [
            (Vector((0.0, -0.178, -0.024)), 0.010, 0.010),
            (Vector((sx * 0.046, -0.170, 0.018)), 0.012, 0.010),
            (Vector((sx * 0.072, -0.132, 0.072)), 0.013, 0.011),
            (Vector((sx * 0.062, -0.092, 0.126)), 0.011, 0.010),
        ]
        _create_tube_along_points(
            f"StagChestBriar_{side_tag}",
            chest_vine,
            ring_segs=5,
            mat=mat_briar,
            parent=anim_body,
            smooth=False,
        )

    # 3 gnarled briar-vine rib/saddle arches wrapping over back & ribcage
    rib_specs = [
        ("Front", -0.072, 0.124, 0.162, 0.014),
        ("Mid", 0.008, 0.114, 0.150, 0.012),
        ("Back", 0.092, 0.106, 0.138, 0.011),
    ]
    for r_name, ry, half_w, top_z, rad in rib_specs:
        arch_pts = []
        for i in range(9):
            t = (i / 8.0) * math.pi  # 0 (right flank) .. pi (left flank)
            x = math.cos(t) * half_w
            z = -0.025 + math.sin(t) * (top_z + 0.025)
            y = ry + math.sin(t * 2.0) * 0.014
            arch_pts.append((Vector((x, y, z)), rad, rad * 0.88))
        _create_tube_along_points(
            f"StagBriarRib_{r_name}",
            arch_pts,
            ring_segs=5,
            mat=mat_briar,
            parent=anim_body,
            smooth=False,
        )
        # Crown thorns erupting along each briar saddle arch
        _create_thorn(
            f"StagThorn_{r_name}_C",
            base=Vector((0.0, ry, top_z - 0.006)),
            tip=Vector((0.0, ry + 0.036, top_z + 0.068)),
            radius=0.012,
            mat=mat_briar,
            parent=anim_body,
        )
        for sx in (-1.0, 1.0):
            tag = "L" if sx < 0 else "R"
            bx = sx * half_w * 0.72
            bz = -0.025 + 0.70 * (top_z + 0.025)
            _create_thorn(
                f"StagThorn_{r_name}_{tag}",
                base=Vector((bx, ry, bz)),
                tip=Vector((bx + sx * 0.042, ry + 0.028, bz + 0.048)),
                radius=0.010,
                mat=mat_briar,
                parent=anim_body,
            )

    # Sweeping thorny shoulder-crest arcs hugging the shoulders gracefully
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        crest_pts = [
            (Vector((sx * 0.072, -0.132, 0.056)), 0.012, 0.010),
            (Vector((sx * 0.112, -0.088, 0.104)), 0.013, 0.011),
            (Vector((sx * 0.122, -0.030, 0.150)), 0.010, 0.009),
            (Vector((sx * 0.108, 0.018, 0.186)), 0.008, 0.007),
        ]
        _create_tube_along_points(
            f"StagShoulderCrest_{side_tag}",
            crest_pts,
            ring_segs=5,
            mat=mat_briar,
            parent=anim_body,
            tip_point=Vector((sx * 0.094, 0.062, 0.228)),
            smooth=True,
        )

    # Mossy shadowed violet mane tufts along the withers/upper back
    back_tufts = [
        (Vector((0.0, -0.090, 0.126)), Vector((0.0, 0.005, 0.195)), 0.036, 0.018),
        (Vector((-0.042, -0.068, 0.118)), Vector((-0.058, 0.012, 0.168)), 0.026, 0.014),
        (Vector((0.042, -0.068, 0.118)), Vector((0.058, 0.012, 0.168)), 0.026, 0.014),
        (Vector((0.0, -0.010, 0.122)), Vector((0.0, 0.078, 0.174)), 0.030, 0.015),
    ]
    for idx, (b, t, w, th) in enumerate(back_tufts):
        _create_mane_tuft(f"StagWithersTuft_{idx}", b, t, w, th, mat_violet, anim_body)

    # Ragged shadowy elk tail tuft at the rump (world y stays <= +0.252)
    tail_tufts = [
        (Vector((0.0, 0.196, 0.022)), Vector((0.0, 0.252, -0.072)), 0.028, 0.018),
        (Vector((-0.018, 0.194, 0.014)), Vector((-0.034, 0.240, -0.054)), 0.018, 0.012),
        (Vector((0.018, 0.194, 0.014)), Vector((0.034, 0.240, -0.054)), 0.018, 0.012),
    ]
    for idx, (b, t, w, th) in enumerate(tail_tufts):
        _create_mane_tuft(f"StagTail_{idx}", b, t, w, th, mat_violet, anim_body)

    # ── NECK (ANIM_neck) ──
    neck_pts = [
        (Vector((0.0, 0.018, -0.035)), 0.078, 0.088),  # thick base sunk into shoulders
        (Vector((0.0, -0.008, 0.052)), 0.064, 0.072),
        (Vector((0.0, -0.030, 0.145)), 0.052, 0.058),
        (Vector((0.0, -0.044, 0.222)), 0.044, 0.048),
        (Vector((0.0, -0.048, 0.275)), 0.040, 0.042),  # upper poll
    ]
    _create_tube_along_points(
        "StagNeck",
        neck_pts,
        ring_segs=8,
        mat=mat_charcoal,
        parent=anim_neck,
        smooth=True,
    )

    # Layered violet spectral mane along the crest of the arched neck
    neck_mane = [
        (Vector((0.0, 0.052, 0.018)), Vector((0.0, 0.118, 0.068)), 0.034, 0.016),
        (Vector((0.0, 0.032, 0.095)), Vector((0.0, 0.098, 0.142)), 0.030, 0.015),
        (Vector((0.0, 0.008, 0.172)), Vector((0.0, 0.068, 0.214)), 0.024, 0.013),
        (Vector((0.0, -0.012, 0.236)), Vector((0.0, 0.036, 0.272)), 0.018, 0.011),
        # Lower throat ruff draping dramatically above the chest rune
        (Vector((0.0, -0.066, 0.064)), Vector((0.0, -0.092, -0.034)), 0.036, 0.016),
    ]
    for idx, (b, t, w, th) in enumerate(neck_mane):
        _create_mane_tuft(f"StagNeckMane_{idx}", b, t, w, th, mat_violet, anim_neck)

    # Spiral briar vine wrapping around the neck
    neck_vine = [
        (Vector((-0.058, 0.012, 0.046)), 0.008, 0.008),
        (Vector((0.000, -0.068, 0.088)), 0.008, 0.008),
        (Vector((0.058, -0.014, 0.132)), 0.0075, 0.0075),
        (Vector((0.000, 0.024, 0.176)), 0.007, 0.007),
    ]
    _create_tube_along_points(
        "StagNeckBriar",
        neck_vine,
        ring_segs=4,
        mat=mat_briar,
        parent=anim_neck,
        smooth=False,
    )

    # ── HEAD (ANIM_head): skull mask, glowing amber eyes, towering branching antlers ──
    _create_stag_skull_and_antlers(
        anim_head=anim_head,
        mat_charcoal=mat_charcoal,
        mat_violet=mat_violet,
        mat_briar=mat_briar,
        mat_bone=mat_bone,
        mat_amber=mat_amber,
    )

    # ── FOUR ARTICULATED STAG LEGS (hooves flat on world z = 0.0) ──
    _create_stag_leg("FL", is_front=True, pivot_world_z=0.440, mat_body=mat_charcoal, mat_briar=mat_briar, parent=anim_leg_fl)
    _create_stag_leg("FR", is_front=True, pivot_world_z=0.440, mat_body=mat_charcoal, mat_briar=mat_briar, parent=anim_leg_fr)
    _create_stag_leg("BL", is_front=False, pivot_world_z=0.450, mat_body=mat_charcoal, mat_briar=mat_briar, parent=anim_leg_bl)
    _create_stag_leg("BR", is_front=False, pivot_world_z=0.450, mat_body=mat_charcoal, mat_briar=mat_briar, parent=anim_leg_br)

    nodes = {
        "root": anim_root,
        "body": anim_body,
        "neck": anim_neck,
        "head": anim_head,
        "leg_FL": anim_leg_fl,
        "leg_FR": anim_leg_fr,
        "leg_BL": anim_leg_bl,
        "leg_BR": anim_leg_br,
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
    """Author 3 real NLA clips: idle (48f loop), walk (24f loop), attack (24f gore strike)."""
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

    # ── 1. IDLE (frames 1..49, seamless menacing forest-spirit breath & head sway) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, z, z),
            (13, (0.0, 0.0, 0.008), (rad(1.2), 0.0, 0.0)),
            (25, (0.0, 0.0, 0.002), (rad(-0.6), 0.0, 0.0)),
            (37, (0.0, 0.0, 0.008), (rad(1.2), 0.0, 0.0)),
            (49, z, z),
        ],
        "neck": [
            (1, z, z),
            (14, z, (rad(3.5), 0.0, rad(5.5))),
            (25, z, (rad(-2.0), 0.0, 0.0)),
            (38, z, (rad(3.5), 0.0, rad(-5.5))),
            (49, z, z),
        ],
        "head": [
            (1, z, z),
            (12, z, (rad(-2.5), rad(4.0), rad(4.5))),
            (25, z, (rad(2.0), 0.0, 0.0)),
            (37, z, (rad(-2.5), rad(-4.0), rad(-4.5))),
            (49, z, z),
        ],
        "leg_FL": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_FR": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_BL": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_BR": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (frames 1..25, seamless heavy diagonal quadruped gait FL+BR vs FR+BL) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (13, z, z), (25, z, z)],
        "body": [
            (1, (0.0, 0.0, 0.004), (rad(1.5), rad(0.0), rad(1.5))),
            (7, (0.0, 0.0, 0.020), (rad(-2.5), rad(2.0), rad(0.0))),
            (13, (0.0, 0.0, 0.004), (rad(1.5), rad(0.0), rad(-1.5))),
            (19, (0.0, 0.0, 0.020), (rad(-2.5), rad(-2.0), rad(0.0))),
            (25, (0.0, 0.0, 0.004), (rad(1.5), rad(0.0), rad(1.5))),
        ],
        "neck": [
            (1, z, (rad(-3.0), 0.0, rad(-2.0))),
            (7, z, (rad(5.0), 0.0, 0.0)),
            (13, z, (rad(-3.0), 0.0, rad(2.0))),
            (19, z, (rad(5.0), 0.0, 0.0)),
            (25, z, (rad(-3.0), 0.0, rad(-2.0))),
        ],
        "head": [
            (1, z, (rad(2.5), 0.0, rad(2.0))),
            (7, z, (rad(-4.5), 0.0, 0.0)),
            (13, z, (rad(2.5), 0.0, rad(-2.0))),
            (19, z, (rad(-4.5), 0.0, 0.0)),
            (25, z, (rad(2.5), 0.0, rad(2.0))),
        ],
        # Diagonal pair A: FL + BR
        "leg_FL": [
            (1, z, (rad(26.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.012), (rad(0.0), 0.0, 0.0)),
            (13, z, (rad(-24.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.018), (rad(4.0), 0.0, 0.0)),
            (25, z, (rad(26.0), 0.0, 0.0)),
        ],
        "leg_BR": [
            (1, z, (rad(22.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.010), (rad(0.0), 0.0, 0.0)),
            (13, z, (rad(-22.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.016), (rad(4.0), 0.0, 0.0)),
            (25, z, (rad(22.0), 0.0, 0.0)),
        ],
        # Diagonal pair B: FR + BL (180 degrees out of phase)
        "leg_FR": [
            (1, z, (rad(-24.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.018), (rad(4.0), 0.0, 0.0)),
            (13, z, (rad(26.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.012), (rad(0.0), 0.0, 0.0)),
            (25, z, (rad(-24.0), 0.0, 0.0)),
        ],
        "leg_BL": [
            (1, z, (rad(-22.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.016), (rad(4.0), 0.0, 0.0)),
            (13, z, (rad(22.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.010), (rad(0.0), 0.0, 0.0)),
            (25, z, (rad(-22.0), 0.0, 0.0)),
        ],
    }

    # ── 3. ATTACK (frames 1..25, rear back f1..8 → charging antler gore strike f9..13 → recover) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (8, (0.0, 0.032, 0.008), z),
            (12, (0.0, -0.056, 0.000), z),
            (16, (0.0, -0.038, 0.000), z),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (8, (0.0, 0.0, 0.032), (rad(12.0), 0.0, 0.0)),
            (12, (0.0, 0.0, -0.006), (rad(-10.0), 0.0, 0.0)),
            (16, (0.0, 0.0, 0.004), (rad(-4.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "neck": [
            (1, z, z),
            (8, z, (rad(18.0), 0.0, rad(-6.0))),
            (12, z, (rad(-38.0), 0.0, rad(8.0))),
            (16, z, (rad(-20.0), 0.0, rad(4.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (8, z, (rad(14.0), rad(4.0), 0.0)),
            (12, z, (rad(-34.0), rad(-6.0), rad(6.0))),
            (16, z, (rad(-18.0), rad(-3.0), 0.0)),
            (25, z, z),
        ],
        "leg_FL": [
            (1, z, z),
            (8, (0.0, 0.0, 0.018), (rad(28.0), 0.0, 0.0)),
            (12, z, (rad(18.0), 0.0, 0.0)),
            (16, z, (rad(10.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_FR": [
            (1, z, z),
            (8, (0.0, 0.0, 0.018), (rad(22.0), 0.0, 0.0)),
            (12, z, (rad(-22.0), 0.0, 0.0)),
            (16, z, (rad(-12.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_BL": [
            (1, z, z),
            (8, z, (rad(-14.0), 0.0, 0.0)),
            (12, z, (rad(-20.0), 0.0, 0.0)),
            (16, z, (rad(-10.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_BR": [
            (1, z, z),
            (8, z, (rad(-14.0), 0.0, 0.0)),
            (12, z, (rad(-16.0), 0.0, 0.0)),
            (16, z, (rad(-8.0), 0.0, 0.0)),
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


def _print_bounds(root: bpy.types.Object) -> None:
    bpy.context.view_layer.update()
    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    total_tris = 0
    for obj in root.children_recursive:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wp = mw @ v.co
            xs.append(wp.x)
            ys.append(wp.y)
            zs.append(wp.z)
        obj.data.calc_loop_triangles()
        total_tris += len(obj.data.loop_triangles)
    if xs:
        dx = max(xs) - min(xs)
        dy = max(ys) - min(ys)
        dz = max(zs) - min(zs)
        print(
            f"[briarback_boss] bounds X:[{min(xs):.3f}, {max(xs):.3f}] ({dx:.3f}) "
            f"Y:[{min(ys):.3f}, {max(ys):.3f}] ({dy:.3f}) "
            f"Z:[{min(zs):.3f}, {max(zs):.3f}] ({dz:.3f}) "
            f"footprint={max(dx, dy):.3f} tris={total_tris}"
        )


def main() -> None:
    args = _parse_args()
    reset_scene()
    root, nodes = _build_briarback_boss(variant=args.variant)
    _join_anim_children_by_material(nodes)
    _author_animations(nodes)

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    ruffle_organic_meshes(bpy.context.scene)
    _print_bounds(root)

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
