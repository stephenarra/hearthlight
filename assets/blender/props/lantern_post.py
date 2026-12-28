"""
Hearthlight procedural storybook woodland lantern post (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/props/lantern_post.py -- [--variant 0] [--skip-preview]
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
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    smooth_shade,
)

ASSET_ID = "lantern_post"
ASSET_CLASS = "prop"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight lantern post prop GLB.")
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
    obj.location = loc
    obj.rotation_euler = rot
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_tube(
    name: str,
    points: list[tuple[Vector, float]],
    radial_segs: int = 6,
    mat: bpy.types.Material | None = None,
    cap_ends: bool = True,
) -> bpy.types.Object:
    """Sweep a circular cross-section along a polyline of (position, radius) tuples."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(points)
    for i, (pos, radius) in enumerate(points):
        if i == 0:
            tangent = (points[1][0] - pos).normalized()
        elif i == n - 1:
            tangent = (pos - points[i - 1][0]).normalized()
        else:
            tangent = (points[i + 1][0] - points[i - 1][0]).normalized()

        ref = Vector((0.0, 1.0, 0.0)) if abs(tangent.y) < 0.92 else Vector((0.0, 0.0, 1.0))
        binormal = tangent.cross(ref).normalized()
        normal = binormal.cross(tangent).normalized()

        ring: list[bmesh.types.BMVert] = []
        for s in range(radial_segs):
            ang = (s / radial_segs) * math.tau
            offset = (normal * math.cos(ang) + binormal * math.sin(ang)) * radius
            ring.append(bm.verts.new(pos + offset))
        rings.append(ring)

    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(radial_segs):
            sn = (s + 1) % radial_segs
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

    if cap_ends and rings:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_torus_ring(
    name: str,
    major_r: float,
    minor_r: float,
    major_segs: int = 10,
    minor_segs: int = 6,
    loc: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a lightweight closed wrought-iron ring."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(major_segs):
        theta = (i / major_segs) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring: list[bmesh.types.BMVert] = []
        for j in range(minor_segs):
            phi = (j / minor_segs) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            ring.append(bm.verts.new((r * ct, r * st, minor_r * sp)))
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
    obj.rotation_euler = rot
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_cap_roof(
    name: str,
    width: float,
    depth: float,
    height: float,
    overhang_drop: float,
    loc: tuple[float, float, float],
    rot: tuple[float, float, float],
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Watertight slightly flared pitched shingle cap roof for the timber post top."""
    bm = bmesh.new()
    hw = width * 0.5
    hd = depth * 0.5
    thick = 0.022
    ridge_hw = hw * 0.12

    # Four eave corners (bottom and top) + two ridge points (bottom and top).
    eb = [
        bm.verts.new((-hw, -hd, -overhang_drop)),
        bm.verts.new((hw, -hd, -overhang_drop)),
        bm.verts.new((hw, hd, -overhang_drop)),
        bm.verts.new((-hw, hd, -overhang_drop)),
    ]
    et = [
        bm.verts.new((-hw * 1.03, -hd * 1.03, -overhang_drop + thick)),
        bm.verts.new((hw * 1.03, -hd * 1.03, -overhang_drop + thick)),
        bm.verts.new((hw * 1.03, hd * 1.03, -overhang_drop + thick)),
        bm.verts.new((-hw * 1.03, hd * 1.03, -overhang_drop + thick)),
    ]
    rb0 = bm.verts.new((-ridge_hw, 0.0, height - thick))
    rb1 = bm.verts.new((ridge_hw, 0.0, height - thick))
    rt0 = bm.verts.new((-ridge_hw, 0.0, height))
    rt1 = bm.verts.new((ridge_hw, 0.0, height))

    # Outer sloped roof planes
    bm.faces.new((et[0], et[1], rt1, rt0))
    bm.faces.new((et[2], et[3], rt0, rt1))
    bm.faces.new((et[1], et[2], rt1))
    bm.faces.new((et[3], et[0], rt0))

    # Inner soffit planes
    bm.faces.new((eb[1], eb[0], rb0, rb1))
    bm.faces.new((eb[3], eb[2], rb1, rb0))
    bm.faces.new((eb[2], eb[1], rb1))
    bm.faces.new((eb[0], eb[3], rb0))

    # Fascia rim around eaves
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((eb[i], eb[ni], et[ni], et[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    return link_obj(obj)


def _post_spine(t: float, lean_y: float) -> tuple[Vector, float]:
    """Return centerline point and radius along the hand-adzed curved timber post (t in [0, 1])."""
    z = 0.04 + t * 0.69
    # Gentle storybook S-curve leaning slightly -X near middle, curving gracefully toward +X at top
    x = -0.024 * math.sin(t * math.pi) + 0.018 * (t ** 2.2)
    y = lean_y * math.sin(t * math.pi * 0.85)
    # Taper gently from sturdy base to slimmer crown
    r = 0.056 * (1.0 - 0.34 * t) + 0.012 * ((1.0 - t) ** 3.0)
    return Vector((x, y, z)), r


def _build_curved_post(
    name: str,
    lean_y: float,
    rng: random.Random,
    mat: bpy.types.Material,
    rings_n: int = 8,
    radial_segs: int = 8,
) -> bpy.types.Object:
    """Build a slightly curved octagonal hand-adzed timber post with subtle organic facets."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(rings_n + 1):
        t = i / rings_n
        center, base_r = _post_spine(t, lean_y)
        twist = t * 0.14
        ring: list[bmesh.types.BMVert] = []
        for s in range(radial_segs):
            ang = (s / radial_segs) * math.tau + twist
            jitter = 1.0 + rng.uniform(-0.045, 0.045)
            r = base_r * jitter
            ring.append(
                bm.verts.new(
                    (
                        center.x + math.cos(ang) * r,
                        center.y + math.sin(ang) * r,
                        center.z,
                    )
                )
            )
        rings.append(ring)

    for i in range(rings_n):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(radial_segs):
            sn = (s + 1) % radial_segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    # Flat-ish hand-adzed charm reads crisply at game distance
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_iron_collar(
    name: str,
    t: float,
    lean_y: float,
    height: float,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Create a forged iron collar band tightly hugging the curved post at parameter t."""
    pos, r = _post_spine(t, lean_y)
    return create_cyl(
        name,
        r + 0.008,
        r + 0.007,
        height,
        verts=8,
        loc=(pos.x, pos.y, pos.z),
        mat=mat,
    )


def _build_hanging_lantern(
    hook_pos: Vector,
    mat_iron: bpy.types.Material,
    mat_glow: bpy.types.Material,
) -> bpy.types.Object:
    """Build the separate ANIM_lantern pendulum hierarchy pivoted EXACTLY at hook_pos."""
    anim_root = bpy.data.objects.new("ANIM_lantern", None)
    anim_root.empty_display_type = "PLAIN_AXES"
    anim_root.empty_display_size = 0.04
    anim_root.location = tuple(hook_pos)
    link_obj(anim_root)

    iron_parts: list[bpy.types.Object] = []

    def add_iron(obj: bpy.types.Object) -> bpy.types.Object:
        iron_parts.append(obj)
        return obj

    # Hanging iron ring looping right around the hook pivot (origin = 0,0,0)
    add_iron(
        _create_torus_ring(
            "LanternHangRing",
            major_r=0.015,
            minor_r=0.004,
            major_segs=8,
            minor_segs=5,
            loc=(0.0, 0.0, -0.012),
            rot=(math.pi * 0.5, 0.0, 0.0),
            mat=mat_iron,
        )
    )
    # Perpendicular chain link connecting ring to cap loop
    add_iron(
        _create_torus_ring(
            "LanternChainLink",
            major_r=0.012,
            minor_r=0.0035,
            major_segs=8,
            minor_segs=5,
            loc=(0.0, 0.0, -0.032),
            rot=(math.pi * 0.5, 0.0, math.pi * 0.5),
            mat=mat_iron,
        )
    )
    # Small neck ring on top of lantern cap
    add_iron(create_cyl("LanternCapNeck", 0.015, 0.011, 0.014, verts=6, loc=(0.0, 0.0, -0.048), mat=mat_iron))

    # Hexagonal pitched wrought-iron lantern cap + flared brim
    add_iron(create_cyl("LanternCapCone", 0.068, 0.014, 0.048, verts=6, loc=(0.0, 0.0, -0.078), mat=mat_iron))
    add_iron(create_cyl("LanternCapBrim", 0.074, 0.066, 0.010, verts=6, loc=(0.0, 0.0, -0.104), mat=mat_iron))

    # Glowing amber glass core (LanternGlow)
    glass_center_z = -0.158
    glass = create_cyl("LanternGlassCore", 0.038, 0.046, 0.102, verts=6, loc=(0.0, 0.0, glass_center_z), mat=mat_glow)
    glass.parent = anim_root

    # 6 thin wrought-iron corner mullions framing the amber glass
    for i in range(6):
        ang = (i / 6) * math.tau
        top_pt = Vector((math.cos(ang) * 0.052, math.sin(ang) * 0.052, -0.106))
        bot_pt = Vector((math.cos(ang) * 0.044, math.sin(ang) * 0.044, -0.210))
        add_iron(_create_tube(f"LanternMullion_{i}", [(top_pt, 0.0045), (bot_pt, 0.0042)], radial_segs=4, mat=mat_iron))

    # Subtle bottom hexagonal tray & tapered iron finial cap
    add_iron(create_cyl("LanternBaseTray", 0.048, 0.058, 0.014, verts=6, loc=(0.0, 0.0, -0.214), mat=mat_iron))
    add_iron(create_cyl("LanternFinial", 0.006, 0.032, 0.034, verts=6, loc=(0.0, 0.0, -0.237), mat=mat_iron))

    # Batch all iron parts inside ANIM_lantern into a single mesh to save draw calls
    bpy.ops.object.select_all(action="DESELECT")
    for obj in iron_parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = iron_parts[0]
    bpy.ops.object.join()
    iron_frame = bpy.context.view_layer.objects.active
    iron_frame.name = "LanternIronFrame"
    iron_frame.data.name = "LanternIronFrame"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    iron_frame.parent = anim_root
    bpy.ops.object.select_all(action="DESELECT")

    # Socket centered right inside the glowing amber glass core
    add_socket("halo_lamp", (0.0, 0.0, glass_center_z), parent=anim_root)

    return anim_root


def build_lantern_post(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(3042 + variant)
    reset_scene()

    # Palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_shingle_a = get_mat("ShingleA")
    mat_shingle_b = get_mat("ShingleB")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_iron = get_mat("Iron")
    mat_glow = get_mat("LanternGlow")

    root = create_root("LanternPostRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]
    moss_mats = [mat_moss, mat_moss_lt]
    shingle_mats = [mat_shingle_a, mat_shingle_b]

    # ------------------------------------------------------------------
    # 1. Mossy stacked cobblestone plinth seated cleanly on z = 0.0
    # ------------------------------------------------------------------
    # Grounded inner base disc so no stray light leaks under stones
    add(create_cyl("PlinthCore", 0.165, 0.145, 0.055, verts=10, loc=(0.0, 0.0, 0.0275), mat=mat_stone_c))

    # Lower ring of chunky rounded fieldstones flush on z = 0.0
    lower_count = 7
    for i in range(lower_count):
        ang = (i / lower_count) * math.tau + rng.uniform(-0.10, 0.10)
        dist = rng.uniform(0.128, 0.148)
        sz = rng.uniform(0.038, 0.048)
        add(
            create_pebble(
                f"PlinthStoneLow_{i}",
                (rng.uniform(0.064, 0.078), rng.uniform(0.052, 0.064), sz),
                (math.cos(ang) * dist, math.sin(ang) * dist, sz * 0.52),
                (rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), ang + math.pi * 0.5),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.14,
                flatten_bottom=0.52,
                rng=rng,
            )
        )

    # Upper ring of slightly smaller stacked cobbles hugging the timber post base
    upper_count = 5
    for i in range(upper_count):
        ang = (i / upper_count) * math.tau + 0.35 + rng.uniform(-0.12, 0.12)
        dist = rng.uniform(0.088, 0.106)
        sz = rng.uniform(0.034, 0.042)
        add(
            create_pebble(
                f"PlinthStoneUp_{i}",
                (rng.uniform(0.054, 0.066), rng.uniform(0.044, 0.054), sz),
                (math.cos(ang) * dist, math.sin(ang) * dist, 0.066 + sz * 0.42),
                (rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), ang + math.pi * 0.5),
                mat=rng.choice(stone_mats),
                subdiv=0,
                jitter=0.15,
                flatten_bottom=0.55,
                rng=rng,
            )
        )

    # Tufted moss cushions nestled on the plinth ledges
    moss_spots = [
        (-0.13, -0.10, 0.056, (0.046, 0.038, 0.022)),
        (0.11, -0.12, 0.052, (0.042, 0.034, 0.020)),
        (-0.06, 0.13, 0.058, (0.048, 0.040, 0.022)),
        (0.09, 0.06, 0.104, (0.036, 0.032, 0.018)),
        (-0.08, -0.04, 0.108, (0.038, 0.030, 0.018)),
    ]
    for i, (mx, my, mz, mscale) in enumerate(moss_spots):
        add(
            create_pebble(
                f"PlinthMoss_{i}",
                mscale,
                (mx + rng.uniform(-0.012, 0.012), my + rng.uniform(-0.012, 0.012), mz),
                (0.0, 0.0, rng.uniform(0.0, math.pi)),
                mat=moss_mats[i % len(moss_mats)],
                subdiv=0,
                jitter=0.18,
                flatten_bottom=0.6,
                rng=rng,
            )
        )

    # 2 tiny wildflowers peeking from the front/side edge of the plinth (-Y is front)
    flowers = [
        (-0.125, -0.135, 0.038, mat_flower_a),
        (0.105, -0.142, 0.036, mat_flower_b),
    ]
    for i, (fx, fy, fz, fmat) in enumerate(flowers):
        add(_create_tuft(f"FlowerLeaf_{i}", (0.028, 0.026, 0.018), (fx, fy, fz), mat=mat_leaf, jitter=0.16, rng=rng))
        add(_create_tuft(f"FlowerBloom_{i}", (0.016, 0.016, 0.014), (fx, fy, fz + 0.022), mat=fmat, jitter=0.10, rng=rng))

    # ------------------------------------------------------------------
    # 2. Tall slightly curved hand-adzed timber post + iron collar bands
    # ------------------------------------------------------------------
    lean_y = rng.uniform(-0.014, 0.014)
    add(_build_curved_post("TimberPost", lean_y, rng, mat_oak))

    # Collar bands reinforcing the curve and bracket mount zones
    for i, (t_band, h_band) in enumerate([(0.20, 0.026), (0.63, 0.024), (0.85, 0.028)]):
        add(_create_iron_collar(f"IronCollar_{i}", t_band, lean_y, h_band, mat_iron))

    # ------------------------------------------------------------------
    # 3. Pitched miniature oak/shingle cap roof at the top of the post
    # ------------------------------------------------------------------
    crown_pos, crown_r = _post_spine(1.0, lean_y)
    # Chunky oak eaves beam plate
    add(
        create_cyl(
            "CapBasePlate",
            crown_r + 0.036,
            crown_r + 0.044,
            0.026,
            verts=8,
            loc=(crown_pos.x, crown_pos.y, crown_pos.z + 0.008),
            mat=mat_oak_light,
        )
    )
    cap_rot = (rng.uniform(-0.02, 0.02), rng.uniform(-0.04, 0.03), rng.uniform(-0.06, 0.06))
    cap_mat = rng.choice(shingle_mats)
    add(
        _create_cap_roof(
            "PostCapRoofLower",
            width=0.225,
            depth=0.205,
            height=0.050,
            overhang_drop=0.018,
            loc=(crown_pos.x, crown_pos.y, crown_pos.z + 0.020),
            rot=cap_rot,
            mat=cap_mat,
        )
    )
    add(
        _create_cap_roof(
            "PostCapRoofUpper",
            width=0.148,
            depth=0.136,
            height=0.062,
            overhang_drop=0.008,
            loc=(crown_pos.x, crown_pos.y, crown_pos.z + 0.042),
            rot=cap_rot,
            mat=mat_shingle_b if cap_mat == mat_shingle_a else mat_shingle_a,
        )
    )
    # Little oak ridge beam + iron apex finial
    add(
        create_cyl(
            "CapRidgeTrim",
            0.013,
            0.013,
            0.056,
            verts=6,
            loc=(crown_pos.x, crown_pos.y, crown_pos.z + 0.104),
            rot=(0.0, math.pi * 0.5, cap_rot[2]),
            mat=mat_oak_light,
        )
    )
    add(
        create_cyl(
            "CapApexFinial",
            0.009,
            0.002,
            0.040,
            verts=6,
            loc=(crown_pos.x, crown_pos.y, crown_pos.z + 0.128),
            mat=mat_iron,
        )
    )

    # ------------------------------------------------------------------
    # 4. Curled ornate wrought-iron scroll bracket arm extending toward +X
    # ------------------------------------------------------------------
    upper_pos, upper_r = _post_spine(0.85, lean_y)
    lower_pos, lower_r = _post_spine(0.63, lean_y)

    # Main arching arm extending out ~0.21 toward +X and curling into a neat hook
    hook_x = upper_pos.x + 0.215
    hook_z = upper_pos.z - 0.008
    hook_pos = Vector((hook_x, upper_pos.y, hook_z))

    arm_pts = [
        (Vector((upper_pos.x + upper_r * 0.65, upper_pos.y, upper_pos.z)), 0.012),
        (Vector((upper_pos.x + 0.045, upper_pos.y, upper_pos.z + 0.016)), 0.0108),
        (Vector((upper_pos.x + 0.092, upper_pos.y, upper_pos.z + 0.028)), 0.0098),
        (Vector((upper_pos.x + 0.145, upper_pos.y, upper_pos.z + 0.032)), 0.009),
        (Vector((upper_pos.x + 0.192, upper_pos.y, upper_pos.z + 0.026)), 0.0082),
        (Vector((hook_x + 0.014, upper_pos.y, hook_z + 0.018)), 0.0074),
        (Vector((hook_x + 0.022, upper_pos.y, hook_z + 0.003)), 0.0068),
        (Vector((hook_x + 0.014, upper_pos.y, hook_z - 0.013)), 0.0064),
        (Vector((hook_x - 0.002, upper_pos.y, hook_z - 0.012)), 0.006),
        (Vector((hook_x - 0.004, upper_pos.y, hook_z + 0.004)), 0.0055),
    ]
    add(_create_tube("BracketMainArm", arm_pts, radial_segs=6, mat=mat_iron))

    # Graceful lower S-scroll brace sweeping up to support the main arm
    brace_pts = [
        (Vector((lower_pos.x + lower_r * 0.65, lower_pos.y, lower_pos.z)), 0.0095),
        (Vector((lower_pos.x + 0.042, lower_pos.y, lower_pos.z + 0.008)), 0.0084),
        (Vector((lower_pos.x + 0.078, lower_pos.y, lower_pos.z + 0.030)), 0.0078),
        (Vector((lower_pos.x + 0.104, lower_pos.y, lower_pos.z + 0.068)), 0.0075),
        (Vector((lower_pos.x + 0.114, lower_pos.y, lower_pos.z + 0.112)), 0.0074),
        (Vector((upper_pos.x + 0.132, upper_pos.y, upper_pos.z + 0.018)), 0.0072),
        (Vector((upper_pos.x + 0.148, upper_pos.y, upper_pos.z + 0.030)), 0.007),
    ]
    add(_create_tube("BracketScrollBrace", brace_pts, radial_segs=5, mat=mat_iron))

    # Decorative curled volute tucked inside the bracket elbow
    curl_center = Vector((upper_pos.x + 0.088, upper_pos.y, upper_pos.z - 0.042))
    curl_pts: list[tuple[Vector, float]] = []
    for i in range(15):
        t = i / 14
        ang = math.pi * 0.15 + t * math.pi * 2.05
        rad = 0.035 * (1.0 - 0.62 * t)
        curl_pts.append(
            (
                Vector((curl_center.x + math.cos(ang) * rad, curl_center.y, curl_center.z + math.sin(ang) * rad)),
                0.0058 - 0.0020 * t,
            )
        )
    add(_create_tube("BracketVoluteCurl", curl_pts, radial_segs=5, mat=mat_iron))

    # Hook pivot socket right at the bracket hook tip
    add_socket("hook", tuple(hook_pos), parent=root)

    # ------------------------------------------------------------------
    # 5. Separate animated hanging lantern child pivoted EXACTLY at hook
    # ------------------------------------------------------------------
    anim_lantern = _build_hanging_lantern(hook_pos, mat_iron, mat_glow)
    anim_lantern.parent = root

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_lantern_post(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
