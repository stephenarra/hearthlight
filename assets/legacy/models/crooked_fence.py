"""
Unfaded Wood procedural storybook Crooked Split-Rail Wooden Fence (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/foliage/crooked_fence.py -- [--variant 0|1] [--skip-preview]

Variants:
  0 -> crooked_fence     (4-post winding double-rail woodland fence run)
  1 -> crooked_fence_v1  (shorter 3-post corner-angled rustic fence with mossy stone & wildflowers)
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from dataclasses import dataclass
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    create_root,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_CLASS = "foliage"
MAX_FOOTPRINT = 1.95


@dataclass
class PostSpec:
    name: str
    base_xy: tuple[float, float]
    height: float
    radius_x: float
    radius_y: float
    tilt_x: float
    tilt_y: float
    yaw: float
    bow_xy: tuple[float, float]
    top_slope_x: float
    top_slope_y: float
    moss_cap: bool = False


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(
        description="Build Unfaded Wood crooked split-rail wooden fence GLB."
    )
    parser.add_argument(
        "--variant",
        type=int,
        default=0,
        choices=[0, 1],
        help="Silhouette variant: 0 = 4-post winding run, 1 = 3-post corner-angled fence.",
    )
    parser.add_argument(
        "--skip-preview",
        action="store_true",
        help="Skip EEVEE preview PNG render.",
    )
    return parser.parse_args(argv)


def _finalize_bmesh(
    bm: bmesh.types.BMesh,
    name: str,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return link_obj(obj)


def _post_local_offset(spec: PostSpec, t: float) -> Vector:
    """Compute local centerline offset at normalized height t in [0, 1]."""
    z = t * spec.height
    bow = math.sin(t * math.pi)
    return Vector((spec.bow_xy[0] * bow, spec.bow_xy[1] * bow, z))


def _post_rotation(spec: PostSpec) -> Matrix:
    return Euler((spec.tilt_x, spec.tilt_y, spec.yaw), "XYZ").to_matrix().to_4x4()


def _post_world_point(spec: PostSpec, t: float) -> Vector:
    """Return the exact world-space centerline point on a post at height fraction t."""
    base = Vector((spec.base_xy[0], spec.base_xy[1], 0.0))
    local_p = _post_local_offset(spec, t)
    return base + (_post_rotation(spec) @ local_p)


def _post_top_frame(spec: PostSpec) -> tuple[Vector, Vector, Vector, Vector]:
    """Return (top_center, tangent_x, tangent_y, normal) of the sloped post top."""
    rot = _post_rotation(spec).to_3x3()
    top_center = _post_world_point(spec, 1.0)
    # Local sloped plane normal.
    local_n = Vector((-spec.top_slope_x, -spec.top_slope_y, 1.0)).normalized()
    world_n = (rot @ local_n).normalized()
    world_tx = (rot @ Vector((1.0, 0.0, spec.top_slope_x))).normalized()
    world_ty = world_n.cross(world_tx).normalized()
    world_tx = world_ty.cross(world_n).normalized()
    return top_center, world_tx, world_ty, world_n


def _create_split_post(
    spec: PostSpec,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Hand-split chamfered octagonal timber post seated firmly on z = 0.0."""
    bm = bmesh.new()
    segs = 8
    levels = [0.0, 0.24, 0.62, 0.96, 1.0]
    taper = [1.14, 1.01, 0.94, 0.90, 0.80]

    # Chamfered octagonal cross-section (flat faces read crisply like adzed timber).
    base_angles = [
        (i / segs) * math.tau + (math.tau / (segs * 2.0))
        for i in range(segs)
    ]
    facet_scales = [1.0 + rng.uniform(-0.08, 0.09) for _ in range(segs)]
    rot_m = _post_rotation(spec).to_3x3()
    base = Vector((spec.base_xy[0], spec.base_xy[1], 0.0))

    rings: list[list[bmesh.types.BMVert]] = []
    for li, (t, sc) in enumerate(zip(levels, taper)):
        center_local = _post_local_offset(spec, t)
        ring: list[bmesh.types.BMVert] = []
        for si, a in enumerate(base_angles):
            jitter_r = facet_scales[si] * (1.0 + rng.uniform(-0.035, 0.035))
            lx = math.cos(a) * spec.radius_x * sc * jitter_r
            ly = math.sin(a) * spec.radius_y * sc * jitter_r
            lz = center_local.z
            if li == 0:
                # Seat base slightly flat at world z = 0.0 after rotation.
                wp = base + (rot_m @ Vector((center_local.x + lx, center_local.y + ly, 0.0)))
                wp.z = 0.0
            else:
                if li >= len(levels) - 2:
                    slope_z = lx * spec.top_slope_x + ly * spec.top_slope_y
                    lz += slope_z
                wp = base + (rot_m @ Vector((center_local.x + lx, center_local.y + ly, lz)))
            ring.append(bm.verts.new(wp))
        rings.append(ring)

    # Side faces
    for li in range(len(rings) - 1):
        r0 = rings[li]
        r1 = rings[li + 1]
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((r0[si], r0[sn], r1[sn], r1[si]))

    # Top and bottom caps
    bm.faces.new(rings[-1])
    bm.faces.new(list(reversed(rings[0])))

    return _finalize_bmesh(bm, spec.name, mat, parent=parent, smooth=False)


def _eval_quad_bezier(p0: Vector, p1: Vector, p2: Vector, t: float) -> Vector:
    u = 1.0 - t
    return (u * u) * p0 + (2.0 * u * t) * p1 + (t * t) * p2


def _eval_quad_tangent(p0: Vector, p1: Vector, p2: Vector, t: float) -> Vector:
    return (2.0 * (1.0 - t) * (p1 - p0) + 2.0 * t * (p2 - p1)).normalized()


def _create_split_rail(
    name: str,
    p_start: Vector,
    p_end: Vector,
    sag: float,
    warp_y: float,
    half_h: float,
    half_d: float,
    overhang_start: float,
    overhang_end: float,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    steps: int = 7,
) -> tuple[bpy.types.Object, Vector, Vector]:
    """Slightly sagging organic curved hand-split rail with chamfered hex cross-section."""
    span_dir = (p_end - p_start).normalized()
    ext_start = p_start - span_dir * overhang_start
    ext_end = p_end + span_dir * overhang_end

    # Control point pulls down for storybook sag and nudges sideways slightly.
    mid = (ext_start + ext_end) * 0.5
    perp = Vector((-span_dir.y, span_dir.x, 0.0))
    if perp.length > 1e-5:
        perp.normalize()
    else:
        perp = Vector((0.0, 1.0, 0.0))
    ctrl = mid + Vector((0.0, 0.0, -sag * 2.0)) + perp * (warp_y * 2.0)

    # Flattened chamfered hexagon profile (slightly taller than thick).
    profile = [
        (half_d * 0.72, half_h),
        (half_d, half_h * 0.28),
        (half_d * 0.78, -half_h * 0.96),
        (-half_d * 0.72, -half_h),
        (-half_d, -half_h * 0.22),
        (-half_d * 0.76, half_h * 0.94),
    ]
    n_prof = len(profile)
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []

    for i in range(steps + 1):
        t = i / steps
        pos = _eval_quad_bezier(ext_start, ctrl, ext_end, t)
        tang = _eval_quad_tangent(ext_start, ctrl, ext_end, t)
        up_ref = Vector((0.0, 0.0, 1.0))
        side = tang.cross(up_ref)
        if side.length < 1e-5:
            side = Vector((0.0, 1.0, 0.0))
        else:
            side.normalize()
        up = side.cross(tang).normalized()

        # Subtle taper/chamfer at the very tips of the split rail.
        if i == 0 or i == steps:
            end_scale = 0.76
        elif i == 1 or i == steps - 1:
            end_scale = 1.02
        else:
            end_scale = 1.0 + 0.05 * math.sin(t * math.pi * 2.0 + rng.uniform(-0.2, 0.2))

        ring: list[bmesh.types.BMVert] = []
        for pd, ph in profile:
            jit_d = rng.uniform(-0.0025, 0.0025)
            jit_h = rng.uniform(-0.003, 0.003)
            vpos = pos + side * (pd * end_scale + jit_d) + up * (ph * end_scale + jit_h)
            ring.append(bm.verts.new(vpos))
        rings.append(ring)

    for i in range(steps):
        r0 = rings[i]
        r1 = rings[i + 1]
        for j in range(n_prof):
            jn = (j + 1) % n_prof
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    obj = _finalize_bmesh(bm, name, mat, parent=parent, smooth=False)
    # Return the actual centerline positions near the start/end post for snug lashings.
    t_s = overhang_start / max((ext_end - ext_start).length, 1e-4)
    t_e = 1.0 - (overhang_end / max((ext_end - ext_start).length, 1e-4))
    return obj, _eval_quad_bezier(ext_start, ctrl, ext_end, t_s), _eval_quad_bezier(ext_start, ctrl, ext_end, t_e)


def _create_lashing_collar(
    name: str,
    post_center: Vector,
    rail_center: Vector,
    rail_dir: Vector,
    post_radius: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    add_peg: bool = True,
) -> bpy.types.Object:
    """Twine/bark lashing wraps gripping both the post and rail junction, plus optional notched peg."""
    bm = bmesh.new()
    mid = post_center.lerp(rail_center, 0.42)
    rx = max(post_radius + 0.011, (rail_center - post_center).length + 0.014)
    ry = post_radius + 0.012

    # Two slightly crossed snug twine loops wrapping tightly around post & rail.
    for loop_idx, (z_off, tilt) in enumerate(((-0.014, 0.14), (0.014, -0.11))):
        segs = 6
        tube_r = 0.0095
        cross_pts = 3
        axis_x = Vector((rail_dir.x, rail_dir.y, 0.0))
        if axis_x.length < 1e-5:
            axis_x = Vector((1.0, 0.0, 0.0))
        else:
            axis_x.normalize()
        axis_y = Vector((-axis_x.y, axis_x.x, 0.0))
        tilt_m = Matrix.Rotation(tilt, 3, axis_x)

        ring_verts: list[list[bmesh.types.BMVert]] = []
        for si in range(segs):
            a = (si / segs) * math.tau
            local_p = Vector((math.cos(a) * rx, math.sin(a) * ry, 0.0))
            local_n = Vector((math.cos(a) / rx, math.sin(a) / ry, 0.0)).normalized()
            center_p = mid + Vector((0.0, 0.0, z_off)) + tilt_m @ (axis_x * local_p.x + axis_y * local_p.y)
            out_n = (tilt_m @ (axis_x * local_n.x + axis_y * local_n.y)).normalized()
            up_n = Vector((0.0, 0.0, 1.0))

            c_ring: list[bmesh.types.BMVert] = []
            for ci in range(cross_pts):
                ca = (ci / cross_pts) * math.tau + math.pi * 0.25
                vp = center_p + out_n * (math.cos(ca) * tube_r) + up_n * (math.sin(ca) * tube_r)
                c_ring.append(bm.verts.new(vp))
            ring_verts.append(c_ring)

        for si in range(segs):
            sn = (si + 1) % segs
            for ci in range(cross_pts):
                cn = (ci + 1) % cross_pts
                bm.faces.new((ring_verts[si][ci], ring_verts[sn][ci], ring_verts[sn][cn], ring_verts[si][cn]))

    # Tiny notched wooden peg sticking out from the front side of the junction.
    if add_peg:
        peg_dir = rail_center - post_center
        peg_dir.z = 0.0
        if peg_dir.length < 1e-4:
            peg_dir = Vector((0.0, -1.0, 0.0))
        else:
            peg_dir.normalize()
        peg_side = Vector((-peg_dir.y, peg_dir.x, 0.0)).normalized()
        peg_up = Vector((0.0, 0.0, 1.0))

        p_in = post_center + peg_dir * (post_radius * 0.45)
        p_out = rail_center + peg_dir * 0.044
        r_in = 0.011
        r_out = 0.0085
        peg_segs = 5
        in_ring = []
        out_ring = []
        for i in range(peg_segs):
            a = (i / peg_segs) * math.tau
            off = peg_side * math.cos(a) + peg_up * math.sin(a)
            in_ring.append(bm.verts.new(p_in + off * r_in))
            out_ring.append(bm.verts.new(p_out + off * r_out))
        for i in range(peg_segs):
            j = (i + 1) % peg_segs
            bm.faces.new((in_ring[i], in_ring[j], out_ring[j], out_ring[i]))
        bm.faces.new(out_ring)

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=True)


def _create_moss_cap(
    spec: PostSpec,
    rng: random.Random,
    mat_dark: bpy.types.Material,
    mat_light: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Delicate scalloped moss cushion draped over the sloped top of a wooden post."""
    top_center, tx, ty, n = _post_top_frame(spec)
    bm = bmesh.new()
    segs = 8
    rx = spec.radius_x * 0.96
    ry = spec.radius_y * 0.94
    h = rng.uniform(0.018, 0.024)
    phase = rng.uniform(0.0, math.tau)

    # Sink bottom slightly into the post top so there is zero gap.
    base_c = top_center - n * 0.012
    apex = bm.verts.new(top_center + n * h)
    bot_c = bm.verts.new(base_c)
    mid_ring = []
    bot_ring = []
    for i in range(segs):
        a = (i / segs) * math.tau
        wob = 1.0 + 0.14 * math.sin(a * 3.0 + phase)
        ox = math.cos(a) * rx * wob
        oy = math.sin(a) * ry * wob
        # Slight overhang skirt dropping slightly over the chamfered rim.
        skirt_drop = -0.008 - 0.008 * max(0.0, math.cos(a * 2.0 - phase))
        bot_ring.append(bm.verts.new(base_c + tx * ox * 1.06 + ty * oy * 1.06 + n * skirt_drop))
        mid_ring.append(bm.verts.new(top_center + tx * ox * 0.66 + ty * oy * 0.66 + n * (h * 0.78)))

    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((bot_ring[i], bot_ring[j], mid_ring[j], mid_ring[i]))
        bm.faces.new((mid_ring[i], mid_ring[j], apex))
        bm.faces.new((bot_ring[j], bot_ring[i], bot_c))

    _finalize_bmesh(bm, f"{spec.name}_MossCap", mat_dark, parent=parent, smooth=True)

    # Tiny sunlit moss puff flattened naturally on the cap.
    bm_lt = bmesh.new()
    puff_off = tx * rng.uniform(-0.012, 0.012) + ty * rng.uniform(-0.012, 0.012) + n * (h * 0.56)
    bmesh.ops.create_icosphere(bm_lt, subdivisions=1, radius=1.0)
    for v in bm_lt.verts:
        lv = Vector((v.co.x * 0.024, v.co.y * 0.021, max(-0.005, v.co.z * 0.010)))
        v.co = top_center + puff_off + tx * lv.x + ty * lv.y + n * lv.z
    _finalize_bmesh(bm_lt, f"{spec.name}_MossCapLit", mat_light, parent=parent, smooth=True)


def _create_grounded_stone(
    name: str,
    scale: tuple[float, float, float],
    loc_xy: tuple[float, float],
    yaw: float,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    subdiv: int = 1,
) -> bpy.types.Object:
    """Weathered low-poly stone seated firmly flush on z = 0.0."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    sx, sy, sz = scale
    rot_m = Matrix.Rotation(yaw, 3, "Z")
    for v in bm.verts:
        d = 1.0 + rng.uniform(-0.16, 0.16)
        p = Vector((v.co.x * sx * d, v.co.y * sy * d, v.co.z * sz * d))
        p = rot_m @ p
        v.co = p

    min_z = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        # Flatten underside slightly for crisp grounding.
        if v.co.z < min_z + sz * 0.30:
            v.co.z = 0.0
        else:
            v.co.z -= min_z
        v.co.x += loc_xy[0]
        v.co.y += loc_xy[1]

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=False)


def _create_ground_moss_pad(
    name: str,
    rx: float,
    ry: float,
    height: float,
    loc_xy: tuple[float, float],
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    segs: int = 10,
) -> bpy.types.Object:
    """Low organic moss pad resting flush on z = 0.0 to nestle post bases & stones."""
    bm = bmesh.new()
    cx, cy = loc_xy
    phase = rng.uniform(0.0, math.tau)
    apex = bm.verts.new((cx, cy, height))
    bot_c = bm.verts.new((cx, cy, 0.0))
    ring_top = []
    ring_bot = []
    for i in range(segs):
        a = (i / segs) * math.tau
        wob = 1.0 + 0.16 * math.sin(a * 3.0 + phase) + 0.07 * math.cos(a * 5.0 - phase)
        ox = math.cos(a) * rx * wob
        oy = math.sin(a) * ry * wob
        ring_bot.append(bm.verts.new((cx + ox, cy + oy, 0.0)))
        ring_top.append(bm.verts.new((cx + ox * 0.56, cy + oy * 0.56, height * (0.72 + 0.18 * math.sin(a * 2.0 + phase)))))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((ring_bot[i], ring_bot[j], ring_top[j], ring_top[i]))
        bm.faces.new((ring_top[i], ring_top[j], apex))
        bm.faces.new((ring_bot[j], ring_bot[i], bot_c))
    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=True)


def _create_fern_frond(
    name: str,
    origin: Vector,
    azimuth: float,
    length: float,
    max_width: float,
    peak_height: float,
    droop: float,
    twist: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    n_pairs: int = 4,
) -> bpy.types.Object:
    """Arching 3D woodland fern frond with sculpted V-trough & tapered leaflet silhouette."""
    bm = bmesh.new()
    fwd = Vector((math.cos(azimuth), math.sin(azimuth), 0.0))
    side = Vector((-fwd.y, fwd.x, 0.0))

    p0 = origin
    p1 = origin + fwd * (length * 0.42) + Vector((0.0, 0.0, peak_height * 1.45))
    p2 = origin + fwd * length + Vector((0.0, 0.0, max(0.025, peak_height - droop)))

    center_verts: list[bmesh.types.BMVert] = []
    left_verts: list[bmesh.types.BMVert] = []
    right_verts: list[bmesh.types.BMVert] = []

    steps = n_pairs * 2
    for i in range(steps + 1):
        t = i / steps
        pos = _eval_quad_bezier(p0, p1, p2, t)
        # Gentle envelope: narrow stalk at base, fullest around 32%, pointed tip.
        env = math.sin(min(1.0, max(0.0, t)) ** 0.72 * math.pi)
        scallop = 1.0 if (i % 2 == 1 and 0 < i < steps) else 0.56
        half_w = max_width * 0.5 * env * scallop
        if i == 0:
            half_w = 0.008
        elif i == steps:
            half_w = 0.002

        loc_twist = twist * t
        s_vec = (side * math.cos(loc_twist) + Vector((0.0, 0.0, 1.0)) * math.sin(loc_twist)).normalized()
        v_fold = 0.012 * env * scallop

        c_v = bm.verts.new(pos)
        l_v = bm.verts.new(pos - s_vec * half_w + Vector((0.0, 0.0, v_fold)))
        r_v = bm.verts.new(pos + s_vec * half_w + Vector((0.0, 0.0, v_fold)))
        center_verts.append(c_v)
        left_verts.append(l_v)
        right_verts.append(r_v)

    for i in range(steps):
        bm.faces.new((center_verts[i], center_verts[i + 1], left_verts[i + 1], left_verts[i]))
        bm.faces.new((center_verts[i], right_verts[i], right_verts[i + 1], center_verts[i + 1]))

    # Slight underside thickness isn't needed for top-down 3/4 view; single curved V-fold frond
    # reads crisply and stays ultra lean. Add a tiny stem tab right at the root.
    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=True)


def _create_fern_tuft(
    prefix: str,
    loc_xy: tuple[float, float],
    count: int,
    base_len: float,
    base_height: float,
    az_center: float,
    az_spread: float,
    rng: random.Random,
    mat_fern: bpy.types.Material,
    mat_moss_lt: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    origin = Vector((loc_xy[0], loc_xy[1], 0.012))
    for i in range(count):
        frac = (i / max(1, count - 1)) - 0.5 if count > 1 else 0.0
        az = az_center + frac * az_spread + rng.uniform(-0.18, 0.18)
        length = base_len * rng.uniform(0.76, 1.12)
        height = base_height * rng.uniform(0.80, 1.18)
        width = length * rng.uniform(0.38, 0.46)
        droop = height * rng.uniform(0.28, 0.52)
        twist = rng.uniform(-0.22, 0.22)
        mat = mat_fern if i % 3 != 1 else mat_moss_lt
        _create_fern_frond(
            f"{prefix}_Frond_{i:02d}",
            origin=origin,
            azimuth=az,
            length=length,
            max_width=width,
            peak_height=height,
            droop=droop,
            twist=twist,
            mat=mat,
            parent=parent,
            n_pairs=4,
        )


def _create_buttercup(
    name: str,
    loc_xy: tuple[float, float],
    height: float,
    lean_xy: tuple[float, float],
    rng: random.Random,
    mat_stem: bpy.types.Material,
    mat_petal: bpy.types.Material,
    mat_center: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    """Delicate curved wildflower stem with 5 cupped golden buttercup petals."""
    p0 = Vector((loc_xy[0], loc_xy[1], 0.0))
    p2 = Vector((loc_xy[0] + lean_xy[0], loc_xy[1] + lean_xy[1], height))
    p1 = Vector((loc_xy[0] + lean_xy[0] * 0.35, loc_xy[1] + lean_xy[1] * 0.35, height * 0.62))

    # Slender stem (3 segments, triangular cross-section)
    bm_stem = bmesh.new()
    segs = 3
    prev_ring = None
    for i in range(segs + 1):
        t = i / segs
        pos = _eval_quad_bezier(p0, p1, p2, t)
        r = 0.0045 if i < segs else 0.0032
        ring = [
            bm_stem.verts.new(pos + Vector((math.cos(a) * r, math.sin(a) * r, 0.0)))
            for a in (0.0, math.tau / 3.0, 2.0 * math.tau / 3.0)
        ]
        if prev_ring is not None:
            for j in range(3):
                jn = (j + 1) % 3
                bm_stem.faces.new((prev_ring[j], prev_ring[jn], ring[jn], ring[j]))
        prev_ring = ring
    _finalize_bmesh(bm_stem, f"{name}_Stem", mat_stem, parent=parent, smooth=True)

    # Flower head orientation slightly tilted toward viewer (-Y)
    head_rot = Euler((rng.uniform(0.18, 0.36), rng.uniform(-0.18, 0.18), rng.uniform(0.0, math.tau)), "XYZ").to_matrix()

    bm_pet = bmesh.new()
    petal_r = rng.uniform(0.020, 0.026)
    for pi in range(5):
        a = (pi / 5.0) * math.tau
        fwd = head_rot @ Vector((math.cos(a), math.sin(a), 0.18)).normalized()
        side = head_rot @ Vector((-math.sin(a), math.cos(a), 0.0)).normalized()
        v0 = bm_pet.verts.new(p2 + fwd * 0.003)
        v1 = bm_pet.verts.new(p2 + fwd * (petal_r * 0.62) - side * (petal_r * 0.38) + Vector((0.0, 0.0, 0.004)))
        v2 = bm_pet.verts.new(p2 + fwd * petal_r + Vector((0.0, 0.0, 0.007)))
        v3 = bm_pet.verts.new(p2 + fwd * (petal_r * 0.62) + side * (petal_r * 0.38) + Vector((0.0, 0.0, 0.004)))
        bm_pet.faces.new((v0, v1, v2, v3))
    _finalize_bmesh(bm_pet, f"{name}_Petals", mat_petal, parent=parent, smooth=True)

    # Tiny center dot
    bm_c = bmesh.new()
    bmesh.ops.create_icosphere(bm_c, subdivisions=0, radius=0.0065)
    for v in bm_c.verts:
        v.co += p2 + Vector((0.0, 0.0, 0.003))
    _finalize_bmesh(bm_c, f"{name}_Center", mat_center, parent=parent, smooth=True)


def _build_fence_structure(
    posts: list[PostSpec],
    rail_heights: list[tuple[float, float]],
    rail_sides: list[int],
    rng: random.Random,
    mat_oak: bpy.types.Material,
    mat_rail: bpy.types.Material,
    mat_bark: bpy.types.Material,
    mat_moss: bpy.types.Material,
    mat_moss_lt: bpy.types.Material,
    parent: bpy.types.Object,
) -> None:
    for spec in posts:
        _create_split_post(spec, rng, mat_oak, parent)
        if spec.moss_cap:
            _create_moss_cap(spec, rng, mat_moss, mat_moss_lt, parent)

    n_bays = len(posts) - 1
    for bay in range(n_bays):
        pa = posts[bay]
        pb = posts[bay + 1]
        bay_dir = Vector((pb.base_xy[0] - pa.base_xy[0], pb.base_xy[1] - pa.base_xy[1], 0.0)).normalized()
        bay_perp = Vector((-bay_dir.y, bay_dir.x, 0.0)).normalized()
        # Choose which side of the posts each rail bay hugs (-Y front side preferred for depth).
        side_sign = rail_sides[bay]

        for r_idx, (t_a, t_b) in enumerate(rail_heights):
            ca = _post_world_point(pa, t_a)
            cb = _post_world_point(pb, t_b)
            # Offset rail snugly against post face so it looks lashed instead of buried.
            off_a = bay_perp * (side_sign * (pa.radius_y * 0.78 + 0.015))
            off_b = bay_perp * (side_sign * (pb.radius_y * 0.78 + 0.015))
            p_start = ca + off_a
            p_end = cb + off_b

            ov_start = rng.uniform(0.085, 0.115) if bay == 0 else rng.uniform(0.055, 0.075)
            ov_end = rng.uniform(0.085, 0.115) if bay == n_bays - 1 else rng.uniform(0.055, 0.075)
            sag = rng.uniform(0.018, 0.032) if r_idx == 1 else rng.uniform(0.012, 0.024)
            warp_y = rng.uniform(-0.012, 0.012)
            half_h = 0.031 if r_idx == 1 else 0.028
            half_d = 0.021

            _, r_at_a, r_at_b = _create_split_rail(
                f"Rail_Bay{bay}_{r_idx}",
                p_start=p_start,
                p_end=p_end,
                sag=sag,
                warp_y=warp_y,
                half_h=half_h,
                half_d=half_d,
                overhang_start=ov_start,
                overhang_end=ov_end,
                rng=rng,
                mat=mat_rail,
                parent=parent,
                steps=5,
            )

            # Lashing collars & tiny notched wooden pegs at both post junctions.
            _create_lashing_collar(
                f"Lash_Bay{bay}_{r_idx}_A",
                post_center=ca,
                rail_center=r_at_a,
                rail_dir=bay_dir,
                post_radius=max(pa.radius_x, pa.radius_y),
                mat=mat_bark,
                parent=parent,
                add_peg=(r_idx == 1 or bay % 2 == 0),
            )
            _create_lashing_collar(
                f"Lash_Bay{bay}_{r_idx}_B",
                post_center=cb,
                rail_center=r_at_b,
                rail_dir=bay_dir,
                post_radius=max(pb.radius_x, pb.radius_y),
                mat=mat_bark,
                parent=parent,
                add_peg=(r_idx == 1 or bay == n_bays - 1),
            )


def build_variant_0(root: bpy.types.Object, rng: random.Random) -> None:
    """4-post winding double-rail woodland fence run (~1.80 wide, ~0.49 high)."""
    mat_oak = get_mat("Oak")
    mat_rail = get_mat("OakLight")
    mat_bark = get_mat("Bark")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_fern = get_mat("FernGreen")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_flower_b = get_mat("FlowerB")

    posts = [
        PostSpec(
            name="Post_00",
            base_xy=(-0.74, -0.05),
            height=0.45,
            radius_x=0.048,
            radius_y=0.044,
            tilt_x=math.radians(2.8),
            tilt_y=math.radians(-4.6),
            yaw=math.radians(11.0),
            bow_xy=(-0.012, 0.008),
            top_slope_x=0.26,
            top_slope_y=0.10,
            moss_cap=True,
        ),
        PostSpec(
            name="Post_01",
            base_xy=(-0.25, 0.06),
            height=0.49,
            radius_x=0.052,
            radius_y=0.046,
            tilt_x=math.radians(-3.2),
            tilt_y=math.radians(3.4),
            yaw=math.radians(-14.0),
            bow_xy=(0.010, -0.010),
            top_slope_x=-0.22,
            top_slope_y=0.14,
            moss_cap=False,
        ),
        PostSpec(
            name="Post_02",
            base_xy=(0.26, -0.04),
            height=0.43,
            radius_x=0.049,
            radius_y=0.045,
            tilt_x=math.radians(3.6),
            tilt_y=math.radians(-3.0),
            yaw=math.radians(8.0),
            bow_xy=(-0.008, 0.006),
            top_slope_x=0.24,
            top_slope_y=-0.12,
            moss_cap=True,
        ),
        PostSpec(
            name="Post_03",
            base_xy=(0.74, 0.05),
            height=0.47,
            radius_x=0.050,
            radius_y=0.046,
            tilt_x=math.radians(-2.2),
            tilt_y=math.radians(5.2),
            yaw=math.radians(-9.0),
            bow_xy=(0.012, 0.008),
            top_slope_x=-0.28,
            top_slope_y=0.09,
            moss_cap=False,
        ),
    ]

    rail_heights = [
        (0.30, 0.34),  # lower split rail
        (0.71, 0.67),  # upper split rail
    ]
    # Alternate slight front/back hug for handmade crooked character.
    rail_sides = [-1, 1, -1]

    _build_fence_structure(
        posts=posts,
        rail_heights=rail_heights,
        rail_sides=rail_sides,
        rng=rng,
        mat_oak=mat_oak,
        mat_rail=mat_rail,
        mat_bark=mat_bark,
        mat_moss=mat_moss,
        mat_moss_lt=mat_moss_lt,
        parent=root,
    )

    # Left end mossy stone & arching woodland fern vignette.
    _create_ground_moss_pad("MossPad_Left", 0.21, 0.16, 0.042, (-0.71, -0.07), rng, mat_moss, root)
    _create_ground_moss_pad("MossPad_LeftLit", 0.11, 0.09, 0.048, (-0.63, -0.10), rng, mat_moss_lt, root, segs=8)
    _create_grounded_stone("Stone_LeftMain", (0.115, 0.088, 0.082), (-0.66, -0.13), -0.35, rng, mat_stone_a, root, subdiv=1)
    _create_grounded_stone("Stone_LeftSmall", (0.062, 0.052, 0.044), (-0.55, -0.16), 0.52, rng, mat_stone_b, root, subdiv=1)
    _create_fern_tuft(
        "FernLeft",
        loc_xy=(-0.78, -0.11),
        count=5,
        base_len=0.26,
        base_height=0.22,
        az_center=-math.pi * 0.68,
        az_spread=math.pi * 1.15,
        rng=rng,
        mat_fern=mat_fern,
        mat_moss_lt=mat_moss_lt,
        parent=root,
    )

    # Right end modest grounding pebble & small fern sprig.
    _create_ground_moss_pad("MossPad_Right", 0.15, 0.12, 0.032, (0.71, 0.02), rng, mat_moss, root, segs=8)
    _create_grounded_stone("Stone_RightSmall", (0.078, 0.064, 0.052), (0.67, -0.05), 0.28, rng, mat_stone_b, root, subdiv=1)
    _create_fern_tuft(
        "FernRight",
        loc_xy=(0.76, -0.03),
        count=3,
        base_len=0.20,
        base_height=0.17,
        az_center=-math.pi * 0.30,
        az_spread=math.pi * 0.72,
        rng=rng,
        mat_fern=mat_fern,
        mat_moss_lt=mat_moss_lt,
        parent=root,
    )

    # Single tiny cheerful buttercup peeking beside the left stone.
    _create_buttercup(
        "Buttercup_00",
        loc_xy=(-0.59, -0.14),
        height=0.135,
        lean_xy=(0.02, -0.04),
        rng=rng,
        mat_stem=mat_moss_lt,
        mat_petal=mat_flower_b,
        mat_center=mat_oak,
        parent=root,
    )


def build_variant_1(root: bpy.types.Object, rng: random.Random) -> None:
    """Shorter 3-post corner-angled rustic fence with mossy stone & wildflowers (~1.58 wide, ~0.50 high)."""
    mat_oak = get_mat("Oak")
    mat_rail = get_mat("OakLight")
    mat_bark = get_mat("Bark")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_fern = get_mat("FernGreen")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_flower_b = get_mat("FlowerB")

    posts = [
        PostSpec(
            name="Post_00",
            base_xy=(-0.66, -0.17),
            height=0.43,
            radius_x=0.049,
            radius_y=0.045,
            tilt_x=math.radians(3.4),
            tilt_y=math.radians(-4.8),
            yaw=math.radians(22.0),
            bow_xy=(-0.010, -0.008),
            top_slope_x=0.25,
            top_slope_y=0.12,
            moss_cap=False,
        ),
        PostSpec(
            name="Post_01",
            base_xy=(0.02, 0.19),
            height=0.50,
            radius_x=0.058,
            radius_y=0.054,
            tilt_x=math.radians(-2.4),
            tilt_y=math.radians(2.8),
            yaw=math.radians(-8.0),
            bow_xy=(0.008, 0.010),
            top_slope_x=-0.20,
            top_slope_y=-0.15,
            moss_cap=True,
        ),
        PostSpec(
            name="Post_02",
            base_xy=(0.68, -0.14),
            height=0.44,
            radius_x=0.050,
            radius_y=0.046,
            tilt_x=math.radians(2.6),
            tilt_y=math.radians(5.4),
            yaw=math.radians(-24.0),
            bow_xy=(0.011, -0.007),
            top_slope_x=-0.28,
            top_slope_y=0.10,
            moss_cap=True,
        ),
    ]

    rail_heights = [
        (0.32, 0.30),
        (0.69, 0.72),
    ]
    rail_sides = [-1, -1]

    _build_fence_structure(
        posts=posts,
        rail_heights=rail_heights,
        rail_sides=rail_sides,
        rng=rng,
        mat_oak=mat_oak,
        mat_rail=mat_rail,
        mat_bark=mat_bark,
        mat_moss=mat_moss,
        mat_moss_lt=mat_moss_lt,
        parent=root,
    )

    # Rich mossy stone & fern pocket nestled inside the corner bend.
    _create_ground_moss_pad("MossPad_Corner", 0.28, 0.20, 0.048, (0.01, 0.09), rng, mat_moss, root, segs=12)
    _create_ground_moss_pad("MossPad_CornerLit", 0.14, 0.11, 0.054, (0.08, 0.05), rng, mat_moss_lt, root, segs=8)
    _create_grounded_stone("Stone_CornerMain", (0.140, 0.102, 0.096), (-0.06, 0.02), 0.24, rng, mat_stone_a, root, subdiv=1)
    _create_grounded_stone("Stone_CornerMid", (0.088, 0.072, 0.062), (0.09, -0.01), -0.48, rng, mat_stone_b, root, subdiv=1)
    _create_grounded_stone("Stone_CornerChip", (0.052, 0.044, 0.036), (-0.18, -0.03), 0.75, rng, mat_stone_b, root, subdiv=0)

    _create_fern_tuft(
        "FernCorner",
        loc_xy=(0.02, 0.07),
        count=5,
        base_len=0.28,
        base_height=0.23,
        az_center=-math.pi * 0.50,
        az_spread=math.pi * 1.15,
        rng=rng,
        mat_fern=mat_fern,
        mat_moss_lt=mat_moss_lt,
        parent=root,
    )

    # Cluster of 3 golden buttercup wildflowers tucked beside the mossy stones.
    flower_specs = [
        ("Buttercup_00", (-0.13, -0.05), 0.15, (-0.03, -0.05)),
        ("Buttercup_01", (0.15, -0.04), 0.13, (0.03, -0.04)),
        ("Buttercup_02", (0.11, -0.08), 0.105, (0.01, -0.03)),
    ]
    for f_name, f_xy, f_h, f_lean in flower_specs:
        _create_buttercup(
            f_name,
            loc_xy=f_xy,
            height=f_h,
            lean_xy=f_lean,
            rng=rng,
            mat_stem=mat_moss_lt,
            mat_petal=mat_flower_b,
            mat_center=mat_oak,
            parent=root,
        )

    # Small grounding pebble at right end post.
    _create_ground_moss_pad("MossPad_EndR", 0.12, 0.10, 0.028, (0.65, -0.15), rng, mat_moss, root, segs=8)
    _create_grounded_stone("Stone_EndR", (0.068, 0.054, 0.044), (0.62, -0.21), -0.22, rng, mat_stone_a, root, subdiv=1)


def _clamp_ground_and_footprint(max_footprint: float) -> None:
    bpy.context.view_layer.update()
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        return
    min_x = min_y = min_z = float("inf")
    max_x = max_y = float("-inf")
    for obj in meshes:
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wp = mw @ v.co
            min_x = min(min_x, wp.x)
            max_x = max(max_x, wp.x)
            min_y = min(min_y, wp.y)
            max_y = max(max_y, wp.y)
            min_z = min(min_z, wp.z)

    dz = -min_z
    span_x = max_x - min_x
    span_y = max_y - min_y
    fp = max(span_x, span_y)
    scale_f = (max_footprint / fp) if fp > max_footprint else 1.0

    for obj in meshes:
        obj.location.z += dz
        if scale_f < 1.0:
            obj.scale *= scale_f
            obj.location.x *= scale_f
            obj.location.y *= scale_f
            obj.location.z *= scale_f
    bpy.context.view_layer.update()


def build_crooked_fence(variant: int = 0, skip_preview: bool = False) -> None:
    reset_scene()
    asset_id = "crooked_fence" if variant == 0 else "crooked_fence_v1"
    rng = random.Random(4209 + variant * 131)
    root = create_root(f"{asset_id}_Root")

    if variant == 0:
        build_variant_0(root, rng)
    else:
        build_variant_1(root, rng)

    _clamp_ground_and_footprint(MAX_FOOTPRINT)

    export_asset(
        asset_id=asset_id,
        asset_class=ASSET_CLASS,
        root=root,
        variant=variant,
    )
    render_asset_preview(
        asset_id=asset_id,
        skip_preview=skip_preview,
        ground_mat_name="GrassBase",
        resolution=(640, 480),
    )


if __name__ == "__main__":
    args = parse_args()
    build_crooked_fence(variant=args.variant, skip_preview=args.skip_preview)
