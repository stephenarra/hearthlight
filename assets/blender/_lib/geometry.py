"""Budget-conscious storybook procedural geometry helpers for Blender 5.3+."""

from __future__ import annotations

import random
from typing import Sequence

import bmesh
import bpy

_DEFAULT_RNG = random.Random(2026)


def reset_scene() -> tuple[bpy.types.Scene, bpy.types.Collection]:
    """Reset Blender to a clean empty scene and return (scene, collection)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene, bpy.context.collection


def link_obj(
    obj: bpy.types.Object,
    col: bpy.types.Collection | None = None,
) -> bpy.types.Object:
    """Link an object to the active (or specified) collection."""
    target = col if col is not None else bpy.context.collection
    if obj.name not in target.objects:
        target.objects.link(obj)
    return obj


def smooth_shade(mesh: bpy.types.Mesh) -> None:
    """Enable smooth shading across all polygons in a mesh."""
    count = len(mesh.polygons)
    if count > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * count)
        mesh.update()


def create_root(name: str = "AssetRoot") -> bpy.types.Object:
    """Create and link an Empty transform root at the world origin."""
    root = bpy.data.objects.new(name, None)
    return link_obj(root)


def add_socket(
    name: str,
    loc: Sequence[float],
    parent: bpy.types.Object | None = None,
    display_size: float = 0.06,
) -> bpy.types.Object:
    """Create a SOCKET_<name> Empty marker exported into manifest.json and stripped from GLB."""
    socket_name = name if name.startswith("SOCKET_") else f"SOCKET_{name}"
    empty = bpy.data.objects.new(socket_name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = display_size
    empty.location = tuple(loc)
    if parent is not None:
        empty.parent = parent
    return link_obj(empty)


def create_rounded_box(
    name: str,
    size: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.02,
    segs: int = 1,
    mat: bpy.types.Material | None = None,
    jitter: float = 0.0,
    rng: random.Random | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    """Create a box with game-budget bevel (default segments=1) and optional vertex jitter."""
    r = rng if rng is not None else _DEFAULT_RNG
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0 and segs > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=segs,
            affect="EDGES",
            clamp_overlap=True,
        )
    if jitter > 0.0:
        for v in bm.verts:
            v.co.x += r.uniform(-jitter, jitter)
            v.co.y += r.uniform(-jitter, jitter)
            v.co.z += r.uniform(-jitter, jitter)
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
    return link_obj(obj)


def create_pebble(
    name: str,
    scale: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    subdiv: int = 1,
    jitter: float = 0.12,
    flatten_bottom: float | None = 0.55,
    rng: random.Random | None = None,
) -> bpy.types.Object:
    """Create an organic pebble/tuft icosphere (default subdiv=1 for game-distance budgets)."""
    r = rng if rng is not None else _DEFAULT_RNG
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    sx, sy, sz = float(scale[0]), float(scale[1]), float(scale[2])
    floor_z = -sz * flatten_bottom if flatten_bottom is not None else None
    for v in bm.verts:
        d = 1.0 + r.uniform(-jitter, jitter) if jitter > 0.0 else 1.0
        v.co.x *= sx * d
        v.co.y *= sy * d
        v.co.z *= sz * d
        if floor_z is not None and v.co.z < floor_z:
            v.co.z = floor_z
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


def create_cyl(
    name: str,
    r1: float,
    r2: float,
    depth: float,
    verts: int = 8,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
    cap_ends: bool = True,
) -> bpy.types.Object:
    """Create a smooth-shaded tapered cylinder/cone."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=verts,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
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
