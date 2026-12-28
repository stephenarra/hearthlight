"""
Hearthlight procedural storybook woodland cottage (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/props/cottage.py -- [--variant 0] [--skip-preview]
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

ASSET_ID = "cottage"
ASSET_CLASS = "prop"
COTTAGE_SCALE = 0.52


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight cottage prop GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_tuft(
    name: str,
    scale,
    loc,
    rot=(0.0, 0.0, 0.0),
    mat=None,
    jitter: float = 0.14,
    rng: random.Random | None = None,
) -> bpy.types.Object:
    """Compact 8-tri octahedron tuft/bloom for tiny game-distance accents."""
    r = rng if rng is not None else random.Random(2026)
    bm = bmesh.new()
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    verts = [
        bm.verts.new((sx, 0.0, 0.0)),
        bm.verts.new((-sx, 0.0, 0.0)),
        bm.verts.new((0.0, sy, 0.0)),
        bm.verts.new((0.0, -sy, 0.0)),
        bm.verts.new((0.0, 0.0, sz)),
        bm.verts.new((0.0, 0.0, -sz * 0.65)),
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


def _create_ridge_roll(
    name: str,
    roof_surface,
    mat_a,
    mat_b,
    segments_u: int = 12,
    radial_segs: int = 6,
) -> list[bpy.types.Object]:
    """Single smooth braided thatch ridge roll (far fewer tris than 13 icospheres)."""
    bm = bmesh.new()
    rings = []
    for iu in range(segments_u + 1):
        u = (iu / segments_u) * 2.0 - 1.0
        p = roof_surface(u, 0.0, 1.0)
        bulge = 1.0 + 0.14 * math.sin(iu * math.pi)
        ring = []
        for ir in range(radial_segs):
            ang = (ir / radial_segs) * math.tau
            ry = math.cos(ang) * 0.080 * bulge
            rz = math.sin(ang) * 0.066 * bulge
            ring.append(bm.verts.new((p.x, ry, p.z + 0.066 + rz)))
        rings.append(ring)
    for iu in range(segments_u):
        for ir in range(radial_segs):
            rn = (ir + 1) % radial_segs
            bm.faces.new((rings[iu][ir], rings[iu + 1][ir], rings[iu + 1][rn], rings[iu][rn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat_a)
    link_obj(obj)

    # Subtle alternating ridge bands for braided thatch silhouette
    bands = [obj]
    for u in (-0.64, -0.22, 0.22, 0.64):
        p = roof_surface(u, 0.0, 1.0)
        band = create_cyl(
            f"RidgeBand_{u:.2f}",
            0.082,
            0.082,
            0.075,
            verts=6,
            loc=(p.x, 0.0, p.z + 0.066),
            rot=(0.0, math.pi * 0.5, 0.0),
            mat=mat_b,
        )
        bands.append(band)
    return bands


def _create_meadow_pad(name: str, rx: float, ry: float, h: float, loc, mat) -> bpy.types.Object:
    """Low-poly smooth domed meadow plinth pad resting flush on z=0."""
    bm = bmesh.new()
    segs = 20
    top_center = bm.verts.new((0.0, 0.0, h))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    ring_mid = []
    ring_bot = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring_mid.append(bm.verts.new((ca * rx * 0.88, sa * ry * 0.88, h * 0.68)))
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


def build_cottage(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(2026 + variant)
    reset_scene()

    # Palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_plaster = get_mat("Plaster")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_door = get_mat("Door")
    mat_thatch_a = get_mat("ThatchA")
    mat_thatch_b = get_mat("ThatchB")
    mat_thatch_c = get_mat("ThatchC")
    mat_shingle_a = get_mat("ShingleA")
    mat_shingle_b = get_mat("ShingleB")
    mat_shingle_c = get_mat("ShingleC")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_iron = get_mat("Iron")
    mat_brass = get_mat("Brass")
    mat_brick_a = get_mat("BrickA")
    mat_brick_b = get_mat("BrickB")
    mat_clay = get_mat("ClayPot")
    mat_window = get_mat("WindowGlow")
    mat_lantern = get_mat("LanternGlow")
    mat_grass = get_mat("GrassBase")
    mat_dark = get_mat("RecessDark")

    root = create_root("CottageRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # ------------------------------------------------------------------
    # 1. Soft mossy meadow plinth mound (sized so scaled footprint <= 0.84)
    # ------------------------------------------------------------------
    add(_create_meadow_pad("MeadowPad", 0.76, 0.72, 0.055, (0.0, -0.04, 0.0), mat_grass))

    # ------------------------------------------------------------------
    # 2. Bowed lime-plaster cottage walls + watertight gables
    # ------------------------------------------------------------------
    W, D, H = 0.98, 0.78, 0.66
    wall_base_z = 0.13
    ridge_len = W + 0.34
    roof_drop = 0.62
    roof_span_y = D * 0.5 + 0.23
    ridge_z = wall_base_z + H + 0.55

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=2, use_grid_fill=True)
    for v in bm.verts:
        t = v.co.z + 0.5
        belly = 1.0 + math.sin(t * math.pi) * 0.036
        taper = 1.0 + t * 0.05
        v.co.x *= W * belly * taper
        v.co.y *= D * belly * taper
        v.co.z = t * H
        v.co.x += math.sin(v.co.z * 7.0 + v.co.y * 5.0) * 0.005
        v.co.y += math.cos(v.co.z * 6.5 + v.co.x * 5.5) * 0.005
    mesh = bpy.data.meshes.new("PlasterWalls")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    walls = bpy.data.objects.new("PlasterWalls", mesh)
    walls.location = (0.0, 0.0, wall_base_z)
    walls.data.materials.append(mat_plaster)
    add(link_obj(walls))

    for sx in (-1, 1):
        bm = bmesh.new()
        y_half = D * 0.535
        x_in = sx * (W * 0.49)
        x_out = sx * (W * 0.532)
        z_bot = wall_base_z + H - 0.04
        z_top = ridge_z + 0.02
        v1 = bm.verts.new((x_in, -y_half, z_bot))
        v2 = bm.verts.new((x_in, y_half, z_bot))
        v3 = bm.verts.new((x_in, 0.0, z_top))
        v4 = bm.verts.new((x_out, -y_half, z_bot))
        v5 = bm.verts.new((x_out, y_half, z_bot))
        v6 = bm.verts.new((x_out, 0.0, z_top))
        bm.faces.new((v1, v2, v3))
        bm.faces.new((v6, v5, v4))
        bm.faces.new((v1, v4, v5, v2))
        bm.faces.new((v2, v5, v6, v3))
        bm.faces.new((v3, v6, v4, v1))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        gm = bpy.data.meshes.new(f"Gable_{sx}")
        bm.to_mesh(gm)
        bm.free()
        smooth_shade(gm)
        gobj = bpy.data.objects.new(f"Gable_{sx}", gm)
        gobj.data.materials.append(mat_plaster)
        add(link_obj(gobj))

    # ------------------------------------------------------------------
    # 3. Hand-stacked mossy fieldstones ringing base (clear of doorway!)
    # ------------------------------------------------------------------
    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]
    for row in range(2):
        rz = 0.068 + row * 0.088
        for sy in (-1, 1):
            n = 7
            for i in range(n):
                u = (i / (n - 1)) * 2.0 - 1.0
                px = u * (W * 0.5 + 0.020)
                if sy == -1 and abs(px) < 0.215:
                    continue
                py = sy * (D * 0.5 + 0.032) + rng.uniform(-0.010, 0.010)
                add(
                    create_pebble(
                        f"Stone_{row}_{sy}_{i}",
                        (rng.uniform(0.104, 0.132), rng.uniform(0.056, 0.072), rng.uniform(0.052, 0.066)),
                        (px, py, rz + rng.uniform(-0.005, 0.005)),
                        (rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), rng.uniform(-0.12, 0.12)),
                        mat=rng.choice(stone_mats),
                        subdiv=0,
                        jitter=0.14,
                        rng=rng,
                    )
                )
        for sx in (-1, 1):
            n = 5
            for i in range(n):
                u = (i / (n - 1)) * 2.0 - 1.0
                py = u * (D * 0.43)
                px = sx * (W * 0.5 + 0.032) + rng.uniform(-0.010, 0.010)
                add(
                    create_pebble(
                        f"StoneS_{row}_{sx}_{i}",
                        (rng.uniform(0.056, 0.072), rng.uniform(0.100, 0.128), rng.uniform(0.050, 0.064)),
                        (px, py, rz + rng.uniform(-0.005, 0.005)),
                        (rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), rng.uniform(-0.12, 0.12)),
                        mat=rng.choice(stone_mats),
                        subdiv=0,
                        jitter=0.14,
                        rng=rng,
                    )
                )

    for mx, my, mz in [
        (-0.44, -0.43, 0.17),
        (0.37, -0.43, 0.175),
        (-0.52, 0.14, 0.165),
        (0.52, -0.18, 0.17),
        (0.24, 0.43, 0.165),
        (-0.32, 0.43, 0.17),
    ]:
        for _ in range(2):
            add(
                create_pebble(
                    "BaseMoss",
                    (rng.uniform(0.042, 0.064), rng.uniform(0.036, 0.052), rng.uniform(0.020, 0.030)),
                    (mx + rng.uniform(-0.035, 0.035), my + rng.uniform(-0.022, 0.022), mz + rng.uniform(-0.01, 0.01)),
                    mat=mat_moss if rng.random() > 0.4 else mat_moss_lt,
                    subdiv=0,
                    jitter=0.20,
                    rng=rng,
                )
            )

    # ------------------------------------------------------------------
    # 4. Chunky oak half-timber framing (bevel segs=1 on hero corner posts)
    # ------------------------------------------------------------------
    for sx in (-1, 1):
        for sy in (-1, 1):
            add(
                create_rounded_box(
                    f"CornerPost_{sx}_{sy}",
                    (0.072, 0.072, H + 0.05),
                    (sx * W * 0.522, sy * D * 0.522, wall_base_z + H * 0.5),
                    (sy * 0.015, -sx * 0.015, 0.0),
                    bevel=0.012,
                    segs=1,
                    mat=mat_oak,
                    rng=rng,
                )
            )

    for z_beam, bw, skip_door in [
        (wall_base_z + 0.06, 0.050, True),
        (wall_base_z + H - 0.02, 0.068, False),
        (wall_base_z + 0.36, 0.044, True),
    ]:
        for sy in (-1, 1):
            if sy == -1 and skip_door:
                for sx in (-1, 1):
                    add(
                        create_rounded_box(
                            f"HBeamFront_{sx}",
                            (0.31, bw, bw * 0.88),
                            (sx * 0.36, sy * D * 0.538, z_beam),
                            bevel=0.0,
                            segs=0,
                            mat=mat_oak,
                            rng=rng,
                        )
                    )
            else:
                add(
                    create_rounded_box(
                        f"HBeamY_{sy}",
                        (W * 1.08, bw, bw * 0.88),
                        (0.0, sy * D * 0.538, z_beam),
                        bevel=0.0,
                        segs=0,
                        mat=mat_oak,
                        rng=rng,
                    )
                )
        for sx in (-1, 1):
            add(
                create_rounded_box(
                    f"HBeamX_{sx}",
                    (bw, D * 1.08, bw * 0.88),
                    (sx * W * 0.538, 0.0, z_beam),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )

    for sy in (-1, 1):
        for px in (-0.22, 0.22):
            add(
                create_rounded_box(
                    f"Post_{sy}_{px}",
                    (0.048, 0.046, H),
                    (px, sy * D * 0.536, wall_base_z + H * 0.5),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )
        for sx in (-1, 1):
            add(
                create_rounded_box(
                    f"Brace_{sy}_{sx}",
                    (0.036, 0.036, 0.30),
                    (sx * 0.38, sy * D * 0.538, wall_base_z + 0.51),
                    (0.0, sx * 0.65, 0.0),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )

    for sx in (-1, 1):
        gx = sx * (W * 0.542)
        add(
            create_rounded_box(
                f"GableV_{sx}",
                (0.042, 0.048, 0.52),
                (gx, 0.0, wall_base_z + H + 0.24),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                rng=rng,
            )
        )
        for sy in (-1, 1):
            add(
                create_rounded_box(
                    f"GableD_{sx}_{sy}",
                    (0.036, 0.038, 0.42),
                    (gx, sy * 0.16, wall_base_z + H + 0.16),
                    (sy * 0.68, 0.0, 0.0),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )
        add(
            create_rounded_box(
                f"GableSoffit_{sx}",
                (0.052, roof_span_y * 2.02, 0.055),
                (sx * (W * 0.52), 0.0, wall_base_z + H - 0.02),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 5. Thick sagging thatched roof with proud shingles & tufted moss
    # ------------------------------------------------------------------
    def roof_surface(u: float, s: float, side_y: float) -> Vector:
        x = u * ridge_len * 0.5
        sag = -0.048 * (1.0 - u * u)
        y = side_y * (s * roof_span_y + (s * s) * 0.045)
        z = ridge_z + sag - s * roof_drop + (s * s) * 0.072
        return Vector((x, y, z))

    for side_y in (-1, 1):
        nu, ns = 8, 5
        bm = bmesh.new()
        top_grid, bot_grid = [], []
        thickness = 0.095
        for iu in range(nu + 1):
            u = (iu / nu) * 2.0 - 1.0
            t_row, b_row = [], []
            for is_ in range(ns + 1):
                s = is_ / ns
                p = roof_surface(u, s, side_y)
                scallop = math.sin(u * math.pi * 6.0) * 0.015 * (s ** 2.2)
                puff = math.sin(s * math.pi) * 0.022
                t_row.append(bm.verts.new((p.x, p.y, p.z + thickness * 0.5 + puff + scallop)))
                b_row.append(bm.verts.new((p.x, p.y, p.z - thickness * 0.5)))
            top_grid.append(t_row)
            bot_grid.append(b_row)
        for iu in range(nu):
            for is_ in range(ns):
                bm.faces.new(
                    (top_grid[iu][is_], top_grid[iu + 1][is_], top_grid[iu + 1][is_ + 1], top_grid[iu][is_ + 1])
                )
                bm.faces.new(
                    (bot_grid[iu][is_], bot_grid[iu][is_ + 1], bot_grid[iu + 1][is_ + 1], bot_grid[iu + 1][is_])
                )
        for iu in range(nu):
            bm.faces.new((top_grid[iu][ns], bot_grid[iu][ns], bot_grid[iu + 1][ns], top_grid[iu + 1][ns]))
            bm.faces.new((top_grid[iu][0], top_grid[iu + 1][0], bot_grid[iu + 1][0], bot_grid[iu][0]))
        for is_ in range(ns):
            bm.faces.new((top_grid[0][is_], bot_grid[0][is_], bot_grid[0][is_ + 1], top_grid[0][is_ + 1]))
            bm.faces.new((top_grid[nu][is_], top_grid[nu][is_ + 1], bot_grid[nu][is_ + 1], bot_grid[nu][is_]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        rm = bpy.data.meshes.new(f"ThatchRoof_{side_y}")
        bm.to_mesh(rm)
        bm.free()
        smooth_shade(rm)
        robj = bpy.data.objects.new(f"ThatchRoof_{side_y}", rm)
        robj.data.materials.append(mat_thatch_a)
        add(link_obj(robj))

    shingle_mats = [mat_shingle_a, mat_shingle_b, mat_shingle_c, mat_thatch_b]
    for side_y in (-1, 1):
        for row in range(4):
            s = 0.18 + row * 0.22
            cnt = 8 + (row % 2)
            for i in range(cnt):
                u = ((i + (row % 2) * 0.48) / cnt) * 1.84 - 0.92
                p = roof_surface(u, s, side_y)
                p_next = roof_surface(u, min(1.0, s + 0.08), side_y)
                slope_ang = math.atan2(p_next.z - p.z, p_next.y - p.y)
                puff = math.sin(s * math.pi) * 0.022
                ny = -side_y * math.sin(abs(slope_ang))
                lift = 0.056 + puff
                add(
                    create_rounded_box(
                        f"Sh_{side_y}_{row}_{i}",
                        (rng.uniform(0.148, 0.182), rng.uniform(0.148, 0.174), 0.032),
                        (p.x, p.y - ny * 0.015, p.z + lift + rng.uniform(0.0, 0.010)),
                        (
                            slope_ang - side_y * 0.045 + rng.uniform(-0.03, 0.03),
                            rng.uniform(-0.03, 0.03),
                            rng.uniform(-0.05, 0.05),
                        ),
                        bevel=0.0,
                        segs=0,
                        mat=rng.choice(shingle_mats),
                        rng=rng,
                        smooth=False,
                    )
                )

    for ridge_obj in _create_ridge_roll("RidgeRoll", roof_surface, mat_thatch_b, mat_thatch_c):
        add(ridge_obj)

    for u_pos, side_y, s_pos in [(-0.46, -1, 0.36), (0.18, -1, 0.72), (-0.12, 1, 0.52), (0.42, 1, 0.38)]:
        p = roof_surface(u_pos, s_pos, side_y)
        puff = math.sin(s_pos * math.pi) * 0.022
        for j in range(3):
            ox = rng.uniform(-0.072, 0.072)
            oy = rng.uniform(-0.048, 0.048)
            add(
                create_pebble(
                    "RoofMossTuft",
                    (rng.uniform(0.052, 0.080), rng.uniform(0.048, 0.072), rng.uniform(0.026, 0.040)),
                    (p.x + ox, p.y + oy, p.z + 0.078 + puff - oy * side_y * 0.65),
                    (side_y * -0.72, 0.0, rng.uniform(0.0, math.pi)),
                    mat=mat_moss if j % 2 == 0 else mat_moss_lt,
                    subdiv=0,
                    jitter=0.20,
                    rng=rng,
                )
            )

    for sx in (-1, 1):
        gx = sx * (ridge_len * 0.5 + 0.015)
        for side_y in (-1, 1):
            p0 = roof_surface(sx, 0.0, side_y)
            p1 = roof_surface(sx, 1.0, side_y)
            mid = (p0 + p1) * 0.5
            length = (p1 - p0).length + 0.06
            ang = math.atan2(p1.z - p0.z, p1.y - p0.y)
            add(
                create_rounded_box(
                    f"Barge_{sx}_{side_y}",
                    (0.052, length, 0.076),
                    (gx, mid.y, mid.z - 0.012),
                    (ang, 0.0, 0.0),
                    bevel=0.010,
                    segs=1,
                    mat=mat_oak,
                    rng=rng,
                )
            )
        apex = roof_surface(sx, 0.0, 1.0)
        for hy in (-1, 1):
            add(
                create_rounded_box(
                    f"Finial_{sx}_{hy}",
                    (0.042, 0.042, 0.25),
                    (gx, hy * 0.028, apex.z + 0.11),
                    (hy * 0.54, 0.0, 0.0),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak_light,
                    rng=rng,
                )
            )

    # ------------------------------------------------------------------
    # 6. Bold crooked brick & stone chimney with flared clay pot
    # ------------------------------------------------------------------
    chim_root = bpy.data.objects.new("Chimney", None)
    chim_root.location = (0.34, -0.02, ridge_z - 0.30)
    chim_root.rotation_euler = (0.03, 0.095, 0.04)
    add(link_obj(chim_root))

    def add_ch(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = chim_root
        return obj

    add_ch(
        create_rounded_box(
            "ChimCore",
            (0.21, 0.21, 0.68),
            (0.0, 0.0, 0.29),
            bevel=0.020,
            segs=1,
            mat=mat_stone_b,
            jitter=0.004,
            rng=rng,
        )
    )
    for row in range(6):
        rz = 0.08 + row * 0.096
        for side in range(4):
            ang = side * math.pi * 0.5
            bx = math.cos(ang) * 0.106 + rng.uniform(-0.008, 0.008)
            by = math.sin(ang) * 0.106 + rng.uniform(-0.008, 0.008)
            add_ch(
                create_rounded_box(
                    f"CBrick_{row}_{side}",
                    (0.056, 0.098, 0.058) if side % 2 == 0 else (0.098, 0.056, 0.058),
                    (bx, by, rz),
                    (0.0, 0.0, rng.uniform(-0.05, 0.05)),
                    bevel=0.0,
                    segs=0,
                    mat=mat_brick_a if (row + side) % 2 == 0 else mat_brick_b,
                    rng=rng,
                    smooth=False,
                )
            )
    add_ch(
        create_rounded_box(
            "ChimCap",
            (0.28, 0.28, 0.060),
            (0.0, 0.0, 0.65),
            bevel=0.015,
            segs=1,
            mat=mat_stone_c,
            rng=rng,
        )
    )
    add_ch(create_cyl("ChimPot", 0.072, 0.058, 0.16, verts=10, loc=(0.0, 0.0, 0.745), mat=mat_clay))
    add_ch(create_cyl("ChimPotLip", 0.070, 0.078, 0.036, verts=10, loc=(0.0, 0.0, 0.82), mat=mat_clay))
    # Smoke socket right at top mouth of flared clay chimney pot
    add_socket("smoke", (0.0, 0.0, 0.838), parent=chim_root)

    # ------------------------------------------------------------------
    # 7. Crisp proud arched oak doorway + stone stoop + hanging porch lantern
    # ------------------------------------------------------------------
    dy = -D * 0.548
    add(create_rounded_box("DoorBack", (0.28, 0.025, 0.36), (0.0, dy + 0.022, wall_base_z + 0.18), bevel=0.0, segs=0, mat=mat_dark, smooth=False))
    for i in range(4):
        px = -0.090 + i * 0.060
        dh = 0.35 - abs(px) * 0.24
        add(
            create_rounded_box(
                f"DoorPlank_{i}",
                (0.056, 0.038, dh),
                (px, dy + 0.002, wall_base_z + dh * 0.5),
                bevel=0.0,
                segs=0,
                mat=mat_door,
                smooth=False,
            )
        )
    for hz in (wall_base_z + 0.11, wall_base_z + 0.24):
        add(create_rounded_box("Hinge", (0.145, 0.016, 0.024), (-0.06, dy - 0.020, hz), bevel=0.0, segs=0, mat=mat_iron, smooth=False))
    add(
        create_pebble(
            "DoorKnob",
            (0.022, 0.018, 0.022),
            (0.085, dy - 0.028, wall_base_z + 0.175),
            mat=mat_brass,
            subdiv=0,
            jitter=0.0,
            flatten_bottom=None,
        )
    )

    for i in range(7):
        ang = (i / 6) * math.pi
        ax = math.cos(ang) * 0.168
        az = wall_base_z + 0.225 + math.sin(ang) * 0.148
        add(
            create_rounded_box(
                f"ArchStone_{i}",
                (0.078, 0.078, 0.060),
                (ax, dy - 0.022, az),
                (0.0, -ang + math.pi * 0.5, 0.0),
                bevel=0.0,
                segs=0,
                mat=rng.choice(stone_mats),
                smooth=False,
            )
        )
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"Jamb_{sx}",
                (0.068, 0.080, 0.22),
                (sx * 0.168, dy - 0.022, wall_base_z + 0.11),
                bevel=0.0,
                segs=0,
                mat=mat_stone_a,
                smooth=False,
            )
        )

    add(_create_meadow_pad("DoorStoop1", 0.25, 0.16, 0.050, (0.0, dy - 0.14, 0.010), mat_stone_b))
    add(_create_meadow_pad("DoorStoop2", 0.16, 0.10, 0.036, (0.02, dy - 0.28, 0.004), mat_stone_a))

    lpx, lpy, lpz = 0.22, dy - 0.125, wall_base_z + 0.35
    add(create_rounded_box("LanternHook", (0.022, 0.13, 0.022), (lpx, dy - 0.055, lpz + 0.05), bevel=0.0, segs=0, mat=mat_iron, smooth=False))
    add(create_cyl("LanternCap", 0.048, 0.015, 0.042, verts=6, loc=(lpx, lpy, lpz + 0.015), mat=mat_iron))
    add(create_cyl("LanternGlass", 0.032, 0.028, 0.068, verts=6, loc=(lpx, lpy, lpz - 0.030), mat=mat_lantern))
    add(create_cyl("LanternBase", 0.038, 0.022, 0.022, verts=6, loc=(lpx, lpy, lpz - 0.072), mat=mat_iron))
    add_socket("halo_porch", (lpx, lpy, lpz - 0.030), parent=root)

    # ------------------------------------------------------------------
    # 8. Warm recessed mullioned windows + shutters + flower boxes
    # ------------------------------------------------------------------
    def build_window(loc, rot_z: float = 0.0, width: float = 0.17, height: float = 0.19, flower_box: bool = True) -> None:
        wg = bpy.data.objects.new("Window", None)
        wg.location = loc
        wg.rotation_euler = (0.0, 0.0, rot_z)
        add(link_obj(wg))

        def aw(obj: bpy.types.Object) -> bpy.types.Object:
            obj.parent = wg
            return obj

        aw(create_rounded_box("WinGlass", (width, 0.026, height), (0.0, 0.008, 0.0), bevel=0.0, segs=0, mat=mat_window))
        aw(create_rounded_box("WinTop", (width + 0.062, 0.062, 0.032), (0.0, -0.012, height * 0.5 + 0.012), bevel=0.0, segs=0, mat=mat_oak))
        aw(create_rounded_box("WinBot", (width + 0.078, 0.080, 0.036), (0.0, -0.022, -height * 0.5 - 0.012), bevel=0.0, segs=0, mat=mat_oak_light))
        for sx in (-1, 1):
            aw(create_rounded_box("WinSide", (0.030, 0.056, height + 0.012), (sx * (width * 0.5 + 0.012), -0.01, 0.0), bevel=0.0, segs=0, mat=mat_oak))
        aw(create_rounded_box("MulV", (0.018, 0.034, height), (0.0, -0.008, 0.0), bevel=0.0, segs=0, mat=mat_oak))
        aw(create_rounded_box("MulH", (width, 0.034, 0.018), (0.0, -0.008, 0.0), bevel=0.0, segs=0, mat=mat_oak))
        for sx in (-1, 1):
            aw(
                create_rounded_box(
                    f"Shutter_{sx}",
                    (0.066, 0.022, height + 0.01),
                    (sx * (width * 0.5 + 0.058), -0.026, 0.0),
                    (0.0, 0.0, sx * 0.24),
                    bevel=0.0,
                    segs=0,
                    mat=mat_door,
                )
            )
        if flower_box:
            aw(create_rounded_box("FlowerBox", (width + 0.07, 0.086, 0.062), (0.0, -0.052, -height * 0.5 - 0.050), bevel=0.0, segs=0, mat=mat_oak_light))
            for i in range(4):
                fx = -width * 0.39 + i * (width * 0.26)
                aw(_create_tuft("BoxLeaf", (0.040, 0.034, 0.028), (fx, -0.058, -height * 0.5 - 0.012), mat=mat_leaf, jitter=0.18, rng=rng))
                aw(
                    _create_tuft(
                        "BoxBloom",
                        (0.024, 0.024, 0.021),
                        (fx + rng.uniform(-0.01, 0.01), -0.070, -height * 0.5 + 0.012),
                        mat=mat_flower_a if i % 2 == 0 else mat_flower_b,
                        jitter=0.1,
                        rng=rng,
                    )
                )

    front_win_y = -D * 0.532
    front_win_z = wall_base_z + 0.34
    build_window((-0.365, front_win_y, front_win_z), rot_z=0.0, width=0.155, height=0.18, flower_box=True)
    build_window((0.365, front_win_y, front_win_z), rot_z=0.0, width=0.15, height=0.18, flower_box=True)
    build_window((-W * 0.532, -0.02, wall_base_z + 0.35), rot_z=-math.pi * 0.5, width=0.175, height=0.19, flower_box=True)
    build_window((-W * 0.548, 0.0, wall_base_z + H + 0.21), rot_z=-math.pi * 0.5, width=0.135, height=0.145, flower_box=False)
    build_window((W * 0.532, 0.02, wall_base_z + 0.34), rot_z=math.pi * 0.5, width=0.16, height=0.18, flower_box=False)
    build_window((0.0, D * 0.532, wall_base_z + 0.35), rot_z=math.pi, width=0.19, height=0.19, flower_box=True)

    add_socket("halo_win_L", (-0.365, front_win_y - 0.045, front_win_z), parent=root)
    add_socket("halo_win_R", (0.365, front_win_y - 0.045, front_win_z), parent=root)

    # ------------------------------------------------------------------
    # 9. Firewood log stack, oak rain barrel, climbing ivy & wildflowers
    # ------------------------------------------------------------------
    for row in range(3):
        for i in range(4 - row):
            add(
                create_cyl(
                    f"Log_{row}_{i}",
                    0.032,
                    0.031,
                    0.165,
                    verts=7,
                    loc=(W * 0.5 + 0.115, -0.18 + i * 0.072 + row * 0.036, 0.072 + row * 0.056),
                    rot=(0.0, math.pi * 0.5, rng.uniform(-0.08, 0.08)),
                    mat=mat_oak if (row + i) % 2 == 0 else mat_oak_light,
                )
            )

    bx, by = -W * 0.5 - 0.12, -0.26
    add(create_cyl("BarrelBody", 0.082, 0.088, 0.21, verts=10, loc=(bx, by, 0.135), mat=mat_oak_light))
    for hz in (0.082, 0.19):
        add(create_cyl("BarrelHoop", 0.090, 0.090, 0.018, verts=10, loc=(bx, by, hz), mat=mat_iron))

    for ix, iy, iz in [
        (-0.50, -D * 0.545, 0.24),
        (-0.48, -D * 0.55, 0.31),
        (-0.46, -D * 0.545, 0.40),
        (-0.44, -D * 0.55, 0.49),
        (-0.39, -D * 0.545, 0.57),
        (-0.33, -D * 0.545, 0.63),
        (0.49, -D * 0.545, 0.22),
        (0.49, -D * 0.55, 0.30),
        (0.47, -D * 0.55, 0.39),
    ]:
        add(
            _create_tuft(
                "Ivy",
                (0.046, 0.034, 0.038),
                (ix, iy, iz),
                (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(0.0, math.pi)),
                mat=mat_leaf,
                jitter=0.22,
                rng=rng,
            )
        )

    for fx, fy, col_m in [
        (-0.38, dy - 0.18, mat_flower_a),
        (-0.31, dy - 0.22, mat_flower_b),
        (0.34, dy - 0.16, mat_flower_b),
        (0.41, dy - 0.20, mat_flower_a),
    ]:
        add(_create_tuft("StemLeaf", (0.044, 0.040, 0.026), (fx, fy, 0.042), mat=mat_moss, jitter=0.18, rng=rng))
        add(_create_tuft("WildBloom", (0.024, 0.024, 0.020), (fx, fy, 0.072), mat=col_m, jitter=0.1, rng=rng))

    # Scale directly to real Hearthlight world scale (1.0 unit = 1 tile).
    root.scale = (COTTAGE_SCALE, COTTAGE_SCALE, COTTAGE_SCALE)
    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_cottage(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
