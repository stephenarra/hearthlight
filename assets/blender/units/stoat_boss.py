"""
Unfaded Wood articulated rigged boss unit: Stoat Lantern-Thief Warlord (Blender 5.3.1).

Uses a rigid hierarchical ANIM_* Empty rig (NO vertex skinning / Armature modifier)
so Unfaded Wood's custom watercolor ShaderMaterial and ink outlines animate cleanly
with real glTF NLA AnimationClips: idle, walk, attack.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
    --python assets/blender/units/stoat_boss.py -- [--variant 0] [--skip-preview]
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import math
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
from mathutils import Euler, Vector

# Ensure assets/blender is importable when invoked by Blender directly.
BLENDER_ROOT = Path(__file__).resolve().parents[1]
if str(BLENDER_ROOT) not in sys.path:
    sys.path.insert(0, str(BLENDER_ROOT))

from _lib import (
    create_cyl,
    export_asset,
    get_mat,
    link_obj,
    render_asset_preview,
    reset_scene,
    ruffle_organic_meshes,
    smooth_shade,
)

ASSET_ID = "stoat_boss"
ASSET_CLASS = "unit"
FPS = 24


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Unfaded Wood Stoat Boss unit GLB.")
    parser.add_argument("--variant", type=int, default=0, help="Visual variant index.")
    parser.add_argument("--skip-preview", action="store_true", help="Skip EEVEE preview PNG.")
    return parser.parse_args(argv)


def _create_empty(
    name: str,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    parent: bpy.types.Object | None = None,
    display_size: float = 0.04,
) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = display_size
    empty.location = tuple(loc)
    empty.rotation_mode = "XYZ"
    if parent is not None:
        empty.parent = parent
    return link_obj(empty)


def _parent_mesh(obj: bpy.types.Object, parent: bpy.types.Object) -> bpy.types.Object:
    obj.parent = parent
    return obj


def _create_uv_sphere(
    name: str,
    scale: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    segments: int = 10,
    ring_count: int = 6,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=ring_count, radius=1.0)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_cone(
    name: str,
    r1: float,
    r2: float,
    depth: float,
    verts: int = 6,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    smooth: bool = False,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=True,
        segments=verts,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    bevel: float = 0.004,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    major_seg: int = 12,
    minor_seg: int = 5,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    scale: Sequence[float] = (1.0, 1.0, 1.0),
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(major_seg):
        theta = (2.0 * math.pi * i) / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring: list[bmesh.types.BMVert] = []
        for j in range(minor_seg):
            phi = (2.0 * math.pi * j) / minor_seg
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_radius + minor_radius * cp
            ring.append(
                bm.verts.new((r * ct * scale[0], r * st * scale[1], minor_radius * sp * scale[2]))
            )
        rings.append(ring)

    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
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
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_tube_along_points(
    name: str,
    points: Sequence[tuple[Vector, float, float]],
    ring_segs: int = 7,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    """Create a closed lofted tube along a sequence of (pos, rx, rz) points."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(points)
    for idx, (pos, rx, rz) in enumerate(points):
        if idx == 0:
            tangent = (points[1][0] - pos).normalized()
        elif idx == n - 1:
            tangent = (pos - points[-2][0]).normalized()
        else:
            tangent = (points[idx + 1][0] - points[idx - 1][0]).normalized()

        ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        normal = (ref - tangent * ref.dot(tangent)).normalized()
        side = tangent.cross(normal).normalized()

        ring: list[bmesh.types.BMVert] = []
        for s in range(ring_segs):
            ang = (2.0 * math.pi * s) / ring_segs
            offset = side * (math.cos(ang) * rx) + normal * (math.sin(ang) * rz)
            ring.append(bm.verts.new(pos + offset))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(ring_segs):
            ns = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        smooth_shade(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _create_boss_torso(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Broad, imposing V-tapered warlord torso centered on ANIM_body."""
    bm = bmesh.new()
    segs = 10
    rings_spec = [
        (-0.145, 0.072, 0.060, 0.008),   # lower hem / hip
        (-0.085, 0.105, 0.088, 0.004),   # waist
        (-0.025, 0.118, 0.096, 0.000),   # belt line
        (0.055, 0.142, 0.112, -0.006),   # broad ribcage
        (0.145, 0.156, 0.118, -0.010),   # imposing chest & shoulders
        (0.215, 0.092, 0.076, -0.012),   # thick hunched neck base
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for z, rx, ry, y_off in rings_spec:
        ring: list[bmesh.types.BMVert] = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            # Slightly squared front chest for armored look
            cs, sn = math.cos(ang), math.sin(ang)
            x = cs * rx
            y = sn * ry + y_off
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("StoatBossTorso")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("StoatBossTorso", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_tattered_cloak(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Sweeping jagged royal-bandit cape hanging behind ANIM_cloak (kept inside footprint)."""
    bm = bmesh.new()
    cols = 7
    rows = 5
    thickness = 0.014

    # Dramatic sawtooth tattered hem offsets per column
    hem_jags = [-0.045, 0.015, -0.060, -0.015, -0.055, 0.012, -0.042]

    outer_grid: list[list[bmesh.types.BMVert]] = []
    inner_grid: list[list[bmesh.types.BMVert]] = []

    for r in range(rows):
        t = r / (rows - 1)  # 0 at shoulders, 1 at hem
        z_base = 0.035 - t * 0.365
        # Keep backward flare disciplined so cloak stays inside +/- 0.25 Y
        y_center = -0.012 + t * 0.082 + (t * t) * 0.030
        arc_span = math.radians(58.0 + t * 14.0)
        width_r = 0.135 + t * 0.080

        row_out: list[bmesh.types.BMVert] = []
        row_in: list[bmesh.types.BMVert] = []
        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0  # -1..+1
            ang = u * arc_span
            ripple = math.cos(u * math.pi * 2.0) * 0.012 * t
            z_hem = z_base + hem_jags[c] * (t ** 1.6)
            x = math.sin(ang) * width_r
            y = y_center + math.cos(ang) * (0.034 + t * 0.018) + ripple

            nx = math.sin(ang) * 0.65
            ny = math.cos(ang) * 0.76
            n_len = math.hypot(nx, ny)
            nx /= n_len
            ny /= n_len

            row_out.append(bm.verts.new((x + nx * (thickness * 0.5), y + ny * (thickness * 0.5), z_hem)))
            row_in.append(bm.verts.new((x - nx * (thickness * 0.5), y - ny * (thickness * 0.5), z_hem)))

        outer_grid.append(row_out)
        inner_grid.append(row_in)

    for r in range(rows - 1):
        for c in range(cols - 1):
            bm.faces.new((
                outer_grid[r][c],
                outer_grid[r + 1][c],
                outer_grid[r + 1][c + 1],
                outer_grid[r][c + 1],
            ))
            bm.faces.new((
                inner_grid[r][c],
                inner_grid[r][c + 1],
                inner_grid[r + 1][c + 1],
                inner_grid[r + 1][c],
            ))

    for c in range(cols - 1):
        bm.faces.new((outer_grid[0][c], outer_grid[0][c + 1], inner_grid[0][c + 1], inner_grid[0][c]))
        bm.faces.new((outer_grid[-1][c], inner_grid[-1][c], inner_grid[-1][c + 1], outer_grid[-1][c + 1]))
    for r in range(rows - 1):
        bm.faces.new((outer_grid[r][0], inner_grid[r][0], inner_grid[r + 1][0], outer_grid[r + 1][0]))
        bm.faces.new((outer_grid[r][-1], outer_grid[r + 1][-1], inner_grid[r + 1][-1], inner_grid[r][-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("StoatBossCloak")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("StoatBossCloak", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_peaked_hood(mat: bpy.types.Material, parent: bpy.types.Object) -> bpy.types.Object:
    """Dramatic peaked warlord hood wrapping the head with an open dark face cavity."""
    bm = bmesh.new()
    # Rings progress from neck base up to a tall curving bandit peak behind the head
    rings_spec = [
        # (center_y, center_z, rx, ry, open_front_gap_rad)
        (0.015, 0.010, 0.120, 0.110, 0.44),
        (0.000, 0.075, 0.128, 0.124, 0.58),
        (-0.012, 0.145, 0.118, 0.126, 0.60),
        (0.004, 0.212, 0.092, 0.106, 0.30),
        (0.048, 0.268, 0.056, 0.068, 0.0),
        (0.112, 0.308, 0.022, 0.028, 0.0),
    ]
    segs = 8
    outer_rings: list[list[bmesh.types.BMVert]] = []
    inner_rings: list[list[bmesh.types.BMVert]] = []
    wall = 0.016

    for cy, cz, rx, ry, gap in rings_spec:
        r_out: list[bmesh.types.BMVert] = []
        r_in: list[bmesh.types.BMVert] = []
        # Sweep from front-left around the back (+Y) to front-right
        start_ang = -math.pi * 0.5 + gap
        end_ang = math.pi * 1.5 - gap
        for s in range(segs):
            u = s / (segs - 1) if gap > 0.0 else s / segs
            ang = start_ang + u * (end_ang - start_ang)
            ca, sa = math.cos(ang), math.sin(ang)
            x = ca * rx
            y = cy + sa * ry
            # Front visor brow dips slightly forward and down at the edges
            z_bias = -0.016 if (gap > 0.0 and sa < -0.55) else 0.0
            r_out.append(bm.verts.new((x, y, cz + z_bias)))
            r_in.append(bm.verts.new((ca * max(0.008, rx - wall), cy + sa * max(0.008, ry - wall), cz + z_bias)))
        outer_rings.append(r_out)
        inner_rings.append(r_in)

    # Connect rings
    for i in range(len(outer_rings) - 1):
        for s in range(segs - 1):
            bm.faces.new((outer_rings[i][s], outer_rings[i][s + 1], outer_rings[i + 1][s + 1], outer_rings[i + 1][s]))
            bm.faces.new((inner_rings[i][s], inner_rings[i + 1][s], inner_rings[i + 1][s + 1], inner_rings[i][s + 1]))
        # Close wrap edge only when ring is closed (gap == 0)
        if rings_spec[i][4] == 0.0 and rings_spec[i + 1][4] == 0.0:
            bm.faces.new((outer_rings[i][-1], outer_rings[i][0], outer_rings[i + 1][0], outer_rings[i + 1][-1]))
            bm.faces.new((inner_rings[i][-1], inner_rings[i + 1][-1], inner_rings[i + 1][0], inner_rings[i][0]))
        else:
            # Front face opening rim
            bm.faces.new((outer_rings[i][0], outer_rings[i + 1][0], inner_rings[i + 1][0], inner_rings[i][0]))
            bm.faces.new((outer_rings[i][-1], inner_rings[i][-1], inner_rings[i + 1][-1], outer_rings[i + 1][-1]))

    # Close hood tip cleanly
    tip = bm.verts.new((0.0, 0.145, 0.312))
    last = outer_rings[-1]
    for s in range(segs):
        ns = (s + 1) % segs
        bm.faces.new((last[s], last[ns], tip))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("StoatBossHood")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    obj = bpy.data.objects.new("StoatBossHood", mesh)
    obj.data.materials.append(mat)
    link_obj(obj)
    return _parent_mesh(obj, parent)


def _create_lantern_assembly(
    mat_iron: bpy.types.Material,
    mat_glow: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Hanging iron cage with bright stolen fire lantern core, pivoting at local (0, 0, 0)."""
    # Short iron hanging chain link
    _create_torus(
        "LanternChainLink",
        major_radius=0.014,
        minor_radius=0.0045,
        major_seg=6,
        minor_seg=4,
        loc=(0.0, 0.0, -0.012),
        rot=(math.radians(90.0), 0.0, 0.0),
        mat=mat_iron,
        parent=parent,
    )

    # Top lantern roof cap (bold pitched iron cap)
    _create_cone(
        "LanternCap",
        r1=0.068,
        r2=0.016,
        depth=0.044,
        verts=6,
        loc=(0.0, 0.0, -0.044),
        mat=mat_iron,
        parent=parent,
        smooth=False,
    )
    _create_torus(
        "LanternTopRim",
        major_radius=0.062,
        minor_radius=0.007,
        major_seg=6,
        minor_seg=4,
        loc=(0.0, 0.0, -0.064),
        mat=mat_iron,
        parent=parent,
    )

    # 4 crisp bold curved iron cage struts bowing outward around the core
    for idx in range(4):
        ang = math.radians(45.0 + idx * 90.0)
        ca, sa = math.cos(ang), math.sin(ang)
        pts = [
            (Vector((ca * 0.056, sa * 0.056, -0.064)), 0.0068, 0.0068),
            (Vector((ca * 0.068, sa * 0.068, -0.118)), 0.0072, 0.0072),
            (Vector((ca * 0.052, sa * 0.052, -0.172)), 0.0068, 0.0068),
        ]
        _create_tube_along_points(
            f"LanternCageBar_{idx}",
            pts,
            ring_segs=4,
            mat=mat_iron,
            parent=parent,
            smooth=False,
        )

    # Heavy bottom iron base plate + hanging finial spike
    _create_torus(
        "LanternBotRim",
        major_radius=0.054,
        minor_radius=0.0075,
        major_seg=6,
        minor_seg=4,
        loc=(0.0, 0.0, -0.174),
        mat=mat_iron,
        parent=parent,
    )
    _create_cone(
        "LanternBase",
        r1=0.012,
        r2=0.056,
        depth=0.036,
        verts=6,
        loc=(0.0, 0.0, -0.192),
        mat=mat_iron,
        parent=parent,
        smooth=False,
    )

    # Bright stolen fire lantern core glowing inside the cage!
    core = _create_uv_sphere(
        "LanternCoreGlow",
        (0.043, 0.043, 0.052),
        loc=(0.0, 0.0, -0.118),
        segments=8,
        ring_count=6,
        mat=mat_glow,
        parent=parent,
        smooth=False,
    )
    return core


def _build_stoat_boss(variant: int = 0) -> tuple[bpy.types.Object, dict[str, bpy.types.Object]]:
    mat_charcoal = get_mat("EnemyCharcoal")
    mat_violet = get_mat("BossCloakPlum")
    mat_wood = get_mat("EnemyWood")
    mat_iron = get_mat("EnemyIron")
    mat_bone = get_mat("EnemyBone")
    mat_glow = get_mat("LanternGlow")
    mat_eye = get_mat("EnemyEyeAmber")

    # ── Rig hierarchy (exact requested names & pivots) ──
    anim_root = _create_empty("ANIM_stoat_boss_root", (0.0, 0.0, 0.0), display_size=0.09)
    anim_body = _create_empty("ANIM_body", (0.0, 0.0, 0.28), parent=anim_root, display_size=0.07)
    anim_head = _create_empty("ANIM_head", (0.0, -0.02, 0.24), parent=anim_body, display_size=0.06)
    anim_cloak = _create_empty("ANIM_cloak", (0.0, 0.095, 0.19), parent=anim_body, display_size=0.06)
    anim_arm_l = _create_empty("ANIM_arm_L", (-0.155, -0.015, 0.145), parent=anim_body, display_size=0.05)
    anim_arm_r = _create_empty("ANIM_arm_R", (0.155, -0.015, 0.145), parent=anim_body, display_size=0.05)
    # Lantern pivot sits right at the crook hook tip in ANIM_arm_R local space,
    # offset outward (+X) so it frames cleanly beside the hooded face in 3/4 view!
    anim_lantern = _create_empty("ANIM_lantern", (0.048, -0.175, 0.345), parent=anim_arm_r, display_size=0.04)
    anim_leg_l = _create_empty("ANIM_leg_L", (-0.076, 0.0, 0.160), parent=anim_root, display_size=0.05)
    anim_leg_r = _create_empty("ANIM_leg_R", (0.076, 0.0, 0.160), parent=anim_root, display_size=0.05)

    # ── BODY (ANIM_body) ──
    _create_boss_torso(mat_charcoal, anim_body)

    # Lower armored waist skirt / tabard plates in violet & iron
    skirt = create_cyl(
        "BossTabard",
        r1=0.132,
        r2=0.104,
        depth=0.125,
        verts=8,
        loc=(0.0, 0.002, -0.115),
        mat=mat_violet,
    )
    _parent_mesh(skirt, anim_body)

    # Heavy iron belt + bold beveled buckle
    _create_torus(
        "BossBelt",
        major_radius=0.118,
        minor_radius=0.015,
        major_seg=10,
        minor_seg=4,
        loc=(0.0, 0.001, -0.032),
        scale=(1.02, 0.86, 1.30),
        mat=mat_iron,
        parent=anim_body,
    )
    _create_box(
        "BossBeltBuckle",
        (0.058, 0.022, 0.052),
        loc=(0.0, -0.108, -0.032),
        mat=mat_iron,
        parent=anim_body,
        bevel=0.004,
        smooth=False,
    )
    _create_box(
        "BossBeltTrophy",
        (0.028, 0.018, 0.024),
        loc=(0.0, -0.116, -0.032),
        mat=mat_bone,
        parent=anim_body,
        bevel=0.0,
        smooth=False,
    )

    # Thick layered violet warlord scarf collar wrapping shoulders
    _create_torus(
        "BossScarfLower",
        major_radius=0.126,
        minor_radius=0.036,
        major_seg=10,
        minor_seg=5,
        loc=(0.0, -0.002, 0.165),
        rot=(math.radians(8.0), 0.0, 0.0),
        scale=(1.12, 0.92, 0.88),
        mat=mat_violet,
        parent=anim_body,
    )
    _create_torus(
        "BossScarfUpper",
        major_radius=0.102,
        minor_radius=0.032,
        major_seg=8,
        minor_seg=5,
        loc=(0.0, -0.008, 0.212),
        rot=(math.radians(10.0), 0.0, 0.0),
        scale=(1.08, 0.95, 0.85),
        mat=mat_violet,
        parent=anim_body,
    )

    # Front bone trophy clasp & fang necklace on chest scarf
    _create_uv_sphere(
        "BossSkullClasp",
        (0.028, 0.020, 0.030),
        loc=(0.0, -0.128, 0.162),
        segments=7,
        ring_count=5,
        mat=mat_bone,
        parent=anim_body,
        smooth=False,
    )
    for f_idx, fx in enumerate((-0.056, -0.028, 0.028, 0.056)):
        _create_cone(
            f"BossFang_{f_idx}",
            r1=0.009,
            r2=0.001,
            depth=0.038 if abs(fx) < 0.04 else 0.030,
            verts=5,
            loc=(fx, -0.124 + abs(fx) * 0.35, 0.140),
            rot=(math.radians(168.0), math.radians(-fx * 180.0), 0.0),
            mat=mat_bone,
            parent=anim_body,
            smooth=False,
        )

    # Spiked iron shoulder pauldrons (menacing warlord silhouette)
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"BossPauldron_{side_tag}",
            (0.072, 0.076, 0.052),
            loc=(sx * 0.156, -0.004, 0.186),
            rot=(0.0, math.radians(sx * 24.0), 0.0),
            segments=8,
            ring_count=5,
            mat=mat_iron,
            parent=anim_body,
            smooth=False,
        )
        # Main upward curving warlord shoulder spike
        _create_cone(
            f"BossPauldronSpikeMain_{side_tag}",
            r1=0.020,
            r2=0.003,
            depth=0.095,
            verts=5,
            loc=(sx * 0.194, -0.004, 0.242),
            rot=(math.radians(-6.0), math.radians(sx * 32.0), 0.0),
            mat=mat_iron,
            parent=anim_body,
            smooth=False,
        )
        # Secondary smaller outer spike
        _create_cone(
            f"BossPauldronSpikeSub_{side_tag}",
            r1=0.013,
            r2=0.002,
            depth=0.058,
            verts=5,
            loc=(sx * 0.214, 0.010, 0.200),
            rot=(math.radians(8.0), math.radians(sx * 54.0), 0.0),
            mat=mat_iron,
            parent=anim_body,
            smooth=False,
        )

    # ── HEAD (ANIM_head) ──
    # Shadowed charcoal stoat head recessed inside the hood
    _create_uv_sphere(
        "StoatHeadCore",
        (0.088, 0.092, 0.086),
        loc=(0.0, 0.004, 0.092),
        segments=10,
        ring_count=6,
        mat=mat_charcoal,
        parent=anim_head,
    )
    # Sleek tapered stoat snout peeking slightly forward from the shadowed hood
    snout = create_cyl(
        "StoatSnout",
        r1=0.044,
        r2=0.022,
        depth=0.092,
        verts=7,
        loc=(0.0, -0.092, 0.068),
        rot=(math.radians(98.0), 0.0, 0.0),
        mat=mat_charcoal,
    )
    _parent_mesh(snout, anim_head)

    # Fierce glowing orange-amber eyes under the hood brow
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_uv_sphere(
            f"StoatEye_{side_tag}",
            (0.020, 0.010, 0.011),
            loc=(sx * 0.036, -0.078, 0.104),
            rot=(math.radians(-8.0), math.radians(-sx * 22.0), math.radians(-sx * 16.0)),
            segments=6,
            ring_count=4,
            mat=mat_eye,
            parent=anim_head,
            smooth=False,
        )

    # Peaked violet warlord hood + protruding pointed stoat ears + bone brow horns
    _create_peaked_hood(mat_violet, anim_head)
    # Ears poking cleanly through the sides of the peaked hood (outside front brow!)
    for side_tag, sx in (("L", -1.0), ("R", 1.0)):
        _create_cone(
            f"StoatEar_{side_tag}",
            r1=0.026,
            r2=0.005,
            depth=0.078,
            verts=5,
            loc=(sx * 0.106, 0.014, 0.218),
            rot=(math.radians(-10.0), math.radians(sx * 30.0), math.radians(-sx * 12.0)),
            mat=mat_charcoal,
            parent=anim_head,
            smooth=False,
        )
        # Curved pale bone horn trim framing the warlord hood brow
        horn_pts = [
            (Vector((sx * 0.056, -0.082, 0.172)), 0.015, 0.015),
            (Vector((sx * 0.086, -0.104, 0.212)), 0.010, 0.010),
            (Vector((sx * 0.100, -0.090, 0.258)), 0.004, 0.004),
        ]
        _create_tube_along_points(
            f"BossHoodHorn_{side_tag}",
            horn_pts,
            ring_segs=4,
            mat=mat_bone,
            parent=anim_head,
            smooth=False,
        )

    # ── CLOAK (ANIM_cloak) ──
    _create_tattered_cloak(mat_violet, anim_cloak)

    # ── LEFT ARM + MENACING CLAWED GAUNTLET (ANIM_arm_L) ──
    # Lofted shoulder-to-hand arm so it connects cleanly inside the pauldron with zero poke-out!
    arm_l_pts = [
        (Vector((0.018, 0.002, 0.018)), 0.042, 0.042),
        (Vector((-0.024, -0.036, -0.068)), 0.036, 0.036),
        (Vector((-0.056, -0.092, -0.155)), 0.034, 0.034),
    ]
    _create_tube_along_points(
        "BossArm_L",
        arm_l_pts,
        ring_segs=7,
        mat=mat_charcoal,
        parent=anim_arm_l,
        smooth=True,
    )
    bracer_l_pts = [
        (Vector((-0.032, -0.048, -0.088)), 0.041, 0.041),
        (Vector((-0.052, -0.084, -0.140)), 0.039, 0.039),
    ]
    _create_tube_along_points(
        "BossBracer_L",
        bracer_l_pts,
        ring_segs=7,
        mat=mat_iron,
        parent=anim_arm_l,
        smooth=False,
    )
    paw_l_loc = Vector((-0.058, -0.098, -0.160))
    _create_uv_sphere(
        "BossHand_L",
        (0.036, 0.038, 0.032),
        loc=paw_l_loc,
        segments=6,
        ring_count=4,
        mat=mat_charcoal,
        parent=anim_arm_l,
    )
    # 3 sharp bone claw fingers reaching forward menacingly
    for c_idx, (cx, cz_off) in enumerate(((-0.022, -0.004), (0.0, 0.006), (0.022, -0.004))):
        _create_cone(
            f"BossClaw_L_{c_idx}",
            r1=0.0085,
            r2=0.0018,
            depth=0.054,
            verts=4,
            loc=paw_l_loc + Vector((cx, -0.034, cz_off - 0.016)),
            rot=(math.radians(122.0), 0.0, math.radians(cx * 280.0)),
            mat=mat_bone,
            parent=anim_arm_l,
            smooth=False,
        )

    # ── RIGHT ARM + CROOKED IRON HOOK-STAFF (ANIM_arm_R) ──
    arm_r_pts = [
        (Vector((-0.016, 0.002, 0.018)), 0.042, 0.042),
        (Vector((0.022, -0.038, -0.062)), 0.036, 0.036),
        (Vector((0.048, -0.090, -0.138)), 0.034, 0.034),
    ]
    _create_tube_along_points(
        "BossArm_R",
        arm_r_pts,
        ring_segs=7,
        mat=mat_charcoal,
        parent=anim_arm_r,
        smooth=True,
    )
    bracer_r_pts = [
        (Vector((0.028, -0.048, -0.078)), 0.041, 0.041),
        (Vector((0.046, -0.082, -0.128)), 0.039, 0.039),
    ]
    _create_tube_along_points(
        "BossBracer_R",
        bracer_r_pts,
        ring_segs=7,
        mat=mat_iron,
        parent=anim_arm_r,
        smooth=False,
    )
    _create_uv_sphere(
        "BossHand_R",
        (0.036, 0.036, 0.034),
        loc=(0.048, -0.095, -0.145),
        segments=6,
        ring_count=4,
        mat=mat_charcoal,
        parent=anim_arm_r,
    )

    # Tall crooked iron hook-staff passing directly through right hand (0.048, -0.095, -0.145)
    # Crook curves outward (+X) so lantern frames separately beside the hooded face!
    staff_pts = [
        (Vector((0.056, -0.040, -0.375)), 0.014, 0.014),  # iron-shod bottom spike
        (Vector((0.052, -0.068, -0.260)), 0.020, 0.020),
        (Vector((0.048, -0.095, -0.145)), 0.022, 0.022),  # right hand grip
        (Vector((0.048, -0.088, 0.035)), 0.021, 0.021),
        (Vector((0.050, -0.062, 0.220)), 0.022, 0.022),
        (Vector((0.052, -0.085, 0.380)), 0.021, 0.021),   # crook begins arching forward
        (Vector((0.052, -0.142, 0.448)), 0.019, 0.019),   # peak arch (~world z 0.873)
        (Vector((0.049, -0.186, 0.415)), 0.015, 0.015),
        (Vector((0.048, -0.180, 0.352)), 0.011, 0.011),   # hook tip holding lantern ring
    ]
    _create_tube_along_points(
        "BossHookStaff",
        staff_pts,
        ring_segs=6,
        mat=mat_wood,
        parent=anim_arm_r,
        smooth=False,
    )
    # Decorative iron grip collar rings around the hand hold and crook base
    for r_idx, (rloc, rrot) in enumerate((
        ((0.048, -0.095, -0.105), (math.radians(5.0), 0.0, 0.0)),
        ((0.050, -0.070, 0.215), (math.radians(-8.0), 0.0, 0.0)),
    )):
        _create_torus(
            f"BossStaffCollar_{r_idx}",
            major_radius=0.026,
            minor_radius=0.008,
            major_seg=6,
            minor_seg=4,
            loc=rloc,
            rot=rrot,
            mat=mat_iron,
            parent=anim_arm_r,
        )
    # Small bone trophy knot tied just below the crook arch
    _create_uv_sphere(
        "BossStaffTrophy",
        (0.024, 0.022, 0.024),
        loc=(0.050, -0.062, 0.255),
        segments=6,
        ring_count=4,
        mat=mat_bone,
        parent=anim_arm_r,
        smooth=False,
    )

    # ── HANGING STOLEN LANTERN (ANIM_lantern, child of ANIM_arm_R) ──
    _create_lantern_assembly(mat_iron, mat_glow, anim_lantern)

    # Socket centered inside the glowing stolen fire lantern core
    _create_empty(
        "SOCKET_halo_lantern",
        loc=(0.0, 0.0, -0.118),
        parent=anim_lantern,
        display_size=0.03,
    )

    # ── LEGS + HEAVY WARLORD BOOTS (ANIM_leg_L / ANIM_leg_R) ──
    # Pivot at world z = 0.160, so boot sole MUST sit flat at local z = -0.160!
    for side_tag, sx, leg_empty in (("L", -1.0, anim_leg_l), ("R", 1.0, anim_leg_r)):
        leg = create_cyl(
            f"BossLeg_{side_tag}",
            r1=0.038,
            r2=0.048,
            depth=0.145,
            verts=8,
            loc=(0.0, 0.0, -0.055),
            mat=mat_charcoal,
        )
        _parent_mesh(leg, leg_empty)

        # Iron greave / shin plate facing forward
        shin = _create_box(
            f"BossShinGuard_{side_tag}",
            (0.060, 0.036, 0.105),
            loc=(0.0, -0.028, -0.072),
            rot=(math.radians(-6.0), 0.0, math.radians(-sx * 8.0)),
            mat=mat_iron,
            parent=leg_empty,
            bevel=0.0,
            smooth=False,
        )
        del shin

        toe_yaw = math.radians(-sx * 10.0)
        boot = _create_uv_sphere(
            f"BossBoot_{side_tag}",
            (0.046, 0.074, 0.036),
            loc=(0.0, -0.024, -0.132),
            rot=(0.0, 0.0, toe_yaw),
            segments=7,
            ring_count=4,
            mat=mat_charcoal,
            parent=leg_empty,
        )
        # Flatten bottom strictly to local z = -0.160 (world z = 0.000)
        mw = boot.matrix_local
        inv_mw = mw.inverted()
        for v in boot.data.vertices:
            lp = mw @ v.co
            if lp.z < -0.160:
                lp.z = -0.160
                v.co = inv_mw @ lp
        boot.data.update()

        # Iron boot toe cap
        _create_box(
            f"BossBootToe_{side_tag}",
            (0.056, 0.044, 0.028),
            loc=(sx * 0.006, -0.064, -0.146),
            rot=(0.0, 0.0, toe_yaw),
            mat=mat_iron,
            parent=leg_empty,
            bevel=0.0,
            smooth=False,
        )

    nodes = {
        "root": anim_root,
        "body": anim_body,
        "head": anim_head,
        "cloak": anim_cloak,
        "arm_L": anim_arm_l,
        "arm_R": anim_arm_r,
        "lantern": anim_lantern,
        "leg_L": anim_leg_l,
        "leg_R": anim_leg_r,
    }
    return anim_root, nodes


def _iter_action_fcurves(action: bpy.types.Action):
    """Yield FCurves in both legacy Blender 4.x and slotted/layered Blender 5.x Actions."""
    if hasattr(action, "fcurves") and action.fcurves:
        yield from action.fcurves
        return
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", ()):
                for bag in getattr(strip, "channelbags", ()):
                    for fc in getattr(bag, "fcurves", ()):
                        yield fc


def _apply_smooth_interpolation(action: bpy.types.Action) -> None:
    for fc in _iter_action_fcurves(action):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()


def _key_clip_for_object(
    obj: bpy.types.Object,
    clip_name: str,
    end_frame: int,
    rest_loc: Vector,
    rest_rot: tuple[float, float, float],
    keyframes: Sequence[tuple[int, tuple[float, float, float], tuple[float, float, float]]],
) -> None:
    if obj.animation_data is None:
        obj.animation_data_create()

    action = bpy.data.actions.new(name=f"{obj.name}_{clip_name}")
    obj.animation_data.action = action
    obj.rotation_mode = "XYZ"

    for frame, dloc, drot in keyframes:
        obj.location = (
            rest_loc.x + dloc[0],
            rest_loc.y + dloc[1],
            rest_loc.z + dloc[2],
        )
        obj.rotation_euler = (
            rest_rot[0] + drot[0],
            rest_rot[1] + drot[1],
            rest_rot[2] + drot[2],
        )
        obj.scale = (1.0, 1.0, 1.0)
        obj.keyframe_insert(data_path="location", frame=frame)
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)
        obj.keyframe_insert(data_path="scale", frame=frame)

    _apply_smooth_interpolation(action)

    track = obj.animation_data.nla_tracks.new()
    track.name = clip_name
    track.mute = False
    strip = track.strips.new(clip_name, start=1, action=action)
    strip.action_frame_start = 1.0
    strip.action_frame_end = float(end_frame)
    strip.extrapolation = "HOLD"

    obj.animation_data.action = None
    obj.location = rest_loc.copy()
    obj.rotation_euler = rest_rot
    obj.scale = (1.0, 1.0, 1.0)


def _author_animations(nodes: dict[str, bpy.types.Object]) -> None:
    """Author 3 real NLA clips: idle (49f loop), walk (25f loop), attack (25f sweeping strike)."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = 49

    z = (0.0, 0.0, 0.0)
    rad = math.radians

    rest: dict[str, tuple[Vector, tuple[float, float, float]]] = {
        key: (obj.location.copy(), tuple(obj.rotation_euler))
        for key, obj in nodes.items()
    }

    # ── 1. IDLE (frames 1..49, seamless menacing breath, billowing cloak, swaying lantern) ──
    idle_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [(1, z, z), (25, z, z), (49, z, z)],
        "body": [
            (1, z, (0.0, 0.0, 0.0)),
            (13, (0.0, 0.0, 0.012), (rad(-2.5), 0.0, rad(1.5))),
            (25, z, (0.0, 0.0, 0.0)),
            (37, (0.0, 0.0, 0.012), (rad(-2.5), 0.0, rad(-1.5))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(2.0), 0.0, 0.0)),
            (15, (0.0, 0.0, 0.004), (rad(-2.0), rad(3.0), rad(6.0))),
            (29, z, (rad(2.5), 0.0, rad(-3.0))),
            (40, (0.0, 0.0, 0.003), (rad(-1.5), rad(-3.0), rad(-5.5))),
            (49, z, (rad(2.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (14, z, (rad(11.0), rad(3.0), rad(-2.0))),
            (28, z, (rad(6.0), rad(-3.0), rad(2.0))),
            (40, z, (rad(10.0), rad(2.0), 0.0)),
            (49, z, (rad(4.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (16, (0.0, 0.0, 0.004), (rad(6.0), rad(-4.0), rad(-3.0))),
            (33, (0.0, 0.0, -0.003), (rad(-3.0), rad(3.0), rad(2.0))),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        "arm_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (17, (0.0, 0.0, 0.005), (rad(-4.0), rad(2.0), 0.0)),
            (35, (0.0, 0.0, -0.003), (rad(3.5), rad(-2.0), 0.0)),
            (49, z, (0.0, 0.0, 0.0)),
        ],
        # Stolen lantern gently pendulums independently from the hook
        "lantern": [
            (1, z, (rad(5.0), rad(-4.0), 0.0)),
            (13, z, (rad(-6.0), rad(5.0), 0.0)),
            (25, z, (rad(6.0), rad(-5.0), 0.0)),
            (37, z, (rad(-5.0), rad(4.0), 0.0)),
            (49, z, (rad(5.0), rad(-4.0), 0.0)),
        ],
        "leg_L": [(1, z, z), (25, z, z), (49, z, z)],
        "leg_R": [(1, z, z), (25, z, z), (49, z, z)],
    }

    # ── 2. WALK (frames 1..25, seamless heavy striding warlord march) ──
    walk_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (7, (0.0, 0.0, 0.024), (0.0, rad(-4.5), 0.0)),
            (13, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
            (19, (0.0, 0.0, 0.024), (0.0, rad(4.5), 0.0)),
            (25, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
        ],
        "body": [
            (1, z, (rad(-5.0), 0.0, 0.0)),
            (7, (0.0, 0.0, 0.006), (rad(-8.0), rad(2.5), rad(6.0))),
            (13, z, (rad(-5.0), 0.0, 0.0)),
            (19, (0.0, 0.0, 0.006), (rad(-8.0), rad(-2.5), rad(-6.0))),
            (25, z, (rad(-5.0), 0.0, 0.0)),
        ],
        "head": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (7, z, (rad(6.0), rad(-3.0), rad(-4.0))),
            (13, z, (rad(4.0), 0.0, 0.0)),
            (19, z, (rad(6.0), rad(3.0), rad(4.0))),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        "cloak": [
            (1, z, (rad(14.0), 0.0, 0.0)),
            (7, z, (rad(24.0), rad(5.0), rad(-4.0))),
            (13, z, (rad(14.0), 0.0, 0.0)),
            (19, z, (rad(24.0), rad(-5.0), rad(4.0))),
            (25, z, (rad(14.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, z, (rad(-18.0), rad(-4.0), rad(-4.0))),
            (13, z, (0.0, 0.0, 0.0)),
            (19, z, (rad(22.0), rad(3.0), rad(4.0))),
            (25, z, (0.0, 0.0, 0.0)),
        ],
        "arm_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, z, (rad(16.0), rad(-2.0), rad(-3.0))),
            (13, z, (0.0, 0.0, 0.0)),
            (19, z, (rad(-14.0), rad(2.0), rad(3.0))),
            (25, z, (0.0, 0.0, 0.0)),
        ],
        "lantern": [
            (1, z, (rad(-10.0), rad(4.0), 0.0)),
            (7, z, (rad(18.0), rad(-10.0), 0.0)),
            (13, z, (rad(-8.0), rad(6.0), 0.0)),
            (19, z, (rad(20.0), rad(10.0), 0.0)),
            (25, z, (rad(-10.0), rad(4.0), 0.0)),
        ],
        "leg_L": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, (0.0, -0.012, 0.020), (rad(28.0), 0.0, 0.0)),
            (13, z, (0.0, 0.0, 0.0)),
            (19, (0.0, 0.008, 0.004), (rad(-24.0), 0.0, 0.0)),
            (25, z, (0.0, 0.0, 0.0)),
        ],
        "leg_R": [
            (1, z, (0.0, 0.0, 0.0)),
            (7, (0.0, 0.008, 0.004), (rad(-24.0), 0.0, 0.0)),
            (13, z, (0.0, 0.0, 0.0)),
            (19, (0.0, -0.012, 0.020), (rad(28.0), 0.0, 0.0)),
            (25, z, (0.0, 0.0, 0.0)),
        ],
    }

    # ── 3. ATTACK (frames 1..25, raise staff overhead f1-8, sweep/slam forward f9-13, recover) ──
    attack_data: dict[str, list[tuple[int, tuple[float, float, float], tuple[float, float, float]]]] = {
        "root": [
            (1, z, z),
            (8, (0.0, 0.026, -0.015), (rad(8.0), 0.0, 0.0)),
            (13, (0.0, -0.056, 0.008), (rad(-10.0), 0.0, 0.0)),
            (18, (0.0, -0.036, -0.008), (rad(-6.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "body": [
            (1, z, z),
            (8, z, (rad(12.0), rad(-5.0), rad(-22.0))),
            (13, z, (rad(-18.0), rad(7.0), rad(26.0))),
            (18, z, (rad(-10.0), rad(4.0), rad(15.0))),
            (25, z, z),
        ],
        "head": [
            (1, z, z),
            (8, z, (rad(-8.0), rad(4.0), rad(16.0))),
            (13, z, (rad(12.0), rad(-4.0), rad(-18.0))),
            (18, z, (rad(6.0), rad(-2.0), rad(-10.0))),
            (25, z, z),
        ],
        "cloak": [
            (1, z, (rad(4.0), 0.0, 0.0)),
            (8, z, (rad(26.0), rad(-10.0), 0.0)),
            (13, z, (rad(48.0), rad(12.0), 0.0)),
            (18, z, (rad(32.0), rad(6.0), 0.0)),
            (25, z, (rad(4.0), 0.0, 0.0)),
        ],
        "arm_L": [
            (1, z, z),
            (8, (0.016, -0.016, 0.018), (rad(22.0), rad(12.0), rad(16.0))),
            (13, (-0.022, 0.012, -0.010), (rad(-28.0), rad(-14.0), rad(-20.0))),
            (18, (-0.014, 0.006, -0.005), (rad(-16.0), rad(-8.0), rad(-12.0))),
            (25, z, z),
        ],
        # Iron hook-staff sweeps high overhead on f1-8, slams diagonally down-forward on f9-13!
        "arm_R": [
            (1, z, z),
            (8, (0.010, 0.018, 0.036), (rad(72.0), rad(-20.0), rad(-20.0))),
            (13, (-0.018, -0.038, -0.018), (rad(-66.0), rad(24.0), rad(30.0))),
            (18, (-0.012, -0.026, -0.010), (rad(-46.0), rad(16.0), rad(18.0))),
            (25, z, z),
        ],
        # Lantern trails backward on wind-up, then whips dramatically forward/outward on slam!
        "lantern": [
            (1, z, z),
            (8, z, (rad(-38.0), rad(12.0), 0.0)),
            (13, z, (rad(58.0), rad(-22.0), 0.0)),
            (18, z, (rad(-24.0), rad(10.0), 0.0)),
            (25, z, z),
        ],
        "leg_L": [
            (1, z, z),
            (8, (0.0, -0.016, 0.006), (rad(14.0), 0.0, 0.0)),
            (13, (0.0, -0.022, 0.008), (rad(24.0), 0.0, 0.0)),
            (18, (0.0, -0.012, 0.004), (rad(12.0), 0.0, 0.0)),
            (25, z, z),
        ],
        "leg_R": [
            (1, z, z),
            (8, (0.0, 0.018, 0.006), (rad(-16.0), 0.0, 0.0)),
            (13, (0.0, 0.022, 0.008), (rad(-26.0), 0.0, 0.0)),
            (18, (0.0, 0.012, 0.004), (rad(-14.0), 0.0, 0.0)),
            (25, z, z),
        ],
    }

    for clip_name, end_frame, table in (
        ("idle", 49, idle_data),
        ("walk", 25, walk_data),
        ("attack", 25, attack_data),
    ):
        for key, obj in nodes.items():
            rest_loc, rest_rot = rest[key]
            _key_clip_for_object(
                obj=obj,
                clip_name=clip_name,
                end_frame=end_frame,
                rest_loc=rest_loc,
                rest_rot=rest_rot,
                keyframes=table[key],
            )


def _join_anim_children_by_material(nodes: dict[str, bpy.types.Object]) -> None:
    """Batch direct mesh children per ANIM_* node by material to slash draw calls & GLB size."""
    bpy.context.view_layer.update()
    for key, parent in nodes.items():
        groups: dict[str, list[bpy.types.Object]] = defaultdict(list)
        for child in list(parent.children):
            if child.type != "MESH":
                continue
            mat = child.data.materials[0] if child.data.materials and child.data.materials[0] else None
            mat_name = mat.name if mat is not None else "Default"
            groups[mat_name].append(child)

        for mat_name in sorted(groups.keys()):
            objs = groups[mat_name]
            if len(objs) <= 1:
                objs[0].name = f"Part_{key}_{mat_name}"
                continue
            bpy.ops.object.select_all(action="DESELECT")
            for o in objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            bpy.ops.object.join()
            joined = bpy.context.view_layer.objects.active
            joined.name = f"Part_{key}_{mat_name}"
            joined.data.name = f"Part_{key}_{mat_name}"
            joined.data.update()

    bpy.ops.object.select_all(action="DESELECT")


def main() -> None:
    args = _parse_args()
    reset_scene()
    root, nodes = _build_stoat_boss(variant=args.variant)
    _join_anim_children_by_material(nodes)
    _author_animations(nodes)

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    ruffle_organic_meshes(bpy.context.scene)

    export_asset(
        asset_id=ASSET_ID,
        asset_class=ASSET_CLASS,
        root=root,
        variant=args.variant,
    )
    render_asset_preview(
        asset_id=ASSET_ID,
        skip_preview=args.skip_preview,
    )


if __name__ == "__main__":
    main()
