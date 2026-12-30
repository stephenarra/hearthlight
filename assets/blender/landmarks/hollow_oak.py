"""
Unfaded Wood procedural Ancient Hollow Oak sanctuary landmark (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/landmarks/hollow_oak.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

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

ASSET_ID = "hollow_oak"
ASSET_CLASS = "landmark"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Ancient Hollow Oak landmark GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_mound(
    name: str,
    rx: float,
    ry: float,
    h: float,
    mat: bpy.types.Material,
    rng: random.Random,
    segs: int = 24,
) -> bpy.types.Object:
    """Organic mossy forest-floor mound resting cleanly flush on z = 0.0."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, h))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))

    rings = []
    profiles = [
        (0.46, 0.88),
        (0.76, 0.62),
        (0.93, 0.28),
        (1.00, 0.00),
    ]
    for ri, (rf, zf) in enumerate(profiles):
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            wobble = 1.0 + 0.065 * math.sin(ang * 3.0 + 0.4) + 0.04 * math.cos(ang * 5.0 - 0.8)
            if ri < 3:
                wobble += rng.uniform(-0.025, 0.025)
            z = h * zf
            if ri < 3:
                z += rng.uniform(-0.005, 0.005)
            ring.append(bm.verts.new((math.cos(ang) * rx * rf * wobble, math.sin(ang) * ry * rf * wobble, max(0.0, z))))
        rings.append(ring)

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_center, rings[0][i], rings[0][ni]))
    for ri in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[ri][i], rings[ri + 1][i], rings[ri + 1][ni], rings[ri][ni]))
    last = rings[-1]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((bot_center, last[ni], last[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_tube(
    name: str,
    points: list[tuple[Vector, float]],
    radial_segs: int,
    mat: bpy.types.Material,
    fluting: float = 0.0,
    flute_freq: int = 5,
    twist: float = 0.0,
    cap_start: bool = True,
    cap_end: bool = True,
    clamp_z_min: float | None = None,
) -> bpy.types.Object:
    """Lofted organic tapered tube with optional bark fluting and helical twist."""
    bm = bmesh.new()
    rings = []
    n = len(points)
    for idx, (pt, rad) in enumerate(points):
        t = idx / max(1, n - 1)
        if idx == 0:
            tangent = (points[1][0] - points[0][0]).normalized()
        elif idx == n - 1:
            tangent = (points[-1][0] - points[-2][0]).normalized()
        else:
            tangent = (points[idx + 1][0] - points[idx - 1][0]).normalized()

        ref = Vector((0.0, 1.0, 0.0)) if abs(tangent.y) < 0.85 else Vector((1.0, 0.0, 0.0))
        side_a = tangent.cross(ref).normalized()
        side_b = tangent.cross(side_a).normalized()

        ring = []
        for s in range(radial_segs):
            ang = (s / radial_segs) * math.tau
            ridge = 1.0
            if fluting > 0.0:
                ridge += fluting * (1.0 - t * 0.55) * math.sin(ang * flute_freq + t * twist)
                ridge += (fluting * 0.4) * (1.0 - t * 0.4) * math.cos(ang * (flute_freq + 2) - t * twist * 0.7)
            offset = (side_a * math.cos(ang) + side_b * math.sin(ang)) * (rad * ridge)
            pos = pt + offset
            if clamp_z_min is not None and pos.z < clamp_z_min:
                pos.z = clamp_z_min
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    for idx in range(n - 1):
        for s in range(radial_segs):
            sn = (s + 1) % radial_segs
            bm.faces.new((rings[idx][s], rings[idx][sn], rings[idx + 1][sn], rings[idx + 1][s]))
    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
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
    """Compact 8-tri octahedron tuft/blossom for crisp game-distance woodland accents."""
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
    obj.location = loc
    obj.rotation_euler = rot
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_arch_cavity(
    name: str,
    width: float,
    height: float,
    depth: float,
    mat: bpy.types.Material,
    arch_segs: int = 10,
) -> bpy.types.Object:
    """Rounded arched hollow alcove block with deep interior feel."""
    bm = bmesh.new()
    hw = width * 0.5
    spring_z = height - hw
    profile_2d: list[tuple[float, float]] = [(-hw, 0.0), (hw, 0.0)]
    for i in range(arch_segs + 1):
        ang = (i / arch_segs) * math.pi
        profile_2d.append((math.cos(ang) * hw, spring_z + math.sin(ang) * hw))

    front_verts = [bm.verts.new((px, -depth * 0.5, pz)) for px, pz in profile_2d]
    back_verts = [bm.verts.new((px, depth * 0.5, pz)) for px, pz in profile_2d]
    bm.faces.new(front_verts)
    bm.faces.new(list(reversed(back_verts)))
    cnt = len(profile_2d)
    for i in range(cnt):
        ni = (i + 1) % cnt
        bm.faces.new((front_verts[i], back_verts[i], back_verts[ni], front_verts[ni]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _add_lobe_to_bm(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    scale: tuple[float, float, float],
    subdiv: int,
    jitter: float,
    rng: random.Random,
    flatten_bottom: float | None = 0.72,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    """Append a soft sculpted organic foliage lobe directly into a batched BMesh."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = res["verts"]
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    floor_z = -sz * flatten_bottom if flatten_bottom is not None else None
    rot_mat = Euler(rot_euler, "XYZ").to_matrix()
    ctr = Vector(center)
    for v in verts:
        d = 1.0 + rng.uniform(-jitter, jitter) if jitter > 0.0 else 1.0
        # Gentle organic storybook lumpiness
        lumpy = 1.0 + 0.08 * math.sin(v.co.x * 3.8 + v.co.y * 2.5) + 0.06 * math.cos(v.co.z * 3.4 - v.co.x * 2.2)
        lx = v.co.x * sx * d * lumpy
        ly = v.co.y * sy * d * lumpy
        lz = v.co.z * sz * d * lumpy
        if floor_z is not None and lz < floor_z:
            lz = floor_z
        v.co = ctr + (rot_mat @ Vector((lx, ly, lz)))


def _add_vine_to_bm(
    bm: bmesh.types.BMesh,
    origin: tuple[float, float, float],
    length: float,
    leaf_scale: float,
    rng: random.Random,
) -> None:
    """Append a delicate connected draping vine sprig of overlapping leaves."""
    ox, oy, oz = origin
    steps = max(5, int(round(length / 0.028)))
    for i in range(steps):
        t = i / max(1, steps - 1)
        sx = math.sin(t * 2.6 + ox * 10.0) * 0.011
        sy = math.cos(t * 2.2 + oy * 9.0) * 0.009
        sz = -t * length
        sc = leaf_scale * (1.0 - t * 0.42)
        cx, cy, cz = ox + sx, oy + sy, oz + sz
        verts = [
            bm.verts.new((cx + sc * 0.85, cy, cz)),
            bm.verts.new((cx - sc * 0.85, cy, cz)),
            bm.verts.new((cx, cy + sc * 0.72, cz)),
            bm.verts.new((cx, cy - sc * 0.72, cz)),
            bm.verts.new((cx, cy, cz + sc * 1.45)),
            bm.verts.new((cx, cy, cz - sc * 1.55)),
        ]
        bm.faces.new((verts[0], verts[2], verts[4]))
        bm.faces.new((verts[2], verts[1], verts[4]))
        bm.faces.new((verts[1], verts[3], verts[4]))
        bm.faces.new((verts[3], verts[0], verts[4]))
        bm.faces.new((verts[2], verts[0], verts[5]))
        bm.faces.new((verts[1], verts[2], verts[5]))
        bm.faces.new((verts[3], verts[1], verts[5]))
        bm.faces.new((verts[0], verts[3], verts[5]))


def _finalize_bm_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.parent = parent
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_flat_step(
    name: str,
    rx: float,
    ry: float,
    h: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    rng: random.Random,
    segs: int = 10,
) -> bpy.types.Object:
    """Flat-topped mossy stepping stone seated cleanly on the forest mound."""
    bm = bmesh.new()
    top_c = bm.verts.new((0.0, 0.0, h))
    bot_c = bm.verts.new((0.0, 0.0, 0.0))
    ring_top, ring_bot = [], []
    for i in range(segs):
        a = (i / segs) * math.tau
        w = 1.0 + rng.uniform(-0.10, 0.10)
        ca, sa = math.cos(a) * w, math.sin(a) * w
        ring_top.append(bm.verts.new((ca * rx * 0.88, sa * ry * 0.88, h)))
        ring_bot.append(bm.verts.new((ca * rx, sa * ry, 0.0)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_c, ring_top[i], ring_top[ni]))
        bm.faces.new((ring_top[i], ring_bot[i], ring_bot[ni], ring_top[ni]))
        bm.faces.new((bot_c, ring_bot[ni], ring_bot[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def build_hollow_oak(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(2026 + variant * 17)
    reset_scene()

    # Strictly palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_bark = get_mat("Bark")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_grass = get_mat("GrassBase")
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_moss = get_mat("Moss")
    mat_moss_light = get_mat("MossLight")
    mat_leaf = get_mat("Leaf")
    mat_thatch_c = get_mat("ThatchC")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_iron = get_mat("Iron")
    mat_brass = get_mat("Brass")
    mat_lantern = get_mat("LanternGlow")
    mat_dark = get_mat("RecessDark")

    root = create_root("HollowOakRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # Subtle variant lean direction so variants look naturally distinct.
    lean_x = 0.025 if variant % 2 == 0 else -0.022
    lean_y = 0.022

    # ------------------------------------------------------------------
    # 1. Wide mossy forest-floor mound seated cleanly on z = 0.0
    # ------------------------------------------------------------------
    add(_create_mound("ForestMound", 0.435, 0.425, 0.068, mat_grass, rng, segs=24))

    # ------------------------------------------------------------------
    # 2. Gnarled flaring-root ancient trunk & forked canopy boughs
    # ------------------------------------------------------------------
    trunk_pts = [
        (Vector((0.0, 0.015, 0.010)), 0.235),
        (Vector((0.002, 0.012, 0.120)), 0.195),
        (Vector((lean_x * 0.3, 0.015, 0.245)), 0.168),
        (Vector((lean_x * 0.7, 0.018, 0.380)), 0.150),
        (Vector((lean_x * 1.0, lean_y, 0.515)), 0.142),
        (Vector((lean_x * 0.9, lean_y + 0.01, 0.650)), 0.130),
        (Vector((lean_x * 0.7, lean_y + 0.015, 0.785)), 0.095),
    ]
    add(
        _create_tube(
            "OakTrunk",
            trunk_pts,
            radial_segs=14,
            mat=mat_bark,
            fluting=0.11,
            flute_freq=6,
            twist=0.85,
            clamp_z_min=0.0,
        )
    )

    # Sturdy forked upper boughs disappearing up into the foliage crown.
    bough_specs = [
        # Left sweeping hero bough
        [
            (Vector((lean_x * 0.8, lean_y, 0.50)), 0.092),
            (Vector((-0.11, 0.00, 0.61)), 0.072),
            (Vector((-0.24, -0.02, 0.71)), 0.050),
            (Vector((-0.30, -0.03, 0.79)), 0.032),
        ],
        # Right upward hero bough
        [
            (Vector((lean_x * 0.9, lean_y, 0.52)), 0.095),
            (Vector((0.12, 0.02, 0.63)), 0.072),
            (Vector((0.24, 0.05, 0.74)), 0.048),
            (Vector((0.29, 0.06, 0.84)), 0.030),
        ],
        # Back-left crown bough
        [
            (Vector((lean_x * 0.8, lean_y + 0.02, 0.55)), 0.080),
            (Vector((-0.08, 0.13, 0.67)), 0.060),
            (Vector((-0.16, 0.22, 0.79)), 0.040),
        ],
        # Front-right crown bough arching gracefully over the sanctuary
        [
            (Vector((lean_x * 0.9, lean_y - 0.01, 0.56)), 0.074),
            (Vector((0.08, -0.10, 0.68)), 0.054),
            (Vector((0.14, -0.19, 0.78)), 0.034),
        ],
        # Little gnarled stub branch on right flank for storybook silhouette
        [
            (Vector((0.125, -0.03, 0.40)), 0.044),
            (Vector((0.225, -0.07, 0.45)), 0.028),
            (Vector((0.275, -0.09, 0.50)), 0.016),
        ],
    ]
    for bi, pts in enumerate(bough_specs):
        add(
            _create_tube(
                f"OakBough_{bi}",
                pts,
                radial_segs=8,
                mat=mat_bark,
                fluting=0.06,
                flute_freq=4,
                twist=0.5,
            )
        )

    # 7 sculpted buttress roots fanning outward (leaving front -Y doorway clear!)
    root_angles_deg = [
        -140,  # front-left framing doorway
        -40,   # front-right framing doorway
        168,   # left sweeping
        10,    # right sweeping
        122,   # back-left
        60,    # back-right
        92,    # rear anchor
    ]
    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]
    for ri, deg in enumerate(root_angles_deg):
        ang = math.radians(deg + rng.uniform(-6.0, 6.0))
        ca, sa = math.cos(ang), math.sin(ang)
        reach = rng.uniform(0.32, 0.39) if abs(deg) != 92 else 0.34
        curve = rng.uniform(-0.045, 0.045)
        tx, ty = -sa, ca
        r_pts = [
            (Vector((ca * 0.13, sa * 0.13 + 0.015, 0.25 + rng.uniform(-0.02, 0.03))), 0.088),
            (Vector((ca * 0.20 + tx * curve * 0.4, sa * 0.20 + ty * curve * 0.4 + 0.01, 0.145)), 0.068),
            (Vector((ca * (reach * 0.78) + tx * curve * 0.85, sa * (reach * 0.78) + ty * curve * 0.85, 0.062)), 0.046),
            (Vector((ca * reach + tx * curve, sa * reach + ty * curve, 0.018)), 0.026),
        ]
        add(
            _create_tube(
                f"ButtressRoot_{ri}",
                r_pts,
                radial_segs=7,
                mat=mat_bark,
                fluting=0.05,
                flute_freq=3,
                clamp_z_min=0.0,
            )
        )

        # Mossy boulder gripped between buttress roots
        rock_ang = ang + math.radians(rng.uniform(16.0, 26.0))
        rock_r = rng.uniform(0.27, 0.34)
        rx = math.cos(rock_ang) * rock_r
        ry = math.sin(rock_ang) * rock_r
        # Keep the immediate front doorway steps clear
        if not (ry < -0.18 and abs(rx) < 0.15):
            r_scale = (rng.uniform(0.055, 0.082), rng.uniform(0.048, 0.072), rng.uniform(0.036, 0.056))
            add(
                create_pebble(
                    f"RootStone_{ri}",
                    r_scale,
                    (rx, ry, 0.032 + r_scale[2] * 0.35),
                    (rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), rng.uniform(0.0, math.tau)),
                    mat=rng.choice(stone_mats),
                    subdiv=1,
                    jitter=0.14,
                    flatten_bottom=0.65,
                    rng=rng,
                )
            )
            # Little cushion of moss perched on top of the stone
            add(
                create_pebble(
                    f"StoneMoss_{ri}",
                    (r_scale[0] * 0.62, r_scale[1] * 0.58, r_scale[2] * 0.36),
                    (rx + rng.uniform(-0.01, 0.01), ry + rng.uniform(-0.01, 0.01), 0.034 + r_scale[2] * 0.85),
                    mat=mat_moss if ri % 2 == 0 else mat_moss_light,
                    subdiv=0,
                    jitter=0.18,
                    rng=rng,
                )
            )

    # Extra foreground mossy stones framing the stoop path
    for sx, sy, sc in [
        (-0.165, -0.275, (0.068, 0.058, 0.044)),
        (0.168, -0.268, (0.064, 0.056, 0.042)),
        (-0.235, -0.185, (0.052, 0.046, 0.032)),
        (0.240, -0.175, (0.048, 0.044, 0.030)),
    ]:
        add(
            create_pebble(
                "PathBoulder",
                sc,
                (sx, sy, 0.034),
                (0.0, 0.0, rng.uniform(0.0, math.tau)),
                mat=rng.choice(stone_mats),
                subdiv=1,
                jitter=0.13,
                flatten_bottom=0.7,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 3. Cozy hollowed front alcove, arched fairy door frame & lantern
    # ------------------------------------------------------------------
    alcove_y = -0.168
    alcove_base_z = 0.056
    alcove_w = 0.165
    alcove_h = 0.258

    # Deep dark recessed hollow interior cavity
    cavity = _create_arch_cavity("HollowInterior", alcove_w, alcove_h, 0.11, mat_dark, arch_segs=10)
    cavity.location = (0.0, alcove_y + 0.016, alcove_base_z)
    add(cavity)

    # Inner curved wooden threshold / fairy door plank sill
    add(
        create_rounded_box(
            "HollowSill",
            (0.205, 0.095, 0.028),
            (0.0, alcove_y - 0.030, alcove_base_z + 0.008),
            bevel=0.006,
            segs=1,
            mat=mat_oak_light,
            rng=rng,
        )
    )

    # Outer carved wooden arched lintel / fairy doorway frame (chunky segments)
    arch_r = alcove_w * 0.5 + 0.022
    arch_spring_z = alcove_base_z + alcove_h - alcove_w * 0.5
    # Side jambs
    for sx in (-1, 1):
        add(
            create_rounded_box(
                f"HollowJamb_{sx}",
                (0.044, 0.068, alcove_h - alcove_w * 0.5 + 0.025),
                (sx * arch_r, alcove_y - 0.028, alcove_base_z + (alcove_h - alcove_w * 0.5) * 0.5),
                (0.0, sx * -0.04, 0.0),
                bevel=0.008,
                segs=1,
                mat=mat_oak,
                rng=rng,
            )
        )
        # Lighter inner bevel molding strip
        add(
            create_rounded_box(
                f"HollowTrim_{sx}",
                (0.020, 0.046, alcove_h - alcove_w * 0.5 + 0.012),
                (sx * (alcove_w * 0.5 + 0.002), alcove_y - 0.022, alcove_base_z + (alcove_h - alcove_w * 0.5) * 0.5),
                bevel=0.0,
                segs=0,
                mat=mat_oak_light,
                rng=rng,
            )
        )

    # Rounded arched voussoir timber blocks + proud keystone
    n_arch = 9
    for i in range(n_arch):
        t = i / (n_arch - 1)
        ang = t * math.pi
        ax = math.cos(ang) * arch_r
        az = arch_spring_z + math.sin(ang) * arch_r
        is_key = i == n_arch // 2
        bw = 0.048 if is_key else 0.042
        bh = 0.056 if is_key else 0.042
        bd = 0.076 if is_key else 0.066
        add(
            create_rounded_box(
                f"HollowArch_{i}",
                (bw, bd, bh),
                (ax, alcove_y - 0.030, az),
                (0.0, ang - math.pi * 0.5, 0.0),
                bevel=0.007,
                segs=1,
                mat=mat_oak_light if (i % 2 == 1 or is_key) else mat_oak,
                rng=rng,
            )
        )
        # Tiny brass fairy rivets on alternate arch timbers
        if i in (1, 4, 7):
            add(
                create_pebble(
                    f"ArchStud_{i}",
                    (0.008, 0.007, 0.008),
                    (ax * 0.98, alcove_y - (bd * 0.5 + 0.028), az),
                    mat=mat_brass,
                    subdiv=0,
                    jitter=0.0,
                    flatten_bottom=None,
                )
            )

    # Tiny cozy stone stepping stones leading up to the hollow doorway
    add(_create_flat_step("StepStone1", 0.112, 0.074, 0.034, (0.0, -0.285, 0.028), mat_stone_b, rng))
    add(_create_flat_step("StepStone2", 0.076, 0.054, 0.026, (0.022, -0.372, 0.004), mat_stone_a, rng))

    # Warm glowing hanging brass lantern suspended above the hollow doorway
    lx, ly, lz_hook = 0.0, -0.292, 0.422
    # Curved iron bracket arm projecting forward from above the keystone
    bracket_pts = [
        (Vector((0.0, alcove_y - 0.01, lz_hook - 0.018)), 0.011),
        (Vector((0.0, alcove_y - 0.055, lz_hook + 0.008)), 0.010),
        (Vector((0.0, ly + 0.012, lz_hook + 0.004)), 0.009),
        (Vector((0.0, ly, lz_hook - 0.016)), 0.008),
    ]
    add(_create_tube("LanternBracket", bracket_pts, radial_segs=6, mat=mat_iron))
    # Tiny mounting backplate on trunk above arch
    add(
        create_rounded_box(
            "LanternPlate",
            (0.044, 0.018, 0.052),
            (0.0, alcove_y - 0.020, lz_hook - 0.020),
            bevel=0.003,
            segs=1,
            mat=mat_iron,
        )
    )
    # Short hanging chain stem
    add(create_cyl("LanternChain", 0.005, 0.005, 0.040, verts=6, loc=(lx, ly, lz_hook - 0.036), mat=mat_iron))
    # Lantern cap, brass collar, glowing core, and iron base (heroic storybook scale)
    lz_core = lz_hook - 0.098
    add(create_cyl("LanternCap", 0.046, 0.013, 0.032, verts=6, loc=(lx, ly, lz_core + 0.042), mat=mat_iron))
    add(create_cyl("LanternCollar", 0.032, 0.030, 0.014, verts=6, loc=(lx, ly, lz_core + 0.027), mat=mat_brass))
    add(create_cyl("LanternGlass", 0.028, 0.025, 0.056, verts=6, loc=(lx, ly, lz_core), mat=mat_lantern))
    add(create_cyl("LanternBase", 0.036, 0.020, 0.020, verts=6, loc=(lx, ly, lz_core - 0.036), mat=mat_iron))
    add(create_cyl("LanternRing", 0.013, 0.013, 0.009, verts=6, loc=(lx, ly, lz_hook - 0.052), mat=mat_brass))

    # Lantern glow socket at exact center of the hanging lantern
    add_socket("halo_oak", (lx, ly, lz_core), parent=root)

    # Cozy shelf mushrooms hugging the ancient bark flanks + tiny twig sprout
    for mx, my, mz, ms in [
        (-0.175, -0.055, 0.29, (0.048, 0.038, 0.013)),
        (-0.165, -0.075, 0.325, (0.032, 0.026, 0.010)),
        (0.172, -0.042, 0.24, (0.044, 0.035, 0.012)),
        (0.160, 0.055, 0.39, (0.038, 0.030, 0.011)),
    ]:
        add(
            create_pebble(
                "ShelfFungus",
                ms,
                (mx, my, mz),
                (0.08, 0.0, rng.uniform(-0.3, 0.3)),
                mat=mat_thatch_c if ms[0] > 0.04 else mat_oak_light,
                subdiv=0,
                jitter=0.10,
                flatten_bottom=0.5,
                rng=rng,
            )
        )
    # Little leaf cluster sprouting from the gnarled stub branch on right
    for tx, ty, tz, tsc, tm in [
        (0.285, -0.095, 0.515, (0.048, 0.044, 0.036), mat_moss),
        (0.312, -0.082, 0.538, (0.032, 0.030, 0.026), mat_moss_light),
        (0.268, -0.118, 0.522, (0.024, 0.022, 0.020), mat_thatch_c),
    ]:
        add(
            create_pebble(
                "StubSprout",
                tsc,
                (tx, ty, tz),
                mat=tm,
                subdiv=1,
                jitter=0.12,
                flatten_bottom=0.6,
                rng=rng,
            )
        )

    # Forest-floor moss tufts and scattered wildflowers on the mound
    moss_spots = [
        (-0.24, -0.26, 0.040),
        (0.22, -0.26, 0.038),
        (-0.31, -0.06, 0.032),
        (0.32, 0.02, 0.034),
        (-0.18, 0.28, 0.038),
        (0.20, 0.26, 0.036),
        (0.02, 0.33, 0.034),
        (-0.14, -0.34, 0.022),
        (0.15, -0.33, 0.024),
    ]
    for mx, my, mz in moss_spots:
        add(
            create_pebble(
                "FloorMoss",
                (rng.uniform(0.045, 0.068), rng.uniform(0.040, 0.060), rng.uniform(0.020, 0.030)),
                (mx, my, mz),
                mat=mat_moss if rng.random() > 0.4 else mat_moss_light,
                subdiv=0,
                jitter=0.20,
                flatten_bottom=0.65,
                rng=rng,
            )
        )

    flower_spots = [
        (-0.19, -0.31, mat_flower_a),
        (-0.26, -0.21, mat_flower_b),
        (-0.13, -0.35, mat_flower_b),
        (0.16, -0.33, mat_flower_a),
        (0.20, -0.29, mat_flower_b),
        (0.27, -0.20, mat_flower_a),
        (-0.30, 0.14, mat_flower_b),
        (0.29, 0.16, mat_flower_a),
        (-0.08, 0.31, mat_flower_a),
        (0.12, 0.29, mat_flower_b),
    ]
    for fx, fy, fmat in flower_spots:
        dist = math.hypot(fx, fy)
        fz = max(0.018, 0.064 * (1.0 - (dist / 0.44) ** 2))
        add(_create_tuft("FlowerLeaf", (0.030, 0.028, 0.016), (fx, fy, fz), mat=mat_leaf, jitter=0.18, rng=rng))
        add(_create_tuft("FlowerBloom", (0.018, 0.018, 0.015), (fx, fy, fz + 0.022), mat=fmat, jitter=0.12, rng=rng))

    # Small mossy collar tucked around the arch top
    for ax, az, sc in [
        (-0.095, arch_spring_z + 0.088, (0.038, 0.032, 0.020)),
        (0.092, arch_spring_z + 0.082, (0.036, 0.030, 0.019)),
        (0.042, arch_spring_z + 0.115, (0.030, 0.026, 0.016)),
    ]:
        add(
            create_pebble(
                "ArchMoss",
                sc,
                (ax, alcove_y - 0.036, az),
                mat=mat_moss_light,
                subdiv=0,
                jitter=0.22,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 4. Separate ANIM_canopy Empty holding layered foliage & vines
    # ------------------------------------------------------------------
    canopy_pivot = Vector((lean_x * 0.7, lean_y, 0.62))
    anim_canopy = bpy.data.objects.new("ANIM_canopy", None)
    anim_canopy.empty_display_type = "PLAIN_AXES"
    anim_canopy.empty_display_size = 0.08
    anim_canopy.location = canopy_pivot
    link_obj(anim_canopy)

    # Build one batched BMesh per foliage material under ANIM_canopy for low draw calls.
    bm_leaf = bmesh.new()
    bm_moss = bmesh.new()
    bm_moss_lt = bmesh.new()
    bm_ochre = bmesh.new()
    bm_bloom = bmesh.new()

    def rel(wx: float, wy: float, wz: float) -> tuple[float, float, float]:
        return (wx - canopy_pivot.x, wy - canopy_pivot.y, wz - canopy_pivot.z)

    # Deep cool lower shaded foliage bowl (Leaf)
    leaf_lobes = [
        (0.00, 0.02, 0.74, (0.29, 0.27, 0.15), 2),
        (-0.25, -0.05, 0.76, (0.20, 0.19, 0.14), 2),
        (0.25, 0.04, 0.78, (0.21, 0.20, 0.14), 2),
        (-0.12, 0.22, 0.79, (0.19, 0.18, 0.14), 1),
        (0.14, -0.20, 0.77, (0.18, 0.17, 0.13), 1),
        (-0.17, -0.19, 0.75, (0.17, 0.16, 0.12), 1),
        (0.16, 0.21, 0.81, (0.18, 0.17, 0.13), 1),
    ]
    for wx, wy, wz, sc, sd in leaf_lobes:
        _add_lobe_to_bm(bm_leaf, rel(wx, wy, wz), sc, subdiv=sd, jitter=0.07, rng=rng, flatten_bottom=0.68)

    # Mid-body lush storybook oak crown cushions (Moss)
    moss_lobes = [
        (0.00, 0.02, 0.90, (0.27, 0.26, 0.19), 2),
        (-0.27, 0.02, 0.88, (0.19, 0.19, 0.15), 2),
        (0.27, -0.02, 0.90, (0.19, 0.18, 0.15), 2),
        (-0.08, -0.22, 0.86, (0.18, 0.16, 0.14), 2),
        (0.12, 0.22, 0.92, (0.19, 0.17, 0.14), 2),
        (-0.19, 0.18, 0.93, (0.16, 0.16, 0.13), 1),
        (0.22, -0.16, 0.85, (0.15, 0.15, 0.12), 2),
    ]
    for wx, wy, wz, sc, sd in moss_lobes:
        _add_lobe_to_bm(bm_moss, rel(wx, wy, wz), sc, subdiv=sd, jitter=0.07, rng=rng, flatten_bottom=0.72)

    # Sunlit upper rounded crown puffs (MossLight)
    moss_lt_lobes = [
        (-0.04, -0.02, 1.07, (0.22, 0.21, 0.16), 2),
        (0.15, 0.06, 1.04, (0.17, 0.16, 0.13), 2),
        (-0.19, -0.06, 1.00, (0.15, 0.14, 0.12), 2),
        (0.06, -0.15, 0.99, (0.15, 0.14, 0.11), 2),
        (-0.10, 0.15, 1.05, (0.14, 0.14, 0.11), 1),
        (0.02, 0.03, 1.15, (0.125, 0.12, 0.095), 2),
    ]
    for wx, wy, wz, sc, sd in moss_lt_lobes:
        _add_lobe_to_bm(bm_moss_lt, rel(wx, wy, wz), sc, subdiv=sd, jitter=0.06, rng=rng, flatten_bottom=0.75)

    # Warm ochre autumn accent clusters (ThatchC) pushed proudly to the crown rim
    ochre_lobes = [
        (0.31, -0.11, 0.92, (0.125, 0.112, 0.092), 2),
        (0.24, 0.16, 1.01, (0.110, 0.102, 0.082), 1),
        (-0.31, 0.08, 0.94, (0.115, 0.105, 0.086), 2),
        (-0.15, -0.25, 0.93, (0.108, 0.098, 0.078), 2),
        (0.13, 0.03, 1.12, (0.095, 0.090, 0.070), 1),
        (-0.27, -0.16, 0.81, (0.098, 0.092, 0.070), 1),
        (0.09, -0.25, 0.84, (0.086, 0.080, 0.064), 1),
    ]
    for wx, wy, wz, sc, sd in ochre_lobes:
        _add_lobe_to_bm(bm_ochre, rel(wx, wy, wz), sc, subdiv=sd, jitter=0.08, rng=rng, flatten_bottom=0.70)

    # Tiny warm golden leaf/blossom highlights (FlowerB) nestled on autumn rims
    bloom_specks = [
        (0.36, -0.16, 0.95),
        (0.31, -0.06, 1.00),
        (0.28, 0.21, 1.04),
        (-0.35, 0.11, 0.98),
        (-0.18, -0.30, 0.96),
        (0.16, 0.05, 1.17),
        (-0.08, -0.11, 1.16),
        (0.14, -0.29, 0.87),
        (-0.31, -0.20, 0.84),
    ]
    for wx, wy, wz in bloom_specks:
        _add_lobe_to_bm(
            bm_bloom,
            rel(wx, wy, wz),
            (0.028, 0.028, 0.024),
            subdiv=1,
            jitter=0.10,
            rng=rng,
            flatten_bottom=None,
        )

    # Hanging woodland vine sprigs draping from the lower canopy skirt
    vine_specs = [
        (-0.31, -0.14, 0.72, 0.19, True),
        (-0.22, -0.24, 0.71, 0.15, False),
        (0.24, -0.23, 0.72, 0.17, True),
        (0.32, -0.06, 0.74, 0.21, False),
        (-0.33, 0.10, 0.73, 0.16, False),
        (0.31, 0.16, 0.76, 0.18, True),
        (-0.12, 0.30, 0.74, 0.16, True),
        (0.14, 0.29, 0.75, 0.15, False),
    ]
    for vx, vy, vz, vlen, is_light in vine_specs:
        _add_vine_to_bm(
            bm_moss if is_light else bm_leaf,
            rel(vx, vy, vz),
            length=vlen,
            leaf_scale=0.019,
            rng=rng,
        )

    canopy_objs = [
        _finalize_bm_obj("Canopy_Leaf", bm_leaf, mat_leaf, anim_canopy),
        _finalize_bm_obj("Canopy_Moss", bm_moss, mat_moss, anim_canopy),
        _finalize_bm_obj("Canopy_MossLight", bm_moss_lt, mat_moss_light, anim_canopy),
        _finalize_bm_obj("Canopy_Ochre", bm_ochre, mat_thatch_c, anim_canopy),
        _finalize_bm_obj("Canopy_GoldSpecks", bm_bloom, mat_flower_b, anim_canopy),
    ]

    # Measure exact world crown apex for SOCKET_canopy_top
    bpy.context.view_layer.update()
    apex = max(
        (obj.matrix_world @ v.co for obj in canopy_objs for v in obj.data.vertices),
        key=lambda p: p.z,
    )
    add_socket("canopy_top", (apex.x, apex.y, apex.z), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_hollow_oak(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
