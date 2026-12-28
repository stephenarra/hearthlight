"""
Hearthlight procedural central village Hearth brazier landmark (Blender 5.3.1).

Run headless:
  Blender --background --python assets/blender/landmarks/hearth.py -- [--variant 0] [--skip-preview]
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

ASSET_ID = "hearth"
ASSET_CLASS = "landmark"


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build Hearthlight Hearth landmark GLB.")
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
    r = rng if rng is not None else random.Random(3041)
    bm = bmesh.new()
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    verts = [
        bm.verts.new((sx, 0.0, 0.0)),
        bm.verts.new((-sx, 0.0, 0.0)),
        bm.verts.new((0.0, sy, 0.0)),
        bm.verts.new((0.0, -sy, 0.0)),
        bm.verts.new((0.0, 0.0, sz)),
        bm.verts.new((0.0, 0.0, -sz * 0.55)),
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


def _create_disc_pad(
    name: str,
    radius: float,
    height: float,
    z_base: float,
    segs: int,
    mat: bpy.types.Material,
    bevel_top: float = 0.025,
) -> bpy.types.Object:
    """Flat-bottomed circular stone/meadow pad resting flush on z_base."""
    bm = bmesh.new()
    top_center = bm.verts.new((0.0, 0.0, height))
    bot_center = bm.verts.new((0.0, 0.0, 0.0))
    ring_top = []
    ring_bot = []
    top_r = max(0.01, radius - bevel_top)
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring_top.append(bm.verts.new((ca * top_r, sa * top_r, height)))
        ring_bot.append(bm.verts.new((ca * radius, sa * radius, 0.0)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_center, ring_top[i], ring_top[ni]))
        bm.faces.new((ring_top[i], ring_bot[i], ring_bot[ni], ring_top[ni]))
        bm.faces.new((bot_center, ring_bot[ni], ring_bot[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (0.0, 0.0, z_base)
    obj.data.materials.append(mat)
    return link_obj(obj)


def _sample_bezier(controls: list[Vector], steps: int = 12) -> list[Vector]:
    """Sample a smooth curve through control points using De Casteljau's algorithm."""
    out: list[Vector] = []
    n = len(controls)
    for i in range(steps + 1):
        t = i / steps
        pts = [p.copy() for p in controls]
        for k in range(1, n):
            for j in range(n - k):
                pts[j] = pts[j].lerp(pts[j + 1], t)
        out.append(pts[0])
    return out


def _create_tube_along_points(
    name: str,
    points: list[Vector],
    radii: list[float],
    radial_segs: int = 8,
    mat: bpy.types.Material | None = None,
    cap_start: bool = True,
    cap_end: bool = True,
) -> bpy.types.Object:
    """Sweep a smooth tapered circular cross-section along a 3D polyline."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    prev_n: Vector | None = None

    for idx, p in enumerate(points):
        if idx == 0:
            tangent = (points[1] - points[0]).normalized()
        elif idx == len(points) - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[idx + 1] - points[idx - 1]).normalized()

        if prev_n is None:
            ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.9 else Vector((1.0, 0.0, 0.0))
            n = tangent.cross(ref).normalized()
        else:
            proj = prev_n - tangent * prev_n.dot(tangent)
            if proj.length < 1e-5:
                ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.9 else Vector((1.0, 0.0, 0.0))
                n = tangent.cross(ref).normalized()
            else:
                n = proj.normalized()
        b = tangent.cross(n).normalized()
        prev_n = n

        r = float(radii[idx])
        ring = []
        for s in range(radial_segs):
            ang = (s / radial_segs) * math.tau
            offset = (n * math.cos(ang) + b * math.sin(ang)) * r
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(radial_segs):
            ns = (s + 1) % radial_segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][ns], rings[i][ns]))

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
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_torus_ring(
    name: str,
    major_r: float,
    minor_r: float,
    loc: tuple[float, float, float],
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    major_segs: int = 20,
    minor_segs: int = 8,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a clean game-budget torus ring."""
    bm = bmesh.new()
    rings = []
    for i in range(major_segs):
        a = (i / major_segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(minor_segs):
            b = (j / minor_segs) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            r = major_r + minor_r * cb
            ring.append(bm.verts.new((ca * r, sa * r, minor_r * sb)))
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
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj)


def _create_flame_tongue(
    name: str,
    height: float,
    radius_xy: float,
    lean_x: float,
    lean_y: float,
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    radial_segs: int = 8,
    height_segs: int = 6,
    twist: float = 0.0,
) -> bpy.types.Object:
    """Sculpted stylized teardrop flame tongue with gentle S-curve lean."""
    bm = bmesh.new()
    rings = []
    base_v = bm.verts.new((0.0, 0.0, 0.0))

    for ih in range(1, height_segs):
        t = ih / height_segs
        # Plump belly around t=0.28, gracefully tapering to a sharp ember lick at t=1.0.
        profile = math.sin(math.pow(t, 0.62) * math.pi) * (1.0 - 0.18 * t)
        rx = radius_xy * profile
        ry = radius_xy * profile * 0.86
        cx = lean_x * (t * t) + math.sin(t * math.pi * 1.4) * radius_xy * 0.16
        cy = lean_y * (t * t) + math.cos(t * math.pi * 1.2) * radius_xy * 0.08
        cz = t * height
        ang_off = twist * t
        ring = []
        for ir in range(radial_segs):
            a = (ir / radial_segs) * math.tau + ang_off
            flute = 1.0 + 0.09 * math.sin(a * 3.0) * (1.0 - t)
            ring.append(
                bm.verts.new((cx + math.cos(a) * rx * flute, cy + math.sin(a) * ry * flute, cz))
            )
        rings.append(ring)

    tip_v = bm.verts.new((lean_x * 1.15, lean_y * 1.15, height))

    # Bottom fan
    for ir in range(radial_segs):
        nr = (ir + 1) % radial_segs
        bm.faces.new((base_v, rings[0][nr], rings[0][ir]))
    # Body quads
    for ih in range(len(rings) - 1):
        for ir in range(radial_segs):
            nr = (ir + 1) % radial_segs
            bm.faces.new((rings[ih][ir], rings[ih][nr], rings[ih + 1][nr], rings[ih + 1][ir]))
    # Tip fan
    last = rings[-1]
    for ir in range(radial_segs):
        nr = (ir + 1) % radial_segs
        bm.faces.new((last[ir], last[nr], tip_v))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.data.materials.append(mat)
    return link_obj(obj)


def build_hearth(variant: int = 0) -> bpy.types.Object:
    rng = random.Random(3041 + variant)
    reset_scene()

    # Palette-driven Principled BSDF materials (zero hardcoded colors!).
    mat_stone_a = get_mat("StoneA")
    mat_stone_b = get_mat("StoneB")
    mat_stone_c = get_mat("StoneC")
    mat_brick_a = get_mat("BrickA")
    mat_brick_b = get_mat("BrickB")
    mat_oak = get_mat("Oak")
    mat_oak_light = get_mat("OakLight")
    mat_iron = get_mat("Iron")
    mat_brass = get_mat("Brass")
    mat_moss = get_mat("Moss")
    mat_moss_lt = get_mat("MossLight")
    mat_flower_a = get_mat("FlowerA")
    mat_flower_b = get_mat("FlowerB")
    mat_dark = get_mat("RecessDark")
    mat_window = get_mat("WindowGlow")
    mat_lantern = get_mat("LanternGlow")
    mat_grass = get_mat("GrassBase")

    stone_mats = [mat_stone_a, mat_stone_b, mat_stone_c]

    root = create_root("HearthRoot")

    def add(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = root
        return obj

    # ------------------------------------------------------------------
    # 1. Circular stepped mossy flagstone terrace base (seated on z = 0.0)
    # ------------------------------------------------------------------
    add(_create_disc_pad("TerraceGrassBase", 0.435, 0.026, 0.0, 24, mat_grass, bevel_top=0.03))
    add(_create_disc_pad("TerraceStepInner", 0.340, 0.056, 0.012, 22, mat_stone_c, bevel_top=0.02))

    # Outer ring of wide chunky flagstones
    outer_n = 14
    for i in range(outer_n):
        ang = (i / outer_n) * math.tau + rng.uniform(-0.04, 0.04)
        rad = 0.378 + rng.uniform(-0.010, 0.008)
        fx = math.cos(ang) * rad
        fy = math.sin(ang) * rad
        add(
            create_rounded_box(
                f"FlagOuter_{i}",
                (rng.uniform(0.088, 0.112), rng.uniform(0.118, 0.145), rng.uniform(0.036, 0.046)),
                (fx, fy, 0.022 + rng.uniform(-0.003, 0.003)),
                (rng.uniform(-0.025, 0.025), rng.uniform(-0.025, 0.025), ang),
                bevel=0.010,
                segs=1,
                mat=stone_mats[(i + variant) % len(stone_mats)],
                jitter=0.002,
                rng=rng,
            )
        )

    # Inner raised flagstone rim
    inner_n = 12
    for i in range(inner_n):
        ang = ((i + 0.5) / inner_n) * math.tau + rng.uniform(-0.04, 0.04)
        rad = 0.308 + rng.uniform(-0.006, 0.006)
        fx = math.cos(ang) * rad
        fy = math.sin(ang) * rad
        add(
            create_rounded_box(
                f"FlagInner_{i}",
                (rng.uniform(0.072, 0.090), rng.uniform(0.116, 0.136), 0.040),
                (fx, fy, 0.056 + rng.uniform(-0.002, 0.002)),
                (rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), ang),
                bevel=0.009,
                segs=1,
                mat=stone_mats[(i + 1) % len(stone_mats)],
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 2. Heroic circular stone-and-brick raised hearth brazier rim
    # ------------------------------------------------------------------
    rim_r = 0.256
    # Watertight recessed inner masonry drum
    add(_create_disc_pad("BrazierDrum", 0.246, 0.148, 0.062, 20, mat_stone_c, bevel_top=0.008))

    # Two staggered courses of hand-stacked fieldstones
    for row in range(2):
        rz = 0.104 + row * 0.062
        count = 11 + row
        for i in range(count):
            ang = ((i + row * 0.5) / count) * math.tau + rng.uniform(-0.03, 0.03)
            sr = rim_r + rng.uniform(-0.006, 0.007)
            sx = math.cos(ang) * sr
            sy = math.sin(ang) * sr
            add(
                create_pebble(
                    f"RimStone_{row}_{i}",
                    (rng.uniform(0.044, 0.054), rng.uniform(0.066, 0.078), rng.uniform(0.034, 0.040)),
                    (sx, sy, rz + rng.uniform(-0.003, 0.003)),
                    (rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), ang),
                    mat=rng.choice(stone_mats),
                    subdiv=0,
                    jitter=0.12,
                    flatten_bottom=0.6,
                    rng=rng,
                )
            )

    # Hand-forged iron tension hoop + brass rivets around the stone wall
    add(_create_torus_ring("IronTensionHoop", 0.284, 0.011, (0.0, 0.0, 0.136), major_segs=22, minor_segs=6, mat=mat_iron))
    for i in range(6):
        ang = (i / 6) * math.tau + math.pi / 6
        add(
            create_pebble(
                f"HoopRivet_{i}",
                (0.012, 0.012, 0.012),
                (math.cos(ang) * 0.295, math.sin(ang) * 0.295, 0.136),
                mat=mat_brass,
                subdiv=0,
                jitter=0.0,
                flatten_bottom=None,
            )
        )

    # Warm terracotta brick coping ring crowning the hearth rim
    coping_n = 14
    for i in range(coping_n):
        ang = (i / coping_n) * math.tau
        cr = 0.244 + rng.uniform(-0.003, 0.003)
        bx = math.cos(ang) * cr
        by = math.sin(ang) * cr
        add(
            create_rounded_box(
                f"CopingBrick_{i}",
                (0.088, 0.104, 0.042),
                (bx, by, 0.212 + rng.uniform(-0.002, 0.002)),
                (rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), ang),
                bevel=0.008,
                segs=1,
                mat=mat_brick_a if i % 2 == 0 else mat_brick_b,
                rng=rng,
            )
        )

    # ------------------------------------------------------------------
    # 3. Dark soot ember bed + glowing coals + crisscrossed oak logs
    # ------------------------------------------------------------------
    add(
        create_pebble(
            "SootEmberBed",
            (0.228, 0.228, 0.056),
            (0.0, 0.0, 0.194),
            mat=mat_dark,
            subdiv=1,
            jitter=0.05,
            flatten_bottom=0.5,
            rng=rng,
        )
    )

    # Glowing ember coals nestled across the soot mound
    for i in range(12):
        ang = (i / 12) * math.tau + rng.uniform(-0.18, 0.18)
        er = rng.uniform(0.032, 0.155)
        add(
            create_pebble(
                f"EmberCoal_{i}",
                (rng.uniform(0.017, 0.028), rng.uniform(0.015, 0.025), rng.uniform(0.011, 0.017)),
                (math.cos(ang) * er, math.sin(ang) * er, 0.232 + rng.uniform(-0.006, 0.008)),
                (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), ang),
                mat=mat_lantern if i % 3 == 0 else mat_window,
                subdiv=0,
                jitter=0.18,
                rng=rng,
            )
        )

    # Crisscrossed charred oak firewood logs leaning inward teepee-style
    log_n = 5
    for i in range(log_n):
        ang = (i / log_n) * math.tau + 0.22 + rng.uniform(-0.14, 0.14)
        tilt = math.radians(52 + rng.uniform(-5, 6))
        dist = 0.092
        lx = math.cos(ang) * dist
        ly = math.sin(ang) * dist
        lz = 0.258 + rng.uniform(-0.008, 0.008)
        rot_m = Matrix.Rotation(ang, 3, "Z") @ Matrix.Rotation(-tilt, 3, "Y")
        euler = rot_m.to_euler()
        add(
            create_cyl(
                f"FireLog_{i}",
                0.026,
                0.020,
                0.245,
                verts=7,
                loc=(lx, ly, lz),
                rot=(euler.x, euler.y, euler.z),
                mat=mat_oak if i % 2 == 0 else mat_oak_light,
            )
        )

    # ------------------------------------------------------------------
    # 4. Separate animated flame mesh group: ANIM_flame
    #    Pivoted at fire center so Three.js can flicker/scale it smoothly.
    # ------------------------------------------------------------------
    flame_pivot_z = 0.236
    anim_flame = bpy.data.objects.new("ANIM_flame", None)
    anim_flame.empty_display_type = "PLAIN_AXES"
    anim_flame.empty_display_size = 0.08
    anim_flame.location = (0.0, 0.0, flame_pivot_z)
    add(link_obj(anim_flame))

    def add_flame(obj: bpy.types.Object) -> bpy.types.Object:
        obj.parent = anim_flame
        return obj

    breeze_x = 0.018 * math.cos(variant * 1.1)
    breeze_y = 0.012 * math.sin(variant * 1.1)

    # Core heroic flame tongue
    add_flame(
        _create_flame_tongue(
            "FlameCore",
            height=0.305,
            radius_xy=0.068,
            lean_x=breeze_x,
            lean_y=breeze_y,
            loc=(0.0, 0.0, 0.0),
            mat=mat_lantern,
            radial_segs=10,
            height_segs=7,
            twist=0.45,
        )
    )
    # 3 enveloping warm amber outer flame tongues splayed slightly for dynamic silhouette
    for i in range(3):
        ang = (i / 3) * math.tau + 0.4 + rng.uniform(-0.15, 0.15)
        ox = math.cos(ang) * 0.056
        oy = math.sin(ang) * 0.056
        add_flame(
            _create_flame_tongue(
                f"FlameMid_{i}",
                height=rng.uniform(0.185, 0.225),
                radius_xy=rng.uniform(0.048, 0.056),
                lean_x=math.cos(ang) * 0.032 + breeze_x * 0.6,
                lean_y=math.sin(ang) * 0.032 + breeze_y * 0.6,
                loc=(ox, oy, -0.006),
                mat=mat_window,
                radial_segs=8,
                height_segs=6,
                twist=-0.35 + i * 0.28,
            )
        )
    # 2 tiny dancing side licks
    for i in range(2):
        ang = math.pi * (0.28 + i * 1.05) + rng.uniform(-0.2, 0.2)
        ox = math.cos(ang) * 0.088
        oy = math.sin(ang) * 0.088
        add_flame(
            _create_flame_tongue(
                f"FlameLick_{i}",
                height=rng.uniform(0.115, 0.145),
                radius_xy=0.033,
                lean_x=math.cos(ang) * 0.040,
                lean_y=math.sin(ang) * 0.040,
                loc=(ox, oy, -0.004),
                mat=mat_lantern if i == 0 else mat_window,
                radial_segs=7,
                height_segs=5,
                twist=0.25,
            )
        )

    # ------------------------------------------------------------------
    # 5. Ornate wrought-iron tripod arch, hanging brass ring & twin lanterns
    #    Legs at 90° (back), 210° (front-left), 330° (front-right) so the
    #    front (-Y) silhouette is wide open and frames the heroic flame.
    # ------------------------------------------------------------------
    apex_z = 0.725
    leg_angles = [math.radians(90), math.radians(210), math.radians(330)]
    for idx, ang in enumerate(leg_angles):
        ca, sa = math.cos(ang), math.sin(ang)
        leg_ctrl = [
            Vector((ca * 0.270, sa * 0.270, 0.218)),
            Vector((ca * 0.300, sa * 0.300, 0.380)),
            Vector((ca * 0.235, sa * 0.235, 0.560)),
            Vector((ca * 0.115, sa * 0.115, 0.675)),
            Vector((ca * 0.016, sa * 0.016, apex_z)),
        ]
        pts = _sample_bezier(leg_ctrl, steps=12)
        rads = [0.016 - (i / (len(pts) - 1)) * 0.007 for i in range(len(pts))]
        add(_create_tube_along_points(f"TripodLeg_{idx}", pts, rads, radial_segs=8, mat=mat_iron))

        # Forged footing bracket sitting on the coping ring
        add(
            create_rounded_box(
                f"LegFoot_{idx}",
                (0.052, 0.044, 0.024),
                (ca * 0.268, sa * 0.268, 0.232),
                (0.0, 0.0, ang),
                bevel=0.005,
                segs=1,
                mat=mat_brass,
            )
        )
        # Decorative brass knuckle collar midway up the arch (on exact curve point)
        collar_pt = pts[5]
        add(
            create_pebble(
                f"LegCollar_{idx}",
                (0.022, 0.022, 0.016),
                (collar_pt.x, collar_pt.y, collar_pt.z),
                mat=mat_brass,
                subdiv=0,
                jitter=0.0,
                flatten_bottom=None,
            )
        )

    # Forged apex crown, finial & hanging brass halo ring above the flame
    add(create_cyl("ApexCollar", 0.042, 0.036, 0.036, verts=8, loc=(0.0, 0.0, apex_z - 0.010), mat=mat_iron))
    add(create_cyl("ApexSpire", 0.022, 0.004, 0.088, verts=8, loc=(0.0, 0.0, apex_z + 0.050), mat=mat_brass))
    add(
        create_pebble(
            "ApexOrb",
            (0.024, 0.024, 0.024),
            (0.0, 0.0, apex_z + 0.022),
            mat=mat_brass,
            subdiv=1,
            jitter=0.0,
            flatten_bottom=None,
        )
    )
    # Chain rod + suspended ornate brass ring floating gracefully above the fire tip
    add(create_cyl("RingRod", 0.006, 0.006, 0.072, verts=6, loc=(0.0, 0.0, apex_z - 0.062), mat=mat_iron))
    add(_create_torus_ring("HangingBrassRing", 0.095, 0.010, (0.0, 0.0, 0.618), major_segs=18, minor_segs=6, mat=mat_brass))
    for i in range(4):
        a = (i / 4) * math.tau + math.pi * 0.25
        add(
            create_pebble(
                f"RingStud_{i}",
                (0.014, 0.014, 0.014),
                (math.cos(a) * 0.095, math.sin(a) * 0.095, 0.606),
                mat=mat_brass,
                subdiv=0,
                jitter=0.0,
                flatten_bottom=None,
            )
        )

    # Twin curved wrought-iron shepherd hooks + tiny hanging lanterns on front-left & front-right legs
    for idx, ang in enumerate((math.radians(210), math.radians(330))):
        ca, sa = math.cos(ang), math.sin(ang)
        attach = _sample_bezier(
            [
                Vector((ca * 0.270, sa * 0.270, 0.218)),
                Vector((ca * 0.300, sa * 0.300, 0.380)),
                Vector((ca * 0.235, sa * 0.235, 0.560)),
                Vector((ca * 0.115, sa * 0.115, 0.675)),
                Vector((ca * 0.016, sa * 0.016, apex_z)),
            ],
            steps=12,
        )[5]
        hook_ctrl = [
            attach,
            Vector((ca * 0.305, sa * 0.305, attach.z + 0.075)),
            Vector((ca * 0.365, sa * 0.365, attach.z + 0.072)),
            Vector((ca * 0.385, sa * 0.385, attach.z + 0.022)),
        ]
        hook_pts = _sample_bezier(hook_ctrl, steps=10)
        hook_rads = [0.009 - (i / (len(hook_pts) - 1)) * 0.003 for i in range(len(hook_pts))]
        add(_create_tube_along_points(f"LanternHook_{idx}", hook_pts, hook_rads, radial_segs=7, mat=mat_iron))

        tip = hook_pts[-1]
        lx, ly = tip.x, tip.y
        lz = tip.z - 0.064
        add(create_cyl(f"LanternChain_{idx}", 0.004, 0.004, 0.044, verts=5, loc=(lx, ly, tip.z - 0.020), mat=mat_iron))
        add(create_cyl(f"LanternCap_{idx}", 0.036, 0.012, 0.028, verts=6, loc=(lx, ly, lz + 0.026), mat=mat_iron))
        add(create_cyl(f"LanternGlass_{idx}", 0.024, 0.021, 0.048, verts=6, loc=(lx, ly, lz - 0.006), mat=mat_lantern))
        add(create_cyl(f"LanternBase_{idx}", 0.030, 0.016, 0.016, verts=6, loc=(lx, ly, lz - 0.036), mat=mat_iron))
        add(
            create_pebble(
                f"LanternFinial_{idx}",
                (0.010, 0.010, 0.012),
                (lx, ly, lz - 0.048),
                mat=mat_brass,
                subdiv=0,
                jitter=0.0,
                flatten_bottom=None,
            )
        )

    # ------------------------------------------------------------------
    # 6. Cozy storytelling micro-details around the base
    #    - 2 tiny curved timber/stone hearth benches flanking the fire
    #    - Stacked firewood bundle near back-right terrace
    #    - Mossy tufts & tiny warm wildflowers
    # ------------------------------------------------------------------
    def build_bench(label: str, center_ang: float) -> None:
        ca, sa = math.cos(center_ang), math.sin(center_ang)
        r_bench = 0.378
        bg = bpy.data.objects.new(f"Bench_{label}", None)
        bg.location = (ca * r_bench, sa * r_bench, 0.040)
        bg.rotation_euler = (0.0, 0.0, center_ang + math.pi * 0.5)
        add(link_obj(bg))

        def ab(obj: bpy.types.Object) -> bpy.types.Object:
            obj.parent = bg
            return obj

        # Chunky stone leg supports
        for sx in (-0.072, 0.072):
            ab(
                create_rounded_box(
                    f"BenchLeg_{label}_{sx:.2f}",
                    (0.042, 0.056, 0.058),
                    (sx, 0.0, 0.028),
                    bevel=0.006,
                    segs=1,
                    mat=mat_stone_b,
                )
            )
        # Warm thick oak seat plank slightly canted for hand-carved feel
        ab(
            create_rounded_box(
                f"BenchSeat_{label}",
                (0.205, 0.076, 0.028),
                (0.0, 0.0, 0.064),
                bevel=0.006,
                segs=1,
                mat=mat_oak_light,
            )
        )
        # Subtle brass edge pins
        for sx in (-0.072, 0.072):
            ab(
                create_pebble(
                    f"BenchPin_{label}_{sx:.2f}",
                    (0.008, 0.008, 0.008),
                    (sx, 0.0, 0.079),
                    mat=mat_brass,
                    subdiv=0,
                    jitter=0.0,
                    flatten_bottom=None,
                )
            )

    # Flank left (-X, slightly forward) and right (+X, slightly forward)
    build_bench("L", math.radians(176))
    build_bench("R", math.radians(8))

    # Stacked spare firewood bundle tucked neatly tangent to the back-right terrace
    bundle_ang = math.radians(52)
    bg_x = math.cos(bundle_ang) * 0.358
    bg_y = math.sin(bundle_ang) * 0.358
    for row in range(2):
        cnt = 3 - row
        for i in range(cnt):
            offset_r = (i - (cnt - 1) * 0.5) * 0.036
            rx = math.cos(bundle_ang) * offset_r
            ry = math.sin(bundle_ang) * offset_r
            add(
                create_cyl(
                    f"SpareLog_{row}_{i}",
                    0.019,
                    0.017,
                    0.118,
                    verts=7,
                    loc=(bg_x + rx, bg_y + ry, 0.058 + row * 0.030),
                    rot=(math.pi * 0.5, 0.0, bundle_ang + rng.uniform(-0.06, 0.06)),
                    mat=mat_oak if (row + i) % 2 == 0 else mat_oak_light,
                )
            )

    # Mossy tuft clusters tucked along flagstone terrace seams
    moss_spots = [
        (math.radians(-62), 0.395),
        (math.radians(-118), 0.392),
        (math.radians(122), 0.388),
        (math.radians(74), 0.396),
        (math.radians(22), 0.402),
        (math.radians(-152), 0.394),
        (math.radians(-26), 0.312),
        (math.radians(146), 0.314),
    ]
    for idx, (ang, rad) in enumerate(moss_spots):
        mx = math.cos(ang) * rad
        my = math.sin(ang) * rad
        add(
            create_pebble(
                f"MossTuft_{idx}",
                (rng.uniform(0.032, 0.046), rng.uniform(0.026, 0.038), rng.uniform(0.015, 0.022)),
                (mx, my, 0.038 + (0.026 if rad < 0.34 else 0.0)),
                (0.0, 0.0, ang),
                mat=mat_moss if idx % 2 == 0 else mat_moss_lt,
                subdiv=0,
                jitter=0.20,
                rng=rng,
            )
        )

    # Tiny warm wildflowers brightening the terrace perimeter
    flower_spots = [
        (math.radians(-58), 0.405, mat_flower_b),
        (math.radians(-124), 0.402, mat_flower_a),
        (math.radians(128), 0.398, mat_flower_b),
        (math.radians(78), 0.404, mat_flower_a),
        (math.radians(-148), 0.402, mat_flower_b),
    ]
    for idx, (ang, rad, fmat) in enumerate(flower_spots):
        fx = math.cos(ang) * rad
        fy = math.sin(ang) * rad
        add(_create_tuft(f"FlowerLeaf_{idx}", (0.026, 0.022, 0.018), (fx, fy, 0.040), mat=mat_moss, jitter=0.18, rng=rng))
        add(_create_tuft(f"FlowerBloom_{idx}", (0.015, 0.015, 0.014), (fx, fy, 0.062), mat=fmat, jitter=0.10, rng=rng))

    # ------------------------------------------------------------------
    # 7. Sockets for Three.js FX / lighting halos
    # ------------------------------------------------------------------
    add_socket("halo_fire", (0.0, 0.0, 0.325), parent=root)
    add_socket("smoke", (0.0, 0.0, 0.585), parent=root)

    bpy.context.view_layer.update()
    return root


def main() -> None:
    args = parse_args()
    root = build_hearth(variant=args.variant)
    export_asset(ASSET_ID, ASSET_CLASS, root, variant=args.variant)
    render_asset_preview(ASSET_ID, skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
