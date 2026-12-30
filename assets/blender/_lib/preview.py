"""Fast storybook watercolor & dip-pen ink EEVEE preview renderer for Unfaded Wood assets."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

from .geometry import create_pebble, link_obj
from .materials import REPO_ROOT, load_palette

DEFAULT_PREVIEWS_DIR = REPO_ROOT / "assets" / "previews"


def _hex_to_linear(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def _s2l(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (_s2l(r), _s2l(g), _s2l(b))


def _compute_scene_bounds(scene: bpy.types.Scene) -> tuple[Vector, Vector]:
    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    for obj in scene.objects:
        if obj.type != "MESH" or obj.name == "PreviewGround" or obj.name.startswith("PreviewOutline_"):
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


def _make_paper_ground_mat() -> bpy.types.Material:
    mat = bpy.data.materials.new("PreviewPaperGround")
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        # Warm cream cold-press cotton parchment (#F4E9D4)
        bsdf.inputs["Base Color"].default_value = (0.89, 0.81, 0.65, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.98
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.02
    return mat


def _make_ink_mat(name: str, hex_color: str) -> bpy.types.Material:
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new(type="ShaderNodeOutputMaterial")
    emit = tree.nodes.new(type="ShaderNodeEmission")
    lr, lg, lb = _hex_to_linear(hex_color)
    emit.inputs["Color"].default_value = (lr, lg, lb, 1.0)
    emit.inputs["Strength"].default_value = 1.0
    tree.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    mat.use_backface_culling = True
    return mat


def _attach_preview_outlines(scene: bpy.types.Scene) -> list[bpy.types.Object]:
    """Add temporary inverted-hull dip-pen outlines matching palette.json specs."""
    palette_mats = load_palette().get("materials", {})
    created: list[bpy.types.Object] = []
    meshes = [
        o for o in list(scene.objects)
        if o.type == "MESH" and o.name != "PreviewGround" and not o.name.startswith("PreviewOutline_")
    ]
    for obj in meshes:
        if not obj.data.materials:
            continue
        mat_key = obj.data.materials[0].name.split(".")[0]
        spec = palette_mats.get(mat_key, {})
        thickness = float(spec.get("outline", 0.0))
        if thickness <= 0.0:
            continue
        # Slightly bolder on previews so ink linework reads cleanly at 640x480
        outline_col = str(spec.get("outlineColor", "#34241B"))
        ink_mat = _make_ink_mat(f"PreviewInk_{outline_col}", outline_col)

        dup = obj.copy()
        dup.data = obj.data.copy()
        dup.name = f"PreviewOutline_{obj.name}"
        dup.data.materials.clear()
        dup.data.materials.append(ink_mat)
        dup.visible_shadow = False

        # Flip normals inward for BackSide culling and push along vertex normals
        scale_val = max(0.0028, thickness * 0.92)
        for v in dup.data.vertices:
            v.co += v.normal * scale_val
        for poly in dup.data.polygons:
            poly.flip()
        dup.data.update()

        link_obj(dup)
        created.append(dup)
    return created


def render_asset_preview(
    asset_id: str,
    out_path: str | Path | None = None,
    skip_preview: bool = False,
    ground_mat_name: str = "GrassBase",
    resolution: tuple[int, int] = (640, 480),
) -> Path | None:
    """Render a 3/4 storybook watercolor & ink EEVEE preview PNG after export."""
    del ground_mat_name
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

    # Add temporary cotton-parchment ground & ink outlines AFTER export so neither enters the GLB.
    paper_mat = _make_paper_ground_mat()
    ground = create_pebble(
        "PreviewGround",
        (radius * 9.0, radius * 9.0, radius * 0.06),
        (center.x, center.y, bmin.z - radius * 0.045),
        mat=paper_mat,
        subdiv=2,
        jitter=0.0,
    )
    outlines = _attach_preview_outlines(scene)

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
        bg.inputs["Color"].default_value = (0.94, 0.88, 0.76, 1.0)
        bg.inputs["Strength"].default_value = 0.68

    sun_data = bpy.data.lights.new("PreviewSun", type="SUN")
    sun_data.energy = 2.65
    sun_data.color = (1.0, 0.90, 0.72)
    sun_data.angle = math.radians(14.0)
    sun = bpy.data.objects.new("PreviewSun", sun_data)
    sun.rotation_euler = (math.radians(46), math.radians(10), math.radians(-38))
    link_obj(sun)

    fill_data = bpy.data.lights.new("PreviewFill", type="AREA")
    fill_data.energy = 26.0 * (radius * radius)
    fill_data.color = (0.72, 0.82, 0.98)
    fill_data.size = radius * 3.8
    fill = bpy.data.objects.new("PreviewFill", fill_data)
    fill.location = center + Vector((-radius * 2.4, -radius * 1.8, radius * 2.2))
    fill.rotation_euler = (center - fill.location).to_track_quat("-Z", "Y").to_euler()
    link_obj(fill)

    scene.render.filepath = str(target_path)
    bpy.ops.render.render(write_still=True)

    # Clean up preview-only objects & materials in case the script keeps working.
    for obj in (*outlines, ground, cam, sun, fill):
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    if paper_mat.name in bpy.data.materials:
        bpy.data.materials.remove(paper_mat, do_unlink=True)
    for mat in list(bpy.data.materials):
        if mat.name.startswith("PreviewInk_"):
            bpy.data.materials.remove(mat, do_unlink=True)

    print(f"PREVIEW_RENDERED={target_path}")
    return target_path
