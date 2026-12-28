"""
Hearthlight procedural storybook riverside stone-and-timber watermill (Blender 5.3.1).

Run headless:
  Blender --background --python-exit-code 1 --python assets/blender/landmarks/watermill.py -- [--variant 0] [--skip-preview]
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

ASSET_ID = "watermill"
ASSET_CLASS = "landmark"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight watermill landmark GLB.")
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
    """Compact 8-tri octahedron tuft/leaf accent."""
    r = rng if rng is not None else random.Random(3042)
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


def _create_flat_disc(
    name: str, rx: float, ry: float, h: float, loc, mat, segs: int = 16
) -> bpy.types.Object:
    """Low-poly smooth domed stone stoop resting flush on z=0."""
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


def _create_wheel_rim(
    name: str,
    outer_r: float,
    inner_r: float,
    thickness_x: float,
    loc_x: float,
    segs: int = 24,
    mat=None,
) -> bpy.types.Object:
    """Create a sturdy hollow circular rim lying in the YZ plane (rotates around local X)."""
    bm = bmesh.new()
    hx = thickness_x * 0.5
    front_out = []
    front_in = []
    back_out = []
    back_in = []
    for i in range(segs):
        ang = (i / segs) * math.tau
        cy = math.cos(ang)
        cz = math.sin(ang)
        front_out.append(bm.verts.new((loc_x + hx, cy * outer_r, cz * outer_r)))
        front_in.append(bm.verts.new((loc_x + hx, cy * inner_r, cz * inner_r)))
        back_out.append(bm.verts.new((loc_x - hx, cy * outer_r, cz * outer_r)))
        back_in.append(bm.verts.new((loc_x - hx, cy * inner_r, cz * inner_r)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((front_in[i], front_out[i], front_out[ni], front_in[ni]))
        bm.faces.new((back_out[i], back_in[i], back_in[ni], back_out[ni]))
        bm.faces.new((front_out[i], back_out[i], back_out[ni], front_out[ni]))
        bm.faces.new((back_in[i], front_in[i], front_in[ni], back_in[ni]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_sack(
    name: str,
    scale,
    loc,
    rot=(0.0, 0.0, 0.0),
    mat_body=None,
    mat_tie=None,
    rng: random.Random | None = None,
) -> list[bpy.types.Object]:
    """Storybook plump flour/grain sack tied at the neck."""
    r = rng if rng is not None else random.Random(3042)
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    body = create_pebble(
        f"{name}_Body",
        (sx, sy, sz),
        loc,
        rot,
        mat=mat_body,
        subdiv=1,
        jitter=0.10,
        flatten_bottom=0.68,
        rng=r,
    )
    neck_loc = (loc[0], loc[1], loc[2] + sz * 0.88)
    tie = create_cyl(
        f"{name}_Tie",
        sx * 0.42,
        sx * 0.34,
        sz * 0.24,
        verts=8,
        loc=neck_loc,
        rot=rot,
        mat=mat_tie,
    )
    flare = create_cyl(
        f"{name}_Top",
        sx * 0.34,
        sx * 0.56,
        sz * 0.22,
        verts=8,
        loc=(loc[0], loc[1], loc[2] + sz * 1.06),
        rot=rot,
        mat=mat_body,
    )
    return [body, tie, flare]


def build_watermill(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(3042 + variant)
    reset_scene()

    # Palette-driven Principled BSDF materials ONLY (zero hardcoded colors!).
    mat_plaster = get_mat("Plaster")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_door = get_mat("Door")
    mat_shingle_a = get_mat("ShingleA")
    mat_shingle_b = get_mat("ShingleB")
    mat_shingle_c = get_mat("ShingleC")
    mat_brick_a = get_mat("BrickA")
    mat_brick_b = get_mat("BrickB")
    mat_clay = get_mat("ClayPot")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_iron = get_mat("Iron")
    mat_brass = get_mat("Brass")
    mat_thatch_c = get_mat("ThatchC")
    mat_window = get_mat("WindowGlow")
    mat_lantern = get_mat("LanternGlow")
    mat_dark = get_mat("RecessDark")

    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]
    shingle_mats = [mat_shingle_a, mat_shingle_b, mat_shingle_c]

    root = create_root("WatermillRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # ------------------------------------------------------------------
    # Spatial layout in real Hearthlight tile units (1.0 unit = 1 tile).
    # Mill building is offset slightly left so the wheel fits cleanly on +X.
    # ------------------------------------------------------------------
    cx = -0.10
    w_stone, d_stone, h_stone = 0.54, 0.50, 0.31
    w_upper, d_upper, h_upper = 0.58, 0.54, 0.28
    upper_base_z = h_stone
    eave_z = upper_base_z + h_upper  # 0.59
    ridge_z = eave_z + 0.30          # 0.89

    # Roof overhangs slightly past walls while clearing the wheel cleanly on +X.
    x_roof_min = cx - w_upper * 0.5 - 0.065  # -0.455
    x_roof_max = cx + w_upper * 0.5 + 0.050  # +0.240
    roof_mid_x = (x_roof_min + x_roof_max) * 0.5
    roof_len_x = x_roof_max - x_roof_min
    roof_span_y = d_upper * 0.5 + 0.115      # 0.385
    roof_drop = 0.35

    # ------------------------------------------------------------------
    # 1. Sturdy mossy cobblestone lower story seated cleanly on z = 0.0
    # ------------------------------------------------------------------
    add(
        create_rounded_box(
            "StoneBasePlinth",
            (w_stone + 0.036, d_stone + 0.036, 0.055),
            (cx, 0.0, 0.0275),
            bevel=0.008,
            segs=1,
            mat=mat_stone_c,
            rng=rng,
        )
    )
    add(
        create_rounded_box(
            "StoneCore",
            (w_stone, d_stone, h_stone),
            (cx, 0.0, h_stone * 0.5),
            bevel=0.012,
            segs=1,
            mat=mat_stone_a,
            jitter=0.003,
            rng=rng,
        )
    )

    # Hand-stacked corner quoins for bold storybook silhouette
    for sx in (-1, 1):
        for sy in (-1, 1):
            for row in range(4):
                qz = 0.042 + row * 0.072
                qw = 0.088 if row % 2 == 0 else 0.062
                qd = 0.062 if row % 2 == 0 else 0.088
                add(
                    create_rounded_box(
                        f"Quoin_{sx}_{sy}_{row}",
                        (qw, qd, 0.058),
                        (
                            cx + sx * (w_stone * 0.5 - qw * 0.25 + 0.012),
                            sy * (d_stone * 0.5 - qd * 0.25 + 0.012),
                            qz,
                        ),
                        bevel=0.006,
                        segs=1,
                        mat=mat_stone_b if row % 2 == 0 else mat_stone_c,
                        rng=rng,
                    )
                )

    # Scattered mossy fieldstones along the watermill foundation
    door_x = cx - 0.09
    front_stone_y = -d_stone * 0.5
    for row in range(3):
        rz = 0.040 + row * 0.082
        # Front & back walls
        for sy in (-1, 1):
            n = 6
            for i in range(n):
                u = (i / (n - 1)) * 2.0 - 1.0
                px = cx + u * (w_stone * 0.42)
                if sy == -1 and abs(px - door_x) < 0.115:
                    continue
                if sy == -1 and row == 2 and px > cx + 0.06:
                    continue
                py = sy * (d_stone * 0.5 + 0.014) + rng.uniform(-0.006, 0.006)
                add(
                    create_pebble(
                        f"WallStone_{row}_{sy}_{i}",
                        (rng.uniform(0.052, 0.068), rng.uniform(0.024, 0.032), rng.uniform(0.028, 0.038)),
                        (px, py, rz + rng.uniform(-0.004, 0.004)),
                        (rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(-0.08, 0.08)),
                        mat=rng.choice(stone_mats),
                        subdiv=0,
                        jitter=0.14,
                        flatten_bottom=None,
                        rng=rng,
                    )
                )
        # Left & right stone walls
        for sx in (-1, 1):
            n = 5
            for i in range(n):
                u = (i / (n - 1)) * 2.0 - 1.0
                py = u * (d_stone * 0.36)
                if sx == 1 and abs(py) < 0.085 and row >= 1:
                    continue
                px = cx + sx * (w_stone * 0.5 + 0.014) + rng.uniform(-0.006, 0.006)
                add(
                    create_pebble(
                        f"WallStoneS_{row}_{sx}_{i}",
                        (rng.uniform(0.024, 0.032), rng.uniform(0.050, 0.064), rng.uniform(0.028, 0.038)),
                        (px, py, rz + rng.uniform(-0.004, 0.004)),
                        (rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(-0.08, 0.08)),
                        mat=rng.choice(stone_mats),
                        subdiv=0,
                        jitter=0.14,
                        flatten_bottom=None,
                        rng=rng,
                    )
                )

    # Thick moss cushions clinging to the damp river-side masonry
    for mx, my, mz in [
        (cx - 0.27, front_stone_y - 0.022, 0.060),
        (cx + 0.24, front_stone_y - 0.020, 0.055),
        (cx + 0.27, -0.18, 0.075),
        (cx + 0.27, 0.16, 0.095),
        (cx - 0.28, 0.11, 0.065),
        (cx - 0.14, d_stone * 0.5 + 0.022, 0.070),
        (cx + 0.19, d_stone * 0.5 + 0.022, 0.085),
    ]:
        for j in range(2):
            add(
                create_pebble(
                    f"BaseMoss_{j}",
                    (rng.uniform(0.028, 0.044), rng.uniform(0.024, 0.038), rng.uniform(0.015, 0.022)),
                    (mx + rng.uniform(-0.022, 0.022), my + rng.uniform(-0.016, 0.016), mz + rng.uniform(-0.008, 0.008)),
                    mat=mat_moss if j == 0 else mat_moss_lt,
                    subdiv=0,
                    jitter=0.22,
                    flatten_bottom=0.55,
                    rng=rng,
                )
            )

    # ------------------------------------------------------------------
    # 2. Warm lime-plaster upper story + watertight gables + Tudor oak
    # ------------------------------------------------------------------
    add(
        create_rounded_box(
            "JettySill",
            (w_upper + 0.030, d_upper + 0.030, 0.036),
            (cx, 0.0, upper_base_z + 0.008),
            bevel=0.006,
            segs=1,
            mat=mat_oak,
            rng=rng,
        )
    )

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=2, use_grid_fill=True)
    for v in bm.verts:
        t = v.co.z + 0.5
        belly = 1.0 + math.sin(t * math.pi) * 0.024
        v.co.x *= w_upper * belly
        v.co.y *= d_upper * belly
        v.co.z = t * h_upper
    pm = bpy.data.meshes.new("PlasterUpper")
    bm.to_mesh(pm)
    bm.free()
    smooth_shade(pm)
    plaster_obj = bpy.data.objects.new("PlasterUpper", pm)
    plaster_obj.location = (cx, 0.0, upper_base_z)
    plaster_obj.data.materials.append(mat_plaster)
    add(link_obj(plaster_obj))

    # Watertight plaster gables
    for sx in (-1, 1):
        bm = bmesh.new()
        y_half = d_upper * 0.505
        x_in = cx + sx * (w_upper * 0.46)
        x_out = cx + sx * (w_upper * 0.506)
        z_bot = eave_z - 0.025
        z_top = ridge_z + 0.015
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

    # Beveled oak corner posts (hero bevel segs=1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add(
                create_rounded_box(
                    f"UpperPost_{sx}_{sy}",
                    (0.044, 0.044, h_upper + 0.02),
                    (cx + sx * w_upper * 0.495, sy * d_upper * 0.495, upper_base_z + h_upper * 0.5),
                    bevel=0.007,
                    segs=1,
                    mat=mat_oak,
                    rng=rng,
                )
            )

    # Top plate / wall beams
    for sy in (-1, 1):
        add(
            create_rounded_box(
                f"UpperPlateY_{sy}",
                (w_upper + 0.036, 0.036, 0.040),
                (cx, sy * d_upper * 0.505, eave_z - 0.010),
                bevel=0.005,
                segs=1,
                mat=mat_oak,
                rng=rng,
            )
        )
        # Vertical studs on front/back upper story
        for fx in (-0.15, 0.15):
            add(
                create_rounded_box(
                    f"UpperStud_{sy}_{fx:.2f}",
                    (0.030, 0.028, h_upper),
                    (cx + fx, sy * d_upper * 0.506, upper_base_z + h_upper * 0.5),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )
        # Diagonal Tudor braces
        for sx in (-1, 1):
            add(
                create_rounded_box(
                    f"TudorBrace_{sy}_{sx}",
                    (0.024, 0.026, 0.22),
                    (cx + sx * 0.215, sy * d_upper * 0.508, upper_base_z + h_upper * 0.54),
                    (0.0, sx * 0.62, 0.0),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )

    for sx in (-1, 1):
        gx = cx + sx * w_upper * 0.508
        add(
            create_rounded_box(
                f"GableBeamX_{sx}",
                (0.036, d_upper + 0.04, 0.038),
                (gx, 0.0, eave_z - 0.010),
                bevel=0.005,
                segs=1,
                mat=mat_oak,
                rng=rng,
            )
        )
        add(
            create_rounded_box(
                f"GableKing_{sx}",
                (0.028, 0.032, 0.28),
                (gx, 0.0, eave_z + 0.14),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                rng=rng,
            )
        )
        for sy in (-1, 1):
            add(
                create_rounded_box(
                    f"GableBrace_{sx}_{sy}",
                    (0.026, 0.026, 0.24),
                    (gx, sy * 0.115, eave_z + 0.095),
                    (sy * 0.68, 0.0, 0.0),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak,
                    rng=rng,
                )
            )

    # ------------------------------------------------------------------
    # 3. Pitched weathered shingled gabled roof + bargeboards + chimney
    # ------------------------------------------------------------------
    def roof_surface(u: float, s: float, side_y: float) -> Vector:
        x = roof_mid_x + u * roof_len_x * 0.5
        sag = -0.018 * (1.0 - u * u)
        y = side_y * (s * roof_span_y + (s * s) * 0.015)
        z = ridge_z + sag - s * roof_drop + (s * s) * 0.030
        return Vector((x, y, z))

    for side_y in (-1, 1):
        nu, ns = 6, 4
        bm = bmesh.new()
        top_grid, bot_grid = [], []
        thickness = 0.044
        for iu in range(nu + 1):
            u = (iu / nu) * 2.0 - 1.0
            t_row, b_row = [], []
            for is_ in range(ns + 1):
                s = is_ / ns
                p = roof_surface(u, s, side_y)
                t_row.append(bm.verts.new((p.x, p.y, p.z + thickness * 0.5)))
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
        rm = bpy.data.meshes.new(f"RoofDeck_{side_y}")
        bm.to_mesh(rm)
        bm.free()
        smooth_shade(rm)
        robj = bpy.data.objects.new(f"RoofDeck_{side_y}", rm)
        robj.data.materials.append(mat_shingle_b)
        add(link_obj(robj))

        # Staggered terracotta/wood shingle rows
        for row in range(4):
            s = 0.16 + row * 0.23
            cnt = 6 + (row % 2)
            for i in range(cnt):
                u = ((i + (row % 2) * 0.45) / cnt) * 1.84 - 0.92
                p = roof_surface(u, s, side_y)
                p_next = roof_surface(u, min(1.0, s + 0.08), side_y)
                slope_ang = math.atan2(p_next.z - p.z, p_next.y - p.y)
                add(
                    create_rounded_box(
                        f"Shingle_{side_y}_{row}_{i}",
                        (rng.uniform(0.088, 0.106), rng.uniform(0.088, 0.104), 0.020),
                        (p.x, p.y, p.z + 0.028 + rng.uniform(-0.002, 0.004)),
                        (
                            slope_ang - side_y * 0.04 + rng.uniform(-0.02, 0.02),
                            rng.uniform(-0.02, 0.02),
                            rng.uniform(-0.03, 0.03),
                        ),
                        bevel=0.0,
                        segs=0,
                        mat=rng.choice(shingle_mats),
                        rng=rng,
                        smooth=False,
                    )
                )

    # Ridge cap beam & alternating terracotta tiles
    add(
        create_rounded_box(
            "RidgeCap",
            (roof_len_x + 0.03, 0.064, 0.050),
            (roof_mid_x, 0.0, ridge_z + 0.026),
            bevel=0.010,
            segs=1,
            mat=mat_shingle_c,
            rng=rng,
        )
    )

    # Timber bargeboards & crossed finials at both gable ends
    for sx in (-1, 1):
        gx = roof_mid_x + sx * (roof_len_x * 0.5 + 0.010)
        for side_y in (-1, 1):
            p0 = roof_surface(sx, 0.0, side_y)
            p1 = roof_surface(sx, 1.0, side_y)
            mid = (p0 + p1) * 0.5
            length = (p1 - p0).length + 0.03
            ang = math.atan2(p1.z - p0.z, p1.y - p0.y)
            add(
                create_rounded_box(
                    f"Barge_{sx}_{side_y}",
                    (0.030, length, 0.048),
                    (gx, mid.y, mid.z - 0.008),
                    (ang, 0.0, 0.0),
                    bevel=0.006,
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
                    (0.024, 0.024, 0.13),
                    (gx, hy * 0.016, apex.z + 0.065),
                    (hy * 0.52, 0.0, 0.0),
                    bevel=0.0,
                    segs=0,
                    mat=mat_oak_light,
                    rng=rng,
                )
            )

    # Roof moss tufts for storybook river-damp charm
    for u_pos, side_y, s_pos in [(-0.55, -1, 0.42), (0.18, -1, 0.72), (-0.25, 1, 0.50), (0.48, 1, 0.36)]:
        p = roof_surface(u_pos, s_pos, side_y)
        for j in range(2):
            ox = rng.uniform(-0.036, 0.036)
            oy = rng.uniform(-0.024, 0.024)
            add(
                create_pebble(
                    "RoofMoss",
                    (rng.uniform(0.028, 0.044), rng.uniform(0.026, 0.040), rng.uniform(0.014, 0.022)),
                    (p.x + ox, p.y + oy, p.z + 0.040),
                    (side_y * -0.72, 0.0, rng.uniform(0.0, math.pi)),
                    mat=mat_moss if j % 2 == 0 else mat_moss_lt,
                    subdiv=0,
                    jitter=0.22,
                    rng=rng,
                )
            )

    # Crooked brick chimney + flared clay pot + SOCKET_smoke
    chim_root = bpy.data.objects.new("Chimney", None)
    chim_root.location = (cx - 0.16, 0.11, ridge_z - 0.16)
    chim_root.rotation_euler = (0.04, -0.085, 0.05)
    add(link_obj(chim_root))

    def add_ch(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = chim_root
        return obj

    add_ch(
        create_rounded_box(
            "ChimCore",
            (0.115, 0.115, 0.36),
            (0.0, 0.0, 0.16),
            bevel=0.010,
            segs=1,
            mat=mat_brick_b,
            jitter=0.002,
            rng=rng,
        )
    )
    for row in range(4):
        rz = 0.07 + row * 0.068
        for side in range(4):
            ang = side * math.pi * 0.5
            bx = math.cos(ang) * 0.058
            by = math.sin(ang) * 0.058
            add_ch(
                create_rounded_box(
                    f"CBrick_{row}_{side}",
                    (0.032, 0.056, 0.036) if side % 2 == 0 else (0.056, 0.032, 0.036),
                    (bx, by, rz),
                    bevel=0.0,
                    segs=0,
                    mat=mat_brick_a if (row + side) % 2 == 0 else mat_brick_b,
                    smooth=False,
                )
            )
    add_ch(
        create_rounded_box(
            "ChimCap",
            (0.155, 0.155, 0.036),
            (0.0, 0.0, 0.355),
            bevel=0.008,
            segs=1,
            mat=mat_stone_c,
            rng=rng,
        )
    )
    add_ch(create_cyl("ChimPot", 0.042, 0.034, 0.092, verts=10, loc=(0.0, 0.0, 0.415), mat=mat_clay))
    add_ch(create_cyl("ChimPotLip", 0.042, 0.048, 0.022, verts=10, loc=(0.0, 0.0, 0.460), mat=mat_clay))
    add_socket("smoke", (0.0, 0.0, 0.472), parent=chim_root)

    # ------------------------------------------------------------------
    # 4. Recessed arched oak plank door, stone arch, stoop & brass lantern
    # ------------------------------------------------------------------
    dy = front_stone_y - 0.012
    add(
        create_rounded_box(
            "DoorRecess",
            (0.155, 0.020, 0.215),
            (door_x, dy + 0.018, 0.125),
            bevel=0.0,
            segs=0,
            mat=mat_dark,
            smooth=False,
        )
    )
    for i in range(4):
        ox = -0.051 + i * 0.034
        dh = 0.205 - abs(ox) * 0.38
        add(
            create_rounded_box(
                f"DoorPlank_{i}",
                (0.032, 0.024, dh),
                (door_x + ox, dy + 0.002, 0.022 + dh * 0.5),
                bevel=0.0,
                segs=0,
                mat=mat_door,
                smooth=False,
            )
        )
    for hz in (0.082, 0.158):
        add(
            create_rounded_box(
                "DoorHinge",
                (0.082, 0.010, 0.014),
                (door_x - 0.034, dy - 0.012, hz),
                bevel=0.0,
                segs=0,
                mat=mat_iron,
                smooth=False,
            )
        )
    add(
        create_pebble(
            "DoorKnob",
            (0.013, 0.011, 0.013),
            (door_x + 0.048, dy - 0.016, 0.118),
            mat=mat_brass,
            subdiv=0,
            jitter=0.0,
            flatten_bottom=None,
        )
    )
    for i in range(7):
        ang = (i / 6) * math.pi
        ax = door_x + math.cos(ang) * 0.095
        az = 0.145 + math.sin(ang) * 0.084
        add(
            create_rounded_box(
                f"ArchStone_{i}",
                (0.042, 0.044, 0.036),
                (ax, dy - 0.014, az),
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
                f"DoorJamb_{sx}",
                (0.038, 0.046, 0.14),
                (door_x + sx * 0.094, dy - 0.014, 0.070),
                bevel=0.0,
                segs=0,
                mat=mat_stone_b,
                smooth=False,
            )
        )
    add(_create_flat_disc("DoorStoop1", 0.145, 0.095, 0.026, (door_x, dy - 0.075, 0.0), mat_stone_b))
    add(_create_flat_disc("DoorStoop2", 0.092, 0.062, 0.018, (door_x + 0.012, dy - 0.145, 0.0), mat_stone_a))

    # Hanging tiny brass lantern beside the door
    lpx, lpy, lpz = door_x + 0.132, dy - 0.062, 0.228
    add(create_rounded_box("LanternArm", (0.012, 0.072, 0.012), (lpx, dy - 0.024, lpz + 0.028), bevel=0.0, segs=0, mat=mat_iron, smooth=False))
    add(create_cyl("LanternCap", 0.026, 0.008, 0.022, verts=6, loc=(lpx, lpy, lpz + 0.009), mat=mat_brass))
    add(create_cyl("LanternGlass", 0.018, 0.016, 0.038, verts=6, loc=(lpx, lpy, lpz - 0.017), mat=mat_lantern))
    add(create_cyl("LanternBase", 0.022, 0.012, 0.012, verts=6, loc=(lpx, lpy, lpz - 0.040), mat=mat_brass))
    add_socket("halo_door", (lpx, lpy, lpz - 0.017), parent=root)

    # ------------------------------------------------------------------
    # 5. Glowing mullioned front, side, back & loft windows with shutters
    # ------------------------------------------------------------------
    def build_window(loc, rot_z: float = 0.0, width: float = 0.105, height: float = 0.120, shutters: bool = True) -> None:
        wg = bpy.data.objects.new("Window", None)
        wg.location = loc
        wg.rotation_euler = (0.0, 0.0, rot_z)
        add(link_obj(wg))

        def aw(obj: bpy.types.Object) -> bpy.types.Object:
            obj.parent = wg
            return obj

        aw(create_rounded_box("WinGlass", (width, 0.016, height), (0.0, 0.004, 0.0), bevel=0.0, segs=0, mat=mat_window))
        aw(create_rounded_box("WinTop", (width + 0.036, 0.038, 0.020), (0.0, -0.008, height * 0.5 + 0.008), bevel=0.0, segs=0, mat=mat_oak))
        aw(create_rounded_box("WinBot", (width + 0.046, 0.048, 0.022), (0.0, -0.014, -height * 0.5 - 0.008), bevel=0.0, segs=0, mat=mat_oak_light))
        for sx in (-1, 1):
            aw(create_rounded_box("WinSide", (0.018, 0.034, height + 0.008), (sx * (width * 0.5 + 0.007), -0.006, 0.0), bevel=0.0, segs=0, mat=mat_oak))
        aw(create_rounded_box("MulV", (0.011, 0.022, height), (0.0, -0.005, 0.0), bevel=0.0, segs=0, mat=mat_oak))
        aw(create_rounded_box("MulH", (width, 0.022, 0.011), (0.0, -0.005, 0.0), bevel=0.0, segs=0, mat=mat_oak))
        if shutters:
            for sx in (-1, 1):
                aw(
                    create_rounded_box(
                        f"Shutter_{sx}",
                        (0.038, 0.014, height + 0.006),
                        (sx * (width * 0.5 + 0.034), -0.016, 0.0),
                        (0.0, 0.0, sx * 0.22),
                        bevel=0.0,
                        segs=0,
                        mat=mat_door,
                    )
                )

    front_upper_y = -d_upper * 0.506
    win_l_pos = (cx - 0.145, front_upper_y, upper_base_z + 0.120)
    build_window(win_l_pos, rot_z=0.0, width=0.105, height=0.105, shutters=True)
    build_window((cx + 0.145, front_upper_y, upper_base_z + 0.120), rot_z=0.0, width=0.105, height=0.105, shutters=True)
    # Left gable loft window
    build_window((cx - w_upper * 0.510, 0.0, eave_z + 0.125), rot_z=-math.pi * 0.5, width=0.088, height=0.098, shutters=False)
    # Left upper wall window
    build_window((cx - w_upper * 0.506, -0.02, upper_base_z + 0.120), rot_z=-math.pi * 0.5, width=0.100, height=0.105, shutters=True)
    # Back window
    build_window((cx + 0.04, d_upper * 0.506, upper_base_z + 0.120), rot_z=math.pi, width=0.110, height=0.105, shutters=True)

    add_socket("halo_win_L", (win_l_pos[0], win_l_pos[1] - 0.028, win_l_pos[2]), parent=root)

    # ------------------------------------------------------------------
    # 6. Storytelling micro-details: grain sacks, rain barrel, trailing ivy
    # ------------------------------------------------------------------
    for s_obj in _create_sack(
        "FlourSack1",
        (0.056, 0.048, 0.068),
        (door_x + 0.165, front_stone_y - 0.068, 0.046),
        (0.06, -0.08, 0.25),
        mat_body=mat_plaster,
        mat_tie=mat_thatch_c,
        rng=rng,
    ):
        add(s_obj)
    for s_obj in _create_sack(
        "FlourSack2",
        (0.048, 0.044, 0.058),
        (door_x + 0.228, front_stone_y - 0.052, 0.040),
        (-0.08, 0.12, -0.35),
        mat_body=mat_thatch_c,
        mat_tie=mat_oak_light,
        rng=rng,
    ):
        add(s_obj)

    # Wooden rain barrel near the left front corner
    bx, by = cx - w_stone * 0.5 - 0.055, front_stone_y + 0.075
    add(create_cyl("BarrelBody", 0.046, 0.050, 0.125, verts=10, loc=(bx, by, 0.0625), mat=mat_oak_light))
    for hz in (0.032, 0.095):
        add(create_cyl(f"BarrelHoop_{hz:.2f}", 0.051, 0.051, 0.012, verts=10, loc=(bx, by, hz), mat=mat_iron))

    # Trailing ivy climbing left front stone & plaster corner
    for ix, iy, iz in [
        (cx - 0.265, front_stone_y - 0.022, 0.14),
        (cx - 0.255, front_stone_y - 0.024, 0.19),
        (cx - 0.245, front_stone_y - 0.024, 0.25),
        (cx - 0.260, front_upper_y - 0.014, 0.34),
        (cx - 0.245, front_upper_y - 0.014, 0.40),
        (cx - 0.215, front_upper_y - 0.014, 0.46),
        (cx + 0.250, front_stone_y - 0.022, 0.12),
        (cx + 0.255, front_stone_y - 0.022, 0.18),
    ]:
        add(
            _create_tuft(
                "IvyLeaf",
                (0.026, 0.020, 0.024),
                (ix, iy, iz),
                (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(0.0, math.pi)),
                mat=mat_leaf,
                jitter=0.22,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 7. Iron axle bearing & protruding axle peg on right (+X) stone wall
    # ------------------------------------------------------------------
    right_wall_x = cx + w_stone * 0.5  # +0.17
    axle_x = 0.320
    axle_y = 0.0
    axle_z = 0.252

    # Stone bearing collar anchored into the right masonry wall
    add(
        create_cyl(
            "AxleWallCollar",
            0.068,
            0.060,
            0.042,
            verts=12,
            loc=(right_wall_x + 0.018, axle_y, axle_z),
            rot=(0.0, math.pi * 0.5, 0.0),
            mat=mat_stone_c,
        )
    )
    # Static iron axle peg protruding straight along +X
    add(
        create_cyl(
            "IronAxlePeg",
            0.030,
            0.028,
            0.250,
            verts=12,
            loc=(right_wall_x + 0.130, axle_y, axle_z),
            rot=(0.0, math.pi * 0.5, 0.0),
            mat=mat_iron,
        )
    )
    add_socket("wheel_axle", (axle_x, axle_y, axle_z), parent=root)

    # ------------------------------------------------------------------
    # 8. Separate animated child hierarchy ANIM_wheel
    #    Pivoted EXACTLY at (axle_x, axle_y, axle_z) with identity rotation
    #    so it rotates cleanly around its local X axis in Three.js!
    # ------------------------------------------------------------------
    wheel_pivot = bpy.data.objects.new("ANIM_wheel", None)
    wheel_pivot.location = (axle_x, axle_y, axle_z)
    wheel_pivot.rotation_euler = (0.0, 0.0, 0.0)
    wheel_pivot.scale = (1.0, 1.0, 1.0)
    link_obj(wheel_pivot)
    wheel_pivot.parent = root

    def add_w(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = wheel_pivot
        return obj

    rim_outer_r = 0.205
    rim_inner_r = 0.168
    wheel_half_w = 0.056  # double rims at local x = -0.056 and +0.056

    # Sturdy double circular wooden rims (Oak / OakLight)
    add_w(
        _create_wheel_rim(
            "WheelRim_Inner",
            outer_r=rim_outer_r,
            inner_r=rim_inner_r,
            thickness_x=0.026,
            loc_x=-wheel_half_w,
            segs=24,
            mat=mat_oak,
        )
    )
    add_w(
        _create_wheel_rim(
            "WheelRim_Outer",
            outer_r=rim_outer_r,
            inner_r=rim_inner_r,
            thickness_x=0.026,
            loc_x=wheel_half_w,
            segs=24,
            mat=mat_oak,
        )
    )

    # Central iron-banded wooden hub
    add_w(
        create_cyl(
            "WheelHub_Wood",
            0.056,
            0.056,
            wheel_half_w * 2.0 + 0.036,
            verts=12,
            loc=(0.0, 0.0, 0.0),
            rot=(0.0, math.pi * 0.5, 0.0),
            mat=mat_oak_light,
        )
    )
    for hx in (-wheel_half_w, 0.0, wheel_half_w):
        add_w(
            create_cyl(
                f"WheelHub_Band_{hx:.2f}",
                0.060,
                0.060,
                0.018,
                verts=12,
                loc=(hx, 0.0, 0.0),
                rot=(0.0, math.pi * 0.5, 0.0),
                mat=mat_iron,
            )
        )

    # 8 thick wooden spokes meeting at the central hub (4 through-spokes on each rim side)
    spoke_len = rim_inner_r * 2.0 + 0.022
    for i in range(4):
        ang = (i / 4) * math.pi
        for side_x in (-wheel_half_w, wheel_half_w):
            add_w(
                create_rounded_box(
                    f"WheelSpoke_{i}_{side_x:.2f}",
                    (0.020, 0.026, spoke_len),
                    (side_x, 0.0, 0.0),
                    (ang, 0.0, 0.0),
                    bevel=0.003,
                    segs=1,
                    mat=mat_oak_light,
                    rng=rng,
                )
            )

    # 12 evenly spaced flat wooden paddle blades around the rim
    paddle_count = 12
    paddle_r = (rim_outer_r + 0.242) * 0.5
    paddle_len_x = wheel_half_w * 2.0 + 0.034
    for i in range(paddle_count):
        ang = (i / paddle_count) * math.tau
        py = math.cos(ang) * paddle_r
        pz = math.sin(ang) * paddle_r
        add_w(
            create_rounded_box(
                f"WheelPaddle_{i}",
                (paddle_len_x, 0.068, 0.014),
                (0.0, py, pz),
                (ang, 0.0, 0.0),
                bevel=0.0,
                segs=0,
                mat=mat_oak_light if i % 2 == 0 else mat_oak,
                smooth=False,
            )
        )

    # Batch ANIM_wheel children by material while keeping ANIM_wheel's exact pivot
    wheel_by_mat: dict[str, list[bpy.types.Object]] = {}
    for ch in list(wheel_pivot.children):
        if ch.type != "MESH":
            continue
        m_name = ch.data.materials[0].name if ch.data.materials else "Default"
        wheel_by_mat.setdefault(m_name, []).append(ch)
    for m_name, objs in sorted(wheel_by_mat.items()):
        if len(objs) <= 1:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = f"Wheel_{m_name}"
        joined.data.name = f"Wheel_{m_name}"
        joined.parent = wheel_pivot
    bpy.ops.object.select_all(action="DESELECT")

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_watermill(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
