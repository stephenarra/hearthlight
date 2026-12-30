"""Procedural Blender 5.3+ generator for Unfaded Wood's Mossy Boulder Cluster vignette.

Builds two distinct storybook silhouette variants batched cleanly by palette material:
  --variant 0  -> boulder_cluster     (classic 3-stone mossy outcrop with side ferns)
  --variant 1  -> boulder_cluster_v1  (wider low twin-slab shelf rock with pebble trio & fern tuft)

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
      assets/blender/foliage/boulder_cluster.py -- --variant 0 [--skip-preview]
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
BLENDER_ROOT = SCRIPT_DIR.parent
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib.export import export_asset
from _lib.geometry import link_obj, reset_scene, smooth_shade
from _lib.materials import get_mat
from _lib.preview import render_asset_preview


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
            continue
        if arg.startswith("--variant="):
            variant = int(arg.split("=", 1)[1])
            i += 1
            continue
        if arg == "--skip-preview":
            skip_preview = True
            i += 1
            continue
        i += 1
    if variant not in (0, 1):
        raise ValueError(f"Unsupported variant {variant}; expected 0 or 1.")
    return variant, skip_preview


def _create_chiseled_boulder_bm(
    radii: Sequence[float],
    loc: Sequence[float],
    rot_euler: Sequence[float],
    rng: random.Random,
    subdiv: int = 2,
    plane_count: int = 5,
    flatten_top: float = 0.0,
    seat_band: float = 0.14,
    warp_amp: float = 0.075,
    base_z: float = 0.0,
) -> bmesh.types.BMesh:
    """Create a sculpted, chiseled storybook boulder grounded strictly at base_z.

    Returns the world-space bmesh so moss caps can be conformed directly to its
    exact upper facets with zero floating gaps.
    """
    rx, ry, rz = float(radii[0]), float(radii[1]), float(radii[2])
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)

    # Organic low-frequency asymmetry before planar chiseling.
    p1 = rng.uniform(0.0, math.tau)
    p2 = rng.uniform(0.0, math.tau)
    p3 = rng.uniform(0.0, math.tau)
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        w = (
            1.0
            + warp_amp * math.sin(nx * 2.4 + p1) * math.cos(ny * 2.1 + p2)
            + warp_amp * 0.65 * math.sin(nz * 2.8 + p3)
        )
        v.co = Vector((nx * rx * w, ny * ry * w, nz * rz * w))

    # Oblique planar chiseling pulls protruding verts softly back into rock facets.
    for _ in range(plane_count):
        theta = rng.uniform(0.0, math.tau)
        phi = rng.uniform(0.18 * math.pi, 0.72 * math.pi)
        n = Vector((
            math.sin(phi) * math.cos(theta),
            math.sin(phi) * math.sin(theta),
            math.cos(phi),
        )).normalized()
        # Distance from origin proportional to directional radius.
        dir_r = math.sqrt((n.x * rx) ** 2 + (n.y * ry) ** 2 + (n.z * rz) ** 2)
        dist = dir_r * rng.uniform(0.68, 0.86)
        strength = rng.uniform(0.58, 0.84)
        for v in bm.verts:
            d = v.co.dot(n)
            if d > dist:
                v.co -= n * ((d - dist) * strength)

    # Optional shelf-rock top flattening (for twin-slab variant).
    if flatten_top > 0.0:
        max_z_local = max(v.co.z for v in bm.verts)
        cap_z = max_z_local * (1.0 - flatten_top * 0.36)
        for v in bm.verts:
            if v.co.z > cap_z:
                v.co.z = cap_z + (v.co.z - cap_z) * (1.0 - flatten_top * 0.82)

    # Apply subtle rock rotation prior to final bottom seating.
    rot_mat = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot_mat, verts=bm.verts)

    # Seat the underside flat so zero rocks hover above z = 0.0.
    min_z = min(v.co.z for v in bm.verts)
    max_z = max(v.co.z for v in bm.verts)
    span_z = max(max_z - min_z, 1e-4)
    cut_z = min_z + span_z * seat_band
    for v in bm.verts:
        if v.co.z < cut_z:
            v.co.z = cut_z

    # Translate to world location with underside flush on base_z.
    new_min_z = min(v.co.z for v in bm.verts)
    offset = Vector((float(loc[0]), float(loc[1]), float(base_z) - new_min_z))
    bmesh.ops.translate(bm, verts=bm.verts, vec=offset)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _finalize_bm_obj(
    bm: bmesh.types.BMesh,
    name: str,
    mat: bpy.types.Material,
    smooth: bool = False,
    free_bm: bool = True,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    if free_bm:
        bm.free()
    if smooth:
        smooth_shade(mesh)
    else:
        count = len(mesh.polygons)
        if count > 0:
            mesh.polygons.foreach_set("use_smooth", [False] * count)
            mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_draped_moss_cap(
    source_bm: bmesh.types.BMesh,
    name: str,
    mat: bpy.types.Material,
    rng: random.Random,
    normal_z_min: float = 0.38,
    height_frac_min: float = 0.44,
    thickness: float = 0.028,
    bias_dir: Sequence[float] = (0.0, 0.0),
    bias_strength: float = 0.22,
    wave_amp: float = 0.14,
) -> bpy.types.Object | None:
    """Build a thick sculpted moss cushion directly from the upper faces of a boulder.

    The inner rim tucks slightly below the stone surface so the moss visually
    hugs the boulder from every camera angle with zero hovering edges.
    """
    source_bm.faces.ensure_lookup_table()
    source_bm.verts.ensure_lookup_table()

    zs = [v.co.z for v in source_bm.verts]
    xs = [v.co.x for v in source_bm.verts]
    ys = [v.co.y for v in source_bm.verts]
    min_z, max_z = min(zs), max(zs)
    span_z = max(max_z - min_z, 1e-4)
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5

    bx, by = float(bias_dir[0]), float(bias_dir[1])
    b_len = math.hypot(bx, by)
    if b_len > 1e-5:
        bx /= b_len
        by /= b_len

    phase = rng.uniform(0.0, math.tau)
    selected_faces = []
    for f in source_bm.faces:
        fc = f.calc_center_median()
        fn = f.normal
        angle = math.atan2(fc.y - cy, fc.x - cx)
        wave = wave_amp * math.sin(angle * 3.0 + phase) + wave_amp * 0.5 * math.cos(angle * 5.0 - phase)
        # Optional directional drift so moss drapes naturally onto a chosen shoulder.
        dx, dy = fc.x - cx, fc.y - cy
        d_len = max(math.hypot(dx, dy), 1e-4)
        align = ((dx * bx + dy * by) / d_len) * bias_strength if b_len > 1e-5 else 0.0
        h_frac = (fc.z - min_z) / span_z
        if fn.z + wave * 0.4 + align * 0.25 >= normal_z_min and h_frac + wave * 0.45 + align * 0.35 >= height_frac_min:
            selected_faces.append(f)

    if not selected_faces:
        return None

    # Copy selected faces into a standalone bmesh.
    cap_bm = bmesh.new()
    vert_map: dict[int, bmesh.types.BMVert] = {}
    for f in selected_faces:
        new_verts = []
        for v in f.verts:
            if v.index not in vert_map:
                nv = cap_bm.verts.new(v.co.copy())
                nv.normal = v.normal.copy()
                vert_map[v.index] = nv
            new_verts.append(vert_map[v.index])
        try:
            cap_bm.faces.new(new_verts)
        except ValueError:
            pass

    cap_bm.verts.ensure_lookup_table()
    cap_bm.edges.ensure_lookup_table()
    cap_bm.faces.ensure_lookup_table()
    cap_bm.normal_update()

    # Record boundary edges and vertices before extrusion.
    boundary_verts = {v for v in cap_bm.verts if v.is_boundary}
    boundary_edges = [e for e in cap_bm.edges if e.is_boundary]

    # Store base surface positions + normals for puffing/dome profile.
    orig_pos = {v: v.co.copy() for v in cap_bm.verts}
    orig_norm = {v: v.normal.copy() for v in cap_bm.verts}

    # Build a tucked skirt ring along the perimeter so no gap can ever show.
    skirt_verts: set[bmesh.types.BMVert] = set()
    if boundary_edges:
        geom = bmesh.ops.extrude_edge_only(cap_bm, edges=boundary_edges)["geom"]
        extruded_verts = [ele for ele in geom if isinstance(ele, bmesh.types.BMVert)]
        skirt_verts = set(extruded_verts)
        for sv in extruded_verts:
            closest = min(boundary_verts, key=lambda bv: (bv.co - sv.co).length_squared)
            n = orig_norm[closest]
            # Tuck downward and slightly inward into the boulder face.
            sv.co = closest.co - n * 0.018 - Vector((0.0, 0.0, 0.014))

    # Puff interior moss vertices upward into a lush velvet cushion.
    for v in orig_pos:
        n = orig_norm[v]
        if v in boundary_verts:
            # Soft rounded lip hugging the rock tightly.
            v.co = orig_pos[v] + n * (thickness * 0.34) + Vector((0.0, 0.0, thickness * 0.10))
        else:
            jitter = rng.uniform(0.88, 1.16)
            up_bias = Vector((0.0, 0.0, thickness * 0.44 * jitter))
            v.co = orig_pos[v] + n * (thickness * 0.94 * jitter) + up_bias

    # Smooth the moss edge and cushion into a soft, scalloped storybook cap.
    interior_verts = [v for v in cap_bm.verts if v not in skirt_verts]
    for _ in range(4):
        bmesh.ops.smooth_vert(
            cap_bm,
            verts=interior_verts,
            factor=0.46,
            use_axis_x=True,
            use_axis_y=True,
            use_axis_z=True,
        )
    bmesh.ops.recalc_face_normals(cap_bm, faces=cap_bm.faces)
    return _finalize_bm_obj(cap_bm, name, mat, smooth=True, free_bm=True)


def _create_fern_frond(
    bm: bmesh.types.BMesh,
    base_pos: Sequence[float],
    yaw: float,
    pitch: float,
    length: float,
    max_width: float,
    arch: float,
    twist: float = 0.0,
    pairs: int = 5,
) -> None:
    """Append a sculpted 3D woodland fern frond (central spine + paired pinnae) to bm."""
    origin = Vector(base_pos)
    dir_xy = Vector((math.cos(yaw), math.sin(yaw), 0.0))
    side_xy = Vector((-math.sin(yaw), math.cos(yaw), 0.0))

    def spine_point(t: float) -> Vector:
        # Smooth upward launch that arches gracefully outward toward the tip.
        fwd = length * (t * math.cos(pitch) + arch * 0.12 * t * t)
        up = length * (t * math.sin(pitch) - arch * 0.56 * (t ** 1.85))
        sway = side_xy * (twist * length * 0.12 * t * t)
        return origin + dir_xy * fwd + Vector((0.0, 0.0, up)) + sway

    def spine_tangent(t: float) -> Vector:
        dt = 0.02
        p0 = spine_point(max(0.0, t - dt))
        p1 = spine_point(min(1.0, t + dt))
        tan = p1 - p0
        return tan.normalized() if tan.length > 1e-5 else dir_xy

    # Slender central rachis ribbon so the frond reads solid from above and side.
    stem_w0 = max_width * 0.08
    prev_l = prev_r = None
    steps = pairs + 1
    for i in range(steps + 1):
        t = i / steps
        p = spine_point(t)
        tan = spine_tangent(t)
        side = tan.cross(Vector((0.0, 0.0, 1.0)))
        if side.length < 1e-4:
            side = side_xy
        else:
            side.normalize()
        w = stem_w0 * (1.0 - 0.72 * t)
        vl = bm.verts.new(p - side * w)
        vr = bm.verts.new(p + side * w)
        if prev_l is not None and prev_r is not None:
            bm.faces.new((prev_l, prev_r, vr, vl))
        prev_l, prev_r = vl, vr

    # Paired leaflets (pinnae) tapering nicely from lower mid-frond to tip.
    for i in range(pairs):
        t = 0.16 + 0.72 * (i / max(pairs - 1, 1))
        # Classic lanceolate envelope: widest around t ~ 0.35.
        env = math.sin(math.pi * (0.14 + 0.80 * (i / max(pairs - 1, 1))))
        leaf_len = max_width * (0.48 + 0.62 * env) * (1.0 - 0.25 * t)
        leaf_w = leaf_len * 0.34
        p = spine_point(t)
        tan = spine_tangent(t)
        side = tan.cross(Vector((0.0, 0.0, 1.0)))
        if side.length < 1e-4:
            side = side_xy
        else:
            side.normalize()
        up = side.cross(tan).normalized()

        for sgn in (-1.0, 1.0):
            # Angle leaflet slightly forward along frond & gently upward at base.
            out_dir = (side * sgn * 0.86 + tan * 0.44 + up * 0.16).normalized()
            perp = tan * 0.88 - side * sgn * 0.24
            base = p + side * sgn * (stem_w0 * 0.5)
            mid_l = base + out_dir * (leaf_len * 0.48) + perp * (leaf_w * 0.68) + up * (leaf_w * 0.20)
            mid_r = base + out_dir * (leaf_len * 0.48) - perp * (leaf_w * 0.68) + up * (leaf_w * 0.10)
            tip = base + out_dir * leaf_len - Vector((0.0, 0.0, leaf_len * 0.14))
            vb = bm.verts.new(base)
            vl = bm.verts.new(mid_l)
            vr = bm.verts.new(mid_r)
            vt = bm.verts.new(tip)
            bm.faces.new((vb, vl, vt, vr))

    # Tapered tip leaflet.
    p_tip = spine_point(0.92)
    tan_tip = spine_tangent(0.92)
    side_tip = tan_tip.cross(Vector((0.0, 0.0, 1.0)))
    if side_tip.length < 1e-4:
        side_tip = side_xy
    else:
        side_tip.normalize()
    tw = max_width * 0.16
    tl = max_width * 0.50
    vb = bm.verts.new(p_tip)
    vl = bm.verts.new(p_tip + tan_tip * (tl * 0.45) - side_tip * tw)
    vr = bm.verts.new(p_tip + tan_tip * (tl * 0.45) + side_tip * tw)
    vt = bm.verts.new(p_tip + tan_tip * tl - Vector((0.0, 0.0, tl * 0.12)))
    bm.faces.new((vb, vr, vt, vl))


def _create_fern_clump(
    name: str,
    frond_specs: Sequence[tuple[Sequence[float], float, float, float, float, float, float, int]],
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Create a batched fern clump mesh from a list of frond tuples."""
    bm = bmesh.new()
    for base_pos, yaw, pitch, length, max_width, arch, twist, pairs in frond_specs:
        _create_fern_frond(bm, base_pos, yaw, pitch, length, max_width, arch, twist, pairs=pairs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finalize_bm_obj(bm, name, mat, smooth=True, free_bm=True)


def _create_grass_tufts(
    name: str,
    tuft_specs: Sequence[tuple[Sequence[float], int, float, float]],
    mat: bpy.types.Material,
    rng: random.Random,
) -> bpy.types.Object:
    """Create small grounded grass-blade tufts tucked into rock crevices."""
    bm = bmesh.new()
    for pos, blades, height, spread in tuft_specs:
        cx, cy, cz = float(pos[0]), float(pos[1]), float(pos[2])
        for i in range(blades):
            ang = (i / max(blades, 1)) * math.tau + rng.uniform(-0.35, 0.35)
            dx, dy = math.cos(ang), math.sin(ang)
            sx, sy = -dy, dx
            r0 = rng.uniform(0.0, spread * 0.45)
            h = height * rng.uniform(0.75, 1.22)
            lean = spread * rng.uniform(0.65, 1.25)
            w = 0.011 * rng.uniform(0.85, 1.25)
            # Sink blade root slightly below z=0 for rock-solid grounding.
            b = Vector((cx + dx * r0, cy + dy * r0, cz - 0.008))
            m = Vector((cx + dx * (r0 + lean * 0.45), cy + dy * (r0 + lean * 0.45), cz + h * 0.56))
            t = Vector((cx + dx * (r0 + lean), cy + dy * (r0 + lean), cz + h))
            side = Vector((sx, sy, 0.0))
            v0 = bm.verts.new(b - side * w)
            v1 = bm.verts.new(b + side * w)
            v2 = bm.verts.new(m + side * (w * 0.62))
            v3 = bm.verts.new(m - side * (w * 0.62))
            vt = bm.verts.new(t)
            bm.faces.new((v0, v1, v2, v3))
            bm.faces.new((v3, v2, vt))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finalize_bm_obj(bm, name, mat, smooth=True, free_bm=True)


def _create_wildflower_pair(
    name_prefix: str,
    specs: Sequence[tuple[Sequence[float], float, float]],
    stem_mat: bpy.types.Material,
    petal_mat: bpy.types.Material,
    center_mat: bpy.types.Material,
) -> None:
    """Create tiny sculptural storybook wildflowers tucked at the cluster edge."""
    stem_bm = bmesh.new()
    petal_bm = bmesh.new()
    center_bm = bmesh.new()

    for pos, height, yaw in specs:
        base = Vector((float(pos[0]), float(pos[1]), float(pos[2]) - 0.006))
        lean = Vector((math.cos(yaw) * height * 0.24, math.sin(yaw) * height * 0.24, 0.0))
        mid = base + lean * 0.45 + Vector((0.0, 0.0, height * 0.55))
        head = base + lean + Vector((0.0, 0.0, height))

        # Slender triangular-prism stem (6 tris).
        sw = 0.006
        for k in range(3):
            a0 = (k / 3.0) * math.tau
            a1 = ((k + 1) / 3.0) * math.tau
            o0 = Vector((math.cos(a0) * sw, math.sin(a0) * sw, 0.0))
            o1 = Vector((math.cos(a1) * sw, math.sin(a1) * sw, 0.0))
            stem_bm.faces.new((
                stem_bm.verts.new(base + o0),
                stem_bm.verts.new(base + o1),
                stem_bm.verts.new(mid + o1 * 0.8),
                stem_bm.verts.new(mid + o0 * 0.8),
            ))
            stem_bm.faces.new((
                stem_bm.verts.new(mid + o0 * 0.8),
                stem_bm.verts.new(mid + o1 * 0.8),
                stem_bm.verts.new(head + o1 * 0.55),
                stem_bm.verts.new(head + o0 * 0.55),
            ))

        # 5 cupped little petals angled outward slightly.
        p_len = 0.032
        p_w = 0.015
        for k in range(5):
            a = yaw + (k / 5.0) * math.tau
            dir_v = Vector((math.cos(a), math.sin(a), 0.22)).normalized()
            side_v = Vector((-math.sin(a), math.cos(a), 0.0))
            vb = petal_bm.verts.new(head + dir_v * 0.006)
            vl = petal_bm.verts.new(head + dir_v * (p_len * 0.55) - side_v * p_w)
            vr = petal_bm.verts.new(head + dir_v * (p_len * 0.55) + side_v * p_w)
            vt = petal_bm.verts.new(head + dir_v * p_len + Vector((0.0, 0.0, 0.005)))
            petal_bm.faces.new((vb, vr, vt, vl))

        # Tiny bud center octahedron.
        m = Matrix.Translation(head + Vector((0.0, 0.0, 0.008)))
        bmesh.ops.create_icosphere(center_bm, subdivisions=0, radius=0.011, matrix=m)

    bmesh.ops.recalc_face_normals(stem_bm, faces=stem_bm.faces)
    bmesh.ops.recalc_face_normals(petal_bm, faces=petal_bm.faces)
    bmesh.ops.recalc_face_normals(center_bm, faces=center_bm.faces)

    _finalize_bm_obj(stem_bm, f"{name_prefix}_Stems", stem_mat, smooth=True)
    _finalize_bm_obj(petal_bm, f"{name_prefix}_Petals", petal_mat, smooth=True)
    _finalize_bm_obj(center_bm, f"{name_prefix}_Centers", center_mat, smooth=True)


def build_variant_0() -> None:
    """Classic 3-stone mossy outcrop with side ferns and tucked front pebble."""
    rng = random.Random(4109)

    stone_a = get_mat("StoneA")
    stone_b = get_mat("StoneB")
    stone_c = get_mat("StoneC")
    moss = get_mat("Moss")
    moss_light = get_mat("MossLight")
    fern = get_mat("FernGreen")
    grass = get_mat("GrassBase")
    flower_b = get_mat("FlowerB")

    # 1. Main hero boulder (tall chiseled peak slightly back-left).
    main_bm = _create_chiseled_boulder_bm(
        radii=(0.35, 0.29, 0.34),
        loc=(-0.08, 0.06),
        rot_euler=(math.radians(6), math.radians(-8), math.radians(24)),
        rng=rng,
        subdiv=3,
        plane_count=7,
        seat_band=0.18,
        warp_amp=0.085,
    )
    _create_draped_moss_cap(
        main_bm,
        "MainMossCap",
        moss,
        rng,
        normal_z_min=0.30,
        height_frac_min=0.45,
        thickness=0.028,
        bias_dir=(-0.3, 0.55),
        bias_strength=0.22,
        wave_amp=0.16,
    )
    _create_draped_moss_cap(
        main_bm,
        "MainMossHighlight",
        moss_light,
        rng,
        normal_z_min=0.62,
        height_frac_min=0.72,
        thickness=0.048,
        bias_dir=(-0.45, -0.35),
        bias_strength=0.24,
        wave_amp=0.12,
    )
    _finalize_bm_obj(main_bm, "BoulderMain", stone_a, smooth=False)

    # 2. Flanker boulder (warm StoneB nestled snugly on right-front).
    flank_bm = _create_chiseled_boulder_bm(
        radii=(0.25, 0.23, 0.23),
        loc=(0.24, -0.05),
        rot_euler=(math.radians(-5), math.radians(9), math.radians(-38)),
        rng=rng,
        subdiv=3,
        plane_count=6,
        seat_band=0.18,
        warp_amp=0.075,
    )
    _create_draped_moss_cap(
        flank_bm,
        "FlankMossCap",
        moss_light,
        rng,
        normal_z_min=0.38,
        height_frac_min=0.48,
        thickness=0.026,
        bias_dir=(-0.4, 0.5),
        bias_strength=0.20,
        wave_amp=0.15,
    )
    _finalize_bm_obj(flank_bm, "BoulderFlank", stone_b, smooth=False)

    # 3. Leaning darker accent stone tucked on front-left shoulder.
    lean_bm = _create_chiseled_boulder_bm(
        radii=(0.18, 0.14, 0.17),
        loc=(-0.26, -0.14),
        rot_euler=(math.radians(8), math.radians(16), math.radians(52)),
        rng=rng,
        subdiv=2,
        plane_count=5,
        seat_band=0.19,
        warp_amp=0.07,
    )
    _create_draped_moss_cap(
        lean_bm,
        "LeanMossCap",
        moss,
        rng,
        normal_z_min=0.40,
        height_frac_min=0.52,
        thickness=0.020,
        bias_dir=(0.2, 0.5),
        bias_strength=0.18,
        wave_amp=0.14,
    )
    _finalize_bm_obj(lean_bm, "BoulderLean", stone_c, smooth=False)

    # 4. Small grounded front-center pebble tying the silhouette together.
    pebble_bm = _create_chiseled_boulder_bm(
        radii=(0.105, 0.085, 0.078),
        loc=(0.03, -0.23),
        rot_euler=(math.radians(-4), math.radians(6), math.radians(-18)),
        rng=rng,
        subdiv=2,
        plane_count=4,
        seat_band=0.22,
        warp_amp=0.06,
    )
    _finalize_bm_obj(pebble_bm, "PebbleFront", stone_c, smooth=False)

    # 5. Lush arching 3D woodland fern fronds framing the outcrop clearly from 3/4 view.
    fronds = [
        # Right-back hero fan arching visibly above and beside the flanker boulder.
        ((0.20, 0.17, 0.0), math.radians(48), math.radians(66), 0.53, 0.118, 0.68, 0.10, 6),
        ((0.22, 0.15, 0.0), math.radians(12), math.radians(58), 0.52, 0.114, 0.76, -0.10, 6),
        ((0.25, 0.12, 0.0), math.radians(-26), math.radians(48), 0.46, 0.098, 0.80, 0.08, 5),
        ((0.18, 0.19, 0.0), math.radians(88), math.radians(72), 0.50, 0.110, 0.60, -0.10, 5),
        # Lower front-right accent frond peeking past the flanker edge.
        ((0.30, -0.02, 0.0), math.radians(-38), math.radians(46), 0.36, 0.082, 0.84, 0.08, 4),
        # Left crevice fronds sweeping out past the leaning stone.
        ((-0.31, 0.06, 0.0), math.radians(156), math.radians(58), 0.45, 0.098, 0.76, -0.10, 5),
        ((-0.30, 0.08, 0.0), math.radians(196), math.radians(46), 0.38, 0.086, 0.84, 0.10, 5),
    ]
    _create_fern_clump("FernClump", fronds, fern)

    # 6. Small grass tufts grounded in the skirt crevices.
    tufts = [
        ((-0.14, -0.25, 0.0), 5, 0.13, 0.055),
        ((0.24, -0.22, 0.0), 5, 0.12, 0.050),
        ((0.38, -0.06, 0.0), 4, 0.11, 0.045),
        ((-0.37, -0.18, 0.0), 4, 0.11, 0.045),
    ]
    _create_grass_tufts("GrassTufts", tufts, grass, rng)

    # 7. Tiny warm gold wildflower pair nestled at the front-right crevice.
    _create_wildflower_pair(
        "Wildflowers",
        [
            ((0.16, -0.24, 0.0), 0.135, math.radians(-35)),
            ((0.20, -0.21, 0.0), 0.105, math.radians(28)),
        ],
        stem_mat=grass,
        petal_mat=flower_b,
        center_mat=moss_light,
    )


def build_variant_1() -> None:
    """Wider low twin-slab shelf rock with pebble trio & fern tuft."""
    rng = random.Random(7321)

    stone_a = get_mat("StoneA")
    stone_b = get_mat("StoneB")
    stone_c = get_mat("StoneC")
    moss = get_mat("Moss")
    moss_light = get_mat("MossLight")
    fern = get_mat("FernGreen")
    grass = get_mat("GrassBase")
    flower_a = get_mat("FlowerA")

    # 1. Primary wide flat shelf slab (back-left).
    slab1_bm = _create_chiseled_boulder_bm(
        radii=(0.39, 0.28, 0.24),
        loc=(-0.13, 0.07),
        rot_euler=(math.radians(3), math.radians(-4), math.radians(14)),
        rng=rng,
        subdiv=3,
        plane_count=6,
        flatten_top=0.68,
        seat_band=0.18,
        warp_amp=0.07,
    )
    _create_draped_moss_cap(
        slab1_bm,
        "Slab1MossCap",
        moss,
        rng,
        normal_z_min=0.34,
        height_frac_min=0.45,
        thickness=0.026,
        bias_dir=(-0.2, 0.4),
        bias_strength=0.18,
        wave_amp=0.15,
    )
    _create_draped_moss_cap(
        slab1_bm,
        "Slab1MossHighlight",
        moss_light,
        rng,
        normal_z_min=0.70,
        height_frac_min=0.72,
        thickness=0.042,
        bias_dir=(-0.5, -0.45),
        bias_strength=0.25,
        wave_amp=0.12,
    )
    _finalize_bm_obj(slab1_bm, "SlabPrimary", stone_b, smooth=False)

    # 2. Secondary stepping twin slab (lower, nestled on right).
    slab2_bm = _create_chiseled_boulder_bm(
        radii=(0.29, 0.23, 0.185),
        loc=(0.24, 0.03),
        rot_euler=(math.radians(-4), math.radians(6), math.radians(-22)),
        rng=rng,
        subdiv=3,
        plane_count=6,
        flatten_top=0.60,
        seat_band=0.18,
        warp_amp=0.07,
    )
    _create_draped_moss_cap(
        slab2_bm,
        "Slab2MossCap",
        moss_light,
        rng,
        normal_z_min=0.38,
        height_frac_min=0.48,
        thickness=0.024,
        bias_dir=(0.4, 0.3),
        bias_strength=0.22,
        wave_amp=0.15,
    )
    _finalize_bm_obj(slab2_bm, "SlabSecondary", stone_a, smooth=False)

    # 3. Pebble trio stepping along the front skirt.
    pebble_specs = [
        ("PebbleA", (0.115, 0.092, 0.088), (-0.09, -0.23), (3, -5, 28), stone_c),
        ("PebbleB", (0.082, 0.070, 0.062), (0.07, -0.26), (-4, 8, -42), stone_a),
        ("PebbleC", (0.125, 0.098, 0.095), (-0.31, -0.18), (6, 4, 62), stone_c),
    ]
    for p_name, p_radii, p_loc, p_rot_deg, p_mat in pebble_specs:
        pbm = _create_chiseled_boulder_bm(
            radii=p_radii,
            loc=p_loc,
            rot_euler=tuple(math.radians(a) for a in p_rot_deg),
            rng=rng,
            subdiv=2,
            plane_count=4,
            seat_band=0.22,
            warp_amp=0.06,
        )
        _finalize_bm_obj(pbm, p_name, p_mat, smooth=False)

    # 4. Prominent fern tuft rising from the sheltered notch behind/between the twin slabs.
    fronds = [
        ((0.08, 0.21, 0.0), math.radians(66), math.radians(68), 0.52, 0.105, 0.68, 0.08, 6),
        ((0.10, 0.19, 0.0), math.radians(22), math.radians(60), 0.49, 0.100, 0.74, -0.10, 5),
        ((0.13, 0.17, 0.0), math.radians(-18), math.radians(52), 0.42, 0.088, 0.80, 0.08, 5),
        ((0.06, 0.22, 0.0), math.radians(108), math.radians(72), 0.48, 0.096, 0.62, -0.10, 5),
        ((0.04, 0.21, 0.0), math.radians(146), math.radians(58), 0.42, 0.086, 0.74, 0.10, 5),
        # Side fern sweeping clearly past the left slab rim.
        ((-0.41, 0.05, 0.0), math.radians(172), math.radians(54), 0.39, 0.084, 0.78, 0.08, 5),
        ((-0.39, 0.09, 0.0), math.radians(208), math.radians(44), 0.33, 0.074, 0.84, -0.08, 4),
    ]
    _create_fern_clump("FernClump", fronds, fern)

    # 5. Grass tufts tucked between pebbles and shelf rims.
    tufts = [
        ((0.20, -0.19, 0.0), 5, 0.12, 0.052),
        ((-0.20, -0.25, 0.0), 5, 0.11, 0.048),
        ((0.40, -0.10, 0.0), 4, 0.10, 0.045),
        ((-0.40, -0.12, 0.0), 4, 0.11, 0.045),
    ]
    _create_grass_tufts("GrassTufts", tufts, grass, rng)

    # 6. Subtle red-poppy wildflower pair beside the left pebble.
    _create_wildflower_pair(
        "Wildflowers",
        [
            ((-0.22, -0.22, 0.0), 0.125, math.radians(-115)),
            ((-0.18, -0.26, 0.0), 0.098, math.radians(-48)),
        ],
        stem_mat=grass,
        petal_mat=flower_a,
        center_mat=moss_light,
    )


def main() -> None:
    variant, skip_preview = _parse_args()
    reset_scene()

    if variant == 0:
        asset_id = "boulder_cluster"
        build_variant_0()
    else:
        asset_id = "boulder_cluster_v1"
        build_variant_1()

    export_asset(asset_id=asset_id, asset_class="foliage", variant=variant)
    render_asset_preview(asset_id=asset_id, skip_preview=skip_preview)


if __name__ == "__main__":
    main()
