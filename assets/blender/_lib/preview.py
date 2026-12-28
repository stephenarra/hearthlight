"""Fast golden-hour EEVEE preview renderer for Hearthlight assets."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

from .geometry import create_pebble, link_obj
from .materials import REPO_ROOT, get_mat

DEFAULT_PREVIEWS_DIR = REPO_ROOT / "assets" / "previews"


def _compute_scene_bounds(scene: bpy.types.Scene) -> tuple[Vector, Vector]:
    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    for obj in scene.objects:
        if obj.type != "MESH" or obj.name == "PreviewGround":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wp = mw @ Vector(corner)
            xs.append(wp.x)
            ys.append(wp.y)
            zs.append(wp.z)
    if not xs:
        return Vector((-0.5, -0.5, 0.0)), Vector((0.5, 0.5, 1.0))
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def render_asset_preview(
    asset_id: str,
    out_path: str | Path | None = None,
    skip_preview: bool = False,
    ground_mat_name: str = "GrassBase",
    resolution: tuple[int, int] = (640, 480),
) -> Path | None:
    """Render a crisp 3/4 golden-hour daylight EEVEE preview PNG after export."""
    if skip_preview or "--skip-preview" in sys.argv:
        print(f"PREVIEW_SKIPPED={asset_id}")
        return None

    scene = bpy.context.scene
    target_path = (
        Path(out_path).resolve()
        if out_path
        else (DEFAULT_PREVIEWS_DIR / f"{asset_id}.png")
    )
    target_path.parent.mkdir(parents=True, exist_ok=True)

    bmin, bmax = _compute_scene_bounds(scene)
    center = (bmin + bmax) * 0.5
    size = bmax - bmin
    radius = max(size.x, size.y, size.z, 0.25)

    # Add temporary preview ground AFTER export so it never enters the GLB.
    ground = create_pebble(
        "PreviewGround",
        (radius * 9.0, radius * 9.0, radius * 0.06),
        (center.x, center.y, bmin.z - radius * 0.045),
        mat=get_mat(ground_mat_name),
        subdiv=2,
        jitter=0.0,
    )

    # Frame a clean 3/4 front-right view matching Three.js front (+Z => Blender -Y).
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 52.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    link_obj(cam)
    dist = radius * 2.25
    cam.location = center + Vector((dist * 0.66, -dist * 0.86, dist * 0.50))
    direction = (center + Vector((0.0, 0.0, size.z * 0.04))) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = int(resolution[0])
    scene.render.resolution_y = int(resolution[1])
    scene.render.image_settings.file_format = "PNG"
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    world = scene.world or bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.90, 0.83, 0.70, 1.0)
        bg.inputs["Strength"].default_value = 0.56

    sun_data = bpy.data.lights.new("PreviewSun", type="SUN")
    sun_data.energy = 3.1
    sun_data.color = (1.0, 0.87, 0.62)
    sun_data.angle = math.radians(8.0)
    sun = bpy.data.objects.new("PreviewSun", sun_data)
    sun.rotation_euler = (math.radians(46), math.radians(10), math.radians(-38))
    link_obj(sun)

    fill_data = bpy.data.lights.new("PreviewFill", type="AREA")
    fill_data.energy = 22.0 * (radius * radius)
    fill_data.color = (0.70, 0.84, 1.0)
    fill_data.size = radius * 3.5
    fill = bpy.data.objects.new("PreviewFill", fill_data)
    fill.location = center + Vector((-radius * 2.4, -radius * 1.8, radius * 2.2))
    fill.rotation_euler = (center - fill.location).to_track_quat("-Z", "Y").to_euler()
    link_obj(fill)

    scene.render.filepath = str(target_path)
    bpy.ops.render.render(write_still=True)

    # Clean up preview-only objects in case the script keeps working.
    for obj in (ground, cam, sun, fill):
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    print(f"PREVIEW_RENDERED={target_path}")
    return target_path
