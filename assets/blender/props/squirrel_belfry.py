"""
Hearthlight procedural storybook Squirrel Belfry (Blender 5.3.1).

Miniature wooden woodland belltower defense turret with a mossy fieldstone plinth,
battered oak frame, open arched belfry housing, flared scalloped shingled turret roof,
warm hanging amber lantern, and an animated cast-brass bell pivoted cleanly at the
upper crossbar yoke.

Run headless:
  Blender --background --python assets/blender/props/squirrel_belfry.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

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

ASSET_ID = "squirrel_belfry"
ASSET_CLASS = "prop"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight Squirrel Belfry prop GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_tuft(
    name: str,
    scale: tuple[float, float, float],
    loc: tuple[float, float, float],
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    jitter: float = 0.14,
    rng: random.Random | None = None,
) -> bpy.types.Object:
    """Compact 8-tri octahedron tuft/bloom for tiny game-distance accents."""
    r = rng if rng is not None else random.Random(3042)
    bm = bmesh.new()
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    verts = [
        bm.verts.new((sx, 0.0, 0.0)),
        bm.verts.new((-sx, 0.0, 0.0)),
        bm.verts.new((0.0, sy, 0.0)),
        bm.verts.new((0.0, -sy, 0.0)),
        bm.verts.new((0.0, 0.0, sz)),
        bm.verts.new((0.0, 0.0, -sz * 0.6)),
    ]
    if jitter > 0.0:
        for v in verts:
            d = 1.0 + r.uniform(-jitter, jitter)
            v.co.x *= d
            v.co.y *= d
            v.co.z *= d
    bm.faces.new((verts[0], verts[2], verts[4]))
    bm.faces.new((verts[2], verts[1], verts[4]))
    bm.faces.new((verts[1], verts[3], verts[4]))
    bm.faces.new((verts[3], verts[0], verts[4]))
    bm.faces.new((verts[2], verts[0], verts[5]))
    bm.faces.new((verts[1], verts[2], verts[5]))
    bm.faces.new((verts[3], verts[1], verts[5]))
    bm.faces.new((verts[0], verts[3], verts[5]))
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
    return link_obj(obj)


def _create_beam_between(
    name: str,
    p0: Vector,
    p1: Vector,
    width: float,
    depth: float,
    mat: bpy.types.Material,
    bevel: float = 0.0,
    segs: int = 0,
    extend: float = 0.0,
) -> bpy.types.Object:
    """Create a rectangular timber beam cleanly aligned from p0 to p1."""
    vec = p1 - p0
    length = vec.length + extend
    mid = (p0 + p1) * 0.5
    obj = create_rounded_box(
        name,
        (width, depth, length),
        (mid.x, mid.y, mid.z),
        bevel=bevel,
        segs=segs,
        mat=mat,
        smooth=(bevel > 0.0),
    )
    if vec.length > 1e-6:
        rot_quat = vec.normalized().to_track_quat("Z", "Y")
        obj.rotation_euler = rot_quat.to_euler()
    return obj


def _create_meadow_pad(
    name: str,
    rx: float,
    ry: float,
    h: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    segs: int = 16,
) -> bpy.types.Object:
    """Low-poly smooth domed meadow plinth pad resting flush on z = 0.0."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, h))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    ring_mid = []
    ring_bot = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring_mid.append(bm.verts.new((ca * rx * 0.88, sa * ry * 0.88, h * 0.72)))
        ring_bot.append(bm.verts.new((ca * rx, sa * ry, 0.0)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_center, ring_mid[i], ring_mid[ni]))
        bm.faces.new((ring_mid[i], ring_bot[i], ring_bot[ni], ring_mid[ni]))
        bm.faces.new((bot_center, ring_bot[ni], ring_bot[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_flared_pyramid_roof(
    name: str,
    half_eave: float,
    z_eave: float,
    z_apex: float,
    thickness: float,
    mat: bpy.types.Material,
    ns: int = 5,
    nu: int = 6,
) -> bpy.types.Object:
    """Watertight 4-sided flared scalloped pyramidal turret roof shell."""

    def roof_pt(side_idx: int, u: float, s: float) -> Vector:
        # u in [-1, 1] across slope width, s in [0, 1] from apex to eave.
        # Concave swoop gives the classic storybook turret flare.
        r = half_eave * (s ** 1.18)
        z = z_apex - (z_apex - z_eave) * (s ** 0.76)
        local_x = u * r
        local_y = -r
        ang = side_idx * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)
        wx = local_x * ca - local_y * sa
        wy = local_x * sa + local_y * ca
        return Vector((wx, wy, z))

    bm = bmesh.new()
    for side in range(4):
        top_grid = []
        bot_grid = []
        for is_ in range(ns + 1):
            s = is_ / ns
            t_row = []
            b_row = []
            for iu in range(nu + 1):
                u = (iu / nu) * 2.0 - 1.0
                p = roof_pt(side, u, s)
                scallop = math.sin((iu / nu) * math.pi * 4.0) * 0.008 * (s ** 2.2)
                t_row.append(bm.verts.new((p.x, p.y, p.z + thickness * 0.55 + scallop)))
                b_row.append(bm.verts.new((p.x, p.y, p.z - thickness * 0.45)))
            top_grid.append(t_row)
            bot_grid.append(b_row)
        for is_ in range(ns):
            for iu in range(nu):
                bm.faces.new(
                    (
                        top_grid[is_][iu],
                        top_grid[is_ + 1][iu],
                        top_grid[is_ + 1][iu + 1],
                        top_grid[is_][iu + 1],
                    )
                )
                bm.faces.new(
                    (
                        bot_grid[is_][iu],
                        bot_grid[is_][iu + 1],
                        bot_grid[is_ + 1][iu + 1],
                        bot_grid[is_ + 1][iu],
                    )
                )
        # Close outer eave lip
        for iu in range(nu):
            bm.faces.new(
                (
                    top_grid[ns][iu],
                    bot_grid[ns][iu],
                    bot_grid[ns][iu + 1],
                    top_grid[ns][iu + 1],
                )
            )
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_cast_bell(
    name: str,
    mat: bpy.types.Material,
    radial_segs: int = 16,
) -> bpy.types.Object:
    """Sculpted hollow cast-brass bell in local coordinates below pivot z = 0."""
    # Profile points (radius, z) going from outer top crown -> outer flared lip -> inner cavity.
    profile = [
        (0.004, -0.048),
        (0.024, -0.050),
        (0.036, -0.062),
        (0.042, -0.082),
        (0.047, -0.112),
        (0.050, -0.118),  # raised decorative bead
        (0.049, -0.125),
        (0.057, -0.155),
        (0.072, -0.184),
        (0.095, -0.208),
        (0.104, -0.220),  # flared sound bow outer rim
        (0.100, -0.228),  # lip bottom edge
        (0.090, -0.222),  # inner lip bevel
        (0.072, -0.194),
        (0.046, -0.148),
        (0.028, -0.080),
        (0.004, -0.068),
    ]

    bm = bmesh.new()
    rings = []
    for rad, pz in profile:
        ring = []
        for i in range(radial_segs):
            ang = (i / radial_segs) * math.tau
            ring.append(bm.verts.new((math.cos(ang) * rad, math.sin(ang) * rad, pz)))
        rings.append(ring)

    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(radial_segs):
            ni = (i + 1) % radial_segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def build_squirrel_belfry(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(3042 + variant)
    reset_scene()

    # Palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_thatch_b = get_mat("ThatchB")
    mat_shingle_a = get_mat("ShingleA")
    mat_shingle_b = get_mat("ShingleB")
    mat_shingle_c = get_mat("ShingleC")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_grass = get_mat("GrassBase")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_iron = get_mat("Iron")
    mat_brass = get_mat("Brass")
    mat_lantern = get_mat("LanternGlow")
    mat_window = get_mat("WindowGlow")

    root = create_root("SquirrelBelfryRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # ------------------------------------------------------------------
    # Key proportions (real Hearthlight scale: 1.0 unit = 1 tile)
    # ------------------------------------------------------------------
    post_r_bot = 0.195  # half-span of battered oak posts at stone cap
    post_r_top = 0.148  # half-span at upper belfry ring beam
    z_stone_top = 0.175
    z_deck = 0.455
    z_ring_beam = 0.905
    z_yoke = 0.840
    z_roof_eave = 0.890
    z_roof_apex = 1.155
    roof_half_eave = 0.285

    def post_xy_at_z(z: float) -> float:
        t = (z - z_stone_top) / (z_ring_beam - z_stone_top)
        return post_r_bot + (post_r_top - post_r_bot) * t

    # ------------------------------------------------------------------
    # 1. Stacked mossy fieldstone base plinth seated cleanly on z = 0.0
    # ------------------------------------------------------------------
    add(_create_meadow_pad("MeadowPad", 0.315, 0.305, 0.042, (0.0, 0.0, 0.0), mat_grass, segs=16))

    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]
    for row_idx, (radius, rz, count, sx_range, sz_range) in enumerate(
        [
            (0.242, 0.056, 12, (0.068, 0.088), (0.042, 0.054)),
            (0.214, 0.122, 10, (0.064, 0.082), (0.038, 0.048)),
        ]
    ):
        for i in range(count):
            ang = (i / count) * math.tau + row_idx * 0.28 + rng.uniform(-0.08, 0.08)
            r = radius + rng.uniform(-0.008, 0.008)
            px = math.cos(ang) * r
            py = math.sin(ang) * r
            add(
                create_pebble(
                    f"PlinthStone_{row_idx}_{i}",
                    (
                        rng.uniform(sx_range[0], sx_range[1]),
                        rng.uniform(0.052, 0.068),
                        rng.uniform(sz_range[0], sz_range[1]),
                    ),
                    (px, py, rz + rng.uniform(-0.004, 0.004)),
                    (
                        rng.uniform(-0.05, 0.05),
                        rng.uniform(-0.05, 0.05),
                        ang + math.pi * 0.5 + rng.uniform(-0.08, 0.08),
                    ),
                    mat=rng.choice(stone_mats),
                    subdiv=0,
                    jitter=0.14,
                    flatten_bottom=0.6,
                    rng=rng,
                )
            )

    # Solid inner plinth core and chamfered stone cap slab so posts never float.
    add(create_cyl("PlinthCore", 0.228, 0.205, 0.145, verts=8, loc=(0.0, 0.0, 0.0725), mat=mat_stone_c))
    add(
        create_rounded_box(
            "PlinthCap",
            (0.455, 0.455, 0.044),
            (0.0, 0.0, z_stone_top - 0.018),
            bevel=0.012,
            segs=1,
            mat=mat_stone_b,
            rng=rng,
        )
    )

    # Cozy moss tufts & tiny wildflowers around the plinth foot
    for i in range(8):
        ang = (i / 8) * math.tau + 0.18 + rng.uniform(-0.12, 0.12)
        mr = rng.uniform(0.245, 0.292)
        mz = 0.032 if i % 2 == 0 else 0.095
        add(
            _create_tuft(
                f"BaseMoss_{i}",
                (rng.uniform(0.028, 0.040), rng.uniform(0.024, 0.036), rng.uniform(0.015, 0.024)),
                (math.cos(ang) * mr, math.sin(ang) * mr, mz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_lt,
                jitter=0.18,
                rng=rng,
            )
        )

    for fx, fy, fm in [
        (-0.225, -0.205, mat_flower_a),
        (-0.185, -0.238, mat_flower_b),
        (0.215, -0.195, mat_flower_b),
        (0.242, -0.155, mat_flower_a),
        (-0.240, 0.165, mat_flower_a),
    ]:
        add(
            _create_tuft(
                "BaseLeaf",
                (0.024, 0.022, 0.016),
                (fx, fy, 0.028),
                mat=mat_leaf,
                jitter=0.16,
                rng=rng,
            )
        )
        add(
            _create_tuft(
                "BaseBloom",
                (0.014, 0.014, 0.012),
                (fx, fy, 0.045),
                mat=fm,
                jitter=0.10,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 2. Four sturdy battered oak corner posts + iron foot straps
    # ------------------------------------------------------------------
    for sx in (-1, 1):
        for sy in (-1, 1):
            p_bot = Vector((sx * post_r_bot, sy * post_r_bot, z_stone_top - 0.01))
            p_top = Vector((sx * post_r_top, sy * post_r_top, z_ring_beam + 0.015))
            add(
                _create_beam_between(
                    f"CornerPost_{sx}_{sy}",
                    p_bot,
                    p_top,
                    0.044,
                    0.044,
                    mat_oak,
                    bevel=0.006,
                    segs=1,
                )
            )
            # Chunky stone/iron collar shoe at base of each post
            add(
                create_rounded_box(
                    f"PostShoe_{sx}_{sy}",
                    (0.062, 0.062, 0.036),
                    (sx * post_r_bot, sy * post_r_bot, z_stone_top + 0.018),
                    bevel=0.0,
                    segs=0,
                    mat=mat_iron,
                    smooth=False,
                )
            )

    # ------------------------------------------------------------------
    # 3. Lower cross-bracing X-beams & wooden mid-tower platform
    # ------------------------------------------------------------------
    z_br_lo = z_stone_top + 0.035
    z_br_hi = z_deck - 0.030
    r_lo = post_xy_at_z(z_br_lo)
    r_hi = post_xy_at_z(z_br_hi)

    for side in range(4):
        ang = side * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)

        def spt(lx: float, ly: float, lz: float) -> Vector:
            return Vector((lx * ca - ly * sa, lx * sa + ly * ca, lz))

        # Horizontal sill rail
        add(
            _create_beam_between(
                f"LowRail_{side}",
                spt(-r_lo, -r_lo, z_br_lo),
                spt(r_lo, -r_lo, z_br_lo),
                0.032,
                0.032,
                mat_oak,
            )
        )
        # X-brace diagonals
        add(
            _create_beam_between(
                f"XBraceA_{side}",
                spt(-r_lo, -r_lo, z_br_lo),
                spt(r_hi, -r_hi, z_br_hi),
                0.022,
                0.024,
                mat_oak_light,
            )
        )
        add(
            _create_beam_between(
                f"XBraceB_{side}",
                spt(r_lo, -r_lo, z_br_lo),
                spt(-r_hi, -r_hi, z_br_hi),
                0.022,
                0.024,
                mat_oak_light,
            )
        )

    # Wooden mid platform joists + overhanging plank deck
    deck_r = post_xy_at_z(z_deck) + 0.056
    for i in range(6):
        u = (i / 5) * 2.0 - 1.0
        px = u * (deck_r - 0.034)
        add(
            create_rounded_box(
                f"DeckPlank_{i}",
                (0.062, deck_r * 2.0, 0.024),
                (px, 0.0, z_deck),
                bevel=0.0,
                segs=0,
                mat=mat_oak_light if i % 2 == 0 else mat_oak,
                smooth=False,
            )
        )
    # Trim fascia rim around platform edge
    for side in range(4):
        ang = side * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)
        add(
            _create_beam_between(
                f"DeckTrim_{side}",
                Vector((-deck_r * ca + deck_r * sa, -deck_r * sa - deck_r * ca, z_deck - 0.012)),
                Vector((deck_r * ca + deck_r * sa, deck_r * sa - deck_r * ca, z_deck - 0.012)),
                0.028,
                0.044,
                mat_oak,
            )
        )

    # Tiny parapet corner rail on the mid platform (leaves open view up to the bell!)
    z_rail = z_deck + 0.068
    r_rail = post_xy_at_z(z_rail) + 0.026
    for side in range(4):
        ang = side * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)

        def rpt(lx: float, ly: float, lz: float) -> Vector:
            return Vector((lx * ca - ly * sa, lx * sa + ly * ca, lz))

        add(
            _create_beam_between(
                f"Parapet_{side}",
                rpt(-r_rail, -r_rail, z_rail),
                rpt(r_rail, -r_rail, z_rail),
                0.020,
                0.026,
                mat_oak_light,
            )
        )

    # ------------------------------------------------------------------
    # 4. Open arched upper belfry housing + upper ring beam + crossbar yoke
    # ------------------------------------------------------------------
    r_top = post_xy_at_z(z_ring_beam)
    arch_segs = 5
    arch_r = r_top - 0.018
    arch_spring_z = z_ring_beam - 0.135

    for side in range(4):
        ang = side * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)

        def upt(lx: float, ly: float, lz: float) -> Vector:
            return Vector((lx * ca - ly * sa, lx * sa + ly * ca, lz))

        # Heavy top ring beam
        add(
            _create_beam_between(
                f"RingBeam_{side}",
                upt(-r_top - 0.02, -r_top, z_ring_beam),
                upt(r_top + 0.02, -r_top, z_ring_beam),
                0.044,
                0.048,
                mat_oak,
                bevel=0.004,
                segs=1,
            )
        )
        # Segmented storybook curved arch under the ring beam
        for j in range(arch_segs):
            a0 = math.pi * (j / arch_segs)
            a1 = math.pi * ((j + 1) / arch_segs)
            x0 = math.cos(a0) * arch_r
            z0 = arch_spring_z + math.sin(a0) * (arch_r * 0.78)
            x1 = math.cos(a1) * arch_r
            z1 = arch_spring_z + math.sin(a1) * (arch_r * 0.78)
            add(
                _create_beam_between(
                    f"Arch_{side}_{j}",
                    upt(x0, -r_top, z0),
                    upt(x1, -r_top, z1),
                    0.026,
                    0.032,
                    mat_oak_light,
                    extend=0.012,
                )
            )

    # Sturdy horizontal timber crossbar yoke at z = z_yoke (runs along X axis)
    yoke_span = post_xy_at_z(z_yoke) + 0.024
    add(
        create_rounded_box(
            "CrossbarYoke",
            (yoke_span * 2.0, 0.042, 0.042),
            (0.0, 0.0, z_yoke),
            bevel=0.005,
            segs=1,
            mat=mat_oak,
            rng=rng,
        )
    )
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"YokeBracket_{sx}",
                (0.024, 0.054, 0.054),
                (sx * (post_xy_at_z(z_yoke) - 0.005), 0.0, z_yoke),
                bevel=0.0,
                segs=0,
                mat=mat_iron,
                smooth=False,
            )
        )

    # ------------------------------------------------------------------
    # 5. Flared scalloped shingled turret roof + hip bargeboards + spire
    # ------------------------------------------------------------------
    add(
        _create_flared_pyramid_roof(
            "TurretRoofBase",
            half_eave=roof_half_eave,
            z_eave=z_roof_eave,
            z_apex=z_roof_apex,
            thickness=0.042,
            mat=mat_shingle_b,
            ns=5,
            nu=6,
        )
    )

    shingle_mats = [mat_shingle_a, mat_shingle_b, mat_shingle_c, mat_thatch_b]
    for side in range(4):
        ang = side * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)
        for row_idx, (s, count, tw, tl) in enumerate(
            [
                (0.32, 3, 0.068, 0.072),
                (0.56, 4, 0.078, 0.076),
                (0.80, 5, 0.084, 0.080),
            ]
        ):
            r = roof_half_eave * (s ** 1.18)
            z = z_roof_apex - (z_roof_apex - z_roof_eave) * (s ** 0.76)
            # Slope angle from slightly above to slightly below
            s_next = min(1.0, s + 0.08)
            r_next = roof_half_eave * (s_next ** 1.18)
            z_next = z_roof_apex - (z_roof_apex - z_roof_eave) * (s_next ** 0.76)
            slope_pitch = math.atan2(z_next - z, r_next - r)
            for i in range(count):
                u = ((i + 0.5) / count) * 1.62 - 0.81
                lx = u * r
                ly = -r - 0.004
                wx = lx * ca - ly * sa
                wy = lx * sa + ly * ca
                obj = create_rounded_box(
                    f"RoofSh_{side}_{row_idx}_{i}",
                    (tw, tl, 0.016),
                    (wx, wy, z + 0.025 + rng.uniform(-0.002, 0.003)),
                    (
                        -slope_pitch + rng.uniform(-0.03, 0.03),
                        rng.uniform(-0.025, 0.025),
                        ang + rng.uniform(-0.04, 0.04),
                    ),
                    bevel=0.0,
                    segs=0,
                    mat=rng.choice(shingle_mats),
                    smooth=False,
                )
                add(obj)

    # Corner hip bargeboards along the 4 roof ridges
    for c_idx in range(4):
        ang = c_idx * (math.pi * 0.5) + math.pi * 0.25
        diag_eave = roof_half_eave * math.sqrt(2.0)
        p_eave = Vector((math.cos(ang) * diag_eave, math.sin(ang) * diag_eave, z_roof_eave + 0.014))
        p_apex = Vector((0.0, 0.0, z_roof_apex + 0.020))
        add(
            _create_beam_between(
                f"HipRib_{c_idx}",
                p_eave,
                p_apex,
                0.026,
                0.034,
                mat_oak,
            )
        )

    # Tiny moss tufts sitting cleanly on top of the shingle slopes
    for mx, my, mz, mmat in [
        (-0.095, -0.155, 0.992, mat_moss),
        (-0.060, -0.175, 0.974, mat_moss_lt),
        (0.145, -0.075, 0.986, mat_moss),
        (0.085, 0.145, 0.996, mat_moss_lt),
    ]:
        add(
            _create_tuft(
                "RoofMoss",
                (rng.uniform(0.028, 0.040), rng.uniform(0.026, 0.036), rng.uniform(0.016, 0.024)),
                (mx, my, mz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mmat,
                jitter=0.20,
                rng=rng,
            )
        )

    # Stepped brass finial collar & weathervane spire on peak (total height ~1.25)
    add(create_cyl("FinialBase", 0.042, 0.026, 0.032, verts=8, loc=(0.0, 0.0, z_roof_apex + 0.020), mat=mat_brass))
    add(create_cyl("FinialSpire", 0.010, 0.005, 0.088, verts=8, loc=(0.0, 0.0, z_roof_apex + 0.068), mat=mat_iron))
    add(
        create_pebble(
            "FinialOrb",
            (0.016, 0.016, 0.016),
            (0.0, 0.0, z_roof_apex + 0.102),
            mat=mat_brass,
            subdiv=0,
            jitter=0.0,
            flatten_bottom=None,
        )
    )
    # Tiny directional weathervane arrow
    add(
        create_rounded_box(
            "VaneShaft",
            (0.095, 0.008, 0.008),
            (0.0, 0.0, z_roof_apex + 0.078),
            (0.0, 0.0, 0.35),
            bevel=0.0,
            segs=0,
            mat=mat_brass,
            smooth=False,
        )
    )

    # ------------------------------------------------------------------
    # 6. Warm hanging amber lantern under front platform edge + accent glow
    # ------------------------------------------------------------------
    lpx, lpy, lpz = 0.0, -deck_r - 0.018, z_deck - 0.075
    add(
        create_rounded_box(
            "LanternHookArm",
            (0.016, 0.068, 0.016),
            (lpx, lpy + 0.030, z_deck - 0.022),
            bevel=0.0,
            segs=0,
            mat=mat_iron,
            smooth=False,
        )
    )
    add(create_cyl("LanternChain", 0.006, 0.006, 0.032, verts=6, loc=(lpx, lpy, z_deck - 0.042), mat=mat_iron))
    add(create_cyl("LanternCap", 0.034, 0.012, 0.026, verts=6, loc=(lpx, lpy, lpz + 0.028), mat=mat_iron))
    add(create_cyl("LanternGlass", 0.022, 0.020, 0.048, verts=6, loc=(lpx, lpy, lpz - 0.004), mat=mat_lantern))
    add(create_cyl("LanternBase", 0.028, 0.016, 0.016, verts=6, loc=(lpx, lpy, lpz - 0.034), mat=mat_iron))

    # Tiny warm WindowGlow sconce peeking from front side of plinth stone cap
    add(
        create_rounded_box(
            "PlinthGlowAccent",
            (0.056, 0.016, 0.044),
            (0.0, -0.228, 0.118),
            bevel=0.0,
            segs=0,
            mat=mat_window,
            smooth=False,
        )
    )
    add(
        create_rounded_box(
            "PlinthGlowFrame",
            (0.074, 0.022, 0.014),
            (0.0, -0.232, 0.142),
            bevel=0.0,
            segs=0,
            mat=mat_oak,
            smooth=False,
        )
    )

    # ------------------------------------------------------------------
    # 7. Separate animated child hierarchy: ANIM_bell pivoted at crossbar yoke
    # ------------------------------------------------------------------
    anim_bell = bpy.data.objects.new("ANIM_bell", None)
    anim_bell.empty_display_type = "PLAIN_AXES"
    anim_bell.empty_display_size = 0.06
    anim_bell.location = (0.0, 0.0, z_yoke)
    add(link_obj(anim_bell))

    def add_bell(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = anim_bell
        return obj

    # Timber headstock block & iron straps clamping onto the crossbar pivot
    add_bell(
        create_rounded_box(
            "BellHeadstock",
            (0.115, 0.058, 0.052),
            (0.0, 0.0, 0.0),
            bevel=0.005,
            segs=1,
            mat=mat_oak_light,
            rng=rng,
        )
    )
    for sx in (-1, 1):
        add_bell(
            create_rounded_box(
                f"BellStrap_{sx}",
                (0.014, 0.066, 0.060),
                (sx * 0.036, 0.0, 0.0),
                bevel=0.0,
                segs=0,
                mat=mat_iron,
                smooth=False,
            )
        )
    # Crown hanger
    add_bell(create_cyl("BellCrownPin", 0.020, 0.024, 0.028, verts=8, loc=(0.0, 0.0, -0.038), mat=mat_brass))
    # Sculpted hollow flared cast-brass bell
    add_bell(_create_cast_bell("CastBrassBell", mat_brass, radial_segs=16))
    # Iron clapper rod + rounded ball underneath
    add_bell(create_cyl("ClapperRod", 0.006, 0.006, 0.145, verts=6, loc=(0.0, 0.0, -0.155), mat=mat_iron))
    add_bell(
        create_pebble(
            "ClapperBall",
            (0.022, 0.022, 0.022),
            (0.0, 0.0, -0.228),
            mat=mat_iron,
            subdiv=1,
            jitter=0.0,
            flatten_bottom=None,
        )
    )

    # ------------------------------------------------------------------
    # 8. Sockets exported into manifest.json
    # ------------------------------------------------------------------
    add_socket("bell_pivot", (0.0, 0.0, z_yoke), parent=root)
    add_socket("halo_bell", (lpx, lpy, lpz - 0.004), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_squirrel_belfry(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
