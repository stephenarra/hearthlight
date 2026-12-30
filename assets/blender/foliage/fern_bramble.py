"""
Unfaded Wood procedural storybook woodland fern & berry bramble undergrowth (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/foliage/fern_bramble.py -- [--variant 0|1] [--skip-preview]

Variants:
  0 -> fern_bramble     (lush spreading fern & berry mound)
  1 -> fern_bramble_v1  (lower arching bramble thicket with richer berry clusters)
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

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
MAX_FOOTPRINT = 1.15


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(
        description="Build Unfaded Wood woodland fern & berry bramble undergrowth GLB."
    )
    parser.add_argument(
        "--variant",
        type=int,
        default=0,
        choices=[0, 1],
        help="Silhouette variant: 0 = lush fern mound, 1 = lower bramble thicket.",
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


def _create_moss_hummock(
    name: str,
    rx: float,
    ry: float,
    height: float,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    loc: tuple[float, float, float] = (0.0, 0.0, 0.0),
    segs: int = 16,
) -> bpy.types.Object:
    """Organic scalloped mossy hummock resting flush on z = 0.0."""
    bm = bmesh.new()
    cx, cy, cz = loc
    top_center = bm.verts.new((cx, cy, cz + height))
    bot_center = bm.verts.new((cx, cy, 0.0))

    ring_inner = []
    ring_mid = []
    ring_bot = []

    phase = rng.uniform(0.0, math.tau)
    for i in range(segs):
        a = (i / segs) * math.tau
        wobble = (
            1.0
            + 0.09 * math.sin(a * 3.0 + phase)
            + 0.05 * math.cos(a * 5.0 - phase * 0.7)
        )
        ca = math.cos(a) * wobble
        sa = math.sin(a) * wobble
        bump = 1.0 + 0.08 * math.sin(a * 2.0 + phase * 1.3)
        ring_inner.append(
            bm.verts.new((cx + ca * rx * 0.48, cy + sa * ry * 0.48, cz + height * 0.90 * bump))
        )
        ring_mid.append(
            bm.verts.new((cx + ca * rx * 0.82, cy + sa * ry * 0.82, cz + height * 0.56))
        )
        ring_bot.append(bm.verts.new((cx + ca * rx, cy + sa * ry, 0.0)))

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_center, ring_inner[i], ring_inner[ni]))
        bm.faces.new((ring_inner[i], ring_mid[i], ring_mid[ni], ring_inner[ni]))
        bm.faces.new((ring_mid[i], ring_bot[i], ring_bot[ni], ring_mid[ni]))
        bm.faces.new((bot_center, ring_bot[ni], ring_bot[i]))

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=True)


def _create_grounded_pebble(
    name: str,
    scale: tuple[float, float, float],
    loc_xy: tuple[float, float],
    yaw: float,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    subdiv: int = 1,
) -> bpy.types.Object:
    """Organic stone pebble whose bottom sits cleanly flush at z = 0.0."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    sx, sy, sz = scale
    rot_m = Matrix.Rotation(yaw, 3, "Z")

    for v in bm.verts:
        jitter = 1.0 + rng.uniform(-0.14, 0.14)
        p = Vector((v.co.x * sx * jitter, v.co.y * sy * jitter, v.co.z * sz * jitter))
        # Flatten the base slightly so the stone looks nestled in moss.
        if p.z < -sz * 0.35:
            p.z = -sz * 0.35
        v.co = rot_m @ p

    min_z = min(v.co.z for v in bm.verts)
    offset = Vector((loc_xy[0], loc_xy[1], -min_z))
    for v in bm.verts:
        v.co += offset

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
    sway: float,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    n_pairs: int = 6,
    min_z: float = 0.11,
) -> bpy.types.Object:
    """
    Build a sculptural 3D arching woodland fern frond with a slender curved rachis
    and tapered pairs of angled, slightly cupped diamond pinnae leaflets.

    Guarantees rich 3D silhouette from BOTH high 3/4 view AND side view while
    keeping tips cleanly above `min_z` so the mossy base remains flush on z = 0.0.
    """
    bm = bmesh.new()
    dir_xy = Vector((math.cos(azimuth), math.sin(azimuth), 0.0))
    perp_xy = Vector((-math.sin(azimuth), math.cos(azimuth), 0.0))
    up = Vector((0.0, 0.0, 1.0))

    def spine_pos(t: float) -> Vector:
        # Sweeping outward arc: rises gracefully, crests near t=0.52, gently nods at tip.
        reach = length * (t - 0.08 * (t ** 2.2))
        arch_z = peak_height * math.sin(t * math.pi * 0.78) - droop * (t ** 2.4)
        side_off = sway * math.sin(t * math.pi)
        p = origin + dir_xy * reach + perp_xy * side_off + up * arch_z
        if p.z < min_z and t > 0.15:
            p.z = min_z
        return p

    def spine_frame(t: float) -> tuple[Vector, Vector, Vector, Vector]:
        p = spine_pos(t)
        p2 = spine_pos(min(1.0, t + 0.03))
        tang = (p2 - p)
        if tang.length < 1e-5:
            tang = dir_xy.copy()
        else:
            tang.normalize()
        roll = twist * t
        right = tang.cross(up)
        if right.length < 1e-4:
            right = perp_xy.copy()
        else:
            right.normalize()
        local_up = right.cross(tang).normalized()
        cr, sr = math.cos(roll), math.sin(roll)
        right_r = (right * cr + local_up * sr).normalized()
        up_r = (-right * sr + local_up * cr).normalized()
        return p, tang, right_r, up_r

    # 1. Slender tapered triangular rachis (midrib stem) along the arch.
    stem_segs = n_pairs + 1
    stem_rings: list[tuple[bmesh.types.BMVert, ...]] = []
    for i in range(stem_segs):
        t = i / stem_segs
        p, _tang, right_r, up_r = spine_frame(t)
        r = max(0.004, 0.0095 * (1.0 - 0.58 * t))
        v0 = bm.verts.new(p + up_r * r)
        v1 = bm.verts.new(p + right_r * r * 0.9 - up_r * r * 0.55)
        v2 = bm.verts.new(p - right_r * r * 0.9 - up_r * r * 0.55)
        stem_rings.append((v0, v1, v2))
    v_tip = bm.verts.new(spine_pos(1.0))

    for i in range(len(stem_rings) - 1):
        a, b = stem_rings[i], stem_rings[i + 1]
        for k in range(3):
            nk = (k + 1) % 3
            bm.faces.new((a[k], a[nk], b[nk], b[k]))
    rl = stem_rings[-1]
    for k in range(3):
        nk = (k + 1) % 3
        bm.faces.new((rl[k], rl[nk], v_tip))

    # 2. Pairs of sculpted angled diamond pinnae leaflets tapering gracefully toward the tip.
    def add_leaflet(
        base: Vector,
        out_dir: Vector,
        fwd_dir: Vector,
        up_dir: Vector,
        l_len: float,
        l_wid: float,
    ) -> None:
        # 5-vert slightly cupped folded diamond (top ridge + thin underside face = 4 tris, zero backfaces).
        v_base = bm.verts.new(base)
        v_left = bm.verts.new(base + out_dir * (l_len * 0.44) - fwd_dir * (l_wid * 0.5) + up_dir * (l_wid * 0.16))
        v_right = bm.verts.new(base + out_dir * (l_len * 0.44) + fwd_dir * (l_wid * 0.5) + up_dir * (l_wid * 0.16))
        v_apex = bm.verts.new(base + out_dir * l_len - up_dir * (l_len * 0.08))
        v_mid_top = bm.verts.new(base + out_dir * (l_len * 0.46) + up_dir * (l_wid * 0.06))
        # Upper sculpted surface (4 tris)
        bm.faces.new((v_base, v_right, v_mid_top))
        bm.faces.new((v_right, v_apex, v_mid_top))
        bm.faces.new((v_apex, v_left, v_mid_top))
        bm.faces.new((v_left, v_base, v_mid_top))

    for i in range(n_pairs):
        t = 0.17 + (i / max(1, n_pairs - 1)) * 0.71
        p, tang, right_r, up_r = spine_frame(t)
        # Classic fern taper: widest around 1/3 up the frond, gracefully narrowing to the tip.
        env = math.sin(((t - 0.08) / 0.96) * math.pi) ** 0.72
        l_len = max_width * 0.60 * env * rng.uniform(0.93, 1.07)
        l_wid = l_len * 0.64
        sweep_fwd = 0.36 + 0.18 * t  # pinnae angle forward more sharply near the tip
        dihedral = 0.24 - 0.10 * t    # subtle upward V-cup for crisp silhouette

        for sign in (-1.0, 1.0):
            out_dir = (right_r * sign + tang * sweep_fwd + up_r * dihedral).normalized()
            fwd_dir = tang.cross(up_r)
            fwd_dir = (out_dir.cross(up_r)).normalized() * (-sign)
            # Slightly offset alternate leaflets along the rachis for organic charm.
            stagger = 0.012 if (i % 2 == 0 and sign > 0) else 0.0
            add_leaflet(p + tang * stagger, out_dir, tang, up_r, l_len, l_wid)

    # Terminal tip leaflet so the frond ends in a crisp natural point.
    p_end, tang_end, right_end, up_end = spine_frame(0.92)
    add_leaflet(p_end, tang_end, right_end, up_end, max_width * 0.28, max_width * 0.16)

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=False)


def _create_fiddlehead_shoot(
    name: str,
    origin: Vector,
    azimuth: float,
    height: float,
    curl_radius: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    """Young curled fern fiddlehead unfurling from the center crown."""
    bm = bmesh.new()
    dir_xy = Vector((math.cos(azimuth), math.sin(azimuth), 0.0))
    perp_xy = Vector((-math.sin(azimuth), math.cos(azimuth), 0.0))
    up = Vector((0.0, 0.0, 1.0))

    pts: list[Vector] = []
    # Rising stem.
    for i in range(4):
        t = i / 3.0
        pts.append(origin + dir_xy * (0.04 * t) + up * (height * t))
    # Tightening spiral curl at the top.
    curl_center = pts[-1] + dir_xy * curl_radius
    for i in range(1, 6):
        a = math.pi + (i / 5.0) * (math.pi * 1.35)
        r = curl_radius * (1.0 - 0.11 * i)
        pts.append(curl_center + dir_xy * (math.cos(a) * r) + up * (math.sin(a) * r))

    verts_ring = 4
    rings: list[list[bmesh.types.BMVert]] = []
    for idx, p in enumerate(pts):
        t = idx / (len(pts) - 1)
        if idx < len(pts) - 1:
            tang = (pts[idx + 1] - p).normalized()
        else:
            tang = (p - pts[idx - 1]).normalized()
        side = perp_xy
        normal = tang.cross(side).normalized()
        radius = 0.011 * (1.0 - 0.45 * t)
        if idx >= 4:
            radius *= 1.15
        ring = []
        for k in range(verts_ring):
            ang = (k / verts_ring) * math.tau
            offset = (side * math.cos(ang) + normal * math.sin(ang)) * radius
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    bm.faces.new(rings[0][::-1])
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(verts_ring):
            nk = (k + 1) % verts_ring
            bm.faces.new((a[k], a[nk], b[nk], b[k]))
    bm.faces.new(rings[-1])

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=True)


def _eval_cubic_bezier(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    return (
        p0 * (u ** 3)
        + p1 * (3.0 * u * u * t)
        + p2 * (3.0 * u * t * t)
        + p3 * (t ** 3)
    )


def _eval_cubic_tangent(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    d = (
        (p1 - p0) * (3.0 * u * u)
        + (p2 - p1) * (6.0 * u * t)
        + (p3 - p2) * (3.0 * t * t)
    )
    if d.length < 1e-5:
        return Vector((1.0, 0.0, 0.0))
    return d.normalized()


def _create_bramble_cane(
    name: str,
    p0: Vector,
    p1: Vector,
    p2: Vector,
    p3: Vector,
    r_base: float,
    r_tip: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    steps: int = 10,
    radial_verts: int = 5,
    thorn_ts: tuple[float, ...] = (0.24, 0.44, 0.64, 0.80),
) -> bpy.types.Object:
    """Swept looping thorny bramble cane with compact sculptural thorns."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    up = Vector((0.0, 0.0, 1.0))

    prev_right = None
    for i in range(steps + 1):
        t = i / steps
        pos = _eval_cubic_bezier(p0, p1, p2, p3, t)
        tang = _eval_cubic_tangent(p0, p1, p2, p3, t)
        right = tang.cross(up)
        if right.length < 1e-4:
            right = Vector((1.0, 0.0, 0.0))
        else:
            right.normalize()
        if prev_right is not None and right.dot(prev_right) < 0.0:
            right = -right
        prev_right = right
        normal = right.cross(tang).normalized()

        radius = r_base * (1.0 - t) + r_tip * t
        ring = []
        for k in range(radial_verts):
            ang = (k / radial_verts) * math.tau
            offset = (right * math.cos(ang) + normal * math.sin(ang)) * radius
            ring.append(bm.verts.new(pos + offset))
        rings.append(ring)

    bm.faces.new(rings[0][::-1])
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(radial_verts):
            nk = (k + 1) % radial_verts
            bm.faces.new((a[k], a[nk], b[nk], b[k]))
    bm.faces.new(rings[-1])

    # Add small readable storybook thorns along the outer arc of the cane.
    for idx, t in enumerate(thorn_ts):
        pos = _eval_cubic_bezier(p0, p1, p2, p3, t)
        tang = _eval_cubic_tangent(p0, p1, p2, p3, t)
        right = tang.cross(up)
        if right.length < 1e-4:
            right = Vector((1.0, 0.0, 0.0))
        else:
            right.normalize()
        normal = right.cross(tang).normalized()

        side_sign = 1.0 if idx % 2 == 0 else -1.0
        thorn_dir = (normal * 0.72 + right * (0.68 * side_sign) - tang * 0.28).normalized()
        thorn_ortho = tang.cross(thorn_dir).normalized()
        base_center = pos + thorn_dir * (r_base * 0.55)
        thorn_len = 0.030
        thorn_r = 0.0085

        b0 = bm.verts.new(base_center + tang * thorn_r)
        b1 = bm.verts.new(base_center - tang * thorn_r + thorn_ortho * thorn_r * 0.85)
        b2 = bm.verts.new(base_center - tang * thorn_r - thorn_ortho * thorn_r * 0.85)
        tip = bm.verts.new(base_center + thorn_dir * thorn_len)
        bm.faces.new((b0, b1, tip))
        bm.faces.new((b1, b2, tip))
        bm.faces.new((b2, b0, tip))

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=True)


def _create_leaf_cluster_puff(
    name: str,
    center: Vector,
    forward: Vector,
    scale: float,
    rng: random.Random,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    count: int = 3,
) -> bpy.types.Object:
    """Crisp angled 3-leaf bramble trefoil rosette anchored directly onto a cane."""
    bm = bmesh.new()
    up = Vector((0.0, 0.0, 1.0))
    fwd = forward.normalized()
    right = fwd.cross(up)
    if right.length < 1e-4:
        right = Vector((1.0, 0.0, 0.0))
    else:
        right.normalize()
    local_up = right.cross(fwd).normalized()

    # Three small fanned diamond leaves attached cleanly to the cane node.
    leaf_specs = [
        (right * 0.85 + fwd * 0.45 + local_up * 0.25, 1.05, 0.62),
        (-right * 0.85 + fwd * 0.45 + local_up * 0.22, 0.98, 0.58),
        (fwd * 0.95 + local_up * 0.35, 1.12, 0.64),
    ][:count]

    for d_raw, l_mul, w_mul in leaf_specs:
        d = d_raw.normalized()
        side = d.cross(local_up)
        if side.length < 1e-4:
            side = right.copy()
        else:
            side.normalize()
        n = side.cross(d).normalized()
        ll = scale * 1.45 * l_mul * rng.uniform(0.92, 1.08)
        lw = scale * 0.90 * w_mul * rng.uniform(0.92, 1.08)

        vb = bm.verts.new(center)
        vl = bm.verts.new(center + d * (ll * 0.45) - side * (lw * 0.5) + n * (lw * 0.14))
        vr = bm.verts.new(center + d * (ll * 0.45) + side * (lw * 0.5) + n * (lw * 0.14))
        vt = bm.verts.new(center + d * ll - n * (ll * 0.10))
        vm = bm.verts.new(center + d * (ll * 0.46) + n * (lw * 0.05))
        bm.faces.new((vb, vr, vm))
        bm.faces.new((vr, vt, vm))
        bm.faces.new((vt, vl, vm))
        bm.faces.new((vl, vb, vm))

    return _finalize_bmesh(bm, name, mat, parent=parent, smooth=False)


def _create_berry_cluster(
    name: str,
    anchor: Vector,
    out_dir: Vector,
    berry_count: int,
    berry_radius: float,
    rng: random.Random,
    berry_mat: bpy.types.Material,
    stem_mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """
    Compact 3–4 berry cluster connected to its cane anchor by a short Bark pedicel stem,
    pushed clearly outside nearby leaf puffs so the berries read brightly against the greens.
    """
    up = Vector((0.0, 0.0, 1.0))
    out = out_dir.normalized()
    right = out.cross(up)
    if right.length < 1e-4:
        right = Vector((1.0, 0.0, 0.0))
    else:
        right.normalize()
    local_up = right.cross(out).normalized()

    # Short visible stem from cane surface out to the cluster hub.
    stem_len = berry_radius * 1.45
    hub = anchor + out * stem_len

    stem_bm = bmesh.new()
    stem_r = 0.0055
    s0 = []
    s1 = []
    for k in range(4):
        ang = (k / 4) * math.tau
        off = (right * math.cos(ang) + local_up * math.sin(ang)) * stem_r
        s0.append(stem_bm.verts.new(anchor + off))
        s1.append(stem_bm.verts.new(hub + off * 0.72))
    for k in range(4):
        nk = (k + 1) % 4
        stem_bm.faces.new((s0[k], s0[nk], s1[nk], s1[k]))
    stem_bm.faces.new(s1)
    stem_obj = _finalize_bmesh(stem_bm, f"{name}_Stem", stem_mat, parent=parent, smooth=True)

    # Tight overlapping cluster offsets relative to hub so no berry ever floats.
    if berry_count <= 3:
        rel_offsets = [
            (0.0, 0.0, 0.55),
            (-0.68, 0.42, -0.35),
            (0.68, 0.42, -0.35),
        ]
    else:
        rel_offsets = [
            (0.0, 0.35, 0.62),
            (-0.68, 0.30, -0.25),
            (0.68, 0.30, -0.25),
            (0.0, -0.25, -0.78),
        ]

    berry_bm = bmesh.new()
    for ox, oy, oz in rel_offsets[:berry_count]:
        r = berry_radius * rng.uniform(0.92, 1.08)
        b_center = (
            hub
            + right * (ox * berry_radius * 0.92)
            + out * (oy * berry_radius * 0.85)
            + local_up * (oz * berry_radius * 0.88)
        )
        sub_bm = bmesh.new()
        bmesh.ops.create_icosphere(sub_bm, subdivisions=0, radius=r)
        for v in sub_bm.verts:
            # Slightly plump vertical drupelet silhouette.
            v.co = b_center + Vector((v.co.x, v.co.y, v.co.z * 1.06))
        vert_map = [berry_bm.verts.new(v.co) for v in sub_bm.verts]
        for f in sub_bm.faces:
            berry_bm.faces.new([vert_map[v.index] for v in f.verts])
        sub_bm.free()

    berry_obj = _finalize_bmesh(berry_bm, name, berry_mat, parent=parent, smooth=True)
    return berry_obj, stem_obj


def build_variant_0(root: bpy.types.Object, rng: random.Random) -> None:
    """Variant 0 ('fern_bramble'): lush spreading fern & berry mound."""
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_fern = get_mat("FernGreen")
    mat_leaf = get_mat("Leaf")
    mat_bark = get_mat("Bark")
    mat_berry = get_mat("BrambleBerry")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")

    # 1. Grounded organic mossy hummock base flush on z = 0.0.
    _create_moss_hummock(
        "MossHummock_Main", rx=0.33, ry=0.29, height=0.105, rng=rng, mat=mat_moss, parent=root, segs=16
    )
    _create_moss_hummock(
        "MossHummock_Accent",
        rx=0.19,
        ry=0.16,
        height=0.072,
        rng=rng,
        mat=mat_moss_lt,
        parent=root,
        loc=(-0.14, -0.10, 0.0),
        segs=10,
    )

    # Small mossy pebble nestled at the front-left edge.
    _create_grounded_pebble(
        "EdgePebble_A",
        scale=(0.092, 0.074, 0.052),
        loc_xy=(-0.22, -0.17),
        yaw=0.42,
        rng=rng,
        mat=mat_stone_a,
        parent=root,
        subdiv=1,
    )
    _create_grounded_pebble(
        "EdgePebble_B",
        scale=(0.050, 0.044, 0.030),
        loc_xy=(-0.15, -0.22),
        yaw=-0.55,
        rng=rng,
        mat=mat_stone_b,
        parent=root,
        subdiv=0,
    )

    # 2. Lush radiating 3D fern fronds (12 fronds: 8 sweeping outer + 4 bright inner + 2 fiddleheads).
    outer_count = 8
    for i in range(outer_count):
        base_az = (i / outer_count) * math.tau + 0.18
        az = base_az + rng.uniform(-0.12, 0.12)
        length = rng.uniform(0.45, 0.53)
        width = rng.uniform(0.19, 0.23)
        peak_h = rng.uniform(0.24, 0.31)
        droop = rng.uniform(0.06, 0.11)
        twist = rng.uniform(-0.18, 0.18)
        sway = rng.uniform(-0.035, 0.035)
        origin = Vector((math.cos(az) * 0.055, math.sin(az) * 0.055, 0.078))
        _create_fern_frond(
            f"FernOuter_{i:02d}",
            origin=origin,
            azimuth=az,
            length=length,
            max_width=width,
            peak_height=peak_h,
            droop=droop,
            twist=twist,
            sway=sway,
            rng=rng,
            mat=mat_fern if i % 4 != 2 else mat_moss_lt,
            parent=root,
            n_pairs=6,
            min_z=0.14,
        )

    inner_count = 4
    for i in range(inner_count):
        az = (i / inner_count) * math.tau + 0.58 + rng.uniform(-0.14, 0.14)
        length = rng.uniform(0.32, 0.37)
        width = rng.uniform(0.16, 0.19)
        peak_h = rng.uniform(0.32, 0.39)
        droop = rng.uniform(0.03, 0.07)
        twist = rng.uniform(-0.16, 0.16)
        sway = rng.uniform(-0.025, 0.025)
        origin = Vector((math.cos(az) * 0.028, math.sin(az) * 0.028, 0.095))
        _create_fern_frond(
            f"FernInner_{i:02d}",
            origin=origin,
            azimuth=az,
            length=length,
            max_width=width,
            peak_height=peak_h,
            droop=droop,
            twist=twist,
            sway=sway,
            rng=rng,
            mat=mat_moss_lt if i % 2 == 0 else mat_fern,
            parent=root,
            n_pairs=5,
            min_z=0.22,
        )

    # Curled young fiddlehead shoots rising from the crown.
    for i, az in enumerate((2.15, -0.78)):
        _create_fiddlehead_shoot(
            f"Fiddlehead_{i:02d}",
            origin=Vector((math.cos(az) * 0.04, math.sin(az) * 0.04, 0.088)),
            azimuth=az,
            height=0.22 + 0.04 * i,
            curl_radius=0.032,
            mat=mat_moss_lt,
            parent=root,
        )

    # 3. Three graceful looping thorny bramble canes with leaf puffs & bold berry clusters.
    cane_specs = [
        # (p0, p1, p2, p3, berry_ts, leaf_ts)
        (
            Vector((-0.14, 0.06, 0.04)),
            Vector((-0.08, -0.18, 0.56)),
            Vector((0.26, -0.34, 0.44)),
            Vector((0.36, -0.16, 0.012)),
            (0.42, 0.64),
            (0.32, 0.56),
        ),
        (
            Vector((0.10, -0.06, 0.04)),
            Vector((0.32, -0.02, 0.50)),
            Vector((0.34, 0.30, 0.38)),
            Vector((0.18, 0.36, 0.012)),
            (0.48,),
            (0.36, 0.66),
        ),
        (
            Vector((0.06, 0.14, 0.04)),
            Vector((-0.24, 0.28, 0.49)),
            Vector((-0.44, 0.06, 0.34)),
            Vector((-0.36, -0.12, 0.012)),
            (0.46,),
            (0.34, 0.62),
        ),
    ]

    leaf_idx = 0
    berry_idx = 0
    for c_idx, (p0, p1, p2, p3, berry_ts, leaf_ts) in enumerate(cane_specs):
        _create_bramble_cane(
            f"BrambleCane_{c_idx:02d}",
            p0,
            p1,
            p2,
            p3,
            r_base=0.0155,
            r_tip=0.0085,
            mat=mat_bark,
            parent=root,
            steps=8,
            radial_verts=5,
            thorn_ts=(0.24, 0.46, 0.68),
        )
        for lt in leaf_ts:
            pos = _eval_cubic_bezier(p0, p1, p2, p3, lt)
            tang = _eval_cubic_tangent(p0, p1, p2, p3, lt)
            mat_l = mat_leaf if leaf_idx % 2 == 0 else mat_moss_lt
            _create_leaf_cluster_puff(
                f"LeafPuff_{leaf_idx:02d}",
                center=pos,
                forward=tang,
                scale=0.068,
                rng=rng,
                mat=mat_l,
                parent=root,
                count=3,
            )
            leaf_idx += 1

        for bt in berry_ts:
            pos = _eval_cubic_bezier(p0, p1, p2, p3, bt)
            out = Vector((pos.x, pos.y, 0.18)).normalized()
            _create_berry_cluster(
                f"BerryCluster_{berry_idx:02d}",
                anchor=pos,
                out_dir=out,
                berry_count=4 if berry_idx % 2 == 0 else 3,
                berry_radius=0.030,
                rng=rng,
                berry_mat=mat_berry,
                stem_mat=mat_bark,
                parent=root,
            )
            berry_idx += 1


def build_variant_1(root: bpy.types.Object, rng: random.Random) -> None:
    """Variant 1 ('fern_bramble_v1'): lower arching bramble thicket with richer berry clusters."""
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_fern = get_mat("FernGreen")
    mat_leaf = get_mat("Leaf")
    mat_bark = get_mat("Bark")
    mat_berry = get_mat("BrambleBerry")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")

    # 1. Lower, wider elongated mossy hummock base flush on z = 0.0.
    _create_moss_hummock(
        "MossHummock_Main", rx=0.39, ry=0.28, height=0.088, rng=rng, mat=mat_moss, parent=root, segs=16
    )
    _create_moss_hummock(
        "MossHummock_Side",
        rx=0.20,
        ry=0.16,
        height=0.068,
        rng=rng,
        mat=mat_moss_lt,
        parent=root,
        loc=(0.18, -0.08, 0.0),
        segs=10,
    )

    # Weathered mossy pebble nestled at the front-right edge.
    _create_grounded_pebble(
        "EdgePebble_Main",
        scale=(0.098, 0.074, 0.058),
        loc_xy=(0.31, -0.19),
        yaw=-0.38,
        rng=rng,
        mat=mat_stone_b,
        parent=root,
        subdiv=1,
    )
    _create_grounded_pebble(
        "EdgePebble_Chip",
        scale=(0.052, 0.044, 0.030),
        loc_xy=(-0.34, 0.14),
        yaw=0.65,
        rng=rng,
        mat=mat_stone_a,
        parent=root,
        subdiv=0,
    )

    # 2. Nine lower, wider splayed fern fronds forming a lush skirt under the bramble arches.
    frond_count = 9
    for i in range(frond_count):
        base_az = (i / frond_count) * math.tau + 0.08
        az = base_az + rng.uniform(-0.10, 0.10)
        length = rng.uniform(0.42, 0.49)
        width = rng.uniform(0.18, 0.22)
        peak_h = rng.uniform(0.16, 0.22)
        droop = rng.uniform(0.05, 0.09)
        twist = rng.uniform(-0.16, 0.16)
        sway = rng.uniform(-0.03, 0.03)
        origin = Vector((math.cos(az) * 0.08, math.sin(az) * 0.06, 0.065))
        _create_fern_frond(
            f"FernSkirt_{i:02d}",
            origin=origin,
            azimuth=az,
            length=length,
            max_width=width,
            peak_height=peak_h,
            droop=droop,
            twist=twist,
            sway=sway,
            rng=rng,
            mat=mat_fern if i % 3 != 1 else mat_moss_lt,
            parent=root,
            n_pairs=5,
            min_z=0.12,
        )

    # 3. Five criss-crossing low thorny bramble canes with richer rounded leaf puffs & berry clusters.
    cane_specs = [
        (
            Vector((-0.24, -0.06, 0.035)),
            Vector((-0.10, -0.32, 0.44)),
            Vector((0.26, -0.28, 0.40)),
            Vector((0.40, -0.02, 0.012)),
            (0.36, 0.64),
            (0.24, 0.52),
        ),
        (
            Vector((0.20, -0.14, 0.035)),
            Vector((0.42, 0.04, 0.39)),
            Vector((0.20, 0.34, 0.34)),
            Vector((-0.10, 0.30, 0.012)),
            (0.45,),
            (0.32, 0.66),
        ),
        (
            Vector((-0.02, 0.14, 0.035)),
            Vector((-0.34, 0.22, 0.45)),
            Vector((-0.44, -0.12, 0.32)),
            Vector((-0.24, -0.28, 0.012)),
            (0.42, 0.70),
            (0.28, 0.58),
        ),
        (
            Vector((-0.16, 0.04, 0.04)),
            Vector((0.02, -0.08, 0.51)),
            Vector((0.22, 0.12, 0.42)),
            Vector((0.36, 0.18, 0.012)),
            (0.50,),
            (0.36,),
        ),
        (
            Vector((0.06, -0.08, 0.04)),
            Vector((-0.14, -0.22, 0.34)),
            Vector((-0.36, -0.18, 0.26)),
            Vector((-0.44, 0.02, 0.012)),
            (0.54,),
            (0.34,),
        ),
    ]

    leaf_idx = 0
    berry_idx = 0
    for c_idx, (p0, p1, p2, p3, berry_ts, leaf_ts) in enumerate(cane_specs):
        _create_bramble_cane(
            f"BrambleCane_{c_idx:02d}",
            p0,
            p1,
            p2,
            p3,
            r_base=0.016,
            r_tip=0.0085,
            mat=mat_bark,
            parent=root,
            steps=7,
            radial_verts=5,
            thorn_ts=(0.25, 0.50, 0.75),
        )
        for lt in leaf_ts:
            pos = _eval_cubic_bezier(p0, p1, p2, p3, lt)
            tang = _eval_cubic_tangent(p0, p1, p2, p3, lt)
            mat_l = mat_leaf if leaf_idx % 2 == 0 else mat_moss_lt
            _create_leaf_cluster_puff(
                f"LeafPuff_{leaf_idx:02d}",
                center=pos,
                forward=tang,
                scale=0.066,
                rng=rng,
                mat=mat_l,
                parent=root,
                count=3,
            )
            leaf_idx += 1

        for bt in berry_ts:
            pos = _eval_cubic_bezier(p0, p1, p2, p3, bt)
            out = Vector((pos.x, pos.y, 0.22)).normalized()
            _create_berry_cluster(
                f"BerryCluster_{berry_idx:02d}",
                anchor=pos,
                out_dir=out,
                berry_count=4 if berry_idx % 3 != 2 else 3,
                berry_radius=0.032,
                rng=rng,
                berry_mat=mat_berry,
                stem_mat=mat_bark,
                parent=root,
            )
            berry_idx += 1


def _clamp_ground_and_footprint(max_footprint: float) -> None:
    """Guarantee clump base rests flush on z = 0.0 and footprint fits comfortably."""
    bpy.context.view_layer.update()
    min_x = min_y = min_z = float("inf")
    max_x = max_y = -float("inf")
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    for obj in meshes:
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wp = mw @ v.co
            min_x = min(min_x, wp.x)
            max_x = max(max_x, wp.x)
            min_y = min(min_y, wp.y)
            max_y = max(max_y, wp.y)
            min_z = min(min_z, wp.z)

    if min_z == float("inf"):
        return

    # Lift or lower whole scene so lowest vertex sits at z = 0.0.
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


def build_fern_bramble(variant: int = 0, skip_preview: bool = False) -> None:
    reset_scene()
    asset_id = "fern_bramble" if variant == 0 else "fern_bramble_v1"
    rng = random.Random(3107 + variant * 97)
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
    build_fern_bramble(variant=args.variant, skip_preview=args.skip_preview)
