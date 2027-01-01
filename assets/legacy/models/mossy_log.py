"""
Unfaded Wood procedural storybook Fallen Hollow Mossy Log vignette (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/foliage/mossy_log.py -- [--variant 0|1] [--skip-preview]

Variants:
  0 -> mossy_log     (classic curved hollow log with 3 spotted toadstools & side fern)
  1 -> mossy_log_v1  (forked stubby mossy log with cluster of 4 varied-height toadstools)
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path
from typing import Callable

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
MAX_FOOTPRINT = 1.45


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(
        description="Build Unfaded Wood Fallen Hollow Mossy Log border vignette GLB."
    )
    parser.add_argument(
        "--variant",
        type=int,
        default=0,
        choices=[0, 1],
        help="Silhouette variant: 0 = curved hollow log, 1 = forked stubby log.",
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
    recalc_normals: bool = True,
) -> bpy.types.Object:
    if recalc_normals and len(bm.faces) > 0:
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


def _orthonormal_frame(tangent: Vector) -> tuple[Vector, Vector]:
    """Build stable (side, up) axes perpendicular to a curve tangent."""
    t = tangent.normalized()
    ref_up = Vector((0.0, 0.0, 1.0))
    if abs(t.dot(ref_up)) > 0.92:
        ref_up = Vector((0.0, 1.0, 0.0))
    side = t.cross(ref_up).normalized()
    up = side.cross(t).normalized()
    return side, up


def _bark_radius_mod(s: float, theta: float, seed: float) -> float:
    """Gentle organic bark fluting and gnarl factor around circumference."""
    flute1 = 0.055 * math.cos(theta * 5.0 + s * 2.8 + seed)
    flute2 = 0.032 * math.sin(theta * 8.0 - s * 4.5 + seed * 1.7)
    knot = 0.045 * math.exp(-((s - 0.36) ** 2) / 0.018) * max(0.0, math.cos(theta - 0.9))
    swell = 0.030 * math.sin(s * math.pi * 2.2 + seed * 0.5)
    return 1.0 + flute1 + flute2 + knot + swell


def _add_hollow_log_tube(
    bm_bark: bmesh.types.BMesh,
    bm_wood: bmesh.types.BMesh,
    bm_recess: bmesh.types.BMesh,
    spine_fn: Callable[[float], tuple[Vector, Vector]],
    radius_fn: Callable[[float], float],
    rings: int,
    segs: int,
    hollow_ratio: float,
    hollow_depth_s: float,
    cut_slant: float,
    seed: float,
    close_far_end: bool = True,
    hollow_far_end: bool = False,
) -> Callable[[float, float], tuple[Vector, Vector]]:
    """
    Build a curved hollow log along spine_fn(s) for s in [0..1].
    +X end (s=1.0) always features a true open hollow cavity with thick rim.
    Returns a helper surface_point(s, theta) -> (pos, outward_normal) on the bark.
    """
    outer_rings: list[list[bmesh.types.BMVert]] = []
    ring_centers: list[Vector] = []
    ring_frames: list[tuple[Vector, Vector, Vector]] = []
    ring_radii: list[list[float]] = []

    for i in range(rings + 1):
        s = i / rings
        c, tan = spine_fn(s)
        t = tan.normalized()
        side, up = _orthonormal_frame(t)
        base_r = radius_fn(s)
        ring_centers.append(c)
        ring_frames.append((t, side, up))

        verts: list[bmesh.types.BMVert] = []
        radii: list[float] = []
        for j in range(segs):
            theta = (2.0 * math.pi * j) / segs
            mod = _bark_radius_mod(s, theta, seed)
            r = base_r * mod
            radial = side * math.cos(theta) + up * math.sin(theta)
            # Slight organic vertical oval & subtle underside grounding flattening
            local_slant = 0.0
            if s > 0.86:
                blend = (s - 0.86) / 0.14
                local_slant = cut_slant * blend * (math.cos(theta) * 0.55 + math.sin(theta) * 0.45)
            pos = c + radial * r + t * local_slant
            # Gently flatten bottom ridge where log settles into soil
            if radial.z < -0.55:
                pos.z += (-radial.z - 0.55) * r * 0.28
            verts.append(bm_bark.verts.new(pos))
            radii.append(r)
        outer_rings.append(verts)
        ring_radii.append(radii)

    # Outer bark shell faces (outward normals)
    for i in range(rings):
        r0 = outer_rings[i]
        r1 = outer_rings[i + 1]
        for j in range(segs):
            jn = (j + 1) % segs
            bm_bark.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    # Helper to build a thick cut face + recessed dark hollow cavity at either end
    def _build_open_end(at_end: bool, depth_s: float) -> None:
        end_idx = rings if at_end else 0
        c_end = ring_centers[end_idx]
        t_end, side_end, up_end = ring_frames[end_idx]
        inward_dir = -t_end if at_end else t_end

        outer_rim_wood: list[bmesh.types.BMVert] = []
        inner_rim_wood: list[bmesh.types.BMVert] = []
        inner_start_rec: list[bmesh.types.BMVert] = []

        # Build duplicated rim verts on bm_wood for crisp shading break
        for j in range(segs):
            theta = (2.0 * math.pi * j) / segs
            outer_pos = outer_rings[end_idx][j].co.copy()
            r_out = ring_radii[end_idx][j]
            radial = side_end * math.cos(theta) + up_end * math.sin(theta)
            # Slightly irregular inner hollow opening
            hole_mod = 1.0 + 0.08 * math.sin(theta * 3.0 + seed) - 0.05 * math.cos(theta * 2.0)
            r_in = r_out * hollow_ratio * hole_mod
            # Slight downward shift of cavity looks very natural
            offset_up = -up_end * (radius_fn(1.0 if at_end else 0.0) * 0.06)
            inner_pos = c_end + radial * r_in + offset_up
            if at_end:
                inner_pos += t_end * (cut_slant * (math.cos(theta) * 0.55 + math.sin(theta) * 0.45))
            outer_rim_wood.append(bm_wood.verts.new(outer_pos))
            inner_rim_wood.append(bm_wood.verts.new(inner_pos))
            inner_start_rec.append(bm_recess.verts.new(inner_pos))

        # Slight beveled lip inside rim for crisp read in golden-hour light
        inner_lip_wood: list[bmesh.types.BMVert] = []
        for j in range(segs):
            lip_pos = inner_rim_wood[j].co + inward_dir * 0.028
            inner_lip_wood.append(bm_wood.verts.new(lip_pos))

        # Annular cut heartwood face (normals pointing outward from cut face)
        for j in range(segs):
            jn = (j + 1) % segs
            if at_end:
                bm_wood.faces.new((outer_rim_wood[j], outer_rim_wood[jn], inner_rim_wood[jn], inner_rim_wood[j]))
                bm_wood.faces.new((inner_rim_wood[j], inner_rim_wood[jn], inner_lip_wood[jn], inner_lip_wood[j]))
            else:
                bm_wood.faces.new((outer_rim_wood[jn], outer_rim_wood[j], inner_rim_wood[j], inner_rim_wood[jn]))
                bm_wood.faces.new((inner_rim_wood[jn], inner_rim_wood[j], inner_lip_wood[j], inner_lip_wood[jn]))

        # Dark recessed interior tunnel (bm_recess, normals pointing INWARD toward cavity axis)
        tunnel_rings = 4
        rec_rings: list[list[bmesh.types.BMVert]] = [inner_start_rec]
        for k in range(1, tunnel_rings + 1):
            frac = k / tunnel_rings
            s_cur = (1.0 - depth_s * frac) if at_end else (depth_s * frac)
            c_cur, tan_cur = spine_fn(s_cur)
            side_cur, up_cur = _orthonormal_frame(tan_cur)
            taper = 1.0 - 0.34 * (frac ** 1.25)
            ring_v: list[bmesh.types.BMVert] = []
            for j in range(segs):
                theta = (2.0 * math.pi * j) / segs
                radial = side_cur * math.cos(theta) + up_cur * math.sin(theta)
                hole_mod = 1.0 + 0.08 * math.sin(theta * 3.0 + seed) - 0.05 * math.cos(theta * 2.0)
                r_in = radius_fn(s_cur) * hollow_ratio * hole_mod * taper
                offset_up = -up_cur * (radius_fn(s_cur) * 0.06)
                ring_v.append(bm_recess.verts.new(c_cur + radial * r_in + offset_up))
            rec_rings.append(ring_v)

        # Inward-facing tunnel quads
        for k in range(tunnel_rings):
            ra = rec_rings[k]
            rb = rec_rings[k + 1]
            for j in range(segs):
                jn = (j + 1) % segs
                if at_end:
                    # As k increases we move along -t, so inward winding is reversed vs outer
                    bm_recess.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                else:
                    bm_recess.faces.new((ra[jn], rb[jn], rb[j], ra[j]))

        # Dark back cap facing toward the opening
        deep_ring = rec_rings[-1]
        if at_end:
            bm_recess.faces.new(list(reversed(deep_ring)))
        else:
            bm_recess.faces.new(deep_ring)

    _build_open_end(at_end=True, depth_s=hollow_depth_s)

    if hollow_far_end:
        _build_open_end(at_end=False, depth_s=min(0.32, hollow_depth_s * 0.72))
    elif close_far_end:
        # Tapered closed bark + subtle pale cut knot heart on far (-X) end
        c0 = ring_centers[0]
        t0, side0, up0 = ring_frames[0]
        far_center = bm_bark.verts.new(c0 - t0 * 0.045)
        for j in range(segs):
            jn = (j + 1) % segs
            bm_bark.faces.new((outer_rings[0][jn], outer_rings[0][j], far_center))

    def surface_point(s: float, theta: float) -> tuple[Vector, Vector]:
        c, tan = spine_fn(s)
        t = tan.normalized()
        side, up = _orthonormal_frame(t)
        r = radius_fn(s) * _bark_radius_mod(s, theta, seed)
        radial = (side * math.cos(theta) + up * math.sin(theta)).normalized()
        pos = c + radial * r
        return pos, radial

    return surface_point


def _add_twig_stub(
    bm_bark: bmesh.types.BMesh,
    bm_wood: bmesh.types.BMesh,
    base_pos: Vector,
    direction: Vector,
    length: float,
    r_base: float,
    r_tip: float,
    segs: int = 7,
    rings: int = 4,
    curve: Vector = Vector((0.0, 0.0, 0.0)),
) -> None:
    """Small curved broken twig stub poking off the log side with pale snapped tip."""
    d = direction.normalized()
    ring_verts: list[list[bmesh.types.BMVert]] = []

    for i in range(rings + 1):
        u = i / rings
        # Gentle upward/sideways storybook bend
        c = base_pos + d * (length * u) + curve * (u * u)
        t = (d * length + curve * (2.0 * u)).normalized()
        side, up = _orthonormal_frame(t)
        r = r_base * (1.0 - u) + r_tip * u
        verts = []
        for j in range(segs):
            theta = (2.0 * math.pi * j) / segs
            radial = side * math.cos(theta) + up * math.sin(theta)
            verts.append(bm_bark.verts.new(c + radial * r))
        ring_verts.append(verts)

    for i in range(rings):
        r0 = ring_verts[i]
        r1 = ring_verts[i + 1]
        for j in range(segs):
            jn = (j + 1) % segs
            bm_bark.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    # Snapped pale tip cap
    tip_verts = [bm_wood.verts.new(v.co.copy()) for v in ring_verts[-1]]
    bm_wood.faces.new(tip_verts)


def _add_moss_cushion(
    bm: bmesh.types.BMesh,
    center: Vector,
    normal: Vector,
    tangent: Vector,
    len_t: float,
    len_s: float,
    height: float,
    rng: random.Random,
    subdiv: int = 2,
) -> None:
    """Add a soft sculpted velvety moss pillow nestled flush on a bark surface."""
    n = normal.normalized()
    t = (tangent - n * tangent.dot(n)).normalized()
    b = n.cross(t).normalized()

    bm_tmp = bmesh.new()
    bmesh.ops.create_icosphere(bm_tmp, subdivisions=subdiv, radius=1.0)
    for v in bm_tmp.verts:
        jitter = 1.0 + rng.uniform(-0.07, 0.07)
        lx = v.co.x * len_t * jitter
        ly = v.co.y * len_s * jitter
        if v.co.z >= 0.0:
            lz = (v.co.z ** 0.72) * height * (1.0 + rng.uniform(-0.05, 0.07))
        else:
            # Softly tuck underside deep into the log bark with zero gap
            lz = v.co.z * height * 0.42
        # Gentle drape hugging the curved log flanks
        drape = -0.30 * (ly * ly) / max(0.012, len_s)
        v.co = center + t * lx + b * ly + n * (lz + drape)

    # Copy into target bmesh
    vert_map = {v: bm.verts.new(v.co) for v in bm_tmp.verts}
    for f in bm_tmp.faces:
        bm.faces.new([vert_map[v] for v in f.verts])
    bm_tmp.free()


def _add_toadstool(
    bm_stem: bmesh.types.BMesh,
    bm_cap: bmesh.types.BMesh,
    bm_spot: bmesh.types.BMesh,
    base_pos: Vector,
    height: float,
    cap_radius: float,
    cap_height: float,
    lean_vec: Vector,
    rng: random.Random,
    num_spots: int = 6,
) -> None:
    """
    Build a charming storybook spotted toadstool grounded cleanly at base_pos.
    Spots wrap directly onto the curved cap dome surface along exact surface normals.
    """
    # --- 1. Curved slightly bulbous stem ---
    stem_rings = 5
    stem_segs = 8
    stem_r_base = cap_radius * 0.36
    stem_r_mid = cap_radius * 0.25
    stem_r_top = cap_radius * 0.28

    lean_xy = Vector((lean_vec.x, lean_vec.y, 0.0))
    stem_verts: list[list[bmesh.types.BMVert]] = []
    # Sink bottom slightly (0.008) so stem always anchors solidly into z=0 ground
    sink_base = base_pos + Vector((0.0, 0.0, -0.008))

    for i in range(stem_rings + 1):
        u = i / stem_rings
        c = sink_base + Vector((0.0, 0.0, height * u)) + lean_xy * (u * u * 0.85)
        t = (Vector((0.0, 0.0, height)) + lean_xy * (1.7 * u)).normalized()
        side, up = _orthonormal_frame(t)
        # Soft bulbous foot tapering up to neck
        if u < 0.35:
            f = u / 0.35
            r = stem_r_base * (1.0 - f) + stem_r_mid * f
        else:
            f = (u - 0.35) / 0.65
            r = stem_r_mid * (1.0 - f) + stem_r_top * f
        ring = []
        for j in range(stem_segs):
            theta = (2.0 * math.pi * j) / stem_segs
            radial = side * math.cos(theta) + up * math.sin(theta)
            ring.append(bm_stem.verts.new(c + radial * r))
        stem_verts.append(ring)

    for i in range(stem_rings):
        r0 = stem_verts[i]
        r1 = stem_verts[i + 1]
        for j in range(stem_segs):
            jn = (j + 1) % stem_segs
            bm_stem.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm_stem.faces.new(list(reversed(stem_verts[0])))

    # Cap frame sits snugly atop stem top with gentle tilt matching the lean
    cap_origin = sink_base + Vector((0.0, 0.0, height * 0.90)) + lean_xy * 0.85
    cap_up = (Vector((0.0, 0.0, 1.0)) + lean_xy * 1.45).normalized()
    cap_side, cap_fwd = _orthonormal_frame(cap_up)
    # Build orthonormal basis matrix: local (x=cap_side, y=cap_fwd, z=cap_up)
    cap_mat = Matrix((
        (cap_side.x, cap_fwd.x, cap_up.x, cap_origin.x),
        (cap_side.y, cap_fwd.y, cap_up.y, cap_origin.y),
        (cap_side.z, cap_fwd.z, cap_up.z, cap_origin.z),
        (0.0, 0.0, 0.0, 1.0),
    ))
    rot_mat = cap_mat.to_3x3()

    def cap_dome_local(u: float, phi: float) -> tuple[Vector, Vector]:
        """u in [0..1] apex->rim, phi angle. Returns (local_pos, local_normal)."""
        # Plump rounded storybook dome with slightly rolled bottom skirt
        r = cap_radius * math.sin(u * math.pi * 0.56) / math.sin(math.pi * 0.56)
        z = cap_height * math.cos(u * math.pi * 0.50)
        # Tiny margin curl at the outer rim
        if u > 0.82:
            curl = (u - 0.82) / 0.18
            z -= cap_height * 0.08 * curl * curl
            r *= 1.0 + 0.03 * curl
        pos = Vector((r * math.cos(phi), r * math.sin(phi), z))

        # Approximate outward normal via finite differences
        du = 0.015
        u2 = min(1.0, u + du)
        r2 = cap_radius * math.sin(u2 * math.pi * 0.56) / math.sin(math.pi * 0.56)
        z2 = cap_height * math.cos(u2 * math.pi * 0.50)
        if u2 > 0.82:
            curl = (u2 - 0.82) / 0.18
            z2 -= cap_height * 0.08 * curl * curl
            r2 *= 1.0 + 0.03 * curl
        pos_u = Vector((r2 * math.cos(phi), r2 * math.sin(phi), z2))
        t_u = (pos_u - pos).normalized()
        t_phi = Vector((-math.sin(phi), math.cos(phi), 0.0))
        normal = t_phi.cross(t_u).normalized()
        if normal.z < 0.0 and u < 0.75:
            normal = -normal
        return pos, normal

    # --- 2. Domed 3D cap with thick rolled rim & shallow underside ---
    cap_segs = 12
    dome_rings = 4
    apex_world = cap_mat @ Vector((0.0, 0.0, cap_height))
    apex_vert = bm_cap.verts.new(apex_world)

    cap_ring_verts: list[list[bmesh.types.BMVert]] = []
    for i in range(1, dome_rings + 1):
        u = i / dome_rings
        ring = []
        for j in range(cap_segs):
            phi = (2.0 * math.pi * j) / cap_segs
            lpos, _ = cap_dome_local(u, phi)
            ring.append(bm_cap.verts.new(cap_mat @ lpos))
        cap_ring_verts.append(ring)

    # Top apex fan
    first_ring = cap_ring_verts[0]
    for j in range(cap_segs):
        jn = (j + 1) % cap_segs
        bm_cap.faces.new((apex_vert, first_ring[j], first_ring[jn]))

    # Dome quads
    for i in range(len(cap_ring_verts) - 1):
        r0 = cap_ring_verts[i]
        r1 = cap_ring_verts[i + 1]
        for j in range(cap_segs):
            jn = (j + 1) % cap_segs
            bm_cap.faces.new((r0[j], r1[j], r1[jn], r0[jn]))

    # Thick rolled rim curling slightly underneath toward stem
    rim_ring = cap_ring_verts[-1]
    under_outer: list[bmesh.types.BMVert] = []
    under_inner: list[bmesh.types.BMVert] = []
    for j in range(cap_segs):
        phi = (2.0 * math.pi * j) / cap_segs
        l_out = Vector((
            cap_radius * 0.90 * math.cos(phi),
            cap_radius * 0.90 * math.sin(phi),
            -cap_height * 0.14,
        ))
        l_in = Vector((
            stem_r_top * 0.95 * math.cos(phi),
            stem_r_top * 0.95 * math.sin(phi),
            cap_height * 0.08,
        ))
        under_outer.append(bm_cap.verts.new(cap_mat @ l_out))
        under_inner.append(bm_cap.verts.new(cap_mat @ l_in))

    for j in range(cap_segs):
        jn = (j + 1) % cap_segs
        bm_cap.faces.new((rim_ring[j], under_outer[j], under_outer[jn], rim_ring[jn]))
        bm_cap.faces.new((under_outer[j], under_inner[j], under_inner[jn], under_outer[jn]))

    # --- 3. Flush cream polka dots conforming snugly to the curved dome ---
    # Place 1 small crown spot + evenly spaced ring spots around upper/mid dome
    spot_specs: list[tuple[float, float, float]] = [(0.14, rng.uniform(0.0, math.tau), cap_radius * 0.18)]
    ring_count = max(3, num_spots - 1)
    phi_offset = rng.uniform(0.0, math.tau)
    for k in range(ring_count):
        phi = phi_offset + (math.tau * k) / ring_count + rng.uniform(-0.18, 0.18)
        u = rng.uniform(0.46, 0.72) if k % 2 == 0 else rng.uniform(0.36, 0.58)
        sr = cap_radius * rng.uniform(0.14, 0.21)
        spot_specs.append((u, phi, sr))

    spot_segs = 8
    for u, phi, sr in spot_specs:
        l_center, l_norm = cap_dome_local(u, phi)
        w_center = cap_mat @ l_center
        w_norm = (rot_mat @ l_norm).normalized()
        s_side, s_fwd = _orthonormal_frame(w_norm)

        # Raised low-profile domed patch embedded slightly inside cap surface
        crown_v = bm_spot.verts.new(w_center + w_norm * (cap_radius * 0.038))
        edge_v: list[bmesh.types.BMVert] = []
        for j in range(spot_segs):
            ang = (math.tau * j) / spot_segs
            radial_offset = (s_side * math.cos(ang) + s_fwd * math.sin(ang)) * sr
            # Curve the edge tightly down onto the cap (slightly embedded for zero gap)
            drop = -((sr * sr) / max(0.02, cap_radius)) * 0.78
            edge_v.append(bm_spot.verts.new(w_center + radial_offset + w_norm * (drop - 0.002)))
        for j in range(spot_segs):
            jn = (j + 1) % spot_segs
            bm_spot.faces.new((crown_v, edge_v[j], edge_v[jn]))


def _add_fern_tuft(
    bm_fern: bmesh.types.BMesh,
    origin: Vector,
    frond_specs: list[tuple[float, float, float, float]],
    rng: random.Random,
) -> None:
    """
    Build lush arching 3D basal fern fronds fanning from origin.
    Each spec: (yaw_rad, length, max_height, width).
    """
    for yaw, length, max_h, width in frond_specs:
        fwd = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        side = Vector((-math.sin(yaw), math.cos(yaw), 0.0))
        pairs = 5
        prev_mid: bmesh.types.BMVert | None = None

        # Continuous arching leaf blade with bold serrated storybook pinnae
        for i in range(pairs + 1):
            u = i / pairs
            arch_z = max_h * math.sin(u * math.pi * 0.86)
            dist = length * u
            stem_pt = origin + fwd * dist + Vector((0.0, 0.0, arch_z))
            mid_v = bm_fern.verts.new(stem_pt)

            if i == pairs:
                tip_v = bm_fern.verts.new(
                    stem_pt + fwd * (length * 0.16) - Vector((0.0, 0.0, max_h * 0.08))
                )
                if prev_mid is not None:
                    w_tip = width * 0.34
                    l_t = bm_fern.verts.new(stem_pt - side * w_tip + Vector((0.0, 0.0, w_tip * 0.28)))
                    r_t = bm_fern.verts.new(stem_pt + side * w_tip + Vector((0.0, 0.0, w_tip * 0.28)))
                    bm_fern.faces.new((prev_mid, l_t, tip_v))
                    bm_fern.faces.new((prev_mid, tip_v, r_t))
                continue

            env = math.sin(max(0.22, u) * math.pi * 0.92)
            w = width * env * (0.94 + rng.uniform(-0.06, 0.06))
            lift = w * 0.30
            l_outer = bm_fern.verts.new(
                stem_pt - side * w + fwd * (length * 0.09) + Vector((0.0, 0.0, lift))
            )
            r_outer = bm_fern.verts.new(
                stem_pt + side * w + fwd * (length * 0.09) + Vector((0.0, 0.0, lift))
            )
            l_shoulder = bm_fern.verts.new(
                stem_pt - side * (w * 0.45) - fwd * (length * 0.025) + Vector((0.0, 0.0, lift * 0.35))
            )
            r_shoulder = bm_fern.verts.new(
                stem_pt + side * (w * 0.45) - fwd * (length * 0.025) + Vector((0.0, 0.0, lift * 0.35))
            )
            if prev_mid is not None:
                bm_fern.faces.new((prev_mid, l_shoulder, l_outer, mid_v))
                bm_fern.faces.new((prev_mid, mid_v, r_outer, r_shoulder))
            else:
                bm_fern.faces.new((mid_v, l_shoulder, l_outer))
                bm_fern.faces.new((mid_v, r_outer, r_shoulder))
            prev_mid = mid_v


def _add_ground_stone(
    bm: bmesh.types.BMesh,
    center: Vector,
    scale: tuple[float, float, float],
    yaw: float,
    rng: random.Random,
) -> None:
    """Small faceted river stone with flattened bottom resting cleanly on z=0."""
    bm_tmp = bmesh.new()
    bmesh.ops.create_icosphere(bm_tmp, subdivisions=1, radius=1.0)
    sx, sy, sz = scale
    rot = Matrix.Rotation(yaw, 3, "Z")
    for v in bm_tmp.verts:
        d = 1.0 + rng.uniform(-0.14, 0.14)
        p = Vector((v.co.x * sx * d, v.co.y * sy * d, v.co.z * sz * d))
        if p.z < -sz * 0.48:
            p.z = -sz * 0.48
        v.co = center + (rot @ p)

    vert_map = {v: bm.verts.new(v.co) for v in bm_tmp.verts}
    for f in bm_tmp.faces:
        bm.faces.new([vert_map[v] for v in f.verts])
    bm_tmp.free()


def _ground_all_to_zero(root: bpy.types.Object) -> None:
    """Shift scene mesh vertices slightly along Z so the lowest point rests flush at z = 0.0."""
    bpy.context.view_layer.update()
    min_z = float("inf")
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wz = (mw @ v.co).z
            if wz < min_z:
                min_z = wz
    if min_z != float("inf") and abs(min_z) > 1e-4:
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH" and obj.parent == root:
                obj.location.z -= min_z
        bpy.context.view_layer.update()


def build_variant_0(root: bpy.types.Object, rng: random.Random) -> None:
    """Classic curved hollow mossy log with 3 spotted toadstools, fern tuft, and stone."""
    bm_bark = bmesh.new()
    bm_wood = bmesh.new()
    bm_recess = bmesh.new()
    bm_moss = bmesh.new()
    bm_moss_lt = bmesh.new()
    bm_stem = bmesh.new()
    bm_cap = bmesh.new()
    bm_spot = bmesh.new()
    bm_fern = bmesh.new()
    bm_stone = bmesh.new()

    # Main curved hollow log running roughly along X (-0.60 -> +0.58), open end turned gently toward -Y camera
    def spine(s: float) -> tuple[Vector, Vector]:
        x = -0.60 + 1.18 * s
        y = 0.07 * math.sin(s * math.pi) - 0.12 * (s ** 1.7)
        z = 0.158 + 0.014 * math.sin(s * math.pi)
        dx = 1.18
        dy = 0.07 * math.pi * math.cos(s * math.pi) - 0.12 * 1.7 * (max(s, 1e-4) ** 0.7)
        dz = 0.014 * math.pi * math.cos(s * math.pi)
        return Vector((x, y, z)), Vector((dx, dy, dz))

    def radius(s: float) -> float:
        # Gently flared root-end at -X, sturdy hollow opening at +X
        return 0.168 + 0.022 * ((1.0 - s) ** 2.0) - 0.012 * math.sin(s * math.pi)

    surf = _add_hollow_log_tube(
        bm_bark,
        bm_wood,
        bm_recess,
        spine_fn=spine,
        radius_fn=radius,
        rings=14,
        segs=14,
        hollow_ratio=0.62,
        hollow_depth_s=0.46,
        cut_slant=0.055,
        seed=1.3,
        close_far_end=True,
    )

    # Small broken twig stub poking off the upper-back left flank
    stub_pos, stub_n = surf(0.32, math.radians(52))
    _add_twig_stub(
        bm_bark,
        bm_wood,
        base_pos=stub_pos - stub_n * 0.03,
        direction=Vector((-0.18, 0.72, 0.66)),
        length=0.22,
        r_base=0.036,
        r_tip=0.018,
        curve=Vector((-0.02, 0.04, 0.03)),
    )

    # Sculpted moss cushions draped along top ridge and gentle front flank
    moss_specs = [
        (0.24, 92, 0.18, 0.135, 0.048, False),
        (0.36, 114, 0.13, 0.105, 0.038, True),
        (0.50, 86, 0.19, 0.140, 0.052, False),
        (0.59, 110, 0.125, 0.095, 0.036, True),
        (0.73, 95, 0.155, 0.120, 0.044, False),
        (0.81, 122, 0.10, 0.085, 0.032, True),
        (0.14, 126, 0.115, 0.092, 0.034, False),
    ]
    for s, deg, lt, ls, h, is_light in moss_specs:
        c, tan = spine(s)
        pos, nrm = surf(s, math.radians(deg))
        _add_moss_cushion(
            bm_moss_lt if is_light else bm_moss,
            center=pos - nrm * 0.016,
            normal=nrm,
            tangent=tan,
            len_t=lt,
            len_s=ls,
            height=h,
            rng=rng,
        )

    # Charming cluster of 3 storybook spotted toadstools nestled on the front (-Y) side
    toadstools = [
        # (pos, height, cap_r, cap_h, lean_vec, spots)
        (Vector((0.18, -0.26, 0.0)), 0.255, 0.112, 0.088, Vector((0.025, -0.045, 0.0)), 7),
        (Vector((0.02, -0.30, 0.0)), 0.165, 0.084, 0.068, Vector((-0.022, -0.032, 0.0)), 6),
        (Vector((0.32, -0.29, 0.0)), 0.118, 0.062, 0.052, Vector((0.030, -0.020, 0.0)), 5),
    ]
    for pos, h, cr, ch, lean, nspots in toadstools:
        _add_toadstool(bm_stem, bm_cap, bm_spot, pos, h, cr, ch, lean, rng, num_spots=nspots)

    # Arching 3D basal fern tuft flanking the rear-left side for layered height
    fronds = [
        (math.radians(108), 0.44, 0.40, 0.125),
        (math.radians(144), 0.42, 0.36, 0.115),
        (math.radians(74), 0.40, 0.42, 0.120),
        (math.radians(176), 0.38, 0.30, 0.105),
        (math.radians(40), 0.34, 0.32, 0.100),
    ]
    _add_fern_tuft(bm_fern, Vector((-0.36, 0.19, 0.0)), fronds, rng)

    # Small grounding river stone nestled near the front-left flank
    _add_ground_stone(bm_stone, Vector((-0.24, -0.25, 0.046)), (0.115, 0.092, 0.078), 0.45, rng)

    _finalize_bmesh(bm_bark, "LogBark", get_mat("Bark"), root)
    _finalize_bmesh(bm_wood, "LogCutWood", get_mat("OakLight"), root)
    _finalize_bmesh(bm_recess, "LogHollowInterior", get_mat("RecessDark"), root, recalc_normals=False)
    _finalize_bmesh(bm_moss, "LogMoss", get_mat("Moss"), root)
    _finalize_bmesh(bm_moss_lt, "LogMossLight", get_mat("MossLight"), root)
    _finalize_bmesh(bm_stem, "ToadstoolStems", get_mat("ToadstoolStem"), root)
    _finalize_bmesh(bm_cap, "ToadstoolCaps", get_mat("ToadstoolCap"), root)
    _finalize_bmesh(bm_spot, "ToadstoolSpots", get_mat("ToadstoolSpot"), root)
    _finalize_bmesh(bm_fern, "FernTuft", get_mat("FernGreen"), root)
    _finalize_bmesh(bm_stone, "GroundStone", get_mat("StoneA"), root)

    _ground_all_to_zero(root)


def build_variant_1(root: bpy.types.Object, rng: random.Random) -> None:
    """Forked stubby hollow mossy log with a cluster of 4 varied-height toadstools."""
    bm_bark = bmesh.new()
    bm_wood = bmesh.new()
    bm_recess = bmesh.new()
    bm_moss = bmesh.new()
    bm_moss_lt = bmesh.new()
    bm_stem = bmesh.new()
    bm_cap = bmesh.new()
    bm_spot = bmesh.new()
    bm_fern = bmesh.new()
    bm_stone = bmesh.new()

    # Shorter, chunkier main hollow log curved gently toward the -Y camera so the cavity reads boldly
    def spine_main(s: float) -> tuple[Vector, Vector]:
        x = -0.52 + 1.00 * s
        y = 0.05 * math.sin(s * math.pi) - 0.15 * (s ** 1.5)
        z = 0.168 + 0.012 * math.sin(s * math.pi)
        dx = 1.00
        dy = 0.05 * math.pi * math.cos(s * math.pi) - 0.15 * 1.5 * (max(s, 1e-4) ** 0.5)
        dz = 0.012 * math.pi * math.cos(s * math.pi)
        return Vector((x, y, z)), Vector((dx, dy, dz))

    def radius_main(s: float) -> float:
        return 0.184 + 0.020 * ((1.0 - s) ** 1.8) - 0.010 * s

    surf_main = _add_hollow_log_tube(
        bm_bark,
        bm_wood,
        bm_recess,
        spine_fn=spine_main,
        radius_fn=radius_main,
        rings=13,
        segs=14,
        hollow_ratio=0.62,
        hollow_depth_s=0.44,
        cut_slant=0.032,
        seed=4.7,
        close_far_end=True,
    )

    # Secondary forked hollow limb splitting smoothly toward +X / +Y
    def spine_fork(s: float) -> tuple[Vector, Vector]:
        x = -0.10 + 0.48 * s
        y = 0.04 + 0.30 * (s ** 1.15)
        z = 0.175 + 0.065 * s
        dx = 0.48
        dy = 0.30 * 1.15 * (max(s, 1e-4) ** 0.15)
        dz = 0.065
        return Vector((x, y, z)), Vector((dx, dy, dz))

    def radius_fork(s: float) -> float:
        return 0.132 * (1.0 - 0.24 * s)

    surf_fork = _add_hollow_log_tube(
        bm_bark,
        bm_wood,
        bm_recess,
        spine_fn=spine_fork,
        radius_fn=radius_fork,
        rings=9,
        segs=12,
        hollow_ratio=0.58,
        hollow_depth_s=0.44,
        cut_slant=0.035,
        seed=8.1,
        close_far_end=False,
    )

    # Small broken twig stub poking upward off the rear fork
    stub_pos, stub_n = surf_fork(0.45, math.radians(108))
    _add_twig_stub(
        bm_bark,
        bm_wood,
        base_pos=stub_pos - stub_n * 0.025,
        direction=Vector((-0.14, 0.38, 0.90)),
        length=0.17,
        r_base=0.032,
        r_tip=0.016,
        curve=Vector((0.02, 0.02, 0.02)),
    )

    # Lush sculpted moss cushions across main trunk & fork saddle
    main_moss = [
        (0.20, 96, 0.16, 0.125, 0.048, False),
        (0.36, 118, 0.125, 0.10, 0.038, True),
        (0.52, 88, 0.165, 0.135, 0.050, False),
        (0.64, 112, 0.12, 0.095, 0.038, True),
        (0.78, 94, 0.135, 0.11, 0.042, False),
    ]
    for s, deg, lt, ls, h, is_light in main_moss:
        _, tan = spine_main(s)
        pos, nrm = surf_main(s, math.radians(deg))
        _add_moss_cushion(
            bm_moss_lt if is_light else bm_moss,
            center=pos - nrm * 0.008,
            normal=nrm,
            tangent=tan,
            len_t=lt,
            len_s=ls,
            height=h,
            rng=rng,
        )

    fork_moss = [
        (0.34, 92, 0.125, 0.098, 0.038, False),
        (0.64, 108, 0.105, 0.085, 0.034, True),
    ]
    for s, deg, lt, ls, h, is_light in fork_moss:
        _, tan = spine_fork(s)
        pos, nrm = surf_fork(s, math.radians(deg))
        _add_moss_cushion(
            bm_moss_lt if is_light else bm_moss,
            center=pos - nrm * 0.014,
            normal=nrm,
            tangent=tan,
            len_t=lt,
            len_s=ls,
            height=h,
            rng=rng,
        )

    # Rich cluster of 4 varied-height storybook spotted toadstools flanking the front
    toadstools = [
        (Vector((-0.02, -0.32, 0.0)), 0.270, 0.116, 0.092, Vector((-0.018, -0.048, 0.0)), 7),
        (Vector((0.17, -0.31, 0.0)), 0.195, 0.092, 0.074, Vector((0.026, -0.036, 0.0)), 6),
        (Vector((-0.18, -0.29, 0.0)), 0.145, 0.072, 0.060, Vector((-0.028, -0.024, 0.0)), 5),
        (Vector((0.08, -0.38, 0.0)), 0.102, 0.056, 0.046, Vector((0.018, -0.022, 0.0)), 5),
    ]
    for pos, h, cr, ch, lean, nspots in toadstools:
        _add_toadstool(bm_stem, bm_cap, bm_spot, pos, h, cr, ch, lean, rng, num_spots=nspots)

    # Arching fern tuft nestled in the rear hollow between main trunk and fork
    fronds = [
        (math.radians(102), 0.42, 0.40, 0.118),
        (math.radians(138), 0.40, 0.36, 0.110),
        (math.radians(66), 0.38, 0.39, 0.112),
        (math.radians(172), 0.34, 0.28, 0.096),
    ]
    _add_fern_tuft(bm_fern, Vector((-0.34, 0.20, 0.0)), fronds, rng)

    # Small grounding river stone tucked cleanly beside the toadstools (away from hollow mouth!)
    _add_ground_stone(bm_stone, Vector((-0.36, -0.25, 0.046)), (0.112, 0.090, 0.076), 0.52, rng)

    _finalize_bmesh(bm_bark, "LogBark", get_mat("Bark"), root)
    _finalize_bmesh(bm_wood, "LogCutWood", get_mat("OakLight"), root)
    _finalize_bmesh(bm_recess, "LogHollowInterior", get_mat("RecessDark"), root, recalc_normals=False)
    _finalize_bmesh(bm_moss, "LogMoss", get_mat("Moss"), root)
    _finalize_bmesh(bm_moss_lt, "LogMossLight", get_mat("MossLight"), root)
    _finalize_bmesh(bm_stem, "ToadstoolStems", get_mat("ToadstoolStem"), root)
    _finalize_bmesh(bm_cap, "ToadstoolCaps", get_mat("ToadstoolCap"), root)
    _finalize_bmesh(bm_spot, "ToadstoolSpots", get_mat("ToadstoolSpot"), root)
    _finalize_bmesh(bm_fern, "FernTuft", get_mat("FernGreen"), root)
    _finalize_bmesh(bm_stone, "GroundStone", get_mat("StoneA"), root)

    _ground_all_to_zero(root)


def main() -> None:
    args = parse_args()
    variant = int(args.variant)
    asset_id = "mossy_log" if variant == 0 else f"mossy_log_v{variant}"

    reset_scene()
    root = create_root(asset_id)
    rng = random.Random(2026 + variant * 131)

    if variant == 0:
        build_variant_0(root, rng)
    else:
        build_variant_1(root, rng)

    entry = export_asset(
        asset_id=asset_id,
        asset_class=ASSET_CLASS,
        root=root,
        variant=variant,
    )
    footprint = max(entry["bounds"]["size"][0], entry["bounds"]["size"][2])
    if footprint > MAX_FOOTPRINT:
        raise RuntimeError(
            f"Target vignette footprint exceeded for '{asset_id}': {footprint:.4f} > {MAX_FOOTPRINT}"
        )

    render_asset_preview(asset_id, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
