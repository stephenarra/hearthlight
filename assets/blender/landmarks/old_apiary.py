"""
Hearthlight procedural storybook Old Apiary landmark (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/landmarks/old_apiary.py -- [--variant 0] [--skip-preview]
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

ASSET_ID = "old_apiary"
ASSET_CLASS = "landmark"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight old_apiary landmark GLB.")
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
    segs: int = 20,
) -> bpy.types.Object:
    """Smooth low-poly domed circular meadow terrace resting flush on z=0."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, h))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    ring_inner = []
    ring_mid = []
    ring_bot = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring_inner.append(bm.verts.new((ca * rx * 0.56, sa * ry * 0.56, h * 0.94)))
        ring_mid.append(bm.verts.new((ca * rx * 0.88, sa * ry * 0.88, h * 0.72)))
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
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_coil_ring(
    name: str,
    major_r: float,
    minor_r: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    major_segs: int = 12,
    minor_segs: int = 5,
    z_squash: float = 0.94,
    wobble: float = 0.0,
    phase: float = 0.0,
) -> bpy.types.Object:
    """Create a plump low-poly woven straw coil torus matching bee_hive.py."""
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


def _create_arch_door(
    name: str,
    width: float,
    height: float,
    depth: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    arch_segs: int = 5,
) -> bpy.types.Object:
    """Flat-backed dark arched bee entrance recess facing local -Y."""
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


def _create_lathe_vessel(
    name: str,
    profile: list[tuple[float, float]],
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    segs: int = 10,
) -> bpy.types.Object:
    """Create a smooth low-poly lathe vessel (honey jar) from (radius, z) profile points."""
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
    """Compact 8-tri octahedron tuft/bloom for moss & wildflower accents."""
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


def _create_beam_between(
    name: str,
    p0: tuple[float, float, float],
    p1: tuple[float, float, float],
    width: float,
    depth: float,
    mat: bpy.types.Material,
    bevel: float = 0.0,
) -> bpy.types.Object:
    """Create a timber beam spanning cleanly between two 3D points."""
    from mathutils import Vector

    v0 = Vector(p0)
    v1 = Vector(p1)
    delta = v1 - v0
    length = delta.length
    mid = (v0 + v1) * 0.5
    rot = delta.normalized().to_track_quat("X", "Z").to_euler()
    return create_rounded_box(
        name,
        (length, width, depth),
        (mid.x, mid.y, mid.z),
        (rot.x, rot.y, rot.z),
        bevel=bevel,
        segs=1 if bevel > 0.0 else 0,
        mat=mat,
        smooth=bevel > 0.0,
    )


def _roof_profile(t: float, eave_y: float, eave_z: float, ridge_z: float) -> tuple[float, float]:
    """
    Flared storybook roof profile from ridge (t=0) to eave tip (t=1).
    Quadratic bell-cast flare: steeper near ridge, gently flattening at eaves.
    """
    y = t * eave_y
    z = ridge_z - (ridge_z - eave_z) * (t**0.78)
    return y, z


def _build_skep(
    prefix: str,
    base_loc: tuple[float, float, float],
    yaw: float,
    scale: float,
    variant: int,
    rng: random.Random,
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> float:
    """Build a coiled straw skep beehive parented to a local Empty; returns world crown Z."""
    holder = bpy.data.objects.new(f"{prefix}_Root", None)
    holder.location = base_loc
    holder.rotation_euler = (0.0, 0.0, yaw)
    holder.scale = (scale, scale, scale)
    holder.parent = parent
    link_obj(holder)

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = holder
        return obj

    # Dark inner core snug inside straw coils.
    add(
        create_cyl(
            f"{prefix}_Core",
            0.088,
            0.018,
            0.165,
            verts=8,
            loc=(0.0, 0.0, 0.084),
            mat=mats["dark"],
        )
    )

    coil_specs = [
        (0.014, 0.104, 0.018, mats["thatch_b"], 12),
        (0.041, 0.109, 0.019, mats["thatch_a"], 12),
        (0.068, 0.105, 0.018, mats["thatch_c"], 12),
        (0.094, 0.096, 0.018, mats["thatch_a"], 12),
        (0.119, 0.082, 0.017, mats["thatch_b"], 10),
        (0.143, 0.064, 0.017, mats["thatch_c"], 10),
        (0.165, 0.043, 0.016, mats["thatch_a"], 10),
        (0.184, 0.024, 0.014, mats["thatch_b"], 8),
    ]
    for i, (dz, maj_r, min_r, cmat, msegs) in enumerate(coil_specs):
        add(
            _create_coil_ring(
                f"{prefix}_Coil_{i}",
                maj_r,
                min_r,
                (0.0, 0.0, dz),
                cmat,
                major_segs=msegs,
                minor_segs=5,
                z_squash=0.96,
                wobble=0.0015 if i < 5 else 0.0008,
                phase=i * 1.13 + variant * 0.7,
            )
        )

    # Braided straw crown cap & top knot.
    crown_local_z = 0.200
    add(
        create_cyl(
            f"{prefix}_Cap",
            0.027,
            0.011,
            0.036,
            verts=8,
            loc=(0.0, 0.0, crown_local_z + 0.010),
            mat=mats["thatch_c"],
        )
    )
    add(
        create_pebble(
            f"{prefix}_TopKnot",
            (0.013, 0.013, 0.012),
            (0.0, 0.0, crown_local_z + 0.028),
            mat=mats["thatch_b"],
            subdiv=0,
            jitter=0.08,
            flatten_bottom=None,
            rng=rng,
        )
    )

    # Arched dark bee entrance facing local -Y.
    front_y = -0.114
    add(
        _create_arch_door(
            f"{prefix}_Entrance",
            width=0.046,
            height=0.054,
            depth=0.046,
            loc=(0.0, front_y + 0.012, 0.003),
            mat=mats["dark"],
            arch_segs=5,
        )
    )
    # Chunky tiny oak entrance jambs + lintel framing.
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"{prefix}_Jamb_{sx}",
                (0.012, 0.026, 0.032),
                (sx * 0.027, front_y, 0.018),
                bevel=0.0,
                segs=0,
                mat=mats["oak"],
                smooth=False,
            )
        )
    add(
        create_rounded_box(
            f"{prefix}_Lintel",
            (0.068, 0.028, 0.013),
            (0.0, front_y - 0.001, 0.042),
            bevel=0.0,
            segs=0,
            mat=mats["oak"],
            smooth=False,
        )
    )

    # Wooden landing ledge projecting in front of the entrance.
    add(
        create_rounded_box(
            f"{prefix}_Ledge",
            (0.098, 0.068, 0.013),
            (0.0, front_y - 0.020, 0.002),
            (0.05, 0.0, 0.0),
            bevel=0.002,
            segs=1,
            mat=mats["oak_light"],
        )
    )

    return base_loc[2] + (crown_local_z + 0.040) * scale


def build_old_apiary(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(7321 + variant * 53)
    reset_scene()

    # Palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_grass = get_mat("GrassBase")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_shingle_a = get_mat("ShingleA")
    mat_shingle_b = get_mat("ShingleB")
    mat_shingle_c = get_mat("ShingleC")
    mat_thatch_a = get_mat("ThatchA")
    mat_thatch_b = get_mat("ThatchB")
    mat_thatch_c = get_mat("ThatchC")
    mat_dark = get_mat("RecessDark")
    mat_clay = get_mat("ClayPot")
    mat_iron = get_mat("Iron")
    mat_lantern = get_mat("LanternGlow")

    skep_mats = {
        "thatch_a": mat_thatch_a,
        "thatch_b": mat_thatch_b,
        "thatch_c": mat_thatch_c,
        "dark": mat_dark,
        "oak": mat_oak,
        "oak_light": mat_oak_light,
    }
    stone_mats = (mat_stone_a, mat_stone_b, mat_stone_c)
    shingle_mats = (mat_shingle_a, mat_shingle_b, mat_shingle_c)

    root = create_root("OldApiaryRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # Mirror storytelling prop side across variants (default -X so both jars read cleanly in 3/4 view).
    jar_side = -1.0 if (variant % 2 == 0) else 1.0

    # ------------------------------------------------------------------
    # 1. Circular mossy stone-ringed meadow sanctuary terrace (z = 0.0)
    # ------------------------------------------------------------------
    pad_rx, pad_ry = 0.435, 0.425
    pad_h = 0.062
    add(_create_meadow_pad("TerracePad", pad_rx, pad_ry, pad_h, (0.0, 0.0, 0.0), mat_grass, segs=20))

    # Ring of mossy fieldstones around the perimeter, leaving a welcoming gap at -Y front.
    num_stones = 16
    for i in range(num_stones):
        ang = (i / num_stones) * math.tau + rng.uniform(-0.07, 0.07)
        # Skip the front entrance opening centered at -pi/2 (-Y).
        dy = math.sin(ang)
        dx = math.cos(ang)
        if dy < -0.84 and abs(dx) < 0.48:
            continue
        rx = 0.402 + rng.uniform(-0.014, 0.014)
        ry = 0.392 + rng.uniform(-0.014, 0.014)
        add(
            create_pebble(
                f"RimStone_{i}",
                (
                    rng.uniform(0.056, 0.074),
                    rng.uniform(0.044, 0.058),
                    rng.uniform(0.028, 0.038),
                ),
                (dx * rx, dy * ry, 0.030 + rng.uniform(-0.004, 0.005)),
                (rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), ang + math.pi * 0.5),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.14,
                flatten_bottom=0.58,
                rng=rng,
            )
        )

    # Stepping stones leading into the front -Y sanctuary entrance.
    stepping_specs = [
        (0.0, -0.395, 0.031, 0.068, 0.046, 0.020, 0.08),
        (-0.042, -0.285, 0.054, 0.054, 0.042, 0.018, -0.22),
        (0.048, -0.215, 0.058, 0.050, 0.038, 0.016, 0.16),
    ]
    for i, (sx, sy, sz, rx, ry, rz, yaw) in enumerate(stepping_specs):
        add(
            create_pebble(
                f"StepStone_{i}",
                (rx, ry, rz),
                (sx, sy, sz),
                (0.0, 0.0, yaw),
                mat=stone_mats[i % 2],
                subdiv=1 if i == 0 else 0,
                jitter=0.10,
                flatten_bottom=0.65,
                rng=rng,
            )
        )

    # Moss tufts tucked around the stone ring and post footings.
    moss_spots = [
        (-0.34, -0.22, 0.049),
        (0.34, -0.21, 0.049),
        (-0.39, 0.05, 0.048),
        (0.38, 0.09, 0.048),
        (-0.31, 0.28, 0.048),
        (0.31, 0.29, 0.048),
        (-0.09, 0.37, 0.047),
        (0.11, 0.36, 0.047),
        (-0.18, -0.34, 0.044),
        (0.18, -0.34, 0.044),
    ]
    for i, (mx, my, mz) in enumerate(moss_spots):
        add(
            _create_tuft(
                f"TerraceMoss_{i}",
                (rng.uniform(0.038, 0.056), rng.uniform(0.032, 0.048), rng.uniform(0.020, 0.028)),
                (mx + rng.uniform(-0.012, 0.012), my + rng.uniform(-0.012, 0.012), mz),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_lt,
                jitter=0.18,
                rng=rng,
            )
        )

    # Vibrant nectar wildflowers ringing the sanctuary terrace.
    flower_spots = [
        (-0.34, -0.14, 0.056),
        (-0.24, -0.30, 0.052),
        (0.24, -0.30, 0.052),
        (0.35, -0.11, 0.056),
        (-0.37, 0.13, 0.052),
        (0.37, 0.16, 0.052),
        (-0.25, 0.31, 0.052),
        (0.25, 0.31, 0.052),
        (-0.06, 0.35, 0.051),
        (0.09, 0.34, 0.051),
        (-0.31, 0.01, 0.058),
        (0.32, 0.02, 0.058),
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
        stem_h = rng.uniform(0.026, 0.048)
        bloom_mat = mat_flower_a if (i + variant) % 2 == 0 else mat_flower_b
        add(
            _create_tuft(
                f"FlowerBloom_{i}",
                (0.020, 0.020, 0.017),
                (ox + rng.uniform(-0.008, 0.008), oy + rng.uniform(-0.008, 0.008), fz + stem_h),
                (rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(0.0, math.tau)),
                mat=bloom_mat,
                jitter=0.10,
                rng=rng,
            )
        )
        if i % 3 == 0:
            add(
                _create_tuft(
                    f"FlowerBud_{i}",
                    (0.014, 0.014, 0.013),
                    (ox + 0.022, oy - 0.016, fz + stem_h * 0.72),
                    (0.1, -0.1, rng.uniform(0.0, math.tau)),
                    mat=mat_flower_b if bloom_mat == mat_flower_a else mat_flower_a,
                    jitter=0.10,
                    rng=rng,
                )
            )

    # ------------------------------------------------------------------
    # 2. Rustic 4-post open timber pavilion / pergola
    # ------------------------------------------------------------------
    post_x = 0.255
    post_y = 0.195
    plinth_top_z = 0.112
    eave_beam_z = 0.625
    post_h = eave_beam_z - plinth_top_z + 0.020

    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * post_x, sy * post_y
            # Chamfered stone plinth footing.
            add(
                create_rounded_box(
                    f"PostPlinth_{sx}_{sy}",
                    (0.088, 0.088, 0.072),
                    (px, py, 0.076),
                    (0.0, 0.0, 0.0),
                    bevel=0.008,
                    segs=1,
                    mat=mat_stone_c if (sx + sy) % 2 == 0 else mat_stone_a,
                )
            )
            # Sturdy oak corner post.
            add(
                create_rounded_box(
                    f"Post_{sx}_{sy}",
                    (0.050, 0.050, post_h),
                    (px, py, plinth_top_z + post_h * 0.5 - 0.010),
                    bevel=0.005,
                    segs=1,
                    mat=mat_oak,
                )
            )

    # Horizontal top eave beams (front & back along X).
    for sy in (-1, 1):
        add(
            create_rounded_box(
                f"EaveBeam_{sy}",
                (post_x * 2.0 + 0.18, 0.052, 0.052),
                (0.0, sy * post_y, eave_beam_z),
                bevel=0.005,
                segs=1,
                mat=mat_oak,
            )
        )

    # Horizontal side tie beams (left & right along Y).
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"TieBeam_{sx}",
                (0.048, post_y * 2.0 + 0.12, 0.048),
                (sx * post_x, 0.0, eave_beam_z + 0.004),
                bevel=0.005,
                segs=1,
                mat=mat_oak,
            )
        )

    # Diagonal corner knee braces (8 braces: 4 front/back + 4 left/right).
    brace_drop = 0.135
    brace_reach = 0.125
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * post_x, sy * post_y
            # Brace along X beam.
            add(
                _create_beam_between(
                    f"BraceX_{sx}_{sy}",
                    (px, py, eave_beam_z - brace_drop),
                    (px - sx * brace_reach, py, eave_beam_z - 0.006),
                    0.028,
                    0.030,
                    mat_oak_light,
                )
            )
            # Brace along Y beam.
            add(
                _create_beam_between(
                    f"BraceY_{sx}_{sy}",
                    (px, py, eave_beam_z - brace_drop),
                    (px, py - sy * brace_reach * 0.90, eave_beam_z - 0.004),
                    0.026,
                    0.028,
                    mat_oak_light,
                )
            )

    # Subtle rustic back rail & side mid-rails framing the cozy sanctuary interior.
    add(
        create_rounded_box(
            "BackRail",
            (post_x * 2.0 - 0.02, 0.026, 0.036),
            (0.0, post_y, 0.285),
            bevel=0.003,
            segs=1,
            mat=mat_oak_light,
        )
    )
    add(
        create_rounded_box(
            "BackRailUpper",
            (post_x * 2.0 - 0.02, 0.024, 0.028),
            (0.0, post_y, 0.405),
            bevel=0.003,
            segs=1,
            mat=mat_oak,
        )
    )
    # 3 vertical rustic balusters along the back wall.
    for bx in (-0.115, 0.0, 0.115):
        add(
            create_rounded_box(
                f"BackBaluster_{bx:+.2f}",
                (0.020, 0.020, 0.130),
                (bx, post_y, 0.345),
                bevel=0.0,
                segs=0,
                mat=mat_oak,
                smooth=False,
            )
        )

    # ------------------------------------------------------------------
    # 3. Gently flared shingled gabled wooden roof + moss tufts
    # ------------------------------------------------------------------
    roof_half_w = 0.405  # X span = 0.81 (leaves headroom inside 1.0 tile)
    eave_y = 0.315       # Y span = 0.63 (opens front view to all 3 skeps!)
    eave_z = 0.615
    ridge_z = 0.905

    # Open gable king-post trusses on left & right (-X and +X).
    for sx in (-1, 1):
        gx = sx * post_x
        add(
            create_rounded_box(
                f"KingPost_{sx}",
                (0.038, 0.042, ridge_z - eave_beam_z - 0.02),
                (gx, 0.0, (ridge_z + eave_beam_z) * 0.5 - 0.01),
                bevel=0.003,
                segs=1,
                mat=mat_oak,
            )
        )
        for sy in (-1, 1):
            add(
                _create_beam_between(
                    f"GableStrut_{sx}_{sy}",
                    (gx, 0.0, eave_beam_z + 0.020),
                    (gx, sy * 0.165, eave_beam_z + 0.175),
                    0.028,
                    0.028,
                    mat_oak_light,
                )
            )

    # Exposed timber rafters underneath both roof slopes.
    rafter_xs = (-0.34, -0.17, 0.0, 0.17, 0.34)
    for rx in rafter_xs:
        for sy in (-1, 1):
            y0, z0 = _roof_profile(0.0, eave_y, eave_z, ridge_z)
            y1, z1 = _roof_profile(1.0, eave_y, eave_z, ridge_z)
            add(
                _create_beam_between(
                    f"Rafter_{rx:+.2f}_{sy}",
                    (rx, sy * y0, z0 - 0.018),
                    (rx, sy * y1, z1 - 0.016),
                    0.026,
                    0.030,
                    mat_oak,
                )
            )

    # Dark solid plank under-deck matching the flared profile (prevents any gaps!).
    deck_segs = 5
    bm_deck = bmesh.new()
    for sy in (-1, 1):
        prev_l = prev_r = None
        for k in range(deck_segs + 1):
            t = k / deck_segs
            y, z = _roof_profile(t, eave_y - 0.006, eave_z + 0.002, ridge_z - 0.004)
            vl = bm_deck.verts.new((-roof_half_w + 0.012, sy * y, z))
            vr = bm_deck.verts.new((roof_half_w - 0.012, sy * y, z))
            if prev_l is not None:
                if sy == 1:
                    bm_deck.faces.new((prev_l, prev_r, vr, vl))
                else:
                    bm_deck.faces.new((prev_r, prev_l, vl, vr))
            prev_l, prev_r = vl, vr
    bmesh.ops.recalc_face_normals(bm_deck, faces=bm_deck.faces)
    mesh_deck = bpy.data.meshes.new("RoofUnderDeck")
    bm_deck.to_mesh(mesh_deck)
    bm_deck.free()
    obj_deck = bpy.data.objects.new("RoofUnderDeck", mesh_deck)
    obj_deck.data.materials.append(mat_oak)
    add(link_obj(obj_deck))

    # Gable fascia bargeboards on left & right ends following the flared slope.
    for sx in (-1, 1):
        fx = sx * (roof_half_w - 0.006)
        for sy in (-1, 1):
            for k in range(3):
                t0 = k / 3.0
                t1 = (k + 1) / 3.0
                y0, z0 = _roof_profile(t0, eave_y + 0.012, eave_z - 0.004, ridge_z + 0.006)
                y1, z1 = _roof_profile(t1, eave_y + 0.012, eave_z - 0.004, ridge_z + 0.006)
                add(
                    _create_beam_between(
                        f"Fascia_{sx}_{sy}_{k}",
                        (fx, sy * y0, z0 - 0.006),
                        (fx, sy * y1, z1 - 0.006),
                        0.022,
                        0.044,
                        mat_oak,
                    )
                )

    # Staggered overlapping flared wooden shingle courses on both slopes (stepped along normal to eliminate z-fighting).
    courses = 5
    for sy in (-1, 1):
        for c in range(courses):
            t_mid = (c + 0.52) / courses
            t0 = max(0.0, t_mid - 0.112)
            t1 = min(1.02, t_mid + 0.112)
            y0, z0 = _roof_profile(t0, eave_y + 0.008, eave_z + 0.004, ridge_z + 0.006)
            y1, z1 = _roof_profile(t1, eave_y + 0.008, eave_z + 0.004, ridge_z + 0.006)
            dy = sy * (y1 - y0)
            dz = z1 - z0
            course_len = math.hypot(dy, dz) + 0.018
            # Outward roof normal in (Y, Z) plane
            inv_l = 1.0 / max(1e-6, math.hypot(dy, dz))
            ny = -dz * inv_l if sy == 1 else dz * inv_l
            nz = dy * inv_l if sy == 1 else -dy * inv_l
            # Slightly tilt each shingle row so upper courses cleanly lap over lower courses!
            step_n = 0.012 + (courses - 1 - c) * 0.0055
            cy = sy * (y0 + y1) * 0.5 + ny * step_n
            cz = (z0 + z1) * 0.5 + nz * step_n
            rot_x = math.atan2(dz, dy) if sy == 1 else math.atan2(-dz, -dy)
            # Slight lap tilt lifting lower eave edge of each shingle over the row beneath it
            lap_tilt = 0.055 if sy == 1 else -0.055

            n_shingles = 9 if c % 2 == 0 else 8
            total_w = roof_half_w * 2.0 - 0.012
            step_w = total_w / n_shingles
            for i in range(n_shingles):
                sx_pos = -total_w * 0.5 + (i + 0.5) * step_w
                w = step_w - 0.007 + rng.uniform(-0.002, 0.002)
                s_mat = rng.choice(shingle_mats)
                add(
                    create_rounded_box(
                        f"Shingle_{sy}_{c}_{i}",
                        (w, course_len, 0.018),
                        (sx_pos, cy, cz),
                        (rot_x + lap_tilt, 0.0, 0.0),
                        bevel=0.0,
                        segs=0,
                        mat=s_mat,
                        smooth=False,
                    )
                )

    # Sturdy oak ridge cap beam + decorative gable end finials.
    add(
        create_rounded_box(
            "RidgeCap",
            (roof_half_w * 2.0 + 0.055, 0.072, 0.048),
            (0.0, 0.0, ridge_z + 0.024),
            bevel=0.008,
            segs=1,
            mat=mat_oak,
        )
    )
    for sx in (-1, 1):
        add(
            create_cyl(
                f"RidgeFinial_{sx}",
                0.026,
                0.008,
                0.088,
                verts=8,
                loc=(sx * (roof_half_w + 0.012), 0.0, ridge_z + 0.058),
                mat=mat_oak_light,
            )
        )

    # Storybook moss tufts nestled snugly on the shingled roof slopes!
    roof_moss_specs = [
        (-0.22, -1, 0.36, 0.056, 0.044, 0.022),
        (0.18, -1, 0.68, 0.048, 0.038, 0.020),
        (0.25, -1, 0.24, 0.044, 0.036, 0.019),
        (-0.06, -1, 0.84, 0.052, 0.040, 0.020),
        (-0.26, 1, 0.52, 0.054, 0.042, 0.021),
        (0.09, 1, 0.72, 0.050, 0.040, 0.020),
        (0.24, 1, 0.30, 0.042, 0.034, 0.018),
    ]
    for i, (mx, sy, t_pos, sx, sy_s, sz) in enumerate(roof_moss_specs):
        ry_m, rz_m = _roof_profile(t_pos, eave_y + 0.008, eave_z + 0.004, ridge_z + 0.006)
        my = sy * ry_m
        mz = rz_m + 0.032 + (1.0 - t_pos) * 0.012
        slope_tilt = -0.68 * sy
        add(
            _create_tuft(
                f"RoofMoss_{i}",
                (sx, sy_s, sz),
                (mx + rng.uniform(-0.012, 0.012), my, mz),
                (slope_tilt, rng.uniform(-0.08, 0.08), rng.uniform(0.0, math.tau)),
                mat=mat_moss if i % 2 == 0 else mat_moss_lt,
                jitter=0.18,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 4. Raised oak shelf bench + staggered trio of golden straw skeps
    # ------------------------------------------------------------------
    bench_y = 0.028
    bench_w = 0.48
    bench_d = 0.215
    bench_top_z = 0.218
    bench_thick = 0.034

    # Bench top oak plank + darker under-apron.
    add(
        create_rounded_box(
            "BenchTop",
            (bench_w, bench_d, bench_thick),
            (0.0, bench_y, bench_top_z - bench_thick * 0.5),
            bevel=0.005,
            segs=1,
            mat=mat_oak_light,
        )
    )
    add(
        create_rounded_box(
            "BenchApron",
            (bench_w - 0.045, bench_d - 0.040, 0.028),
            (0.0, bench_y, bench_top_z - bench_thick - 0.012),
            bevel=0.0,
            segs=0,
            mat=mat_oak,
            smooth=False,
        )
    )
    # 4 chunky splayed-feel oak bench legs + cross stretchers.
    for sx in (-1, 1):
        for sy in (-1, 1):
            add(
                create_rounded_box(
                    f"BenchLeg_{sx}_{sy}",
                    (0.034, 0.034, 0.165),
                    (sx * 0.185, bench_y + sy * 0.068, 0.118),
                    bevel=0.003,
                    segs=1,
                    mat=mat_oak,
                )
            )
    add(
        create_rounded_box(
            "BenchStretcher",
            (0.365, 0.024, 0.024),
            (0.0, bench_y, 0.112),
            bevel=0.0,
            segs=0,
            mat=mat_oak,
            smooth=False,
        )
    )

    # Raised center pedestal step so the trio forms a charming staggered arc.
    center_ped_h = 0.038
    add(
        create_rounded_box(
            "CenterHivePedestal",
            (0.185, 0.175, center_ped_h),
            (0.0, bench_y + 0.012, bench_top_z + center_ped_h * 0.5 - 0.002),
            bevel=0.004,
            segs=1,
            mat=mat_oak,
        )
    )

    # Build the 3 coiled straw skep beehives!
    center_crown_z = _build_skep(
        "SkepCenter",
        (0.0, bench_y + 0.012, bench_top_z + center_ped_h - 0.004),
        yaw=0.0,
        scale=1.00,
        variant=variant,
        rng=rng,
        parent=root,
        mats=skep_mats,
    )
    _build_skep(
        "SkepLeft",
        (-0.168, bench_y - 0.012, bench_top_z - 0.002),
        yaw=math.radians(-14.0),
        scale=0.84,
        variant=variant + 1,
        rng=rng,
        parent=root,
        mats=skep_mats,
    )
    _build_skep(
        "SkepRight",
        (0.168, bench_y - 0.012, bench_top_z - 0.002),
        yaw=math.radians(14.0),
        scale=0.84,
        variant=variant + 2,
        rng=rng,
        parent=root,
        mats=skep_mats,
    )

    # ------------------------------------------------------------------
    # 5. Warm hanging amber lantern suspended from the front eaves beam
    # ------------------------------------------------------------------
    lan_x = 0.0
    lan_y = -0.345
    lan_beam_z = eave_beam_z - 0.018
    lan_core_z = 0.518

    # Forged iron bracket arm extending slightly forward from the front eave beam.
    add(
        _create_beam_between(
            "LanternBracketArm",
            (lan_x, -post_y - 0.010, lan_beam_z),
            (lan_x, lan_y, lan_beam_z - 0.008),
            0.014,
            0.016,
            mat_iron,
        )
    )
    # Short iron suspension rod/chain.
    add(
        create_cyl(
            "LanternChain",
            0.0055,
            0.0055,
            lan_beam_z - 0.008 - (lan_core_z + 0.056),
            verts=6,
            loc=(lan_x, lan_y, (lan_beam_z - 0.008 + lan_core_z + 0.056) * 0.5),
            mat=mat_iron,
        )
    )
    # Octagonal iron cap + finial.
    add(
        create_cyl(
            "LanternCap",
            0.044,
            0.014,
            0.028,
            verts=8,
            loc=(lan_x, lan_y, lan_core_z + 0.044),
            mat=mat_iron,
        )
    )
    # Glowing amber glass lantern core!
    add(
        create_cyl(
            "LanternCore",
            0.028,
            0.032,
            0.062,
            verts=8,
            loc=(lan_x, lan_y, lan_core_z),
            mat=mat_lantern,
        )
    )
    # Iron bottom base plate.
    add(
        create_cyl(
            "LanternBase",
            0.030,
            0.036,
            0.016,
            verts=8,
            loc=(lan_x, lan_y, lan_core_z - 0.036),
            mat=mat_iron,
        )
    )
    # 4 slender iron corner cage bars framing the warm glow.
    for i in range(4):
        ang = math.radians(45 + i * 90)
        bx = lan_x + math.cos(ang) * 0.032
        by = lan_y + math.sin(ang) * 0.032
        add(
            create_cyl(
                f"LanternBar_{i}",
                0.0038,
                0.0038,
                0.068,
                verts=5,
                loc=(bx, by, lan_core_z),
                mat=mat_iron,
            )
        )

    # ------------------------------------------------------------------
    # 6. Storytelling micro-details: 2 clay honey jars with oak lids
    # ------------------------------------------------------------------
    jar_specs = [
        # (name, x, y, z, scale)
        ("HoneyJarLarge", 0.168 * jar_side, -0.145, 0.054, 1.00),
        ("HoneyJarSmall", 0.098 * jar_side, -0.185, 0.055, 0.78),
    ]
    jar_profile = [
        (0.030, 0.000),
        (0.044, 0.026),
        (0.046, 0.054),
        (0.034, 0.078),
        (0.028, 0.092),
        (0.035, 0.102),
        (0.027, 0.104),
    ]
    for jname, jx, jy, jz, jscale in jar_specs:
        scaled_prof = [(r * jscale, z * jscale) for r, z in jar_profile]
        add(_create_lathe_vessel(jname, scaled_prof, (jx, jy, jz), mat_clay, segs=8))
        add(
            create_cyl(
                f"{jname}_Lid",
                0.031 * jscale,
                0.028 * jscale,
                0.015 * jscale,
                verts=8,
                loc=(jx, jy, jz + 0.106 * jscale),
                rot=(0.04, -0.05 * jar_side, 0.0),
                mat=mat_oak_light,
            )
        )
        add(
            create_pebble(
                f"{jname}_Knob",
                (0.009 * jscale, 0.009 * jscale, 0.008 * jscale),
                (jx, jy, jz + 0.118 * jscale),
                mat=mat_oak,
                subdiv=0,
                jitter=0.0,
                flatten_bottom=None,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 7. Socket Empties (exported to manifest.json, stripped from GLB)
    # ------------------------------------------------------------------
    add_socket("hive_top", (0.0, bench_y + 0.012, center_crown_z + 0.045), parent=root)
    add_socket("halo_apiary", (lan_x, lan_y, lan_core_z), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_old_apiary(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
