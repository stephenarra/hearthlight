"""
Unfaded Wood procedural Sunken Bell Shrine landmark (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/landmarks/sunken_bell.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
from mathutils import Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    add_socket,
    create_cyl,
    create_pebble,
    create_root,
    create_rounded_box,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_ID = "sunken_bell"
ASSET_CLASS = "landmark"

# Key vertical dimensions (real tile scale: 1.0 unit = 1 tile).
DAIS_T1_H = 0.065
DAIS_T2_H = 0.065
DAIS_TOP_Z = DAIS_T1_H + DAIS_T2_H  # 0.130
CROSSBAR_UNDERSIDE_Z = 0.685
CROSSBAR_H = 0.066
CROSSBAR_CENTER_Z = CROSSBAR_UNDERSIDE_Z + CROSSBAR_H * 0.5
BELL_PIVOT_Z = CROSSBAR_UNDERSIDE_Z


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Sunken Bell Shrine landmark GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_annulus(
    name: str,
    r_inner: float,
    r_outer: float,
    height: float,
    segs: int = 24,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_top: float = 0.008,
    mat: bpy.types.Material | None = None,
    jitter: float = 0.0,
    rng: random.Random | None = None,
) -> bpy.types.Object:
    """Create a smooth stone ring/annulus seated at z=0 in local space."""
    r = rng if rng is not None else random.Random(2026)
    bm = bmesh.new()

    ring_bo = []
    ring_bi = []
    ring_to = []
    ring_ti = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        jr = r.uniform(-jitter, jitter) if jitter > 0.0 else 0.0
        jz = r.uniform(-jitter * 0.4, jitter * 0.4) if jitter > 0.0 else 0.0
        ro = r_outer + jr
        ri = max(0.01, r_inner + jr * 0.5)
        b_in = max(0.0, min(bevel_top, (ro - ri) * 0.25))
        ring_bo.append(bm.verts.new((ca * ro, sa * ro, 0.0)))
        ring_bi.append(bm.verts.new((ca * ri, sa * ri, 0.0)))
        ring_to.append(bm.verts.new((ca * (ro - b_in), sa * (ro - b_in), height + jz)))
        ring_ti.append(bm.verts.new((ca * (ri + b_in), sa * (ri + b_in), height + jz)))

    for i in range(segs):
        ni = (i + 1) % segs
        # Outer wall
        bm.faces.new((ring_bo[i], ring_bo[ni], ring_to[ni], ring_to[i]))
        # Inner wall
        bm.faces.new((ring_bi[ni], ring_bi[i], ring_ti[i], ring_ti[ni]))
        # Top cap
        bm.faces.new((ring_to[i], ring_to[ni], ring_ti[ni], ring_ti[i]))
        # Bottom cap
        bm.faces.new((ring_bi[i], ring_bi[ni], ring_bo[ni], ring_bo[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_lathe(
    name: str,
    profile_rz: Sequence[tuple[float, float]],
    segs: int = 20,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    cap_top: bool = False,
    cap_bottom: bool = False,
) -> bpy.types.Object:
    """Revolve a closed or open (radius, z) profile around the local Z axis."""
    bm = bmesh.new()
    rings = []
    for rad, z in profile_rz:
        ring = []
        rr = max(0.0005, float(rad))
        for i in range(segs):
            a = (i / segs) * math.tau
            ring.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, float(z))))
        rings.append(ring)

    n_rings = len(rings)
    for ir in range(n_rings - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[ir][i], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][i]))

    if cap_top and n_rings > 0:
        bm.faces.new(rings[0])
    if cap_bottom and n_rings > 0:
        bm.faces.new(list(reversed(rings[-1])))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_fern_frond(
    name: str,
    length: float,
    width: float,
    arch_height: float,
    loc: Sequence[float],
    rot: Sequence[float],
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Create a low-poly arched fern blade pointing along local +X."""
    bm = bmesh.new()
    segs = 4
    left_v = []
    right_v = []
    for i in range(segs):
        t = i / segs
        x = t * length
        z = math.sin(t * math.pi * 0.85) * arch_height
        w = width * math.sin(max(0.08, t) * math.pi * 0.92) * (1.0 - t * 0.35)
        left_v.append(bm.verts.new((x, w, z)))
        right_v.append(bm.verts.new((x, -w, z)))
    tip = bm.verts.new((length * 1.12, 0.0, arch_height * 0.38))

    for i in range(segs - 1):
        bm.faces.new((left_v[i], right_v[i], right_v[i + 1], left_v[i + 1]))
    bm.faces.new((left_v[-1], right_v[-1], tip))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_fern_tuft(
    name_prefix: str,
    loc: Sequence[float],
    scale: float,
    mat: bpy.types.Material,
    rng: random.Random,
    parent: bpy.types.Object,
    count: int = 5,
) -> None:
    """Scatter a radiating cluster of delicate arched fern fronds."""
    base_yaw = rng.uniform(0.0, math.tau)
    for i in range(count):
        yaw = base_yaw + (i / count) * math.tau + rng.uniform(-0.22, 0.22)
        pitch = rng.uniform(-0.28, -0.05)
        frond = _create_fern_frond(
            f"{name_prefix}_{i}",
            length=scale * rng.uniform(0.85, 1.2),
            width=scale * rng.uniform(0.18, 0.26),
            arch_height=scale * rng.uniform(0.32, 0.48),
            loc=loc,
            rot=(rng.uniform(-0.12, 0.12), pitch, yaw),
            mat=mat,
        )
        frond.parent = parent


def _create_voussoir_stone(
    name: str,
    width_x: float,
    depth_y: float,
    height_z: float,
    taper: float,
    loc: Sequence[float],
    rot_y: float,
    mat: bpy.types.Material,
    rng: random.Random,
) -> bpy.types.Object:
    """Create a tapered carved wedge stone (voussoir) for the shrine archway."""
    bm = bmesh.new()
    hw_b = width_x * 0.5 * (1.0 - taper)
    hw_t = width_x * 0.5 * (1.0 + taper)
    hd = depth_y * 0.5
    hh = height_z * 0.5

    v0 = bm.verts.new((-hw_b, -hd, -hh))
    v1 = bm.verts.new((hw_b, -hd, -hh))
    v2 = bm.verts.new((hw_b, hd, -hh))
    v3 = bm.verts.new((-hw_b, hd, -hh))
    v4 = bm.verts.new((-hw_t, -hd, hh))
    v5 = bm.verts.new((hw_t, -hd, hh))
    v6 = bm.verts.new((hw_t, hd, hh))
    v7 = bm.verts.new((-hw_t, hd, hh))

    bm.faces.new((v0, v3, v2, v1))
    bm.faces.new((v4, v5, v6, v7))
    bm.faces.new((v0, v1, v5, v4))
    bm.faces.new((v2, v3, v7, v6))
    bm.faces.new((v0, v4, v7, v3))
    bm.faces.new((v1, v2, v6, v5))

    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.008,
        segments=1,
        affect="EDGES",
        clamp_overlap=True,
    )
    for v in bm.verts:
        v.co.x += rng.uniform(-0.003, 0.003)
        v.co.y += rng.uniform(-0.003, 0.003)
        v.co.z += rng.uniform(-0.003, 0.003)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = (0.0, rot_y, 0.0)
    obj.data.materials.append(mat)
    return link_obj(obj)


def build_votive_lantern(
    name: str,
    loc: Sequence[float],
    mat_stone_a: bpy.types.Material,
    mat_stone_b: bpy.types.Material,
    mat_stone_c: bpy.types.Material,
    mat_iron: bpy.types.Material,
    mat_glow: bpy.types.Material,
    mat_moss: bpy.types.Material,
    rng: random.Random,
    parent: bpy.types.Object,
) -> None:
    """Build a small glowing mossy stone shrine votive lantern."""
    lx, ly, lz = loc

    # Wide chamfered base plinth
    p1 = create_cyl(f"{name}_Base", 0.068, 0.058, 0.026, verts=6, loc=(lx, ly, lz + 0.013), mat=mat_stone_c)
    p1.parent = parent

    # Short tapered pedestal column
    p2 = create_cyl(f"{name}_Pedestal", 0.040, 0.033, 0.072, verts=6, loc=(lx, ly, lz + 0.062), mat=mat_stone_b)
    p2.parent = parent

    # Flared fire-box platform shelf
    p3 = create_cyl(f"{name}_Shelf", 0.046, 0.068, 0.024, verts=6, loc=(lx, ly, lz + 0.110), mat=mat_stone_a)
    p3.parent = parent

    # Glowing inner lantern core
    core_z = lz + 0.162
    glow = create_cyl(f"{name}_Glow", 0.033, 0.031, 0.074, verts=6, loc=(lx, ly, core_z), mat=mat_glow)
    glow.parent = parent

    # Four slim iron corner cage bars framing the glow
    for i in range(4):
        ang = math.pi * 0.25 + i * math.pi * 0.5
        bx = lx + math.cos(ang) * 0.041
        by = ly + math.sin(ang) * 0.041
        bar = create_rounded_box(
            f"{name}_Cage_{i}",
            (0.010, 0.010, 0.082),
            (bx, by, core_z),
            (0.0, 0.0, ang),
            bevel=0.0,
            segs=0,
            mat=mat_iron,
            smooth=False,
        )
        bar.parent = parent

    # Flared stone roof cap
    cap = create_cyl(f"{name}_Cap", 0.082, 0.026, 0.046, verts=6, loc=(lx, ly, lz + 0.222), mat=mat_stone_b)
    cap.parent = parent

    # Top stone finial bud
    finial = create_pebble(
        f"{name}_Finial",
        (0.020, 0.020, 0.022),
        (lx, ly, lz + 0.255),
        mat=mat_stone_c,
        subdiv=1,
        jitter=0.05,
        flatten_bottom=None,
        rng=rng,
    )
    finial.parent = parent

    # Tiny moss tuft hugging the roof eaves
    ma = rng.uniform(0.0, math.tau)
    moss = create_pebble(
        f"{name}_Moss",
        (0.028, 0.022, 0.013),
        (lx + math.cos(ma) * 0.048, ly + math.sin(ma) * 0.048, lz + 0.226),
        mat=mat_moss,
        subdiv=0,
        jitter=0.18,
        rng=rng,
    )
    moss.parent = parent


def build_sunken_bell(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(4109 + variant)
    reset_scene()

    # Palette-driven Principled BSDF materials ONLY (zero hardcoded colors!).
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_brass = get_mat("Brass")
    mat_iron = get_mat("Iron")
    mat_glow = get_mat("LanternGlow")
    mat_dark = get_mat("RecessDark")
    mat_grass = get_mat("GrassBase")

    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]

    root = create_root("BellShrineRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # ------------------------------------------------------------------
    # 1. Wide circular stepped mossy stone dais seated on z = 0.0
    # ------------------------------------------------------------------
    # Tier 1 outer disc (radius 0.42)
    add(
        create_cyl(
            "DaisTier1",
            0.422,
            0.412,
            DAIS_T1_H,
            verts=24,
            loc=(0.0, 0.0, DAIS_T1_H * 0.5),
            mat=mat_stone_c,
        )
    )

    # Ring of weathered hand-laid kerb pebbles around lower dais edge
    n_kerb = 18
    for i in range(n_kerb):
        ang = (i / n_kerb) * math.tau + rng.uniform(-0.04, 0.04)
        # Leave clear space at front step (-Y)
        if abs(ang - math.pi * 1.5) < 0.34:
            continue
        kr = 0.402 + rng.uniform(-0.012, 0.010)
        kx, ky = math.cos(ang) * kr, math.sin(ang) * kr
        add(
            create_pebble(
                f"KerbStone_{i}",
                (rng.uniform(0.052, 0.072), rng.uniform(0.036, 0.048), rng.uniform(0.028, 0.038)),
                (kx, ky, 0.024),
                (0.0, 0.0, ang + math.pi * 0.5),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.14,
                rng=rng,
            )
        )

    # Tier 2 upper circular platform (radius 0.31)
    add(
        create_cyl(
            "DaisTier2",
            0.312,
            0.304,
            DAIS_T2_H,
            verts=24,
            loc=(0.0, 0.0, DAIS_T1_H + DAIS_T2_H * 0.5),
            mat=mat_stone_a,
        )
    )

    # Front stepped approach slabs along -Y (stay well within footprint <= 1.0)
    add(
        create_rounded_box(
            "FrontStepLow",
            (0.28, 0.13, 0.056),
            (0.0, -0.395, 0.028),
            bevel=0.010,
            segs=1,
            mat=mat_stone_b,
            jitter=0.003,
            rng=rng,
        )
    )
    add(
        create_rounded_box(
            "FrontStepHigh",
            (0.22, 0.12, 0.056),
            (0.0, -0.315, DAIS_T1_H + 0.028),
            bevel=0.010,
            segs=1,
            mat=mat_stone_b,
            jitter=0.003,
            rng=rng,
        )
    )

    # Shallow dark sunken center altar / offering basin
    add(
        create_cyl(
            "BasinDarkFloor",
            0.105,
            0.105,
            0.014,
            verts=20,
            loc=(0.0, 0.0, DAIS_TOP_Z + 0.004),
            mat=mat_dark,
        )
    )
    add(
        _create_annulus(
            "AltarBasinRim",
            r_inner=0.095,
            r_outer=0.148,
            height=0.044,
            segs=20,
            loc=(0.0, 0.0, DAIS_TOP_Z - 0.004),
            bevel_top=0.010,
            mat=mat_stone_b,
            jitter=0.003,
            rng=rng,
        )
    )

    # Small recessed offering ring inlay around the altar basin
    add(
        _create_annulus(
            "BasinInnerTrim",
            r_inner=0.156,
            r_outer=0.172,
            height=0.010,
            segs=20,
            loc=(0.0, 0.0, DAIS_TOP_Z - 0.002),
            bevel_top=0.002,
            mat=mat_stone_c,
        )
    )

    # ------------------------------------------------------------------
    # 2. Stout hand-stacked mossy stone archway pillars & curving arch
    # ------------------------------------------------------------------
    pillar_x = 0.235
    for sx in (-1, 1):
        px = sx * pillar_x
        tag = "L" if sx < 0 else "R"

        # Broad beveled pillar plinth base
        add(
            create_rounded_box(
                f"PillarBase_{tag}",
                (0.152, 0.156, 0.072),
                (px, 0.0, DAIS_TOP_Z + 0.036),
                bevel=0.012,
                segs=1,
                mat=mat_stone_c,
                jitter=0.003,
                rng=rng,
            )
        )

        # 4 hand-stacked slightly tapered carved stone courses
        course_z = DAIS_TOP_Z + 0.072
        course_heights = [0.092, 0.090, 0.088, 0.086]
        for ci, ch in enumerate(course_heights):
            taper = 1.0 - ci * 0.035
            cw = 0.122 * taper
            cd = 0.126 * taper
            add(
                create_rounded_box(
                    f"PillarCourse_{tag}_{ci}",
                    (cw, cd, ch),
                    (
                        px + rng.uniform(-0.004, 0.004),
                        rng.uniform(-0.004, 0.004),
                        course_z + ch * 0.5,
                    ),
                    (
                        rng.uniform(-0.015, 0.015),
                        rng.uniform(-0.018, 0.018),
                        rng.uniform(-0.03, 0.03),
                    ),
                    bevel=0.011,
                    segs=1,
                    mat=stone_mats[(ci + (0 if sx < 0 else 1)) % len(stone_mats)],
                    jitter=0.004,
                    rng=rng,
                )
            )
            course_z += ch - 0.004

        # Carved projecting stone capital cornice
        cap_z = course_z + 0.032
        add(
            create_rounded_box(
                f"PillarCap_{tag}",
                (0.156, 0.158, 0.062),
                (px, 0.0, cap_z),
                bevel=0.012,
                segs=1,
                mat=mat_stone_b,
                jitter=0.003,
                rng=rng,
            )
        )

        # Small shoulder haunch stone reinforcing outside of arch base
        add(
            create_rounded_box(
                f"PillarShoulder_{tag}",
                (0.084, 0.118, 0.088),
                (px + sx * 0.052, 0.0, cap_z + 0.064),
                (0.0, sx * 0.24, 0.0),
                bevel=0.010,
                segs=1,
                mat=mat_stone_a,
                jitter=0.003,
                rng=rng,
            )
        )

    # Curving stone arch constructed from tapered voussoir wedge stones
    arch_center_z = 0.625
    arch_radius_x = 0.235
    arch_radius_z = 0.290
    n_voussoirs = 9
    for i in range(n_voussoirs):
        frac = i / (n_voussoirs - 1)
        # Angle from right (0) over top (pi/2) to left (pi)
        ang = math.pi * (0.06 + frac * 0.88)
        vx = math.cos(ang) * arch_radius_x
        vz = arch_center_z + math.sin(ang) * arch_radius_z
        # Exact outward normal tilt around Y so local +Z points radially outward
        nx = math.cos(ang) / arch_radius_x
        nz = math.sin(ang) / arch_radius_z
        rot_y = math.atan2(nx, nz)
        is_keystone = i == n_voussoirs // 2
        if is_keystone:
            add(
                _create_voussoir_stone(
                    "ArchKeystone",
                    width_x=0.098,
                    depth_y=0.148,
                    height_z=0.148,
                    taper=0.14,
                    loc=(vx, 0.0, vz + 0.016),
                    rot_y=rot_y,
                    mat=mat_stone_b,
                    rng=rng,
                )
            )
        else:
            add(
                _create_voussoir_stone(
                    f"ArchVoussoir_{i}",
                    width_x=0.092,
                    depth_y=0.130,
                    height_z=0.112,
                    taper=0.12,
                    loc=(vx, 0.0, vz),
                    rot_y=rot_y,
                    mat=stone_mats[i % len(stone_mats)],
                    rng=rng,
                )
            )

    # Horizontal weathered stone crossbar / lintel beam spanning the arch throat
    # Underside sits EXACTLY at CROSSBAR_UNDERSIDE_Z (= BELL_PIVOT_Z).
    add(
        create_rounded_box(
            "ArchCrossbar",
            (0.49, 0.096, CROSSBAR_H),
            (0.0, 0.0, CROSSBAR_CENTER_Z),
            bevel=0.010,
            segs=1,
            mat=mat_stone_c,
            jitter=0.002,
            rng=rng,
        )
    )

    # Forged iron center mounting collar wrapping the stone crossbar
    add(
        create_rounded_box(
            "CrossbarIronBand",
            (0.056, 0.110, CROSSBAR_H + 0.014),
            (0.0, 0.0, CROSSBAR_CENTER_Z),
            bevel=0.004,
            segs=1,
            mat=mat_iron,
        )
    )

    # ------------------------------------------------------------------
    # 3. Separate animated bell hierarchy: ANIM_bell
    #    Pivoted EXACTLY at the underside of the stone arch crossbar.
    # ------------------------------------------------------------------
    anim_bell = bpy.data.objects.new("ANIM_bell", None)
    anim_bell.empty_display_type = "ARROWS"
    anim_bell.empty_display_size = 0.08
    anim_bell.location = (0.0, 0.0, BELL_PIVOT_Z)
    anim_bell.parent = root
    link_obj(anim_bell)

    def add_bell(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = anim_bell
        return obj

    # Iron suspension clevis/yoke descending from pivot z=0 down to bell crown
    add_bell(
        create_cyl(
            "BellPivotPin",
            0.014,
            0.014,
            0.064,
            verts=8,
            loc=(0.0, 0.0, -0.008),
            rot=(math.pi * 0.5, 0.0, 0.0),
            mat=mat_iron,
        )
    )
    add_bell(
        create_rounded_box(
            "BellYokeLoop",
            (0.044, 0.022, 0.058),
            (0.0, 0.0, -0.032),
            bevel=0.004,
            segs=1,
            mat=mat_iron,
        )
    )

    # Sculpted flared ancient brass shrine chime bell (hollow lathe profile)
    # Local z = 0 is the exact crossbar underside pivot.
    bell_profile = [
        (0.004, -0.048),  # crown top outer
        (0.036, -0.052),
        (0.062, -0.068),  # rounded shoulder
        (0.072, -0.092),  # upper waist
        (0.077, -0.098),  # raised chime band 1
        (0.073, -0.105),
        (0.078, -0.148),  # gentle flare
        (0.086, -0.184),
        (0.092, -0.190),  # raised chime band 2
        (0.089, -0.198),
        (0.112, -0.236),  # wide flared skirt
        (0.124, -0.252),  # bell mouth outer lip
        (0.119, -0.262),  # rounded sound bow bottom
        (0.106, -0.255),  # inner lip
        (0.084, -0.222),  # hollow inner cavity
        (0.062, -0.140),
        (0.044, -0.076),
        (0.004, -0.068),  # crown ceiling inner
    ]
    add_bell(
        _create_lathe(
            "BellBrassBody",
            bell_profile,
            segs=22,
            loc=(0.0, 0.0, 0.0),
            mat=mat_brass,
            cap_top=False,
            cap_bottom=False,
        )
    )

    # Iron clapper rod + bulbous striker peeking clearly below bell mouth
    add_bell(
        create_cyl(
            "BellClapperRod",
            0.008,
            0.008,
            0.215,
            verts=8,
            loc=(0.0, 0.0, -0.172),
            mat=mat_iron,
        )
    )
    add_bell(
        create_pebble(
            "BellClapperBall",
            (0.027, 0.027, 0.029),
            (0.0, 0.0, -0.282),
            mat=mat_iron,
            subdiv=1,
            jitter=0.0,
            flatten_bottom=None,
        )
    )

    # ------------------------------------------------------------------
    # 4. Two glowing stone votive lanterns flanking the front steps
    # ------------------------------------------------------------------
    for sx, tag in [(-1, "L"), (1, "R")]:
        build_votive_lantern(
            f"VotiveLantern_{tag}",
            (sx * 0.258, -0.242, DAIS_T1_H - 0.004),
            mat_stone_a=mat_stone_a,
            mat_stone_b=mat_stone_b,
            mat_stone_c=mat_stone_c,
            mat_iron=mat_iron,
            mat_glow=mat_glow,
            mat_moss=mat_moss if sx < 0 else mat_moss_lt,
            rng=rng,
            parent=root,
        )

    # ------------------------------------------------------------------
    # 5. Moss cushions, grass clumps & fern tufts across arch & dais
    # ------------------------------------------------------------------
        # Top arch moss cushions
    arch_moss_spots = [
        (-0.24, -0.02, 0.77, 0.066, 0.056, 0.028),
        (-0.18, 0.02, 0.86, 0.062, 0.054, 0.026),
        (-0.09, -0.02, 0.94, 0.066, 0.054, 0.028),
        (0.02, 0.02, 0.99, 0.056, 0.050, 0.025),
        (0.12, -0.02, 0.91, 0.066, 0.056, 0.028),
        (0.21, 0.01, 0.81, 0.062, 0.052, 0.026),
        (0.26, -0.01, 0.71, 0.048, 0.044, 0.022),
        # Crossbar top moss accents
        (-0.12, -0.02, CROSSBAR_CENTER_Z + CROSSBAR_H * 0.5 + 0.008, 0.044, 0.036, 0.016),
        (0.14, 0.02, CROSSBAR_CENTER_Z + CROSSBAR_H * 0.5 + 0.008, 0.040, 0.034, 0.015),
    ]
    for i, (mx, my, mz, sx_m, sy_m, sz_m) in enumerate(arch_moss_spots):
        add(
            create_pebble(
                f"ArchMoss_{i}",
                (sx_m, sy_m, sz_m),
                (mx, my, mz),
                (rng.uniform(-0.08, 0.08), rng.uniform(-0.12, 0.12), rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_lt,
                subdiv=1,
                jitter=0.18,
                rng=rng,
            )
        )

    # Fern tufts crowning the left arch haunch & keystone shoulder
    _create_fern_tuft(
        "ArchFern_L",
        (-0.175, -0.01, 0.885),
        scale=0.095,
        mat=mat_leaf,
        rng=rng,
        parent=root,
        count=5,
    )
    _create_fern_tuft(
        "ArchFern_R",
        (0.145, 0.015, 0.915),
        scale=0.082,
        mat=mat_leaf,
        rng=rng,
        parent=root,
        count=4,
    )

    # Dais edge moss cushions & fern tufts framing the pillars and steps
    dais_moss_spots = [
        (-0.34, -0.10, DAIS_T1_H + 0.006, 0.056, 0.046, 0.022),
        (0.35, -0.06, DAIS_T1_H + 0.006, 0.058, 0.048, 0.024),
        (-0.27, 0.24, DAIS_T1_H + 0.006, 0.060, 0.050, 0.022),
        (0.24, 0.26, DAIS_T1_H + 0.006, 0.054, 0.046, 0.022),
        (-0.17, -0.36, 0.048, 0.048, 0.040, 0.020),
        (0.17, -0.35, 0.048, 0.046, 0.038, 0.020),
        # Upper dais moss near pillar feet
        (-0.26, 0.09, DAIS_TOP_Z + 0.008, 0.048, 0.042, 0.020),
        (0.25, -0.08, DAIS_TOP_Z + 0.008, 0.046, 0.040, 0.018),
        # Rim moss on the sunken altar basin
        (-0.115, 0.075, DAIS_TOP_Z + 0.038, 0.032, 0.026, 0.014),
        (0.118, -0.065, DAIS_TOP_Z + 0.038, 0.028, 0.024, 0.012),
    ]
    for i, (mx, my, mz, sx_m, sy_m, sz_m) in enumerate(dais_moss_spots):
        add(
            create_pebble(
                f"DaisMoss_{i}",
                (sx_m, sy_m, sz_m),
                (mx, my, mz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else (mat_moss_lt if i % 3 == 0 else mat_grass),
                subdiv=0,
                jitter=0.22,
                rng=rng,
            )
        )

    _create_fern_tuft(
        "DaisFern_L",
        (-0.33, -0.06, DAIS_T1_H + 0.016),
        scale=0.085,
        mat=mat_leaf,
        rng=rng,
        parent=root,
        count=5,
    )
    _create_fern_tuft(
        "DaisFern_R",
        (0.32, 0.14, DAIS_T1_H + 0.016),
        scale=0.078,
        mat=mat_leaf,
        rng=rng,
        parent=root,
        count=4,
    )

    # ------------------------------------------------------------------
    # 6. Socket Empties (extracted into manifest.json)
    # ------------------------------------------------------------------
    add_socket("bell_pivot", (0.0, 0.0, BELL_PIVOT_Z), parent=root)
    add_socket("halo_shrine", (0.0, -0.06, 0.48), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_sunken_bell(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
