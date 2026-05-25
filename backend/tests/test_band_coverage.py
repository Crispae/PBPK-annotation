"""Verify that the PBPKG registry resolves every mapped PBPKO compartment to
a center band and a layout region.  This guards against silent gaps in
`mappings/pbpko_to_pbpkg-glyphs.csv` and ensures the layout engine never
falls back to keyword heuristics for a mapped compartment.
"""

from __future__ import annotations

from backend.app.paths import REGISTRY_PATH
from backend.app.registry import (
    band_for_ontology_class,
    band_rank_for_ontology_class,
    center_bands,
    load_registry,
    region_descriptors,
    region_for_ontology_class,
    region_order_for_scaffold,
    role_to_band,
    role_to_region,
    scaffold_layout,
)


def test_registry_publishes_center_bands() -> None:
    registry = load_registry(REGISTRY_PATH)
    bands = center_bands(registry)
    assert bands, "centerBands must be non-empty"
    keys = [band["key"] for band in bands]
    for required in ("upper", "cardio", "portal_group", "hepatic", "systemic", "excretion"):
        assert required in keys, f"missing band: {required}"

    orders = [band.get("order", 999) for band in bands]
    assert orders == sorted(orders), "centerBands must be sorted by diagramOrder"


def test_registry_publishes_regions() -> None:
    registry = load_registry(REGISTRY_PATH)
    regions = region_descriptors(registry)
    assert regions, "regions must be non-empty"
    keys = {region["key"] for region in regions}
    for required in (
        "venous_column",
        "arterial_column",
        "lung_region",
        "organ_stack",
        "portal_block",
        "excretion_region",
    ):
        assert required in keys, f"missing region: {required}"


def test_role_to_band_covers_all_layout_roles() -> None:
    registry = load_registry(REGISTRY_PATH)
    role_keys = set(registry.get("roleIris", {}).keys())
    # venous/arterial intentionally do not have a center band (they live in
    # the side blood columns).
    expected = role_keys - {"venous", "arterial"}
    for role in expected:
        assert role_to_band(registry, role), f"missing roleToBand for role={role}"


def test_role_to_region_covers_all_layout_roles() -> None:
    registry = load_registry(REGISTRY_PATH)
    for role in registry.get("roleIris", {}):
        assert role_to_region(registry, role), f"missing roleToRegion for role={role}"


def test_every_mapped_pbpko_class_resolves_to_a_band() -> None:
    registry = load_registry(REGISTRY_PATH)
    roles = registry.get("roles", {})
    pbpko_band = registry.get("pbpkoBand", {})
    band_keys = {band["key"] for band in center_bands(registry)}

    unresolved: list[str] = []
    for pbpko_id, role in roles.items():
        if role in ("venous", "arterial"):
            continue  # side columns, not center bands
        band = band_for_ontology_class(registry, pbpko_id) or role_to_band(registry, role)
        if band is None or band not in band_keys:
            unresolved.append(pbpko_id)

    assert not unresolved, f"PBPKO classes without a resolvable band: {unresolved}"

    # CSV-declared bands must be known.
    unknown = [pid for pid, key in pbpko_band.items() if key not in band_keys]
    assert not unknown, f"unknown band keys in CSV: {unknown}"


def test_every_mapped_pbpko_class_resolves_to_a_region() -> None:
    registry = load_registry(REGISTRY_PATH)
    roles = registry.get("roles", {})
    region_keys = {region["key"] for region in region_descriptors(registry)}

    unresolved: list[str] = []
    for pbpko_id, role in roles.items():
        region = region_for_ontology_class(registry, pbpko_id) or role_to_region(registry, role)
        if region is None or region not in region_keys:
            unresolved.append(pbpko_id)

    assert not unresolved, f"PBPKO classes without a resolvable region: {unresolved}"


def test_band_ranks_are_non_negative_integers() -> None:
    registry = load_registry(REGISTRY_PATH)
    for pbpko_id in registry.get("pbpkoBandRank", {}):
        rank = band_rank_for_ontology_class(registry, pbpko_id)
        assert isinstance(rank, int) and rank >= 0


def test_scaffold_layout_has_region_order_for_every_scaffold() -> None:
    registry = load_registry(REGISTRY_PATH)
    for scaffold_key in registry.get("scaffoldIris", {}):
        order = region_order_for_scaffold(registry, scaffold_key)
        assert order, f"scaffold {scaffold_key} must declare a regionOrder"
        merged = scaffold_layout(registry, scaffold_key)
        assert merged.get("totalWidth"), f"scaffold {scaffold_key} missing totalWidth"


def test_registry_version_is_at_least_0_4_0() -> None:
    registry = load_registry(REGISTRY_PATH)
    version = registry.get("version", "0.0.0")
    parts = [int(p) for p in version.split(".")]
    assert parts >= [0, 4, 0], f"registry version too old: {version}"
