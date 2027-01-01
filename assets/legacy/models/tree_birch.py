"""Procedural Blender 5.3+ generator for Unfaded Wood's Multi-Stem Silver Birch Clump.

Usage:
    /Applications/Blender.app/Contents/MacOS/Blender --background --python \
        assets/blender/foliage/tree_birch.py -- --variant 0 [--skip-preview]
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path
from typing import NamedTuple

import bmesh
import bpy
from mathutils import Vector

# Ensure assets/blender is importable when invoked via Blender --python.
BLENDER_DIR = Path(__file__).resolve().parents[1]
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))

from _lib import (  # noqa: E402
    create_root,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)


class StemSpec(NamedTuple):
    base: tuple[float, float, float]
    c1: tuple[float, float, float]
    c2: tuple[float, float, float]
    tip: tuple[float, float, float]
    r_base: float
    r_tip: float
    rings: int
    sides: int
    lenticel_count: int
    twig_specs: list[tuple[float, float, float, float, float]]
    # Each twig_spec: (t_start, azimuth_deg, elev_deg, length, base_radius)


class VariantSpec(NamedTuple):
    asset_id: str
    seed: int
    knoll_radius: float
    knoll_height: float
    fern_count: int
    stone_offsets: list[tuple[float, float, float, float]]  # (x, y, radius, z_scale)
    stems: list[StemSpec]


VARIANTS: dict[int, VariantSpec] = {
    # Variant 0: graceful 3-stem fan clump (height ~2.38, airy balanced fan)
    0: VariantSpec(
        asset_id="tree_birch",
        seed=4101,
        knoll_radius=0.42,
        knoll_height=0.11,
        fern_count=7,
        stone_offsets=[
            (0.24, -0.20, 0.105, 0.62),
            (-0.26, 0.14, 0.068, 0.56),
        ],
        stems=[
            # Central tall anchor stem leaning slightly back-left
            StemSpec(
                base=(0.00, 0.02, 0.0),
                c1=(-0.05, 0.05, 0.82),
                c2=(-0.10, 0.08, 1.66),
                tip=(-0.14, 0.06, 2.26),
                r_base=0.078,
                r_tip=0.015,
                rings=12,
                sides=9,
                lenticel_count=16,
                twig_specs=[
                    (0.60, 145.0, 38.0, 0.38, 0.013),
                    (0.68, 25.0, 40.0, 0.36, 0.012),
                    (0.78, 235.0, 42.0, 0.33, 0.011),
                    (0.86, 85.0, 48.0, 0.28, 0.010),
                ],
            ),
            # Right-forward fanning stem
            StemSpec(
                base=(0.09, -0.04, 0.0),
                c1=(0.24, -0.10, 0.72),
                c2=(0.38, -0.15, 1.48),
                tip=(0.46, -0.18, 2.02),
                r_base=0.064,
                r_tip=0.013,
                rings=11,
                sides=8,
                lenticel_count=14,
                twig_specs=[
                    (0.58, -42.0, 34.0, 0.36, 0.012),
                    (0.72, 48.0, 38.0, 0.31, 0.011),
                    (0.84, -125.0, 46.0, 0.26, 0.010),
                ],
            ),
            # Left-back sweeping secondary stem
            StemSpec(
                base=(-0.09, -0.03, 0.0),
                c1=(-0.24, -0.02, 0.62),
                c2=(-0.38, 0.04, 1.24),
                tip=(-0.48, 0.08, 1.76),
                r_base=0.056,
                r_tip=0.012,
                rings=10,
                sides=8,
                lenticel_count=12,
                twig_specs=[
                    (0.58, 195.0, 35.0, 0.33, 0.011),
                    (0.74, 118.0, 42.0, 0.29, 0.010),
                    (0.86, 265.0, 48.0, 0.24, 0.009),
                ],
            ),
        ],
    ),
    # Variant 1: leaning 2-stem storybook pair (height ~2.24, dramatic open S-curve)
    1: VariantSpec(
        asset_id="tree_birch_v1",
        seed=4207,
        knoll_radius=0.38,
        knoll_height=0.10,
        fern_count=6,
        stone_offsets=[
            (-0.22, -0.17, 0.115, 0.64),
        ],
        stems=[
            # Dominant leaning main trunk
            StemSpec(
                base=(-0.09, 0.03, 0.0),
                c1=(0.04, -0.02, 0.72),
                c2=(0.24, -0.06, 1.48),
                tip=(0.36, -0.08, 2.08),
                r_base=0.084,
                r_tip=0.016,
                rings=12,
                sides=9,
                lenticel_count=19,
                twig_specs=[
                    (0.56, -25.0, 36.0, 0.40, 0.014),
                    (0.66, 95.0, 40.0, 0.36, 0.013),
                    (0.78, -110.0, 44.0, 0.32, 0.011),
                    (0.88, 20.0, 50.0, 0.26, 0.010),
                ],
            ),
            # Graceful companion arching opposite
            StemSpec(
                base=(0.11, -0.05, 0.0),
                c1=(-0.02, 0.04, 0.56),
                c2=(-0.22, 0.11, 1.16),
                tip=(-0.38, 0.15, 1.66),
                r_base=0.058,
                r_tip=0.012,
                rings=10,
                sides=8,
                lenticel_count=14,
                twig_specs=[
                    (0.58, 175.0, 34.0, 0.35, 0.011),
                    (0.72, 260.0, 40.0, 0.30, 0.010),
                    (0.85, 110.0, 48.0, 0.25, 0.009),
                ],
            ),
        ],
    ),
    # Variant 2: taller slender 3-stem grove stand (height ~2.60, upright cathedral silhouette)
    2: VariantSpec(
        asset_id="tree_birch_v2",
        seed=4319,
        knoll_radius=0.40,
        knoll_height=0.115,
        fern_count=8,
        stone_offsets=[
            (0.22, 0.18, 0.095, 0.58),
            (-0.18, -0.22, 0.074, 0.55),
        ],
        stems=[
            # Tall spire-like leader stem
            StemSpec(
                base=(0.00, 0.00, 0.0),
                c1=(0.04, 0.03, 0.90),
                c2=(-0.03, 0.06, 1.76),
                tip=(-0.05, 0.04, 2.32),
                r_base=0.076,
                r_tip=0.014,
                rings=13,
                sides=9,
                lenticel_count=20,
                twig_specs=[
                    (0.62, 60.0, 42.0, 0.34, 0.012),
                    (0.70, 210.0, 44.0, 0.33, 0.012),
                    (0.80, 320.0, 46.0, 0.29, 0.011),
                    (0.88, 130.0, 52.0, 0.25, 0.009),
                ],
            ),
            # Slender left sentinel
            StemSpec(
                base=(-0.10, -0.02, 0.0),
                c1=(-0.19, -0.06, 0.80),
                c2=(-0.27, -0.08, 1.56),
                tip=(-0.31, -0.06, 2.06),
                r_base=0.060,
                r_tip=0.012,
                rings=11,
                sides=8,
                lenticel_count=16,
                twig_specs=[
                    (0.62, 165.0, 38.0, 0.32, 0.011),
                    (0.76, 255.0, 44.0, 0.27, 0.010),
                    (0.88, 105.0, 50.0, 0.23, 0.009),
                ],
            ),
            # Slender right-back sentinel
            StemSpec(
                base=(0.09, 0.05, 0.0),
                c1=(0.18, 0.11, 0.72),
                c2=(0.28, 0.14, 1.42),
                tip=(0.35, 0.12, 1.88),
                r_base=0.056,
                r_tip=0.012,
                rings=11,
                sides=8,
                lenticel_count=14,
                twig_specs=[
                    (0.60, 15.0, 38.0, 0.32, 0.011),
                    (0.75, -75.0, 43.0, 0.27, 0.010),
                    (0.86, 95.0, 50.0, 0.23, 0.009),
                ],
            ),
        ],
    ),
}


def _bezier(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    return (
        p0 * (u * u * u)
        + p1 * (3.0 * u * u * t)
        + p2 * (3.0 * u * t * t)
        + p3 * (t * t * t)
    )


def _bezier_tangent(p0: Vector, p1: Vector, p2: Vector, p3: Vector, t: float) -> Vector:
    u = 1.0 - t
    d = (
        (p1 - p0) * (3.0 * u * u)
        + (p2 - p1) * (6.0 * u * t)
        + (p3 - p2) * (3.0 * t * t)
    )
    if d.length < 1e-6:
        return Vector((0.0, 0.0, 1.0))
    return d.normalized()


def _parallel_transport_frames(
    points: list[Vector],
    tangents: list[Vector],
) -> list[tuple[Vector, Vector, Vector]]:
    """Build twist-free (normal, binormal, tangent) frames along a 3D curve."""
    frames: list[tuple[Vector, Vector, Vector]] = []
    t0 = tangents[0]
    ref = Vector((1.0, 0.0, 0.0)) if abs(t0.x) < 0.8 else Vector((0.0, 1.0, 0.0))
    n = (ref - t0 * ref.dot(t0)).normalized()
    b = t0.cross(n).normalized()
    frames.append((n, b, t0))

    for i in range(1, len(points)):
        t_prev = tangents[i - 1]
        t_cur = tangents[i]
        axis = t_prev.cross(t_cur)
        if axis.length > 1e-6:
            axis.normalize()
            angle = math.acos(max(-1.0, min(1.0, t_prev.dot(t_cur))))
            # Rodrigues rotation for vector n
            c = math.cos(angle)
            s = math.sin(angle)
            n = n * c + axis.cross(n) * s + axis * axis.dot(n) * (1.0 - c)
            n = (n - t_cur * n.dot(t_cur)).normalized()
        b = t_cur.cross(n).normalized()
        frames.append((n, b, t_cur))
    return frames


def _stem_radius(r_base: float, r_tip: float, t: float) -> float:
    """Slender birch taper with a gentle root flare near t = 0."""
    flare = 1.0 + 0.34 * math.exp(-t * 14.0)
    core = r_base * ((1.0 - t) ** 0.78) + r_tip * (t ** 0.90)
    return core * flare


def _sample_frame_at_t(
    p0: Vector,
    p1: Vector,
    p2: Vector,
    p3: Vector,
    frames: list[tuple[Vector, Vector, Vector]],
    t: float,
) -> tuple[Vector, Vector, Vector, Vector]:
    """Interpolate spine position and frame smoothly at parameter t in [0, 1]."""
    pos = _bezier(p0, p1, p2, p3, t)
    tan = _bezier_tangent(p0, p1, p2, p3, t)
    idx_f = t * (len(frames) - 1)
    i0 = min(int(math.floor(idx_f)), len(frames) - 1)
    i1 = min(i0 + 1, len(frames) - 1)
    alpha = idx_f - i0
    n_interp = (frames[i0][0].lerp(frames[i1][0], alpha)).normalized()
    n = (n_interp - tan * n_interp.dot(tan)).normalized()
    b = tan.cross(n).normalized()
    return pos, n, b, tan


def _add_tube_to_bm(
    bm: bmesh.types.BMesh,
    points: list[Vector],
    radii: list[float],
    sides: int,
    cap_start: bool = False,
    cap_end: bool = True,
) -> list[tuple[Vector, Vector, Vector]]:
    tangents: list[Vector] = []
    count = len(points)
    for i in range(count):
        if i == 0:
            d = points[1] - points[0]
        elif i == count - 1:
            d = points[-1] - points[-2]
        else:
            d = points[i + 1] - points[i - 1]
        tangents.append(d.normalized() if d.length > 1e-6 else Vector((0.0, 0.0, 1.0)))

    frames = _parallel_transport_frames(points, tangents)
    rings_verts: list[list[bmesh.types.BMVert]] = []

    for i, (pt, rad) in enumerate(zip(points, radii)):
        n, b, _ = frames[i]
        ring: list[bmesh.types.BMVert] = []
        for s in range(sides):
            ang = (2.0 * math.pi * s) / sides
            offset = (n * math.cos(ang) + b * math.sin(ang)) * rad
            ring.append(bm.verts.new(pt + offset))
        rings_verts.append(ring)

    for i in range(count - 1):
        r0 = rings_verts[i]
        r1 = rings_verts[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_start and len(rings_verts[0]) >= 3:
        bm.faces.new(tuple(reversed(rings_verts[0])))
    if cap_end and len(rings_verts[-1]) >= 3:
        bm.faces.new(tuple(rings_verts[-1]))

    return frames


def _add_curved_lenticel(
    bm: bmesh.types.BMesh,
    center: Vector,
    normal: Vector,
    binormal: Vector,
    tangent: Vector,
    trunk_radius: float,
    theta_center: float,
    arc_rad: float,
    half_height: float,
    segs: int = 4,
    offset_ratio: float = 1.028,
) -> None:
    """Add a razor-thin curved horizontal bark mark hugging the cylindrical trunk."""
    r = trunk_radius * offset_ratio
    top_row: list[bmesh.types.BMVert] = []
    bot_row: list[bmesh.types.BMVert] = []

    for i in range(segs + 1):
        u = i / segs  # 0..1 across arc
        ang = theta_center + (u - 0.5) * arc_rad
        # Taper height gracefully to fine points at left & right tips
        taper = math.sin(u * math.pi) ** 0.72
        hh = max(0.0018, half_height * taper)
        radial = normal * math.cos(ang) + binormal * math.sin(ang)
        p_mid = center + radial * r
        top_row.append(bm.verts.new(p_mid + tangent * hh))
        bot_row.append(bm.verts.new(p_mid - tangent * hh))

    for i in range(segs):
        bm.faces.new((bot_row[i], bot_row[i + 1], top_row[i + 1], top_row[i]))


def _build_stems_lenticels_and_twigs(
    spec: VariantSpec,
    rng: random.Random,
    parent: bpy.types.Object,
) -> tuple[list[tuple[Vector, Vector, float]], list[tuple[Vector, float]]]:
    """Build BirchBark trunks, hugging BirchMark lenticels, and Oak forked twigs.

    Returns:
        twig_tips: list of (tip_pos, tip_dir, scale_weight) for airy canopy clustering.
        crown_tops: list of (stem_top_pos, r_weight) for leader puffs.
    """
    bm_bark = bmesh.new()
    bm_mark = bmesh.new()
    bm_twig = bmesh.new()

    twig_tips: list[tuple[Vector, Vector, float]] = []
    crown_tops: list[tuple[Vector, float]] = []

    for stem_idx, stem in enumerate(spec.stems):
        p0 = Vector(stem.base)
        p1 = Vector(stem.c1)
        p2 = Vector(stem.c2)
        p3 = Vector(stem.tip)

        points: list[Vector] = []
        radii: list[float] = []
        for i in range(stem.rings + 1):
            t = i / stem.rings
            pt = _bezier(p0, p1, p2, p3, t)
            # Clamp base ring cleanly to z = 0.0
            if i == 0:
                pt.z = 0.0
            points.append(pt)
            radii.append(_stem_radius(stem.r_base, stem.r_tip, t))

        frames = _add_tube_to_bm(bm_bark, points, radii, sides=stem.sides, cap_start=True, cap_end=True)
        crown_tops.append((p3.copy(), 1.0 if stem_idx == 0 else 0.85))

        # 1. Iconic dark basal bark collar bands hugging the root flare (z ~ 0.03..0.22)
        collar_count = 3
        for ci in range(collar_count):
            t_col = 0.018 + ci * 0.026 + rng.uniform(-0.005, 0.005)
            pos, n, b, tan = _sample_frame_at_t(p0, p1, p2, p3, frames, t_col)
            rad = _stem_radius(stem.r_base, stem.r_tip, t_col)
            theta = ci * 2.15 + rng.uniform(-0.4, 0.4)
            _add_curved_lenticel(
                bm_mark,
                pos,
                n,
                b,
                tan,
                rad,
                theta_center=theta,
                arc_rad=rng.uniform(1.15, 1.85),
                half_height=rng.uniform(0.014, 0.022),
                segs=5,
                offset_ratio=1.035,
            )

        # 2. Crisp horizontal curved lenticel dashes distributed up the ivory trunk
        for li in range(stem.lenticel_count):
            t_frac = (li + 0.45) / (stem.lenticel_count + 0.6)
            t_mark = 0.10 + t_frac * 0.78 + rng.uniform(-0.018, 0.018)
            t_mark = max(0.09, min(0.89, t_mark))
            pos, n, b, tan = _sample_frame_at_t(p0, p1, p2, p3, frames, t_mark)
            rad = _stem_radius(stem.r_base, stem.r_tip, t_mark)

            # Bias front/side slightly so lenticels read beautifully from 3/4 view too
            theta = (li * 2.39996 + stem_idx * 1.1) % (2.0 * math.pi)
            arc = rng.uniform(0.80, 1.48)
            hh = rng.uniform(0.009, 0.016) * (1.10 - 0.32 * t_frac)
            _add_curved_lenticel(
                bm_mark,
                pos,
                n,
                b,
                tan,
                rad,
                theta_center=theta,
                arc_rad=arc,
                half_height=hh,
                segs=4,
                offset_ratio=1.038,
            )

        # 3. Delicate forked dark-brown twigs near the upper third
        for t_start, az_deg, elev_deg, length, r_twig in stem.twig_specs:
            pos, _, _, stem_tan = _sample_frame_at_t(p0, p1, p2, p3, frames, t_start)
            az = math.radians(az_deg + rng.uniform(-8.0, 8.0))
            elev = math.radians(elev_deg + rng.uniform(-5.0, 5.0))
            out_dir = Vector((
                math.cos(az) * math.cos(elev),
                math.sin(az) * math.cos(elev),
                math.sin(elev),
            )).normalized()

            # Embed twig base slightly inside trunk center so there is never a seam gap
            start_pt = pos + stem_tan * 0.01
            mid_pt = start_pt + out_dir * (length * 0.52) + Vector((0.0, 0.0, length * 0.08))
            tip_pt = start_pt + out_dir * length + Vector((0.0, 0.0, length * 0.04))

            _add_tube_to_bm(
                bm_twig,
                [start_pt, mid_pt, tip_pt],
                [r_twig, r_twig * 0.62, r_twig * 0.32],
                sides=5,
                cap_start=False,
                cap_end=True,
            )
            twig_tips.append((tip_pt, (tip_pt - mid_pt).normalized(), length))

            # Secondary delicate fork emerging ~55% along the primary twig
            fork_az = az + rng.choice([-1.0, 1.0]) * math.radians(rng.uniform(28.0, 48.0))
            fork_elev = elev + math.radians(rng.uniform(8.0, 22.0))
            fork_dir = Vector((
                math.cos(fork_az) * math.cos(fork_elev),
                math.sin(fork_az) * math.cos(fork_elev),
                math.sin(fork_elev),
            )).normalized()
            fork_len = length * rng.uniform(0.46, 0.60)
            f_start = mid_pt
            f_mid = f_start + fork_dir * (fork_len * 0.52) + Vector((0.0, 0.0, fork_len * 0.05))
            f_tip = f_start + fork_dir * fork_len
            _add_tube_to_bm(
                bm_twig,
                [f_start, f_mid, f_tip],
                [r_twig * 0.56, r_twig * 0.36, r_twig * 0.22],
                sides=4,
                cap_start=False,
                cap_end=True,
            )
            twig_tips.append((f_tip, fork_dir, fork_len))

    for name, bm, mat_name in (
        ("Birch_Trunks", bm_bark, "BirchBark"),
        ("Birch_Lenticels", bm_mark, "BirchMark"),
        ("Birch_Twigs", bm_twig, "Oak"),
    ):
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        smooth_shade(mesh)
        obj = bpy.data.objects.new(name, mesh)
        obj.data.materials.append(get_mat(mat_name))
        obj.parent = parent
        link_obj(obj)

    return twig_tips, crown_tops


def _build_grounding_details(
    spec: VariantSpec,
    rng: random.Random,
    parent: bpy.types.Object,
) -> None:
    """Build subtle mossy root knoll, fern tuft, and small stone flush on z = 0.0."""
    # 1. Subtle mossy root knoll + small root cushions
    bm_moss = bmesh.new()
    res = bmesh.ops.create_icosphere(bm_moss, subdivisions=2, radius=1.0)
    for v in res["verts"]:
        if v.co.z < 0.0:
            v.co.x *= spec.knoll_radius * 1.02
            v.co.y *= spec.knoll_radius * 1.02
            v.co.z = 0.0
        else:
            wob = 1.0 + rng.uniform(-0.08, 0.08)
            v.co.x *= spec.knoll_radius * wob
            v.co.y *= spec.knoll_radius * wob
            v.co.z *= spec.knoll_height * (1.0 + rng.uniform(-0.06, 0.08))

    # Add small mossy pads nestled around each stem base
    for stem in spec.stems:
        bx, by, _ = stem.base
        for _ in range(2):
            ang = rng.uniform(0.0, 2.0 * math.pi)
            dist = stem.r_base * rng.uniform(0.95, 1.45)
            pad_r = rng.uniform(0.075, 0.115)
            pad_h = rng.uniform(0.045, 0.072)
            pad = bmesh.ops.create_icosphere(bm_moss, subdivisions=1, radius=1.0)
            px = bx + math.cos(ang) * dist
            py = by + math.sin(ang) * dist
            for v in pad["verts"]:
                v.co.x = px + v.co.x * pad_r * rng.uniform(0.9, 1.1)
                v.co.y = py + v.co.y * pad_r * rng.uniform(0.9, 1.1)
                v.co.z = max(0.0, v.co.z * pad_h)

    moss_mesh = bpy.data.meshes.new("Birch_MossKnoll")
    bm_moss.to_mesh(moss_mesh)
    bm_moss.free()
    smooth_shade(moss_mesh)
    moss_obj = bpy.data.objects.new("Birch_MossKnoll", moss_mesh)
    moss_obj.data.materials.append(get_mat("Moss"))
    moss_obj.parent = parent
    link_obj(moss_obj)

    # 2. Basal arching fern tuft (V-creased tapered blades)
    bm_fern = bmesh.new()
    for fi in range(spec.fern_count):
        ang = (2.0 * math.pi * fi) / spec.fern_count + rng.uniform(-0.22, 0.22)
        base_r = spec.knoll_radius * rng.uniform(0.46, 0.72)
        fx = math.cos(ang) * base_r
        fy = math.sin(ang) * base_r
        length = rng.uniform(0.22, 0.34)
        max_w = rng.uniform(0.042, 0.062)
        arch_h = rng.uniform(0.11, 0.19)

        dir_xy = Vector((math.cos(ang), math.sin(ang), 0.0))
        side_xy = Vector((-math.sin(ang), math.cos(ang), 0.0))

        segs = 4
        rows: list[tuple[bmesh.types.BMVert, bmesh.types.BMVert, bmesh.types.BMVert]] = []
        for s in range(segs):
            u = s / segs
            reach = u * length
            z = 0.012 + math.sin(u * math.pi * 0.85) * arch_h
            w = max_w * math.sin((u + 0.12) * math.pi * 0.88)
            spine = Vector((fx, fy, 0.0)) + dir_xy * reach + Vector((0.0, 0.0, z))
            vl = bm_fern.verts.new(spine - side_xy * w + Vector((0.0, 0.0, w * 0.22)))
            vc = bm_fern.verts.new(spine)
            vr = bm_fern.verts.new(spine + side_xy * w + Vector((0.0, 0.0, w * 0.22)))
            rows.append((vl, vc, vr))

        tip = bm_fern.verts.new(
            Vector((fx, fy, 0.0)) + dir_xy * length + Vector((0.0, 0.0, max(0.03, arch_h * 0.38)))
        )

        for s in range(segs - 1):
            l0, c0, r0 = rows[s]
            l1, c1, r1 = rows[s + 1]
            bm_fern.faces.new((l0, c0, c1, l1))
            bm_fern.faces.new((c0, r0, r1, c1))
        ll, cl, rl = rows[-1]
        bm_fern.faces.new((ll, cl, tip))
        bm_fern.faces.new((cl, rl, tip))

    fern_mesh = bpy.data.meshes.new("Birch_FernTuft")
    bm_fern.to_mesh(fern_mesh)
    bm_fern.free()
    smooth_shade(fern_mesh)
    fern_obj = bpy.data.objects.new("Birch_FernTuft", fern_mesh)
    fern_obj.data.materials.append(get_mat("FernGreen"))
    fern_obj.parent = parent
    link_obj(fern_obj)

    # 3. Small grounded stone(s) beside the mossy knoll
    bm_stone = bmesh.new()
    for sx, sy, sr, z_scale in spec.stone_offsets:
        stone = bmesh.ops.create_icosphere(bm_stone, subdivisions=1, radius=1.0)
        rot_ang = rng.uniform(0.0, 2.0 * math.pi)
        ca, sa = math.cos(rot_ang), math.sin(rot_ang)
        for v in stone["verts"]:
            d = rng.uniform(0.86, 1.14)
            lx = v.co.x * sr * 1.15 * d
            ly = v.co.y * sr * 0.88 * d
            rx = lx * ca - ly * sa
            ry = lx * sa + ly * ca
            v.co.x = sx + rx
            v.co.y = sy + ry
            v.co.z = max(0.0, (v.co.z * 0.55 + 0.35) * sr * z_scale * 1.55)

    stone_mesh = bpy.data.meshes.new("Birch_Stones")
    bm_stone.to_mesh(stone_mesh)
    bm_stone.free()
    smooth_shade(stone_mesh)
    stone_obj = bpy.data.objects.new("Birch_Stones", stone_mesh)
    stone_obj.data.materials.append(get_mat("StoneB"))
    stone_obj.parent = parent
    link_obj(stone_obj)


def _append_foliage_puff(
    bm: bmesh.types.BMesh,
    center: Vector,
    rx: float,
    ry: float,
    rz: float,
    yaw: float,
    rng: random.Random,
) -> None:
    """Append a soft, slightly flattened sculpted storybook foliage puff."""
    segs = 10
    rings = 5
    cy, sy = math.cos(yaw), math.sin(yaw)

    def _xform(lx: float, ly: float, lz: float) -> Vector:
        return Vector((
            center.x + lx * cy - ly * sy,
            center.y + lx * sy + ly * cy,
            center.z + lz,
        ))

    # Build clean smooth-pole UV sphere (10*2*(5-1) = 80 tris) with soft silhouette
    top_v = bm.verts.new(_xform(0.0, 0.0, rz * 1.03 * rng.uniform(0.96, 1.04)))
    bot_v = bm.verts.new(_xform(0.0, 0.0, -rz * 0.78 * rng.uniform(0.96, 1.04)))
    ring_verts: list[list[bmesh.types.BMVert]] = []

    for ri in range(1, rings):
        phi = (math.pi * ri) / rings  # 0 (top) .. pi (bottom)
        sin_p = math.sin(phi)
        cos_p = math.cos(phi)
        z_mod = 0.80 if cos_p < 0.0 else 1.03
        row: list[bmesh.types.BMVert] = []
        for si in range(segs):
            theta = (2.0 * math.pi * si) / segs
            d = rng.uniform(0.94, 1.06)
            lx = math.cos(theta) * sin_p * rx * d
            ly = math.sin(theta) * sin_p * ry * d
            lz = cos_p * rz * z_mod * d
            row.append(bm.verts.new(_xform(lx, ly, lz)))
        ring_verts.append(row)

    # Top cap
    first = ring_verts[0]
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((top_v, first[si], first[sn]))
    # Middle bands
    for ri in range(len(ring_verts) - 1):
        r0 = ring_verts[ri]
        r1 = ring_verts[ri + 1]
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((r0[si], r1[si], r1[sn], r0[sn]))
    # Bottom cap
    last = ring_verts[-1]
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((bot_v, last[sn], last[si]))


def _build_canopy(
    twig_tips: list[tuple[Vector, Vector, float]],
    crown_tops: list[tuple[Vector, float]],
    rng: random.Random,
) -> bpy.types.Object:
    """Build airy birch foliage puffs batched by material under an ANIM_canopy Empty."""
    puffs: list[tuple[str, Vector, float, float, float, float]] = []

    # Airy leader puff cluster at each stem apex
    for idx, (top_pos, weight) in enumerate(crown_tops):
        base_r = 0.22 * weight
        puffs.append((
            "CanopyBirch",
            top_pos + Vector((rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), 0.10)),
            base_r * 1.18,
            base_r * 1.04,
            base_r * 0.68,
            rng.uniform(0.0, 2.0 * math.pi),
        ))
        # Sunlit cap offset slightly upward
        puffs.append((
            "CanopyOakLight",
            top_pos + Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.05, 0.05), 0.19)),
            base_r * 0.80,
            base_r * 0.74,
            base_r * 0.54,
            rng.uniform(0.0, 2.0 * math.pi),
        ))
        # Soft side shoulder puff for natural layered silhouette
        side_ang = idx * 2.1 + rng.uniform(-0.4, 0.4)
        puffs.append((
            "CanopyBirch",
            top_pos + Vector((math.cos(side_ang) * base_r * 0.58, math.sin(side_ang) * base_r * 0.58, 0.04)),
            base_r * 0.74,
            base_r * 0.68,
            base_r * 0.50,
            rng.uniform(0.0, 2.0 * math.pi),
        ))

    # Tucked puffs orbiting each primary/secondary twig tip — leaving open sky between stems!
    for i, (tip_pos, tip_dir, twig_len) in enumerate(twig_tips):
        is_primary = twig_len >= 0.24
        if not is_primary and i % 2 == 1:
            # Keep some secondary twig tips bare or single-tufted for true birch airiness
            continue

        r_main = (0.19 if is_primary else 0.148) * rng.uniform(0.93, 1.09)
        mat_name = "CanopyBirch" if (i % 3 != 1) else "CanopyOakLight"
        center = tip_pos + tip_dir * (r_main * 0.10) + Vector((0.0, 0.0, r_main * 0.12))
        puffs.append((
            mat_name,
            center,
            r_main * 1.18,
            r_main * 0.98,
            r_main * 0.66,
            rng.uniform(0.0, 2.0 * math.pi),
        ))
        if is_primary:
            sub_ang = rng.uniform(0.0, 2.0 * math.pi)
            sub_r = r_main * 0.62
            puffs.append((
                "CanopyOakLight" if mat_name == "CanopyBirch" else "CanopyBirch",
                center + Vector((math.cos(sub_ang) * r_main * 0.56, math.sin(sub_ang) * r_main * 0.56, r_main * 0.20)),
                sub_r * 1.12,
                sub_r * 0.98,
                sub_r * 0.66,
                rng.uniform(0.0, 2.0 * math.pi),
            ))

    # Pivot ANIM_canopy at mid-crown height so wind sway feels organic.
    pivot = Vector((0.0, 0.0, 0.0))
    for _, pos, _, _, _, _ in puffs:
        pivot += pos
    if puffs:
        pivot /= len(puffs)
    pivot.z = max(1.2, pivot.z - 0.18)

    anim_empty = bpy.data.objects.new("ANIM_canopy", None)
    anim_empty.empty_display_type = "PLAIN_AXES"
    anim_empty.empty_display_size = 0.15
    anim_empty.location = pivot
    link_obj(anim_empty)

    by_mat: dict[str, bmesh.types.BMesh] = {}
    for mat_name, pos, rx, ry, rz, yaw in puffs:
        bm = by_mat.setdefault(mat_name, bmesh.new())
        _append_foliage_puff(bm, pos - pivot, rx, ry, rz, yaw, rng)

    for mat_name in sorted(by_mat.keys()):
        bm = by_mat[mat_name]
        mesh_name = f"Canopy_{mat_name}"
        mesh = bpy.data.meshes.new(mesh_name)
        bm.to_mesh(mesh)
        bm.free()
        smooth_shade(mesh)
        obj = bpy.data.objects.new(mesh_name, mesh)
        obj.data.materials.append(get_mat(mat_name))
        obj.parent = anim_empty
        link_obj(obj)

    return anim_empty


def build_birch(variant: int = 0, skip_preview: bool = False) -> dict:
    if variant not in VARIANTS:
        raise ValueError(f"Unknown birch variant {variant}. Expected one of {sorted(VARIANTS.keys())}.")

    spec = VARIANTS[variant]
    rng = random.Random(spec.seed)
    reset_scene()

    root = create_root(f"Root_{spec.asset_id}")
    _build_grounding_details(spec, rng, root)
    twig_tips, crown_tops = _build_stems_lenticels_and_twigs(spec, rng, root)
    _build_canopy(twig_tips, crown_tops, rng)

    entry = export_asset(
        asset_id=spec.asset_id,
        asset_class="foliage",
        root=root,
        variant=variant,
    )
    render_asset_preview(spec.asset_id, skip_preview=skip_preview)
    return entry


def _parse_args() -> tuple[int, bool]:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    variant = 0
    skip_preview = False
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--variant" and i + 1 < len(argv):
            variant = int(argv[i + 1])
            i += 2
        elif arg == "--skip-preview":
            skip_preview = True
            i += 1
        else:
            i += 1
    return variant, skip_preview


if __name__ == "__main__":
    v, skip = _parse_args()
    build_birch(variant=v, skip_preview=skip)
