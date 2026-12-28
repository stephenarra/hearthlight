"""
Hearthlight procedural storybook woodland berry patch (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/props/berry_patch.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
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

ASSET_ID = "berry_patch"
ASSET_CLASS = "prop"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight berry patch prop GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_moss_pad(
    name: str,
    rx: float,
    ry: float,
    height: float,
    rng: random.Random,
    mat: bpy.types.Material,
    segs: int = 20,
) -> bpy.types.Object:
    """Organic slightly scalloped domed mossy garden bed resting flush on z=0."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, height))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    ring_inner = []
    ring_mid = []
    ring_bot = []

    phase = rng.uniform(0.0, math.tau)
    for i in range(segs):
        a = (i / segs) * math.tau
        wobble = 1.0 + 0.07 * math.sin(a * 3.0 + phase) + 0.04 * math.cos(a * 5.0 - phase)
        ca, sa = math.cos(a) * wobble, math.sin(a) * wobble
        ring_inner.append(bm.verts.new((ca * rx * 0.52, sa * ry * 0.52, height * 0.90)))
        ring_mid.append(bm.verts.new((ca * rx * 0.86, sa * ry * 0.86, height * 0.62)))
        ring_bot.append(bm.verts.new((ca * rx, sa * ry, 0.0)))

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_center, ring_inner[i], ring_inner[ni]))
        bm.faces.new((ring_inner[i], ring_mid[i], ring_mid[ni], ring_inner[ni]))
        bm.faces.new((ring_mid[i], ring_bot[i], ring_bot[ni], ring_mid[ni]))
        bm.faces.new((bot_center, ring_bot[ni], ring_bot[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_petal_tuft(
    name: str,
    scale: tuple[float, float, float],
    loc: tuple[float, float, float],
    rot: tuple[float, float, float],
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Compact 8-tri octahedron petal/leaf accent."""
    bm = bmesh.new()
    sx, sy, sz = scale
    verts = [
        bm.verts.new((sx, 0.0, 0.0)),
        bm.verts.new((-sx, 0.0, 0.0)),
        bm.verts.new((0.0, sy, 0.0)),
        bm.verts.new((0.0, -sy, 0.0)),
        bm.verts.new((0.0, 0.0, sz)),
        bm.verts.new((0.0, 0.0, -sz * 0.6)),
    ]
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
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    return link_obj(obj)


def _add_split_rail(
    add_fn,
    name: str,
    p0: Vector,
    p1: Vector,
    radius: float,
    mat: bpy.types.Material,
) -> None:
    """Connect two 3D points with a rustic slightly tapered timber rail."""
    delta = p1 - p0
    length = delta.length
    mid = (p0 + p1) * 0.5
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(delta.normalized())
    rail = create_cyl(
        name,
        radius,
        radius * 0.90,
        length + 0.025,
        verts=6,
        loc=(mid.x, mid.y, mid.z),
        rot=quat.to_euler(),
        mat=mat,
    )
    add_fn(rail)


def _add_blossom(
    add_fn,
    name: str,
    center: Vector,
    normal: Vector,
    petal_mat: bpy.types.Material,
    core_mat: bpy.types.Material,
    scale: float = 1.0,
) -> None:
    """Create a tiny 5-petal woodland blossom oriented along a bush surface normal."""
    basis_quat = Vector((0.0, 0.0, 1.0)).rotation_difference(normal.normalized())
    holder = bpy.data.objects.new(name, None)
    holder.location = center
    holder.rotation_euler = basis_quat.to_euler()
    add_fn(link_obj(holder))

    for i in range(5):
        ang = (i / 5.0) * math.tau
        px = math.cos(ang) * 0.020 * scale
        py = math.sin(ang) * 0.020 * scale
        petal = _create_petal_tuft(
            f"{name}_P{i}",
            (0.017 * scale, 0.011 * scale, 0.007 * scale),
            (px, py, 0.003 * scale),
            (0.0, -0.18, ang),
            petal_mat,
        )
        petal.parent = holder

    core = create_pebble(
        f"{name}_Core",
        (0.010 * scale, 0.010 * scale, 0.008 * scale),
        (0.0, 0.0, 0.007 * scale),
        mat=core_mat,
        subdiv=0,
        jitter=0.0,
        flatten_bottom=None,
    )
    core.parent = holder


def build_berry_patch(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(4100 + variant * 137)
    reset_scene()

    # Palette-driven materials only (zero hardcoded colors).
    mat_grass = get_mat("GrassBase")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_oak = get_mat("Oak")
    mat_oak_lt = get_mat("OakLight")
    mat_bark = get_mat("Bark")
    mat_berry_red = get_mat("FlowerA")
    mat_berry_gold = get_mat("FlowerB")
    mat_petal = get_mat("Plaster")

    root = create_root("BerryPatchRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # ------------------------------------------------------------------
    # 1. Soft mossy ground pad (max footprint kept comfortably <= 0.84)
    # ------------------------------------------------------------------
    pad_rx, pad_ry, pad_h = 0.34, 0.30, 0.052
    add(_create_moss_pad("MossPad", pad_rx, pad_ry, pad_h, rng, mat_grass, segs=20))

    # Rich inner mossy bed cushions beneath the bramble bushes
    for i, (cx, cy, sx, sy, sz) in enumerate([
        (-0.08, 0.06, 0.16, 0.13, 0.036),
        (0.11, 0.04, 0.14, 0.12, 0.034),
        (-0.02, -0.09, 0.13, 0.11, 0.030),
    ]):
        add(
            create_pebble(
                f"InnerMoss_{i}",
                (sx, sy, sz),
                (cx, cy, pad_h * 0.66),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_lt,
                subdiv=0,
                jitter=0.14,
                flatten_bottom=0.45,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 2. Low stacked mossy edge pebbles ringing the plot
    # ------------------------------------------------------------------
    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]
    pebble_count = 15
    for i in range(pebble_count):
        t = i / pebble_count
        ang = t * math.tau + rng.uniform(-0.06, 0.06)
        # Leave a tiny welcoming gap at the front (-Y, ang ~ 3*pi/2)
        if abs((ang - 1.5 * math.pi + math.pi) % math.tau - math.pi) < 0.24:
            continue
        rx = (pad_rx + 0.005) * rng.uniform(0.94, 1.02)
        ry = (pad_ry + 0.005) * rng.uniform(0.94, 1.02)
        px = math.cos(ang) * rx
        py = math.sin(ang) * ry
        pw = rng.uniform(0.056, 0.074)
        pd = rng.uniform(0.040, 0.052)
        ph = rng.uniform(0.032, 0.044)
        add(
            create_pebble(
                f"EdgeStone_{i}",
                (pw, pd, ph),
                (px, py, ph * 0.42),
                (rng.uniform(-0.07, 0.07), rng.uniform(-0.07, 0.07), ang + math.pi * 0.5),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.13,
                flatten_bottom=0.58,
                rng=rng,
            )
        )

    # Small front stepping pebble in the gap
    add(
        create_pebble(
            "StepStone",
            (0.062, 0.044, 0.022),
            (0.015, -pad_ry - 0.010, 0.011),
            (0.0, 0.0, rng.uniform(-0.2, 0.2)),
            mat=mat_stone_b,
            subdiv=0,
            jitter=0.10,
            flatten_bottom=0.65,
            rng=rng,
        )
    )

    # A few stacked secondary stones tucked solidly onto back/side edge stones
    for i, (sx, sy, sz, sc) in enumerate([
        (-0.27, 0.16, 0.052, (0.044, 0.032, 0.022)),
        (0.28, 0.14, 0.050, (0.042, 0.030, 0.022)),
        (0.24, -0.17, 0.046, (0.038, 0.028, 0.020)),
    ]):
        add(
            create_pebble(
                f"StackStone_{i}",
                sc,
                (sx, sy, sz),
                (rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), rng.uniform(0.0, math.tau)),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.14,
                flatten_bottom=0.55,
                rng=rng,
            )
        )

    # Tiny moss puffs nestled between edge pebbles
    for i, (mx, my, mz) in enumerate([
        (-0.30, 0.04, 0.048),
        (0.30, 0.02, 0.046),
        (-0.14, 0.27, 0.050),
        (0.14, -0.25, 0.044),
        (-0.22, -0.18, 0.042),
    ]):
        add(
            create_pebble(
                f"RimMoss_{i}",
                (rng.uniform(0.034, 0.046), rng.uniform(0.028, 0.038), rng.uniform(0.018, 0.026)),
                (mx, my, mz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss_lt if i % 2 == 0 else mat_moss,
                subdiv=0,
                jitter=0.18,
                flatten_bottom=0.50,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 3. Tiny wooden garden stakes & split-rail fence corners
    # ------------------------------------------------------------------
    # Back-left corner split-rail pair
    bl_a = Vector((-0.30, 0.11, 0.0))
    bl_b = Vector((-0.19, 0.26, 0.0))
    bl_c = Vector((-0.02, 0.28, 0.0))
    stakes = [
        ("Stake_BL_A", bl_a, 0.22, (0.05, -0.07, 0.1)),
        ("Stake_BL_B", bl_b, 0.25, (-0.04, -0.05, 0.0)),
        ("Stake_BL_C", bl_c, 0.21, (-0.06, 0.04, 0.2)),
        # Back-right corner pair
        ("Stake_BR_A", Vector((0.20, 0.24, 0.0)), 0.24, (-0.05, 0.06, 0.1)),
        ("Stake_BR_B", Vector((0.31, 0.09, 0.0)), 0.20, (0.06, 0.08, -0.1)),
        # Front-left tiny marker stake
        ("Stake_Marker", Vector((-0.23, -0.19, 0.0)), 0.19, (0.04, -0.09, 0.18)),
    ]
    for s_name, base, h, rot in stakes:
        center = Vector((base.x, base.y, h * 0.45))
        add(
            create_cyl(
                s_name,
                0.020,
                0.015,
                h,
                verts=6,
                loc=tuple(center),
                rot=rot,
                mat=mat_oak,
            )
        )
        # Flush tapered cap aligned exactly along the stake's local +Z axis.
        tip_offset = Euler(rot).to_matrix() @ Vector((0.0, 0.0, h * 0.5 + 0.010))
        add(
            create_cyl(
                f"{s_name}_Tip",
                0.0155,
                0.006,
                0.022,
                verts=6,
                loc=tuple(center + tip_offset),
                rot=rot,
                mat=mat_oak_lt,
            )
        )

    # Split rails joining the back-left corner and back-right corner
    _add_split_rail(add, "Rail_BL_Top_1", Vector((-0.30, 0.11, 0.165)), Vector((-0.19, 0.26, 0.185)), 0.011, mat_oak_lt)
    _add_split_rail(add, "Rail_BL_Bot_1", Vector((-0.30, 0.11, 0.105)), Vector((-0.19, 0.26, 0.118)), 0.010, mat_oak_lt)
    _add_split_rail(add, "Rail_BL_Top_2", Vector((-0.19, 0.26, 0.180)), Vector((-0.02, 0.28, 0.158)), 0.011, mat_oak_lt)
    _add_split_rail(add, "Rail_BR_Top", Vector((0.20, 0.24, 0.172)), Vector((0.31, 0.09, 0.148)), 0.011, mat_oak_lt)
    _add_split_rail(add, "Rail_BR_Bot", Vector((0.20, 0.24, 0.108)), Vector((0.31, 0.09, 0.096)), 0.010, mat_oak_lt)

    # Cute tiny wooden garden marker plaque mounted cleanly on front-left stake
    marker_rot = (0.04, -0.09, 0.18)
    marker_center = Vector((-0.23, -0.19, 0.19 * 0.45))
    marker_pos = marker_center + (Euler(marker_rot).to_matrix() @ Vector((0.0, -0.016, 0.048)))
    add(
        create_rounded_box(
            "MarkerSign",
            (0.088, 0.018, 0.042),
            tuple(marker_pos),
            (0.04, -0.06, 0.42),
            bevel=0.004,
            segs=1,
            mat=mat_oak_lt,
            rng=rng,
        )
    )

    # ------------------------------------------------------------------
    # 4. 4 plump layered leafy bramble bushes + twig stems
    # ------------------------------------------------------------------
    bush_specs = [
        # (name, center_x, center_y, base_z, radius, height, berry_preference)
        ("HeroBush", -0.07, 0.07, 0.048, 0.165, 0.25, "red"),
        ("RightBush", 0.13, 0.05, 0.046, 0.145, 0.21, "gold"),
        ("FrontLeftBush", -0.10, -0.09, 0.042, 0.125, 0.17, "mixed"),
        ("FrontRightBush", 0.11, -0.10, 0.042, 0.115, 0.155, "red"),
    ]

    foliage_centers: list[tuple[Vector, tuple[float, float, float], str]] = []

    for b_name, bx, by, bz, br, bh, b_pref in bush_specs:
        # Subtle woody bramble stem tucked inside the bush base
        add(
            create_cyl(
                f"{b_name}_Stem",
                0.018,
                0.010,
                bh * 0.62,
                verts=5,
                loc=(bx, by, bz + bh * 0.24),
                rot=(rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), 0.0),
                mat=mat_bark,
            )
        )

        # Base darker leafy cushion (plump rounded icosphere seated into moss pad)
        base_pos = Vector((bx, by, bz + bh * 0.36))
        base_scale = (br * 1.02, br * 0.96, bh * 0.50)
        add(
            create_pebble(
                f"{b_name}_Base",
                base_scale,
                tuple(base_pos),
                (rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), rng.uniform(0.0, math.tau)),
                mat=mat_leaf,
                subdiv=1,
                jitter=0.08,
                flatten_bottom=None,
                rng=rng,
            )
        )

        # 2 mid layered moss lobes
        for k in range(2):
            ang = k * math.pi + rng.uniform(-0.5, 0.5)
            off_r = br * 0.32
            m_pos = Vector((
                bx + math.cos(ang) * off_r,
                by + math.sin(ang) * off_r,
                bz + bh * (0.58 + k * 0.07),
            ))
            m_scale = (br * (0.74 - k * 0.06), br * (0.68 - k * 0.05), bh * 0.40)
            add(
                create_pebble(
                    f"{b_name}_Mid_{k}",
                    m_scale,
                    tuple(m_pos),
                    (rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), rng.uniform(0.0, math.tau)),
                    mat=mat_moss if k == 0 else mat_moss_lt,
                    subdiv=1,
                    jitter=0.08,
                    flatten_bottom=None,
                    rng=rng,
                )
            )
            foliage_centers.append((m_pos, m_scale, b_pref))

        # Bright sunlit crown tuft (wider rounded puff for cozy silhouette)
        crown_pos = Vector((bx + rng.uniform(-0.02, 0.02), by + rng.uniform(-0.02, 0.02), bz + bh * 0.86))
        crown_scale = (br * 0.60, br * 0.56, bh * 0.34)
        add(
            create_pebble(
                f"{b_name}_Crown",
                crown_scale,
                tuple(crown_pos),
                (rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), rng.uniform(0.0, math.tau)),
                mat=mat_moss_lt,
                subdiv=1,
                jitter=0.08,
                flatten_bottom=None,
                rng=rng,
            )
        )
        foliage_centers.append((crown_pos, crown_scale, b_pref))

    # ------------------------------------------------------------------
    # 5. Clusters of vibrant crimson & golden woodland berries
    # ------------------------------------------------------------------
    cluster_count = 0
    for idx, (c_pos, c_scale, pref) in enumerate(foliage_centers):
        # Place 1–2 berry clusters on the sunlit/front-facing hemisphere of each lobe
        n_clusters = 2 if idx % 3 == 0 else 1
        for ci in range(n_clusters):
            az = rng.uniform(-math.pi * 0.92, math.pi * 0.18)
            el = rng.uniform(0.22, 0.82)
            normal = Vector((
                math.cos(el) * math.cos(az),
                math.cos(el) * math.sin(az),
                math.sin(el),
            )).normalized()
            anchor = Vector((
                c_pos.x + normal.x * c_scale[0] * 0.94,
                c_pos.y + normal.y * c_scale[1] * 0.94,
                c_pos.z + normal.z * c_scale[2] * 0.94,
            ))

            if pref == "red":
                b_mat = mat_berry_red if rng.random() > 0.22 else mat_berry_gold
            elif pref == "gold":
                b_mat = mat_berry_gold if rng.random() > 0.28 else mat_berry_red
            else:
                b_mat = mat_berry_red if (cluster_count + ci) % 2 == 0 else mat_berry_gold

            # Tight 2–3 berry cluster
            berries_in_cluster = 3 if (cluster_count % 2 == 0) else 2
            tangent_u = normal.cross(Vector((0.0, 0.0, 1.0)))
            if tangent_u.length < 1e-4:
                tangent_u = Vector((1.0, 0.0, 0.0))
            tangent_u.normalize()
            tangent_v = normal.cross(tangent_u).normalized()

            for bi in range(berries_in_cluster):
                ang = (bi / berries_in_cluster) * math.tau + rng.uniform(-0.2, 0.2)
                spread = 0.015 if berries_in_cluster == 3 else 0.012
                b_pos = anchor + tangent_u * (math.cos(ang) * spread) + tangent_v * (math.sin(ang) * spread)
                br = rng.uniform(0.014, 0.019)
                add(
                    create_pebble(
                        f"Berry_{cluster_count}_{bi}",
                        (br, br, br * 0.96),
                        tuple(b_pos),
                        mat=b_mat,
                        subdiv=0,
                        jitter=0.06,
                        flatten_bottom=None,
                        rng=rng,
                    )
                )
            cluster_count += 1

    # ------------------------------------------------------------------
    # 6. 2 tiny woodland blossoms perched cleanly on outer bush shoulders
    # ------------------------------------------------------------------
    _add_blossom(
        add,
        "Blossom_FL",
        Vector((-0.145, -0.175, 0.168)),
        Vector((-0.42, -0.78, 0.52)),
        mat_petal,
        mat_berry_gold,
        scale=1.18,
    )
    _add_blossom(
        add,
        "Blossom_BR",
        Vector((0.205, -0.005, 0.215)),
        Vector((0.68, -0.45, 0.58)),
        mat_petal,
        mat_berry_gold,
        scale=1.08,
    )

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_berry_patch(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
