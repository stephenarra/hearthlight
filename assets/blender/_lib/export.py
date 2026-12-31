"""Asset export, material batching, socket extraction, budget checks, and manifest updates."""

from __future__ import annotations

import fcntl
import json
import os
from collections import defaultdict
from pathlib import Path
from typing import Any

import bpy
from mathutils import Vector

from .materials import REPO_ROOT, get_budget

DEFAULT_MODELS_DIR = REPO_ROOT / "public" / "models"
DEFAULT_MANIFEST_PATH = DEFAULT_MODELS_DIR / "manifest.json"


def blender_to_three(vec: Vector) -> list[float]:
    """Convert Blender Z-up (x, y, z) to Three.js glTF Y-up (x, z, -y)."""
    return [
        round(float(vec.x), 4),
        round(float(vec.z), 4),
        round(float(-vec.y), 4),
    ]


def _collect_anim_subtree(scene: bpy.types.Scene) -> tuple[set[bpy.types.Object], list[str]]:
    anim_roots: list[bpy.types.Object] = [
        obj for obj in scene.objects if obj.name.startswith("ANIM_") or obj.type == "ARMATURE"
    ]
    anim_set: set[bpy.types.Object] = set()
    for node in anim_roots:
        stack = [node]
        while stack:
            cur = stack.pop()
            if cur in anim_set:
                continue
            anim_set.add(cur)
            stack.extend(cur.children)
    # Also protect any mesh bound to an armature via an ARMATURE modifier
    armatures = {obj for obj in anim_set if obj.type == "ARMATURE"}
    if armatures:
        for obj in scene.objects:
            if obj.type == "MESH" and obj not in anim_set:
                for mod in obj.modifiers:
                    if mod.type == "ARMATURE" and mod.object in armatures:
                        anim_set.add(obj)
                        break
    anim_names = sorted(obj.name for obj in anim_roots if obj.name.startswith("ANIM_"))
    return anim_set, anim_names


def _collect_nla_clip_names(scene: bpy.types.Scene) -> list[str]:
    names: set[str] = set()
    for obj in scene.objects:
        if obj.animation_data and obj.animation_data.nla_tracks:
            for track in obj.animation_data.nla_tracks:
                if not track.mute and track.strips:
                    names.add(track.name)
    return sorted(names)


def _extract_and_remove_sockets(scene: bpy.types.Scene) -> dict[str, list[float]]:
    sockets: dict[str, list[float]] = {}
    socket_objs = sorted(
        (obj for obj in scene.objects if obj.type == "EMPTY" and obj.name.startswith("SOCKET_")),
        key=lambda o: o.name,
    )
    for obj in socket_objs:
        key = obj.name[len("SOCKET_") :]
        sockets[key] = blender_to_three(obj.matrix_world.translation)
    for obj in socket_objs:
        bpy.data.objects.remove(obj, do_unlink=True)
    return sockets


def _unparent_keep_transform(obj: bpy.types.Object) -> None:
    if obj.parent is None:
        return
    mw = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = mw


def _join_static_by_material(
    static_meshes: list[bpy.types.Object],
) -> list[bpy.types.Object]:
    groups: dict[str, list[bpy.types.Object]] = defaultdict(list)

    for obj in static_meshes:
        _unparent_keep_transform(obj)
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        mat = obj.data.materials[0] if len(obj.data.materials) > 0 and obj.data.materials[0] else None
        mat_name = mat.name if mat is not None else "Default"
        groups[mat_name].append(obj)

    joined_objects: list[bpy.types.Object] = []
    for mat_name in sorted(groups.keys()):
        objs = groups[mat_name]
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = f"Static_{mat_name}"
        joined.data.name = f"Static_{mat_name}"

        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        mat = bpy.data.materials.get(mat_name)
        if mat is not None:
            joined.data.materials.clear()
            joined.data.materials.append(mat)
        # Preserve each source polygon's smooth/flat shading set by geometry builders.
        joined.data.update()
        joined_objects.append(joined)

    bpy.ops.object.select_all(action="DESELECT")
    return joined_objects


def _remove_non_anim_empties(scene: bpy.types.Scene, anim_set: set[bpy.types.Object]) -> None:
    empties = [
        obj for obj in list(scene.objects) if obj.type == "EMPTY" and obj not in anim_set
    ]
    for obj in empties:
        bpy.data.objects.remove(obj, do_unlink=True)


def _compute_mesh_stats(
    mesh_objs: list[bpy.types.Object],
) -> tuple[int, int, dict[str, list[float]]]:
    tris = 0
    draw_calls = 0
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")

    for obj in mesh_objs:
        mesh = obj.data
        for poly in mesh.polygons:
            if len(poly.vertices) >= 3:
                tris += len(poly.vertices) - 2
        slot_count = max(1, len(mesh.materials))
        draw_calls += slot_count

        mw = obj.matrix_world
        for v in mesh.vertices:
            wp = mw @ v.co
            tx, ty, tz = float(wp.x), float(wp.z), float(-wp.y)
            if tx < min_x:
                min_x = tx
            if tx > max_x:
                max_x = tx
            if ty < min_y:
                min_y = ty
            if ty > max_y:
                max_y = ty
            if tz < min_z:
                min_z = tz
            if tz > max_z:
                max_z = tz

    if min_x == float("inf"):
        min_x = min_y = min_z = max_x = max_y = max_z = 0.0

    bounds = {
        "min": [round(min_x, 4), round(min_y, 4), round(min_z, 4)],
        "max": [round(max_x, 4), round(max_y, 4), round(max_z, 4)],
        "size": [
            round(max_x - min_x, 4),
            round(max_y - min_y, 4),
            round(max_z - min_z, 4),
        ],
    }
    return tris, draw_calls, bounds


def _update_manifest(
    manifest_path: Path,
    asset_id: str,
    entry: dict[str, Any],
) -> None:
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    # Several models may be building at once; take turns so nobody's entry is lost.
    lock = (manifest_path.parent / ".manifest.lock").open("w")
    fcntl.flock(lock, fcntl.LOCK_EX)
    data: dict[str, Any] = {}
    if manifest_path.exists():
        with manifest_path.open("r", encoding="utf-8") as fh:
            loaded = json.load(fh)
            if isinstance(loaded, dict):
                data = loaded
    data[asset_id] = entry

    tmp_path = manifest_path.with_suffix(manifest_path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, sort_keys=True)
        fh.write("\n")
    os.replace(tmp_path, manifest_path)
    lock.close()


def export_asset(
    asset_id: str,
    asset_class: str,
    root: bpy.types.Object | None = None,
    out_glb: str | Path | None = None,
    manifest_path: str | Path | None = None,
    variant: int = 0,
) -> dict[str, Any]:
    """Optimize by material, extract sockets, export GLB, verify budget, and update manifest."""
    del root  # Hierarchy is read directly from the active scene after view_layer update.
    scene = bpy.context.scene
    glb_path = Path(out_glb).resolve() if out_glb else (DEFAULT_MODELS_DIR / f"{asset_id}.glb")
    m_path = Path(manifest_path).resolve() if manifest_path else DEFAULT_MANIFEST_PATH
    glb_path.parent.mkdir(parents=True, exist_ok=True)

    budget = get_budget(asset_class)
    bpy.context.view_layer.update()

    # 1. Extract SOCKET_* world coordinates in Three.js Y-up space and remove Empties.
    sockets = _extract_and_remove_sockets(scene)

    # 2. Protect ANIM_* hierarchies from static batching.
    anim_set, anim_nodes = _collect_anim_subtree(scene)
    for obj in scene.objects:
        if obj in anim_set and obj.parent is not None and obj.parent not in anim_set:
            _unparent_keep_transform(obj)

    # 3. Join all static meshes by material into Static_<MaterialName>.
    static_meshes = [
        obj for obj in list(scene.objects) if obj.type == "MESH" and obj not in anim_set
    ]
    _join_static_by_material(static_meshes)
    _remove_non_anim_empties(scene, anim_set)
    bpy.context.view_layer.update()

    # 4. Measure tris, drawCalls, and tight Three.js Y-up bounds on final scene meshes.
    export_meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    tris, draw_calls, bounds = _compute_mesh_stats(export_meshes)
    footprint = max(bounds["size"][0], bounds["size"][2])

    # 5. Export clean GLB (export NLA animation tracks when armatures/clips exist!).
    clip_names = _collect_nla_clip_names(scene)
    has_armature = any(obj.type == "ARMATURE" for obj in scene.objects)
    gltf_kwargs: dict[str, Any] = {
        "filepath": str(glb_path),
        "export_format": "GLB",
        "use_selection": False,
        "export_apply": not has_armature,
        "export_yup": True,
        "export_materials": "EXPORT",
    }
    if any(obj.data.color_attributes for obj in export_meshes):
        # Ship only the painted markings, as COLOR_0.
        gltf_kwargs.update({
            "export_vertex_color": "ACTIVE",
            "export_all_vertex_colors": False,
            "export_active_vertex_color_when_no_material": True,
        })
    if has_armature or clip_names:
        gltf_kwargs.update({
            "export_animations": True,
            "export_nla_strips": True,
            "export_animation_mode": "NLA_TRACKS",
            "export_def_bones": False,
        })
    bpy.ops.export_scene.gltf(**gltf_kwargs)

    size_kb = round(glb_path.stat().st_size / 1024.0, 1)

    entry: dict[str, Any] = {
        "file": glb_path.name,
        "class": asset_class,
        "variant": int(variant),
        "tris": int(tris),
        "drawCalls": int(draw_calls),
        "sizeKb": float(size_kb),
        "bounds": bounds,
        "sockets": sockets,
        "animNodes": anim_nodes,
    }
    if clip_names:
        entry["animations"] = clip_names

    # 6. Enforce palette budgets.
    max_tris = int(budget["maxTris"])
    max_kb = float(budget["maxKb"])
    max_fp = float(budget["maxFootprint"])

    failures: list[str] = []
    if tris > max_tris:
        failures.append(f"tris {tris} > maxTris {max_tris}")
    if size_kb > max_kb:
        failures.append(f"sizeKb {size_kb:.1f} > maxKb {max_kb:.1f}")
    if footprint > max_fp:
        failures.append(f"footprint {footprint:.4f} > maxFootprint {max_fp:.4f}")

    print(f"=== Unfaded Wood Asset Export: {asset_id} ({asset_class}, v{variant}) ===")
    print(f"  GLB:       {glb_path}")
    print(f"  Tris:      {tris} / {max_tris} [{'FAIL' if tris > max_tris else 'OK'}]")
    print(f"  DrawCalls: {draw_calls}")
    print(f"  Size:      {size_kb:.1f} KB / {max_kb:.1f} KB [{'FAIL' if size_kb > max_kb else 'OK'}]")
    print(
        f"  Bounds:    size={bounds['size']} (footprint={footprint:.4f} / {max_fp:.4f}) "
        f"[{'FAIL' if footprint > max_fp else 'OK'}]"
    )
    print(f"  Sockets:   {sockets}")
    print(f"  AnimNodes: {anim_nodes}")

    if failures:
        raise RuntimeError(
            f"Budget exceeded for '{asset_id}' ({asset_class}): " + "; ".join(failures)
        )

    # 7. Merge/update manifest.json cleanly.
    _update_manifest(m_path, asset_id, entry)
    print(f"  Manifest:  {m_path} (updated '{asset_id}')")
    return entry
