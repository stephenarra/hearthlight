"""Sculpted critter kit: soft fused forms with their markings painted into the surface.

Characters are built from a few big overlapping blobs that are melted into one
skin, then coloured per vertex. That keeps silhouettes simple enough to read at
board size, and puts masks, bellies and stripes in the paint instead of in
extra geometry. Units are metres on a 1 m tile. Front is -Y, up is +Z.
"""

from __future__ import annotations

import math
from typing import Callable, Sequence

import bmesh
import bpy
from mathutils import Euler, Vector

from .geometry import link_obj, smooth_shade
from .materials import get_mat

Color = tuple[float, float, float]
Paint = Callable[[Vector, Vector], Color]

# What a surface is, stored in the paint's alpha for the shader:
#   fur     drawn over with pen ticks
#   plain   wood, metal, skin, claws: wash only
#   garment the one thing a raider wears that keeps its colour outside the light
SURFACE = {"fur": 1.0, "plain": 0.7, "garment": 0.4}


def rgb(hex_str: str) -> Color:
    h = hex_str.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def mix(a: Color, b: Color, t: float) -> Color:
    t = max(0.0, min(1.0, t))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def step(lo: float, hi: float, v: float) -> float:
    t = max(0.0, min(1.0, (v - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def soaked(c: Color, ink: Color, depth: float, p: Vector, wobble: float = 0.035) -> Color:
    """Wet ink over fur. Depth is how far inside the ink a point is, in metres; the edge of it is ragged."""
    rag = math.sin(p.x * 31 + p.z * 23 + 1.1) * math.sin(p.y * 27 + 0.6) + 0.5 * math.sin(p.z * 61 + p.y * 43 + p.x * 17)
    return mix(c, ink, step(-0.014, 0.014, depth + wobble * rag))


def hollow(p: Vector, x: float, z: float, wide: float = 0.05, tall: float = 0.03, slant: float = 0.45) -> float:
    """The black hollow round each ember eye, slanting down to the nose. 1 inside it."""
    dx, dz = abs(p.x) - x, p.z - z
    u, v = dx * math.cos(slant) + dz * math.sin(slant), dz * math.cos(slant) - dx * math.sin(slant)
    return step(1.25, 0.8, math.hypot(u / wide, v / tall))


def node(name: str, loc: Sequence[float], parent: bpy.types.Object | None = None) -> bpy.types.Object:
    """A joint, placed in model space."""
    obj = bpy.data.objects.new(name, None)
    obj.rotation_mode = "XYZ"
    link_obj(obj)
    world = Vector(loc)
    obj["at"] = tuple(world)
    if parent is not None:
        obj.parent = parent
        world = world - Vector(parent["at"])
    obj.location = world
    return obj


def ball(at: Sequence[float], radii: Sequence[float] | float, rot: Sequence[float] = (0, 0, 0)):
    r = (radii, radii, radii) if isinstance(radii, (int, float)) else radii
    return ("ball", at, r, rot)


def limb(*points: Sequence[float]):
    """A tapering tube through (x, y, z, radius) points."""
    return ("limb", points)


def both(*shapes):
    """Mirror shapes across the X axis."""
    out = list(shapes)
    for s in shapes:
        if s[0] == "ball":
            out.append(("ball", (-s[1][0], s[1][1], s[1][2]), s[2], (s[3][0], -s[3][1], -s[3][2])))
        else:
            out.append(("limb", [(-p[0], *p[1:]) for p in s[1]]))
    return out


def _spline(points: Sequence[Sequence[float]]) -> list[tuple[Vector, float]]:
    out: list[tuple[Vector, float]] = []
    pts = [Vector((*p[:3], p[3])).to_4d() if len(p) == 3 else Vector(p) for p in points]
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        count = max(3, int((p2.xyz - p1.xyz).length / max(0.006, min(p1.w, p2.w) * 0.35)))
        for s in range(count):
            t = s / count
            q = 0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3)
            out.append((q.xyz, max(0.004, q.w)))
    out.append((pts[-1].xyz, pts[-1].w))
    return out


def _finish(obj: bpy.types.Object, parent: bpy.types.Object, paint: Paint, mat: str, surface: str, soft: bool = True) -> bpy.types.Object:
    mesh = obj.data
    if soft:
        smooth_shade(mesh)
    attr = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, v in enumerate(mesh.vertices):
        c = paint(v.co, v.normal)
        # A little pooled pigment underneath, a little bare paper on top.
        lift = 0.90 + 0.13 * (v.normal.z * 0.5 + 0.5)
        attr.data[i].color = (*(max(0.0, min(1.0, k * lift)) for k in c), SURFACE[surface])
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = 0
    mesh.materials.clear()
    mesh.materials.append(get_mat(mat))
    pivot = Vector(parent["at"])
    for v in mesh.vertices:
        v.co -= pivot
    obj.parent = parent
    return obj


def clay(
    name: str,
    parent: bpy.types.Object,
    shapes: Sequence,
    paint: Paint | Color,
    mat: str,
    tris: int = 700,
    voxel: float = 0.012,
    soften: int = 16,
    surface: str = "fur",
) -> bpy.types.Object:
    """Melt blobs into one skin, thin it to budget, and paint it."""
    bm = bmesh.new()
    for s in shapes:
        if s[0] == "ball":
            _, at, r, rot = s
            m = Euler(rot).to_matrix()
            made = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)["verts"]
            for v in made:
                v.co = m @ Vector((v.co.x * r[0], v.co.y * r[1], v.co.z * r[2])) + Vector(at)
        else:
            for at, r in _spline(s[1]):
                made = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)["verts"]
                for v in made:
                    v.co += at
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    remesh = obj.modifiers.new("Melt", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    smooth = obj.modifiers.new("Soften", "SMOOTH")
    smooth.iterations = soften
    smooth.factor = 0.5
    deps = bpy.context.evaluated_depsgraph_get()
    count = sum(len(p.vertices) - 2 for p in obj.evaluated_get(deps).data.polygons)
    thin = obj.modifiers.new("Thin", "DECIMATE")
    thin.ratio = min(1.0, tris / max(1, count))
    deps = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    obj.modifiers.clear()
    obj.data = baked
    return _finish(obj, parent, paint if callable(paint) else (lambda _p, _n: paint), mat, surface)


def sheet(
    name: str,
    parent: bpy.types.Object,
    rows: Sequence[tuple[float, float, float]],
    arc: tuple[float, float],
    color: Color,
    mat: str,
    center: tuple[float, float] = (0.0, 0.0),
    cols: int = 14,
    folds: float = 0.018,
    tatter: float = 0.03,
    thickness: float = 0.016,
    surface: str = "garment",
    ink: Color | None = None,
) -> bpy.types.Object:
    """Hanging cloth around the back. Rows are (z, radius_x, radius_y); arc is degrees, 90 = straight back."""
    bm = bmesh.new()
    grid = []
    for r, (z, rx, ry) in enumerate(rows):
        t = r / (len(rows) - 1)
        line = []
        for c in range(cols + 1):
            a = math.radians(arc[0] + (arc[1] - arc[0]) * c / cols)
            fold = math.sin(c * 1.9) * folds * t
            drop = (tatter * (0.5 + 0.5 * math.sin(c * 2.6 + 0.7))) if r == len(rows) - 1 else 0.0
            line.append(bm.verts.new((center[0] + math.cos(a) * (rx + fold), center[1] + math.sin(a) * (ry + fold), z + drop)))
        grid.append(line)
    for r in range(len(rows) - 1):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thickness)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    top, bottom = rows[0][0], rows[-1][0]

    def paint(p: Vector, _n: Vector) -> Color:
        t = (top - p.z) / max(0.001, top - bottom)
        crease = 0.5 + 0.5 * math.sin((math.atan2(p.y - center[1], p.x - center[0]) - math.radians(arc[0])) / math.radians(arc[1] - arc[0]) * cols * 1.9)
        c = mix(mix(color, (1.0, 0.95, 0.84), 0.10 * (1 - t)), (0.24, 0.17, 0.2), 0.16 * t + 0.14 * crease * t)
        return soaked(c, ink, (t - 0.72) * (top - bottom), p, 0.03) if ink else c

    return _finish(obj, parent, paint, mat, surface)


def rod(name: str, parent, a, b, r1: float, r2: float, color, mat: str, sides: int = 8, surface: str = "plain"):
    """A turned stick, cone or disc from point a to point b."""
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r1, radius2=r2, depth=(b - a).length)
    turn = (b - a).to_track_quat("Z", "Y").to_matrix()
    for v in bm.verts:
        v.co = turn @ v.co + (a + b) / 2
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link_obj(bpy.data.objects.new(name, mesh))
    return _finish(obj, parent, color if callable(color) else (lambda _p, _n: color), mat, surface, soft=False)


def bead(name: str, parent, at, radii, mat: str, rot=(0, 0, 0)):
    """Eyes, noses and buttons: one flat-coloured pebble using a palette material."""
    bm = bmesh.new()
    r = (radii, radii, radii) if isinstance(radii, (int, float)) else radii
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    m = Euler(rot).to_matrix()
    offset = Vector(at) - Vector(parent["at"])
    for v in bm.verts:
        v.co = m @ Vector((v.co.x * r[0], v.co.y * r[1], v.co.z * r[2])) + offset
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    mesh.materials.append(get_mat(mat))
    obj = link_obj(bpy.data.objects.new(name, mesh))
    obj.parent = parent
    return obj


def animate(nodes: dict[str, bpy.types.Object], clips: dict[str, tuple[int, dict[str, list]]]) -> None:
    """Key each clip as its own NLA track. Keys are (frame, (dx, dy, dz), (rx, ry, rz) in degrees)."""
    scene = bpy.context.scene
    scene.render.fps = 24
    for clip, (end, table) in clips.items():
        for key, obj in nodes.items():
            rest = obj.location.copy()
            data = obj.animation_data or obj.animation_data_create()
            action = bpy.data.actions.new(f"{obj.name}_{clip}")
            data.action = action
            zero = (0.0, 0.0, 0.0)
            for frame, move, turn in table.get(key, [(1, zero, zero), (end, zero, zero)]):
                obj.location = rest + Vector(move)
                obj.rotation_euler = tuple(math.radians(d) for d in turn)
                obj.keyframe_insert("location", frame=frame)
                obj.keyframe_insert("rotation_euler", frame=frame)
            track = data.nla_tracks.new()
            track.name = clip
            strip = track.strips.new(clip, 1, action)
            strip.action_frame_start, strip.action_frame_end = 1.0, float(end)
            data.action = None
            obj.location, obj.rotation_euler = rest, zero


def biped_clips(bounce: float = 0.03, sway: float = 7.0, stride: float = 34.0, lean: float = 6.0, walk_frames: int = 24) -> dict:
    """Idle, walk and attack for anything on two legs, tuned by weight and hurry."""
    z = (0.0, 0.0, 0.0)
    q, h, t, e = walk_frames // 4 + 1, walk_frames // 2 + 1, walk_frames * 3 // 4 + 1, walk_frames + 1
    up = (0.0, 0.0, bounce)
    return {
        "idle": (49, {
            "body": [(1, z, z), (25, (0, 0, 0.006), (1.5, 0, 2)), (49, z, z)],
            "head": [(1, z, z), (15, z, (2, 0, 9)), (30, z, (-2, 3, -7)), (49, z, z)],
            "tail": [(1, z, (0, 0, -7)), (25, z, (4, 0, 8)), (49, z, (0, 0, -7))],
            "arm_L": [(1, z, z), (25, z, (5, 0, 0)), (49, z, z)],
            "arm_R": [(1, z, z), (25, z, (-4, 0, 0)), (49, z, z)],
        }),
        "walk": (e, {
            "root": [(1, z, z), (q, up, (0, -sway * 0.6, 0)), (h, z, z), (t, up, (0, sway * 0.6, 0)), (e, z, z)],
            "body": [(1, z, (lean, 0, 0)), (q, z, (lean + 2, 0, sway)), (h, z, (lean, 0, 0)), (t, z, (lean + 2, 0, -sway)), (e, z, (lean, 0, 0))],
            "head": [(1, z, (-lean, 0, 0)), (q, z, (-lean - 2, sway * 0.5, -sway)), (h, z, (-lean, 0, 0)), (t, z, (-lean - 2, -sway * 0.5, sway)), (e, z, (-lean, 0, 0))],
            "tail": [(1, z, (6, 0, -12)), (h, z, (-4, 0, 12)), (e, z, (6, 0, -12))],
            "cape": [(1, z, (-5, 0, -3)), (q, z, (-13, 0, 0)), (h, z, (-5, 0, 3)), (t, z, (-13, 0, 0)), (e, z, (-5, 0, -3))],
            "leg_L": [(1, z, z), (q, (0, 0, 0.02), (-stride, 0, 0)), (h, z, z), (t, z, (stride * 0.8, 0, 0)), (e, z, z)],
            "leg_R": [(1, z, z), (q, z, (stride * 0.8, 0, 0)), (h, z, z), (t, (0, 0, 0.02), (-stride, 0, 0)), (e, z, z)],
            "arm_L": [(1, z, z), (q, z, (18, 0, 0)), (h, z, z), (t, z, (-18, 0, 0)), (e, z, z)],
            "arm_R": [(1, z, z), (q, z, (-8, 0, 0)), (h, z, z), (t, z, (8, 0, 0)), (e, z, z)],
        }),
        "attack": (22, {
            "root": [(1, z, z), (7, (0, 0.04, 0.01), (-9, 0, 0)), (11, (0, -0.1, 0), (14, 0, 0)), (22, z, z)],
            "head": [(1, z, z), (7, z, (-8, 0, 8)), (11, z, (10, 0, -8)), (22, z, z)],
            "arm_R": [(1, z, z), (7, z, (-46, 0, 0)), (11, z, (52, 0, 0)), (22, z, z)],
            "arm_L": [(1, z, z), (7, z, (20, 0, 0)), (11, z, (-30, 0, 0)), (22, z, z)],
        }),
    }


def merge_parts(nodes: dict[str, bpy.types.Object]) -> None:
    """One mesh per joint and material, to keep draw calls down."""
    for key, parent in nodes.items():
        groups: dict[str, list[bpy.types.Object]] = {}
        for child in parent.children:
            if child.type == "MESH":
                groups.setdefault(child.data.materials[0].name, []).append(child)
        for mat_name, objs in groups.items():
            bpy.ops.object.select_all(action="DESELECT")
            for o in objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            if len(objs) > 1:
                bpy.ops.object.join()
            objs[0].name = f"Part_{key}_{mat_name}"


def build_unit(asset_id: str, build: Callable[[], tuple[dict[str, bpy.types.Object], dict]], size: float = 1.0, asset_class: str = "unit") -> None:
    """Script entry point shared by every critter file. Size shrinks the finished model onto its tile."""
    import sys

    from .export import export_asset
    from .geometry import reset_scene
    from .preview import render_asset_preview

    reset_scene()
    nodes, clips = build()
    merge_parts(nodes)
    animate(nodes, clips)
    nodes["root"].scale = (size, size, size)
    bpy.context.view_layer.update()
    export_asset(asset_id=asset_id, asset_class=asset_class)
    if "--skip-preview" not in sys.argv:
        render_asset_preview(asset_id=asset_id)
