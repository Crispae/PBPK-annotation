from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def load_registry(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


@lru_cache(maxsize=1)
def load_profiles(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as handle:
        data = json.load(handle)
    return sorted(data, key=lambda item: item.get("priority", 999))


def role_for_ontology_class(registry: dict, ontology_class: str | None) -> str | None:
    if not ontology_class:
        return None
    return registry.get("roles", {}).get(ontology_class)


def glyph_for_ontology_class(registry: dict, ontology_class: str | None) -> str | None:
    if not ontology_class:
        return None
    return registry.get("glyphs", {}).get(ontology_class)


def focus_organ_for_ontology_class(registry: dict, ontology_class: str | None) -> str | None:
    if not ontology_class:
        return None
    return registry.get("focusOrgans", {}).get(ontology_class)


def center_bands(registry: dict) -> list[dict]:
    return list(registry.get("centerBands", []))


def region_descriptors(registry: dict) -> list[dict]:
    return list(registry.get("regions", []))


def role_to_band(registry: dict, role: str | None) -> str | None:
    if not role:
        return None
    return registry.get("roleToBand", {}).get(role)


def role_to_region(registry: dict, role: str | None) -> str | None:
    if not role:
        return None
    return registry.get("roleToRegion", {}).get(role)


def band_for_ontology_class(registry: dict, ontology_class: str | None) -> str | None:
    if not ontology_class:
        return None
    return registry.get("pbpkoBand", {}).get(ontology_class)


def band_rank_for_ontology_class(registry: dict, ontology_class: str | None) -> int | None:
    if not ontology_class:
        return None
    return registry.get("pbpkoBandRank", {}).get(ontology_class)


def region_for_ontology_class(registry: dict, ontology_class: str | None) -> str | None:
    if not ontology_class:
        return None
    return registry.get("pbpkoRegion", {}).get(ontology_class)


def scaffold_layout(registry: dict, scaffold_key: str | None) -> dict:
    layout = registry.get("scaffoldLayout", {}) or {}
    defaults = dict(layout.get("defaults", {}))
    if not scaffold_key:
        return defaults
    overrides = layout.get("scaffolds", {}).get(scaffold_key, {})
    merged = dict(defaults)
    merged.update(overrides)
    return merged


def region_order_for_scaffold(registry: dict, scaffold_key: str | None) -> list[str]:
    layout = registry.get("scaffoldLayout", {}) or {}
    scaffold = layout.get("scaffolds", {}).get(scaffold_key or "", {})
    order = scaffold.get("regionOrder")
    if order:
        return list(order)
    return list(layout.get("defaults", {}).get("regionOrder", []))
