"""
Unfaded Wood storybook kitchen-garden berry patch (Blender 5.3.1).

A low, tidy Beatrix Potter strawberry/berry plot with neat raised dark-soil rows,
weathered oak edging, sculpted leafy rosettes, nestled teardrop ruby berries,
and dainty cream blossoms.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python assets/blender/props/berry_patch.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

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
    parser = argparse.ArgumentParser(description="Build Unfaded Wood kitchen-garden berry patch GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Procedural variation seed offset.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_soil_ridge(
    name: str,
    length: float,
    width: float,
    height: float,
    loc: tuple[float, float, float],
    rng: random.Random,
    mat: bpy.types.Material,
    segs_x: int = 16,
    segs_y: int = 8,
) -> bpy.types.Object:
    """Rounded raised garden row mound along X with soft organic clod wobble."""
    bm = bmesh.new()
    grid: list[list[bmesh.types.BMVert]] = []
    phase = rng.uniform(0.0, math.tau)
    for ix in range(segs_x + 1):
        u = ix / segs_x
        x = (u - 0.5) * length
        # Gently taper row ends down into the bed so ridges look hand-raked
        end_taper = math.sin(min(1.0, max(0.0, u)) * math.pi) ** 0.42
        row: list[bmesh.types.BMVert] = []
        for iy in range(segs_y + 1):
            v = iy / segs_y
            y = (v - 0.5) * width
            arch = math.sin(v * math.pi)
            wob = 0.004 * math.sin(u * 13.0 + phase) + 0.003 * math.cos(v * 9.0 + u * 7.0)
            z = max(0.0, height * (arch ** 0.72) * end_taper + wob * arch)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for ix in range(segs_x):
        for iy in range(segs_y):
            bm.faces.new((
                grid[ix][iy],
                grid[ix + 1][iy],
                grid[ix + 1][iy + 1],
                grid[ix][iy + 1],
            ))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    return link_obj(obj)


def _create_leaf_blade(
    bm: bmesh.types.BMesh,
    origin: Vector,
    yaw: float,
    pitch: float,
    length: float,
    width: float,
    cup: float,
) -> None:
    """Append a gently curved, cupped botanical strawberry/berry leaf blade into bm."""
    # Spine runs along local +X, width along +Y, arch/cup along +Z
    stations = [
        (0.00, 0.000, 0.000),
        (0.28, width * 0.46, length * 0.09),
        (0.62, width * 0.52, length * 0.11),
        (0.86, width * 0.28, length * 0.05),
        (1.00, 0.000, -length * 0.03),
    ]
    rot = Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "Y")

    def xform(lx: float, ly: float, lz: float) -> Vector:
        return origin + (rot @ Vector((lx, ly, lz)))

    center_verts = []
    left_verts = []
    right_verts = []
    for t, hw, arch_z in stations:
        lx = t * length
        if hw <= 1e-4:
            v = bm.verts.new(xform(lx, 0.0, arch_z))
            center_verts.append(v)
            left_verts.append(v)
            right_verts.append(v)
        else:
            center_verts.append(bm.verts.new(xform(lx, 0.0, arch_z - cup * 0.45)))
            left_verts.append(bm.verts.new(xform(lx, hw, arch_z + cup)))
            right_verts.append(bm.verts.new(xform(lx, -hw, arch_z + cup)))

    for i in range(len(stations) - 1):
        c0, c1 = center_verts[i], center_verts[i + 1]
        l0, l1 = left_verts[i], left_verts[i + 1]
        r0, r1 = right_verts[i], right_verts[i + 1]
        # Left half
        if l0 != c0 and l1 != c1:
            bm.faces.new((c0, c1, l1, l0))
        elif l0 == c0 and l1 != c1:
            bm.faces.new((c0, c1, l1))
        elif l0 != c0 and l1 == c1:
            bm.faces.new((c0, c1, l0))
        # Right half
        if r0 != c0 and r1 != c1:
            bm.faces.new((c0, r0, r1, c1))
        elif r0 == c0 and r1 != c1:
            bm.faces.new((c0, r1, c1))
        elif r0 != c0 and r1 == c1:
            bm.faces.new((c0, r0, c1))


def _create_plant_rosette(
    name: str,
    loc: tuple[float, float, float],
    scale: float,
    rng: random.Random,
    leaf_mat: bpy.types.Material,
    leaf_light_mat: bpy.types.Material,
    petal_mat: bpy.types.Material,
    core_mat: bpy.types.Material,
    has_blossom: bool = False,
) -> list[bpy.types.Object]:
    """Sculpted strawberry/berry plant rosette: lower wide fan + upper young crown leaves."""
    objs: list[bpy.types.Object] = []
    base = Vector(loc)

    # Outer mature leaves fanning gracefully low over the soil ridge
    bm_outer = bmesh.new()
    n_outer = 5 + rng.randint(0, 1)
    start_yaw = rng.uniform(0.0, math.tau)
    for i in range(n_outer):
        yaw = start_yaw + (i / n_outer) * math.tau + rng.uniform(-0.18, 0.18)
        pitch = rng.uniform(0.10, 0.28)
        length = (0.095 + rng.uniform(-0.012, 0.016)) * scale
        width = (0.068 + rng.uniform(-0.008, 0.010)) * scale
        _create_leaf_blade(bm_outer, Vector((0.0, 0.0, 0.014 * scale)), yaw, pitch, length, width, 0.010 * scale)
    bmesh.ops.recalc_face_normals(bm_outer, faces=bm_outer.faces)
    m_outer = bpy.data.meshes.new(f"{name}_Outer")
    bm_outer.to_mesh(m_outer)
    bm_outer.free()
    smooth_shade(m_outer)
    o_outer = bpy.data.objects.new(f"{name}_Outer", m_outer)
    o_outer.location = base
    o_outer.data.materials.append(leaf_mat)
    objs.append(link_obj(o_outer))

    # Inner sunlit young leaves rising slightly at the crown
    bm_inner = bmesh.new()
    n_inner = 3 + rng.randint(0, 1)
    inner_start = start_yaw + math.pi / n_outer + rng.uniform(-0.2, 0.2)
    for i in range(n_inner):
        yaw = inner_start + (i / n_inner) * math.tau + rng.uniform(-0.2, 0.2)
        pitch = rng.uniform(-0.34, -0.14)
        length = (0.072 + rng.uniform(-0.01, 0.01)) * scale
        width = (0.052 + rng.uniform(-0.006, 0.008)) * scale
        _create_leaf_blade(bm_inner, Vector((0.0, 0.0, 0.022 * scale)), yaw, pitch, length, width, 0.009 * scale)
    bmesh.ops.recalc_face_normals(bm_inner, faces=bm_inner.faces)
    m_inner = bpy.data.meshes.new(f"{name}_Inner")
    bm_inner.to_mesh(m_inner)
    bm_inner.free()
    smooth_shade(m_inner)
    o_inner = bpy.data.objects.new(f"{name}_Inner", m_inner)
    o_inner.location = base
    o_inner.data.materials.append(leaf_light_mat)
    objs.append(link_obj(o_inner))

    if has_blossom:
        # Dainty 5-petal cream strawberry flower hovering gently above the crown
        ang = rng.uniform(0.0, math.tau)
        b_pos = base + Vector((math.cos(ang) * 0.024 * scale, math.sin(ang) * 0.024 * scale, 0.058 * scale))
        bm_f = bmesh.new()
        for i in range(5):
            pa = (i / 5.0) * math.tau
            _create_leaf_blade(
                bm_f,
                Vector((0.0, 0.0, 0.0)),
                pa,
                -0.12,
                0.026 * scale,
                0.020 * scale,
                0.002 * scale,
            )
        bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
        m_f = bpy.data.meshes.new(f"{name}_Blossom")
        bm_f.to_mesh(m_f)
        bm_f.free()
        smooth_shade(m_f)
        o_f = bpy.data.objects.new(f"{name}_Blossom", m_f)
        o_f.location = b_pos
        o_f.rotation_euler = (rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), 0.0)
        o_f.data.materials.append(petal_mat)
        objs.append(link_obj(o_f))

        core = create_pebble(
            f"{name}_Core",
            (0.009 * scale, 0.009 * scale, 0.007 * scale),
            (b_pos.x, b_pos.y, b_pos.z + 0.003 * scale),
            mat=core_mat,
            subdiv=1,
            jitter=0.0,
            flatten_bottom=None,
        )
        objs.append(core)

    return objs


def _create_berry_teardrop(
    name: str,
    loc: tuple[float, float, float],
    rot: tuple[float, float, float],
    radius: float,
    length: float,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Softly tapered plump strawberry/berry profile (not a toy sphere)."""
    bm = bmesh.new()
    rings = [
        (-0.50 * length, 0.00),
        (-0.34 * length, 0.56 * radius),
        (-0.08 * length, 0.96 * radius),
        (0.22 * length, 1.00 * radius),
        (0.42 * length, 0.68 * radius),
        (0.50 * length, 0.00),
    ]
    segs = 8
    ring_verts: list[bmesh.types.BMVert | list[bmesh.types.BMVert]] = []
    for rz, rr in rings:
        if rr <= 1e-5:
            ring_verts.append(bm.verts.new((0.0, 0.0, rz)))
        else:
            rv = []
            for i in range(segs):
                a = (i / segs) * math.tau
                rv.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, rz)))
            ring_verts.append(rv)

    for ri in range(len(rings) - 1):
        r0, r1 = ring_verts[ri], ring_verts[ri + 1]
        if isinstance(r0, bmesh.types.BMVert) and isinstance(r1, list):
            for i in range(segs):
                bm.faces.new((r0, r1[(i + 1) % segs], r1[i]))
        elif isinstance(r0, list) and isinstance(r1, bmesh.types.BMVert):
            for i in range(segs):
                bm.faces.new((r0[i], r0[(i + 1) % segs], r1))
        elif isinstance(r0, list) and isinstance(r1, list):
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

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


def build_berry_patch(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(5200 + variant * 137)
    reset_scene()

    root = create_root("BerryPatchRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    soil_mat = get_mat("GardenSoil")
    soil_dark_mat = get_mat("GardenSoilDark")
    oak_mat = get_mat("Oak")
    oak_light_mat = get_mat("OakLight")
    leaf_mat = get_mat("CropLeaf")
    leaf_light_mat = get_mat("CropLeafLight")
    berry_mat = get_mat("GardenBerry")
    berry_bright_mat = get_mat("GardenBerryBright")
    blossom_mat = get_mat("BlossomCream")
    flower_b_mat = get_mat("FlowerB")
    stone_mat = get_mat("StoneB")

    # 1. Low tilled garden bed base (dark furrow floor resting flush on z=0)
    bed_w = 0.72
    bed_d = 0.64
    base_floor = create_rounded_box(
        "SoilFloor",
        (bed_w - 0.03, bed_d - 0.03, 0.044),
        loc=(0.0, 0.0, 0.022),
        bevel=0.014,
        segs=1,
        mat=soil_dark_mat,
        jitter=0.004,
        rng=rng,
    )
    add(base_floor)

    # 2. Low hand-hewn oak border timbers (ankle-high frame, ~0.072m tall — cozy, never a box house)
    plank_h = 0.068
    plank_t = 0.042
    frame_specs = [
        ("BoardBack",  (bed_w + 0.03, plank_t, plank_h), (0.0,  bed_d * 0.5, plank_h * 0.48), (0.02, 0.01, -0.018), oak_mat),
        ("BoardFront", (bed_w + 0.02, plank_t, plank_h * 0.92), (0.0, -bed_d * 0.5, plank_h * 0.44), (-0.015, -0.012, 0.014), oak_light_mat),
        ("BoardLeft",  (plank_t, bed_d + 0.02, plank_h * 0.96), (-bed_w * 0.5, 0.0, plank_h * 0.46), (0.01, -0.02, 0.016), oak_light_mat),
        ("BoardRight", (plank_t, bed_d + 0.02, plank_h * 0.94), ( bed_w * 0.5, 0.0, plank_h * 0.45), (-0.01, 0.018, -0.012), oak_mat),
    ]
    for name, size, loc, rot, mat in frame_specs:
        add(create_rounded_box(name, size, loc=loc, rot=rot, bevel=0.010, segs=1, mat=mat, jitter=0.005, rng=rng))

    # Stubby crooked corner pegs anchoring the low raised bed into the meadow
    for idx, (px, py) in enumerate([
        (-bed_w * 0.5, -bed_d * 0.5),
        ( bed_w * 0.5, -bed_d * 0.5),
        (-bed_w * 0.5,  bed_d * 0.5),
        ( bed_w * 0.5,  bed_d * 0.5),
    ]):
        peg_h = 0.115 + rng.uniform(-0.008, 0.014)
        add(create_cyl(
            f"CornerPeg_{idx}",
            0.028,
            0.023,
            peg_h,
            verts=7,
            loc=(px, py, peg_h * 0.47),
            rot=(rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(0.0, math.tau)),
            mat=oak_mat if idx % 2 == 0 else oak_light_mat,
        ))

    # 3. Three neat parallel raised dark-soil rows (running along X so all 3 ridges face SE camera)
    row_ys = [0.19, 0.00, -0.19]
    for ri, ry in enumerate(row_ys):
        add(_create_soil_ridge(
            f"SoilRow_{ri}",
            length=0.62,
            width=0.125,
            height=0.064,
            loc=(0.0, ry, 0.036),
            rng=rng,
            mat=soil_mat,
            segs_x=14,
            segs_y=6,
        ))

    # 4. Sculpted leafy strawberry/berry rosettes neatly planted in a 4x3 grid + nestled teardrop berries
    plant_layout = [
        # Back row (4 plants)
        (-0.22, 0.19, 0.96, False),
        (-0.07, 0.19, 1.04, True),
        ( 0.08, 0.19, 0.98, False),
        ( 0.22, 0.19, 0.94, False),
        # Middle row (4 plants)
        (-0.22, 0.00, 1.00, False),
        (-0.07, 0.00, 1.06, False),
        ( 0.08, 0.00, 1.02, True),
        ( 0.22, 0.00, 0.96, False),
        # Front row (4 plants)
        (-0.22, -0.19, 1.02, True),
        (-0.07, -0.19, 1.04, False),
        ( 0.08, -0.19, 0.98, False),
        ( 0.22, -0.19, 0.96, False),
    ]

    for idx, (px, py, sc, has_blossom) in enumerate(plant_layout):
        pz = 0.086
        jitter_x = rng.uniform(-0.012, 0.012)
        jitter_y = rng.uniform(-0.010, 0.010)
        p_pos = (px + jitter_x, py + jitter_y, pz)
        for obj in _create_plant_rosette(
            f"Plant_{idx}",
            p_pos,
            sc * 0.86,
            rng,
            leaf_mat,
            leaf_light_mat,
            blossom_mat,
            flower_b_mat,
            has_blossom=has_blossom,
        ):
            add(obj)

        # Nestle 3 softly sculpted ruby berries on the soil ridge peeking out around each rosette
        base_angle = -math.pi * 0.5 + rng.uniform(-0.35, 0.35)  # Bias forward toward SE camera (-Y)
        for bi in range(3):
            ba = base_angle + (bi - 1) * 1.15 + rng.uniform(-0.2, 0.2)
            dist = (0.068 + rng.uniform(-0.006, 0.012)) * sc
            bx = p_pos[0] + math.cos(ba) * dist
            by = p_pos[1] + math.sin(ba) * dist
            bz = 0.084 + rng.uniform(-0.005, 0.008)
            r_b = rng.uniform(0.021, 0.026)
            l_b = r_b * rng.uniform(2.1, 2.4)
            tilt_x = math.sin(ba) * 0.95
            tilt_y = -math.cos(ba) * 0.95
            add(_create_berry_teardrop(
                f"Berry_{idx}_{bi}",
                (bx, by, bz),
                (tilt_x, tilt_y, rng.uniform(-0.3, 0.3)),
                r_b,
                l_b,
                berry_bright_mat if bi == 1 else berry_mat,
            ))

    # 5. Small soft rounded garden stones grounding the outer front-left & back-left timber edge
    for si, (sx, sy, sscale) in enumerate([
        (-0.37, -0.21, (0.052, 0.040, 0.032)),
        (-0.35, -0.10, (0.036, 0.030, 0.024)),
        (-0.36,  0.22, (0.048, 0.038, 0.030)),
    ]):
        add(create_pebble(
            f"EdgeStone_{si}",
            sscale,
            (sx, sy, sscale[2] * 0.42),
            rot=(0.0, 0.0, rng.uniform(0.0, math.tau)),
            mat=stone_mat,
            subdiv=1,
            jitter=0.14,
            flatten_bottom=0.55,
            rng=rng,
        ))

    return root


def main() -> None:
    args = parse_args()
    build_berry_patch(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
