"""
Hearthlight procedural storybook woven straw skep beehive (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/props/bee_hive.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy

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

ASSET_ID = "bee_hive"
ASSET_CLASS = "prop"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight bee_hive prop GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_meadow_pad(
    name: str,
    rx: float,
    ry: float,
    h: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    segs: int = 16,
) -> bpy.types.Object:
    """Low-poly smooth domed meadow plinth pad resting flush on z=0."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, h))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    ring_mid = []
    ring_bot = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring_mid.append(bm.verts.new((ca * rx * 0.86, sa * ry * 0.86, h * 0.70)))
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


def _create_coil_ring(
    name: str,
    major_r: float,
    minor_r: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    major_segs: int = 14,
    minor_segs: int = 5,
    z_squash: float = 0.84,
    wobble: float = 0.0,
    phase: float = 0.0,
) -> bpy.types.Object:
    """Create a plump low-poly woven straw coil torus with subtle hand-coiled wobble."""
    bm = bmesh.new()
    rings = []
    for i in range(major_segs):
        u = (i / major_segs) * math.tau
        cu, su = math.cos(u), math.sin(u)
        r_mod = major_r + wobble * math.sin(u * 3.0 + phase)
        z_mod = wobble * 0.45 * math.cos(u * 2.0 + phase * 1.3)
        ring = []
        for j in range(minor_segs):
            v = (j / minor_segs) * math.tau
            cv, sv = math.cos(v), math.sin(v)
            r = r_mod + minor_r * cv
            x = r * cu
            y = r * su
            z = minor_r * sv * z_squash + z_mod
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(major_segs):
        ni = (i + 1) % major_segs
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_lathe_vessel(
    name: str,
    profile: list[tuple[float, float]],
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    segs: int = 10,
) -> bpy.types.Object:
    """Create a smooth low-poly lathe vessel (e.g. honey pot) from (radius, z) profile points."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        rings.append(ring)

    for k in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][ni], rings[k + 1][ni], rings[k + 1][i]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_tuft(
    name: str,
    scale: tuple[float, float, float],
    loc: tuple[float, float, float],
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    jitter: float = 0.14,
    rng: random.Random | None = None,
) -> bpy.types.Object:
    """Compact 8-tri octahedron tuft/bloom for garden accents."""
    r = rng if rng is not None else random.Random(2026)
    bm = bmesh.new()
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    verts = [
        bm.verts.new((sx, 0.0, 0.0)),
        bm.verts.new((-sx, 0.0, 0.0)),
        bm.verts.new((0.0, sy, 0.0)),
        bm.verts.new((0.0, -sy, 0.0)),
        bm.verts.new((0.0, 0.0, sz)),
        bm.verts.new((0.0, 0.0, -sz * 0.62)),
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


def _create_arch_door(
    name: str,
    width: float,
    height: float,
    depth: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    arch_segs: int = 6,
) -> bpy.types.Object:
    """Flat-backed dark arched bee entrance recess facing Blender -Y."""
    bm = bmesh.new()
    hw = width * 0.5
    spring_z = height * 0.42
    arch_r = hw
    arch_h = height - spring_z

    outline: list[tuple[float, float]] = [(-hw, 0.0), (hw, 0.0), (hw, spring_z)]
    for i in range(1, arch_segs):
        a = (i / arch_segs) * math.pi
        outline.append((math.cos(a) * arch_r, spring_z + math.sin(a) * arch_h))
    outline.append((-hw, spring_z))

    front_verts = [bm.verts.new((x, -depth * 0.5, z)) for x, z in outline]
    back_verts = [bm.verts.new((x, depth * 0.5, z)) for x, z in outline]
    bm.faces.new(front_verts)
    bm.faces.new(list(reversed(back_verts)))
    n = len(outline)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((front_verts[i], back_verts[i], back_verts[ni], front_verts[ni]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def build_bee_hive(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(4109 + variant * 37)
    reset_scene()

    # Palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_grass = get_mat("GrassBase")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_thatch_a = get_mat("ThatchA")
    mat_thatch_b = get_mat("ThatchB")
    mat_thatch_c = get_mat("ThatchC")
    mat_dark = get_mat("RecessDark")
    mat_clay = get_mat("ClayPot")

    root = create_root("BeeHiveRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # Flip honey pot side across variants for variety.
    pot_side = 1.0 if (variant % 2 == 0) else -1.0

    # ------------------------------------------------------------------
    # 1. Mossy stone garden pad (footprint <= 0.78 on 1.0x1.0 tile)
    # ------------------------------------------------------------------
    pad_h = 0.046
    add(_create_meadow_pad("MeadowPad", 0.35, 0.33, pad_h, (0.0, 0.0, 0.0), mat_grass, segs=14))

    stone_mats = (mat_stone_a, mat_stone_b)
    num_stones = 10
    for i in range(num_stones):
        ang = (i / num_stones) * math.tau + rng.uniform(-0.14, 0.14)
        rx = 0.305 + rng.uniform(-0.022, 0.022)
        ry = 0.285 + rng.uniform(-0.020, 0.020)
        sx = math.cos(ang) * rx
        sy = math.sin(ang) * ry
        add(
            create_pebble(
                f"PadStone_{i}",
                (
                    rng.uniform(0.046, 0.068),
                    rng.uniform(0.036, 0.052),
                    rng.uniform(0.022, 0.032),
                ),
                (sx, sy, 0.026 + rng.uniform(-0.004, 0.004)),
                (rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), ang + math.pi * 0.5),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.14,
                flatten_bottom=0.55,
                rng=rng,
            )
        )

    # Soft moss tufts tucked between border stones and around stool base.
    moss_spots = [
        (-0.22, -0.18, 0.040),
        (0.18, -0.22, 0.038),
        (-0.26, 0.11, 0.040),
        (0.24, 0.15, 0.040),
        (-0.09, 0.26, 0.039),
        (0.11, 0.25, 0.039),
        (-0.12, -0.02, 0.044),
        (0.10, 0.06, 0.044),
    ]
    for i, (mx, my, mz) in enumerate(moss_spots):
        add(
            _create_tuft(
                f"MossTuft_{i}",
                (rng.uniform(0.036, 0.052), rng.uniform(0.032, 0.046), rng.uniform(0.018, 0.026)),
                (mx + rng.uniform(-0.015, 0.015), my + rng.uniform(-0.015, 0.015), mz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_lt,
                jitter=0.18,
                rng=rng,
            )
        )

    # Colorful nectar wildflowers ringing the pad (kept clear of honey pot & front center).
    flower_spots = [
        (-0.25, -0.12, 0.046),
        (-0.19, -0.21, 0.042),
        (-0.28, 0.02, 0.043),
        (-0.21, 0.18, 0.043),
        (-0.06, 0.24, 0.044),
        (0.12, 0.22, 0.043),
        (0.26, 0.08, 0.043),
        (0.27 * pot_side * -1.0, -0.06, 0.044),
        (0.13 * pot_side * -1.0, -0.24, 0.041),
        (0.05 * pot_side, -0.25, 0.040),
    ]
    for i, (fx, fy, fz) in enumerate(flower_spots):
        ox = fx + rng.uniform(-0.012, 0.012)
        oy = fy + rng.uniform(-0.012, 0.012)
        add(
            _create_tuft(
                f"FlowerLeaf_{i}",
                (0.034, 0.030, 0.020),
                (ox, oy, fz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_leaf,
                jitter=0.18,
                rng=rng,
            )
        )
        stem_h = rng.uniform(0.024, 0.044)
        bloom_mat = mat_flower_a if (i + variant) % 2 == 0 else mat_flower_b
        add(
            _create_tuft(
                f"FlowerBloom_{i}",
                (0.019, 0.019, 0.016),
                (ox + rng.uniform(-0.008, 0.008), oy + rng.uniform(-0.008, 0.008), fz + stem_h),
                (rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(0.0, math.tau)),
                mat=bloom_mat,
                jitter=0.10,
                rng=rng,
            )
        )
        # Occasional twin bud for lush storybook clump feel.
        if i % 3 == 0:
            add(
                _create_tuft(
                    f"FlowerBud_{i}",
                    (0.014, 0.014, 0.012),
                    (ox + 0.024, oy - 0.016, fz + stem_h * 0.72),
                    (0.1, -0.1, rng.uniform(0.0, math.tau)),
                    mat=mat_flower_b if bloom_mat == mat_flower_a else mat_flower_a,
                    jitter=0.10,
                    rng=rng,
                )
            )

    # ------------------------------------------------------------------
    # 2. Sturdy low oak stool / stand
    # ------------------------------------------------------------------
    stand_y = 0.02
    slab_bot_z = 0.205
    slab_h = 0.040
    slab_top_z = slab_bot_z + slab_h
    slab_r = 0.215

    # Round oak tabletop slab + darker under-apron ring.
    add(
        create_cyl(
            "StoolSlab",
            slab_r * 0.96,
            slab_r,
            slab_h,
            verts=12,
            loc=(0.0, stand_y, slab_bot_z + slab_h * 0.5),
            mat=mat_oak_light,
        )
    )
    add(
        create_cyl(
            "StoolApron",
            slab_r * 0.80,
            slab_r * 0.84,
            0.026,
            verts=10,
            loc=(0.0, stand_y, slab_bot_z - 0.010),
            mat=mat_oak,
        )
    )

    # 4 splayed angled timber legs rooted firmly into the garden pad.
    leg_angles = [math.radians(45 + 90 * i) for i in range(4)]
    for i, ang in enumerate(leg_angles):
        ca, sa = math.cos(ang), math.sin(ang)
        leg_mid_r = 0.146
        lx = ca * leg_mid_r
        ly = stand_y + sa * leg_mid_r
        tilt = 0.20
        rot_x = sa * tilt
        rot_y = -ca * tilt
        add(
            create_cyl(
                f"StoolLeg_{i}",
                0.027,
                0.022,
                0.205,
                verts=6,
                loc=(lx, ly, 0.112),
                rot=(rot_x, rot_y, ang),
                mat=mat_oak,
            )
        )

    # Cross stretchers tying opposite legs together.
    for i, ang in enumerate((math.radians(45), math.radians(135))):
        add(
            create_rounded_box(
                f"StoolBrace_{i}",
                (0.285, 0.026, 0.026),
                (0.0, stand_y, 0.095),
                (0.0, 0.0, ang),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
            )
        )

    # ------------------------------------------------------------------
    # 3. Iconic domed coiled straw skep beehive
    # ------------------------------------------------------------------
    skep_base_z = slab_top_z - 0.002

    # Dark inner core (kept snug inside coils so no black seams peek through).
    add(
        create_cyl(
            "SkepCore",
            0.130,
            0.026,
            0.250,
            verts=8,
            loc=(0.0, stand_y, skep_base_z + 0.125),
            mat=mat_dark,
        )
    )

    coil_specs = [
        # (z_offset, major_r, minor_r, mat, major_segs, z_squash)
        (0.020, 0.158, 0.027, mat_thatch_b, 14, 0.96),
        (0.059, 0.166, 0.028, mat_thatch_a, 14, 0.96),
        (0.098, 0.161, 0.027, mat_thatch_c, 14, 0.96),
        (0.136, 0.149, 0.026, mat_thatch_a, 14, 0.96),
        (0.173, 0.130, 0.026, mat_thatch_b, 12, 0.96),
        (0.208, 0.105, 0.025, mat_thatch_c, 12, 0.96),
        (0.241, 0.075, 0.024, mat_thatch_a, 10, 0.98),
        (0.271, 0.043, 0.022, mat_thatch_b, 10, 1.00),
    ]
    for i, (dz, maj_r, min_r, cmat, msegs, zsq) in enumerate(coil_specs):
        add(
            _create_coil_ring(
                f"SkepCoil_{i}",
                maj_r,
                min_r,
                (0.0, stand_y, skep_base_z + dz),
                cmat,
                major_segs=msegs,
                minor_segs=5,
                z_squash=zsq,
                wobble=0.0022 if i < 6 else 0.001,
                phase=i * 1.17 + variant * 0.8,
            )
        )

    # Braided top straw finial knot capping the dome apex.
    crown_z = skep_base_z + 0.296
    add(
        create_cyl(
            "SkepCap",
            0.040,
            0.016,
            0.056,
            verts=8,
            loc=(0.0, stand_y, crown_z + 0.016),
            mat=mat_thatch_c,
        )
    )
    add(
        create_pebble(
            "SkepTopKnot",
            (0.020, 0.020, 0.018),
            (0.0, stand_y, crown_z + 0.044),
            mat=mat_thatch_b,
            subdiv=0,
            jitter=0.08,
            flatten_bottom=None,
            rng=rng,
        )
    )

    # ------------------------------------------------------------------
    # 4. Arched bee entrance, wooden landing ledge & peaked rain hood
    # ------------------------------------------------------------------
    front_y = stand_y - 0.178
    entrance_z = skep_base_z + 0.006

    # Dark arched entrance opening pushed proud of the lower coils.
    add(
        _create_arch_door(
            "BeeEntrance",
            width=0.070,
            height=0.082,
            depth=0.072,
            loc=(0.0, front_y + 0.016, entrance_z),
            mat=mat_dark,
            arch_segs=6,
        )
    )

    # Chunky oak surround jambs + arched lintel blocks.
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"EntranceJamb_{sx}",
                (0.020, 0.044, 0.048),
                (sx * 0.041, front_y - 0.002, entrance_z + 0.024),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                smooth=False,
            )
        )
    for i in range(5):
        ang = (i / 4) * math.pi
        ax = math.cos(ang) * 0.040
        az = entrance_z + 0.046 + math.sin(ang) * 0.036
        add(
            create_rounded_box(
                f"EntranceArch_{i}",
                (0.025, 0.046, 0.018),
                (ax, front_y - 0.003, az),
                (0.0, -ang + math.pi * 0.5, 0.0),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                smooth=False,
            )
        )

    # Wooden landing ledge extending forward from under the entrance.
    add(
        create_rounded_box(
            "LandingLedge",
            (0.146, 0.106, 0.018),
            (0.0, front_y - 0.030, skep_base_z + 0.002),
            (0.05, 0.0, 0.0),
            bevel=0.004,
            segs=1,
            mat=mat_oak_light,
        )
    )

    # Tiny peaked wooden rain hood over the bee entrance.
    hood_z = entrance_z + 0.104
    hood_y = front_y - 0.024
    # Two small oak brackets anchoring the hood into the skep.
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"HoodBracket_{sx}",
                (0.016, 0.068, 0.016),
                (sx * 0.050, hood_y + 0.028, hood_z - 0.016),
                (0.32, 0.0, 0.0),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                smooth=False,
            )
        )
    # Left & right pitched wooden roof boards of the rain hood meeting cleanly at ridge.
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"HoodSlope_{sx}",
                (0.092, 0.108, 0.017),
                (sx * 0.035, hood_y, hood_z + 0.008),
                (0.0, sx * 0.52, 0.0),
                bevel=0.002,
                segs=1,
                mat=mat_oak_light if sx == -1 else mat_oak,
            )
        )
    # Miniature gable ridge cap along the peak.
    add(
        create_rounded_box(
            "HoodRidge",
            (0.022, 0.114, 0.020),
            (0.0, hood_y, hood_z + 0.030),
            (0.0, 0.0, 0.0),
            bevel=0.0,
            segs=0,
            mat=mat_oak,
            smooth=False,
        )
    )

    # ------------------------------------------------------------------
    # 5. Small terracotta honey pot tucked beside the stool
    # ------------------------------------------------------------------
    pot_x = 0.218 * pot_side
    pot_y = -0.105
    pot_z = 0.036
    pot_profile = [
        (0.038, 0.000),
        (0.056, 0.032),
        (0.059, 0.066),
        (0.044, 0.098),
        (0.036, 0.114),
        (0.044, 0.126),
        (0.034, 0.128),
    ]
    add(_create_lathe_vessel("HoneyPot", pot_profile, (pot_x, pot_y, pot_z), mat_clay, segs=8))
    # Wooden honey pot lid + tiny knob.
    add(
        create_cyl(
            "HoneyPotLid",
            0.039,
            0.035,
            0.018,
            verts=8,
            loc=(pot_x, pot_y, pot_z + 0.132),
            rot=(0.05, -0.06 * pot_side, 0.0),
            mat=mat_oak_light,
        )
    )
    add(
        create_pebble(
            "HoneyPotKnob",
            (0.012, 0.012, 0.010),
            (pot_x, pot_y, pot_z + 0.146),
            mat=mat_oak,
            subdiv=0,
            jitter=0.0,
            flatten_bottom=None,
            rng=rng,
        )
    )

    # ------------------------------------------------------------------
    # 6. Socket for orbiting bees in Three.js
    # ------------------------------------------------------------------
    add_socket("hive_top", (0.0, stand_y, crown_z + 0.058), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_bee_hive(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
