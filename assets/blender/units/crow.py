"""
Unfaded Wood articulated rigged 3D flying enemy unit: Crow Scout (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/crow.py -- [--variant 0] [--skip-preview]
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
from mathutils import Matrix, Vector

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

ASSET_ID = "crow"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Crow Scout unit GLB.")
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


def _create_lofted_tube(
    name: str,
    points: Sequence[tuple[Vector, float, float]],
    ring_segs: int = 8,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    flatten_normal: Vector | None = None,
    cap_start: bool = True,
    cap_end: bool = True,
) -> bpy.types.Object:
    """Create a closed lofted tube along (pos, rx, rz) stations."""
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

    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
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


def _create_feather_blade(
    name: str,
    length: float,
    width: float,
    thickness: float,
    arch: float = 0.0,
    tip_taper: float = 0.16,
    tip_skew: float = 0.0,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    """
    Create a sculpted solid-thickness diamond-cambered feather extending along +Y.
    Uses 4 stations for a sleek organic curve and notched tapered tip.
    """
    bm = bmesh.new()
    stations = [
        (0.00, 0.56, 0.85, 0.00, 0.00),
        (0.32, 0.96, 1.00, 0.65, 0.18),
        (0.68, 0.82, 0.72, 1.00, 0.52),
        (0.92, tip_taper + 0.18, 0.42, 0.45, 0.85),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for t, w_mul, th_mul, arch_mul, skew_mul in stations:
        y = t * length
        hw = 0.5 * width * w_mul
        ht = 0.5 * thickness * th_mul
        z = arch * arch_mul
        x = tip_skew * skew_mul
        rings.append([
            bm.verts.new((x + hw, y, z)),
            bm.verts.new((x, y, z + ht)),
            bm.verts.new((x - hw, y, z)),
            bm.verts.new((x, y, z - ht)),
        ])

    for i in range(len(rings) - 1):
        for s in range(4):
            ns = (s + 1) % 4
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    tip = bm.verts.new((tip_skew, length, arch * 0.10))
    last = rings[-1]
    for s in range(4):
        ns = (s + 1) % 4
        bm.faces.new((last[s], last[ns], tip))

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


def _create_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Create a sleek aerodynamic raven fuselage centered along Y (front = -Y)."""
    # (y, rx, rz, z_offset)
    stations = [
        (Vector((0.0, -0.108, 0.032)), 0.038, 0.034),
        (Vector((0.0, -0.078, 0.016)), 0.062, 0.056),
        (Vector((0.0, -0.030, 0.004)), 0.072, 0.060),
        (Vector((0.0, 0.028, 0.000)), 0.060, 0.050),
        (Vector((0.0, 0.082, 0.006)), 0.040, 0.032),
        (Vector((0.0, 0.122, 0.014)), 0.024, 0.018),
    ]
    return _create_lofted_tube(
        "CrowTorso",
        stations,
        ring_segs=10,
        mat=mat,
        parent=parent,
        flatten_normal=Vector((0.0, 0.0, 1.0)),
    )


def _create_hooked_beak(mat: bpy.types.Material, parent: bpy.types.Object) -> None:
    """Create a bold, stout, sharp hooked golden-amber raven beak."""
    # Upper mandible arching forward-down to a crisp hooked point
    upper_pts = [
        (Vector((0.0, -0.036, 0.011)), 0.025, 0.021),
        (Vector((0.0, -0.068, 0.010)), 0.020, 0.018),
        (Vector((0.0, -0.098, 0.002)), 0.013, 0.013),
        (Vector((0.0, -0.118, -0.012)), 0.006, 0.0075),
        (Vector((0.0, -0.126, -0.024)), 0.0020, 0.0022),
    ]
    _create_lofted_tube(
        "CrowBeakUpper",
        upper_pts,
        ring_segs=6,
        mat=mat,
        parent=parent,
        flatten_normal=Vector((0.0, 0.0, 1.0)),
    )

    # Lower mandible tucked tightly beneath upper beak
    lower_pts = [
        (Vector((0.0, -0.038, -0.006)), 0.019, 0.011),
        (Vector((0.0, -0.068, -0.008)), 0.013, 0.008),
        (Vector((0.0, -0.094, -0.011)), 0.006, 0.005),
        (Vector((0.0, -0.106, -0.012)), 0.0020, 0.0020),
    ]
    _create_lofted_tube(
        "CrowBeakLower",
        lower_pts,
        ring_segs=6,
        mat=mat,
        parent=parent,
        flatten_normal=Vector((0.0, 0.0, 1.0)),
    )


def _create_tucked_talons(mat: bpy.types.Material, parent: bpy.types.Object) -> None:
    """Create tucked-back raven legs and curled toes beneath the rear belly."""
    for tag, sx in (("L", -1.0), ("R", 1.0)):
        leg_pts = [
            (Vector((sx * 0.026, 0.016, -0.042)), 0.012, 0.012),
            (Vector((sx * 0.026, 0.048, -0.056)), 0.008, 0.008),
            (Vector((sx * 0.025, 0.074, -0.052)), 0.006, 0.006),
        ]
        _create_lofted_tube(
            f"CrowLeg_{tag}",
            leg_pts,
            ring_segs=6,
            mat=mat,
            parent=parent,
        )
        # 3 tucked curled claws per foot
        for c_idx, (cx, cz_drop) in enumerate(((-0.007, -0.008), (0.0, -0.012), (0.007, -0.008))):
            claw_pts = [
                (Vector((sx * 0.025 + cx * 0.5, 0.073, -0.052)), 0.0040, 0.0038),
                (Vector((sx * 0.025 + cx, 0.088, -0.054 + cz_drop * 0.5)), 0.0032, 0.0030),
                (Vector((sx * 0.025 + cx, 0.095, -0.058 + cz_drop)), 0.0014, 0.0014),
            ]
            _create_lofted_tube(
                f"CrowClaw_{tag}_{c_idx}",
                claw_pts,
                ring_segs=4,
                mat=mat,
                parent=parent,
            )


def _create_wing(
    side_tag: str,
    sx: float,
    parent: bpy.types.Object,
    mat_charcoal: bpy.types.Material,
    mat_violet: bpy.types.Material,
) -> None:
    """
    Build a sculpted, solid-thickness feathered wing sweeping outward toward sx * X.
    Constrained so rest wingspan stays <= 0.56 Blender units (pivots at x = +-0.045).
    """
    # Leading-edge airfoil arm/wrist bone (EnemyCharcoal)
    spar_pts = [
        (Vector((sx * 0.000, -0.006, 0.004)), 0.016, 0.017),
        (Vector((sx * 0.054, -0.024, 0.016)), 0.014, 0.015),
        (Vector((sx * 0.112, -0.026, 0.016)), 0.011, 0.012),
        (Vector((sx * 0.160, -0.008, 0.007)), 0.008, 0.0085),
        (Vector((sx * 0.188, 0.012, -0.002)), 0.0045, 0.005),
    ]
    _create_lofted_tube(
        f"CrowWingSpar_{side_tag}",
        spar_pts,
        ring_segs=6,
        mat=mat_charcoal,
        parent=parent,
        flatten_normal=Vector((0.0, 0.0, 1.0)),
    )

    # Upper wing covert feathers hugging the leading edge snugly for clean dark/violet contrast
    coverts = [
        # (loc, length, width, thickness, yaw_deg_from_+Y, pitch_deg, roll_deg)
        ((sx * 0.024, -0.008, 0.010), 0.074, 0.040, 0.012, sx * -18.0, -3.0, sx * 4.0),
        ((sx * 0.058, -0.018, 0.014), 0.078, 0.040, 0.011, sx * -30.0, -2.0, sx * 2.0),
        ((sx * 0.094, -0.020, 0.014), 0.076, 0.036, 0.010, sx * -44.0, -2.0, sx * 0.0),
        ((sx * 0.128, -0.016, 0.011), 0.066, 0.030, 0.009, sx * -58.0, -2.0, sx * -3.0),
    ]
    for idx, (loc, length, width, thick, yaw_d, pitch_d, roll_d) in enumerate(coverts):
        _create_feather_blade(
            f"CrowWingCovert_{side_tag}_{idx}",
            length=length,
            width=width,
            thickness=thick,
            arch=0.004,
            tip_taper=0.28,
            loc=loc,
            rot=(math.radians(pitch_d), math.radians(roll_d), math.radians(yaw_d)),
            mat=mat_charcoal,
            parent=parent,
        )

    # Primary flight feathers: stepped notched fan, total rest wingspan <= 0.56
    # Note: yaw=-90° rotates +Y to +X; yaw=+90° rotates +Y to -X.
    primaries = [
        # (origin, length, width, thickness, yaw_deg, pitch_deg, arch, tip_skew)
        ((sx * 0.106, -0.014, 0.008), 0.112, 0.032, 0.010, sx * -54.0, -2.0, 0.006, sx * 0.004),
        ((sx * 0.114, -0.016, 0.009), 0.110, 0.030, 0.010, sx * -66.0, -2.0, 0.006, sx * 0.004),
        ((sx * 0.116, -0.018, 0.009), 0.104, 0.028, 0.009, sx * -78.0, -1.0, 0.005, sx * 0.003),
        ((sx * 0.112, -0.020, 0.010), 0.096, 0.026, 0.009, sx * -90.0, 0.0, 0.004, sx * 0.002),
        ((sx * 0.102, -0.020, 0.010), 0.088, 0.024, 0.008, sx * -102.0, 1.0, 0.003, sx * 0.002),
    ]
    for idx, (loc, length, width, thick, yaw_d, pitch_d, arch, skew) in enumerate(primaries):
        _create_feather_blade(
            f"CrowPrimary_{side_tag}_{idx}",
            length=length,
            width=width,
            thickness=thick,
            arch=arch,
            tip_taper=0.14,
            tip_skew=skew,
            loc=loc,
            rot=(math.radians(pitch_d), 0.0, math.radians(yaw_d)),
            mat=mat_violet,
            parent=parent,
        )

    # Secondary flight feathers: lush layered trailing edge sweeping back toward torso
    secondaries = [
        ((sx * 0.016, -0.002, 0.002), 0.112, 0.042, 0.011, sx * -10.0, -2.0, 0.005),
        ((sx * 0.042, -0.008, 0.006), 0.120, 0.040, 0.011, sx * -20.0, -2.0, 0.006),
        ((sx * 0.068, -0.012, 0.008), 0.122, 0.038, 0.010, sx * -32.0, -2.0, 0.006),
        ((sx * 0.090, -0.014, 0.008), 0.118, 0.035, 0.010, sx * -43.0, -2.0, 0.006),
    ]
    for idx, (loc, length, width, thick, yaw_d, pitch_d, arch) in enumerate(secondaries):
        _create_feather_blade(
            f"CrowSecondary_{side_tag}_{idx}",
            length=length,
            width=width,
            thickness=thick,
            arch=arch,
            tip_taper=0.26,
            loc=loc,
            rot=(math.radians(pitch_d), 0.0, math.radians(yaw_d)),
            mat=mat_violet,
            parent=parent,
        )


def _create_tail(
    parent: bpy.types.Object,
    mat_charcoal: bpy.types.Material,
    mat_violet: bpy.types.Material,
) -> None:
    """Create a wide notched fanned raven tail trailing along +Y."""
    # Upper tail covert mantle cap blending seamlessly into rump
    _create_uv_sphere(
        "CrowTailCovert",
        (0.042, 0.048, 0.018),
        loc=(0.0, 0.018, 0.008),
        rot=(math.radians(6.0), 0.0, 0.0),
        segments=8,
        ring_count=5,
        mat=mat_charcoal,
        parent=parent,
    )

    # 7 overlapping sculpted wedge tail feathers (longest in center)
    specs = [
        # (x_off, z_off, length, width, yaw_deg, pitch_deg)
        (0.000, 0.004, 0.186, 0.044, 0.0, -3.0),
        (-0.012, 0.002, 0.174, 0.040, -14.0, -2.0),
        (0.012, 0.002, 0.174, 0.040, 14.0, -2.0),
        (-0.022, 0.000, 0.156, 0.036, -28.0, -1.0),
        (0.022, 0.000, 0.156, 0.036, 28.0, -1.0),
        (-0.030, -0.002, 0.136, 0.032, -41.0, 0.0),
        (0.030, -0.002, 0.136, 0.032, 41.0, 0.0),
    ]
    for idx, (xo, zo, length, width, yaw_d, pitch_d) in enumerate(specs):
        _create_feather_blade(
            f"CrowTailFeather_{idx}",
            length=length,
            width=width,
            thickness=0.012,
            arch=0.008,
            tip_taper=0.22,
            loc=(xo, -0.006, zo),
            rot=(math.radians(pitch_d), 0.0, math.radians(yaw_d)),
            mat=mat_violet,
            parent=parent,
        )


def _create_neck_ruff(
    parent: bpy.types.Object,
    mat_violet: bpy.types.Material,
    mat_charcoal: bpy.types.Material,
) -> None:
    """Create sculpted overlapping chest and shoulder ruff feathers on ANIM_body."""
    # Upper shoulder mantle puff
    _create_uv_sphere(
        "CrowShoulderMantle",
        (0.068, 0.056, 0.042),
        loc=(0.0, -0.058, 0.036),
        rot=(math.radians(18.0), 0.0, 0.0),
        segments=10,
        ring_count=6,
        mat=mat_charcoal,
        parent=parent,
    )

    # Cream-grey tied neckerchief clearly wrapping the neck/chest (matches enemies.jpg!)
    neck_ring = bmesh.new()
    bmesh.ops.create_cone(
        neck_ring,
        cap_ends=True,
        cap_tris=False,
        segments=12,
        radius1=0.072,
        radius2=0.060,
        depth=0.038,
    )
    mesh = bpy.data.meshes.new("CrowNeckerchief")
    neck_ring.to_mesh(mesh)
    neck_ring.free()
    smooth_shade(mesh)
    ring_obj = bpy.data.objects.new("CrowNeckerchief", mesh)
    ring_obj.location = (0.0, -0.074, 0.018)
    ring_obj.rotation_euler = (math.radians(36.0), 0.0, 0.0)
    ring_obj.data.materials.append(mat_violet)
    link_obj(ring_obj)
    _parent_mesh(ring_obj, parent)
    # Fluttering knot tails framing the front chest
    for idx, (loc, length, width, (rx, ry, rz)) in enumerate((
        ((0.036, -0.098, -0.002), 0.064, 0.026, (-18.0, 12.0, -68.0)),
        ((-0.028, -0.102, -0.006), 0.052, 0.022, (-16.0, -8.0, 52.0)),
    )):
        _create_feather_blade(
            f"CrowNeckerchiefTail_{idx}",
            length=length,
            width=width,
            thickness=0.012,
            arch=0.004,
            tip_taper=0.22,
            loc=loc,
            rot=(math.radians(rx), math.radians(ry), math.radians(rz)),
            mat=mat_violet,
            parent=parent,
        )


def _create_head(
    parent: bpy.types.Object,
    mat_charcoal: bpy.types.Material,
    mat_violet: bpy.types.Material,
    mat_beak: bpy.types.Material,
    mat_eye: bpy.types.Material,
) -> None:
    """Create sleek raven head, crest feathers, hooked golden beak, and gleaming eyes."""
    _create_uv_sphere(
        "CrowHeadSkull",
        (0.050, 0.058, 0.046),
        loc=(0.0, -0.006, 0.012),
        rot=(math.radians(-6.0), 0.0, 0.0),
        segments=10,
        ring_count=8,
        mat=mat_charcoal,
        parent=parent,
    )
    # Slight brow ridge framing the golden eyes
    for tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"CrowBrow_{tag}",
            (0.018, 0.024, 0.014),
            loc=(sx * 0.031, -0.026, 0.030),
            rot=(math.radians(-16.0), math.radians(-sx * 18.0), math.radians(-sx * 18.0)),
            segments=6,
            ring_count=4,
            mat=mat_charcoal,
            parent=parent,
        )

    # Swept-back violet crest feathers for sharp silhouette
    crests = [
        ((0.0, 0.008, 0.048), 0.078, 0.026, (28.0, 0.0, 0.0)),
        ((-0.016, 0.012, 0.042), 0.068, 0.022, (24.0, -10.0, -16.0)),
        ((0.016, 0.012, 0.042), 0.068, 0.022, (24.0, 10.0, 16.0)),
    ]
    for idx, (loc, length, width, (rx, ry, rz)) in enumerate(crests):
        _create_feather_blade(
            f"CrowCrest_{idx}",
            length=length,
            width=width,
            thickness=0.011,
            arch=0.008,
            tip_taper=0.10,
            loc=loc,
            rot=(math.radians(rx), math.radians(ry), math.radians(rz)),
            mat=mat_violet,
            parent=parent,
        )

    # Bright gleaming golden eyes angled forward-down so they pop in-game
    for tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"CrowEye_{tag}",
            (0.0115, 0.0155, 0.0125),
            loc=(sx * 0.037, -0.030, 0.020),
            rot=(math.radians(-12.0), 0.0, math.radians(-sx * 24.0)),
            segments=8,
            ring_count=6,
            mat=mat_eye,
            parent=parent,
        )

    # Hooked golden-amber beak
    _create_hooked_beak(mat_beak, parent)


def _build_crow(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    del variant
    mat_charcoal = get_mat("CrowDark")
    mat_slate = get_mat("CrowSlate")
    mat_neckerchief = get_mat("CrowNeckerchief")
    mat_beak = get_mat("CrowBeakPale")
    mat_eye = get_mat("EnemyEyeTeal")

    # ── Rig hierarchy (exact requested names & pivots) ──
    anim_root = _create_empty("ANIM_crow_root", (0.0, 0.0, 0.0), display_size=0.08)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.90), parent=anim_root, display_size=0.06)
    anim_head = _create_empty("ANIM_head", (0.0, -0.095, 0.042), parent=anim_body, display_size=0.05)
    anim_tail = _create_empty("ANIM_tail", (0.0, 0.110, 0.010), parent=anim_body, display_size=0.05)
    anim_wing_l = _create_empty("ANIM_wing_L", (-0.045, -0.01, 0.02), parent=anim_body, display_size=0.05)
    anim_wing_r = _create_empty("ANIM_wing_R", (0.045, -0.01, 0.02), parent=anim_body, display_size=0.05)

    # ── Geometry ──
    _create_torso(mat_charcoal, anim_body)
    _create_neck_ruff(anim_body, mat_neckerchief, mat_charcoal)
    _create_tucked_talons(mat_charcoal, anim_body)
    _create_head(anim_head, mat_charcoal, mat_slate, mat_beak, mat_eye)
    _create_tail(anim_tail, mat_charcoal, mat_slate)
    _create_wing("L", -1.0, anim_wing_l, mat_charcoal, mat_slate)
    _create_wing("R", 1.0, anim_wing_r, mat_charcoal, mat_slate)

    nodes = {
        "root": anim_root,
        "body": anim_body,
        "head": anim_head,
        "tail": anim_tail,
        "wing_L": anim_wing_l,
        "wing_R": anim_wing_r,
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
    """Author 3 real NLA clips: idle (1..49 loop), walk (1..25 loop), attack (1..25 dive-peck)."""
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

    # Rotation sign reference (Blender right-hand rule, front = -Y, up = +Z):
    #   +rot_x: nose DOWN (-Y -> -Z), tail UP (+Y -> +Z)
    #   wing_L (-X): +rot_y = UP, -rot_y = DOWN
    #   wing_R (+X): -rot_y = UP, +rot_y = DOWN

    # ── 1. IDLE (frames 1..49, seamless 2.0s buoyant hover flap loop) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, (0.0, 0.0, 0.000), (rad(-4.0), 0.0, 0.0)),
            (13, (0.0, 0.0, 0.036), (rad(-8.0), 0.0, rad(2.0))),
            (25, (0.0, 0.0, 0.000), (rad(-4.0), 0.0, 0.0)),
            (37, (0.0, 0.0, 0.036), (rad(-8.0), 0.0, rad(-2.0))),
            (49, (0.0, 0.0, 0.000), (rad(-4.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(5.0), 0.0, 0.0)),
            (13, z, (rad(9.0), rad(3.0), rad(5.0))),
            (25, z, (rad(5.0), 0.0, 0.0)),
            (37, z, (rad(9.0), rad(-3.0), rad(-5.0))),
            (49, z, (rad(5.0), 0.0, 0.0)),
        ],
        "tail": [
            (1, z, (rad(-10.0), 0.0, 0.0)),
            (13, z, (rad(-2.0), 0.0, 0.0)),
            (25, z, (rad(-10.0), 0.0, 0.0)),
            (37, z, (rad(-2.0), 0.0, 0.0)),
            (49, z, (rad(-10.0), 0.0, 0.0)),
        ],
        "wing_L": [
            (1, z, (rad(2.0), rad(16.0), rad(-4.0))),
            (7, z, (rad(6.0), rad(32.0), rad(-8.0))),
            (13, z, (rad(-10.0), rad(-28.0), rad(6.0))),
            (25, z, (rad(2.0), rad(16.0), rad(-4.0))),
            (31, z, (rad(6.0), rad(32.0), rad(-8.0))),
            (37, z, (rad(-10.0), rad(-28.0), rad(6.0))),
            (49, z, (rad(2.0), rad(16.0), rad(-4.0))),
        ],
        "wing_R": [
            (1, z, (rad(2.0), rad(-16.0), rad(4.0))),
            (7, z, (rad(6.0), rad(-32.0), rad(8.0))),
            (13, z, (rad(-10.0), rad(28.0), rad(-6.0))),
            (25, z, (rad(2.0), rad(-16.0), rad(4.0))),
            (31, z, (rad(6.0), rad(-32.0), rad(8.0))),
            (37, z, (rad(-10.0), rad(28.0), rad(-6.0))),
            (49, z, (rad(2.0), rad(-16.0), rad(4.0))),
        ],
    }

    # ── 2. WALK (frames 1..25, seamless 1.0s brisk flying flap loop) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (13, z, z), (25, z, z)],
        "body": [
            (1, (0.0, 0.0, -0.012), (rad(12.0), 0.0, 0.0)),
            (7, (0.0, -0.010, 0.036), (rad(8.0), 0.0, 0.0)),
            (13, (0.0, 0.0, -0.012), (rad(12.0), 0.0, 0.0)),
            (19, (0.0, -0.010, 0.036), (rad(8.0), 0.0, 0.0)),
            (25, (0.0, 0.0, -0.012), (rad(12.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(-10.0), 0.0, 0.0)),
            (7, z, (rad(-6.0), 0.0, 0.0)),
            (13, z, (rad(-10.0), 0.0, 0.0)),
            (19, z, (rad(-6.0), 0.0, 0.0)),
            (25, z, (rad(-10.0), 0.0, 0.0)),
        ],
        "tail": [
            (1, z, (rad(-6.0), 0.0, 0.0)),
            (7, z, (rad(6.0), 0.0, 0.0)),
            (13, z, (rad(-6.0), 0.0, 0.0)),
            (19, z, (rad(6.0), 0.0, 0.0)),
            (25, z, (rad(-6.0), 0.0, 0.0)),
        ],
        "wing_L": [
            (1, z, (rad(10.0), rad(46.0), rad(-10.0))),
            (7, z, (rad(-16.0), rad(-42.0), rad(12.0))),
            (13, z, (rad(10.0), rad(46.0), rad(-10.0))),
            (19, z, (rad(-16.0), rad(-42.0), rad(12.0))),
            (25, z, (rad(10.0), rad(46.0), rad(-10.0))),
        ],
        "wing_R": [
            (1, z, (rad(10.0), rad(-46.0), rad(10.0))),
            (7, z, (rad(-16.0), rad(42.0), rad(-12.0))),
            (13, z, (rad(10.0), rad(-46.0), rad(10.0))),
            (19, z, (rad(-16.0), rad(42.0), rad(-12.0))),
            (25, z, (rad(10.0), rad(-46.0), rad(10.0))),
        ],
    }

    # ── 3. ATTACK (frames 1..25, sharp swooping dive-peck) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (13, z, z), (25, z, z)],
        "body": [
            (1, (0.0, 0.0, 0.0), (rad(-4.0), 0.0, 0.0)),
            # Rise & flare back in anticipation
            (6, (0.0, 0.040, 0.085), (rad(-24.0), 0.0, 0.0)),
            # Sharp dive-peck plunge! (f10–13)
            (10, (0.0, -0.078, -0.115), (rad(40.0), 0.0, 0.0)),
            (13, (0.0, -0.095, -0.145), (rad(46.0), 0.0, 0.0)),
            # Pull-up swoop flare
            (18, (0.0, -0.036, -0.024), (rad(-12.0), 0.0, 0.0)),
            (25, (0.0, 0.0, 0.0), (rad(-4.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (6, z, (rad(-10.0), 0.0, 0.0)),
            (10, (0.0, -0.012, -0.004), (rad(22.0), 0.0, 0.0)),
            (13, (0.0, -0.016, -0.006), (rad(26.0), 0.0, 0.0)),
            (18, z, (rad(12.0), 0.0, 0.0)),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        "tail": [
            (1, z, (rad(-6.0), 0.0, 0.0)),
            (6, z, (rad(-26.0), 0.0, 0.0)),
            (10, z, (rad(18.0), 0.0, 0.0)),
            (13, z, (rad(22.0), 0.0, 0.0)),
            (18, z, (rad(-18.0), 0.0, 0.0)),
            (25, z, (rad(-6.0), 0.0, 0.0)),
        ],
        "wing_L": [
            (1, z, (rad(0.0), rad(18.0), rad(0.0))),
            # Flare high and wide on anticipation
            (6, z, (rad(16.0), rad(58.0), rad(-22.0))),
            # Tuck/fold sharply back for dive-peck
            (10, z, (rad(22.0), rad(34.0), rad(-46.0))),
            (13, z, (rad(20.0), rad(26.0), rad(-42.0))),
            # Hard down-forward recovery flap
            (18, z, (rad(-18.0), rad(-36.0), rad(16.0))),
            (25, z, (rad(0.0), rad(18.0), rad(0.0))),
        ],
        "wing_R": [
            (1, z, (rad(0.0), rad(-18.0), rad(0.0))),
            (6, z, (rad(16.0), rad(-58.0), rad(22.0))),
            (10, z, (rad(22.0), rad(-34.0), rad(46.0))),
            (13, z, (rad(20.0), rad(-26.0), rad(42.0))),
            (18, z, (rad(-18.0), rad(36.0), rad(-16.0))),
            (25, z, (rad(0.0), rad(-18.0), rad(0.0))),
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


def _compute_world_bounds(root: bpy.types.Object) -> tuple[Vector, Vector]:
    """Compute world-space axis-aligned bounding box of all mesh descendants."""
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in root.children_recursive:
        if obj.type != "MESH":
            continue
        mw: Matrix = obj.matrix_world
        for corner in obj.bound_box:
            wp = mw @ Vector(corner)
            mn.x = min(mn.x, wp.x)
            mn.y = min(mn.y, wp.y)
            mn.z = min(mn.z, wp.z)
            mx.x = max(mx.x, wp.x)
            mx.y = max(mx.y, wp.y)
            mx.z = max(mx.z, wp.z)
    return mn, mx


def main() -> None:
    args = _parse_args()
    reset_scene()
    root, nodes = _build_crow(variant=args.variant)
    _join_anim_children_by_material(nodes)

    mn, mx = _compute_world_bounds(root)
    print(
        f"[crow] rest bounds X:[{mn.x:.3f}, {mx.x:.3f}] (span {mx.x - mn.x:.3f}) "
        f"Y:[{mn.y:.3f}, {mx.y:.3f}] (len {mx.y - mn.y:.3f}) "
        f"Z:[{mn.z:.3f}, {mx.z:.3f}]"
    )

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
