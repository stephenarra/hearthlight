"""Palette-driven Principled BSDF materials for Unfaded Wood assets."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import bpy

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_PALETTE_PATH = REPO_ROOT / "assets" / "palette.json"

_PALETTE_CACHE: dict[Path, dict[str, Any]] = {}


def load_palette(path: str | Path | None = None) -> dict[str, Any]:
    """Load and cache assets/palette.json."""
    resolved = Path(path).resolve() if path else DEFAULT_PALETTE_PATH
    if resolved not in _PALETTE_CACHE:
        with resolved.open("r", encoding="utf-8") as fh:
            _PALETTE_CACHE[resolved] = json.load(fh)
    return _PALETTE_CACHE[resolved]


def get_budget(asset_class: str, path: str | Path | None = None) -> dict[str, float]:
    """Return the budget limits dict for an asset class ('prop', 'landmark', 'unit')."""
    palette = load_palette(path)
    budgets = palette.get("budgets", {})
    if asset_class not in budgets:
        known = ", ".join(sorted(budgets.keys()))
        raise KeyError(f"Unknown asset class '{asset_class}'. Available: {known}")
    return budgets[asset_class]


def _ensure_node_tree(mat: bpy.types.Material) -> bpy.types.NodeTree:
    # Blender 5.x creates materials with a node tree already enabled.
    if mat.node_tree is None:
        mat.use_nodes = True
    return mat.node_tree


def get_mat(name: str, palette_path: str | Path | None = None) -> bpy.types.Material:
    """Return a cached Blender Principled BSDF material driven by palette.json."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing

    palette = load_palette(palette_path)
    materials = palette.get("materials", {})
    if name not in materials:
        known = ", ".join(sorted(materials.keys()))
        raise KeyError(f"Material '{name}' not found in palette.json. Available: {known}")

    spec = materials[name]
    mat = bpy.data.materials.new(name=name)
    tree = _ensure_node_tree(mat)
    bsdf = tree.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = tree.nodes.new(type="ShaderNodeBsdfPrincipled")

    base_rgb = spec["linear"]
    bsdf.inputs["Base Color"].default_value = (
        float(base_rgb[0]),
        float(base_rgb[1]),
        float(base_rgb[2]),
        1.0,
    )
    bsdf.inputs["Roughness"].default_value = float(spec.get("roughness", 0.88))
    bsdf.inputs["Metallic"].default_value = float(spec.get("metallic", 0.0))

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.24

    if spec.get("emissive"):
        em_rgb = spec.get("emissionLinear", base_rgb)
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (
                float(em_rgb[0]),
                float(em_rgb[1]),
                float(em_rgb[2]),
                1.0,
            )
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(
                spec.get("emissionStrength", 1.0)
            )

    return mat
