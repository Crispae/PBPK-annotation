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
