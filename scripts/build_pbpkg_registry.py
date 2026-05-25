#!/usr/bin/env python3
"""Build browser JSON registry from pbpkg ontology and PBPKO bridge mappings.

The registry is the runtime source of truth for the visualizer and the
backend.  In addition to roles / scaffolds / routes / glyphs, this builder
emits the diagram-layout vocabulary (CenterColumnBand instances, LayoutRegion
subclasses, per-scaffold geometry) so the layout engine does not need any
hardcoded JS constants.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path

from rdflib import Graph, Namespace

PBPKG = Namespace("https://w3id.org/pbpkg#")

ROLE_CLASSES = {
    "VenousBloodRole",
    "ArterialBloodRole",
    "LungRole",
    "LiverRole",
    "PortalOrganRole",
    "EliminationRole",
    "TissueRole",
    "OtherRole",
}

CATEGORY_CLASSES = {
    "BloodCategory",
    "TissueCategory",
    "ExcretionCategory",
    "OtherCategory",
}


def local_pbpko_id(iri: str) -> str:
    match = re.search(r"PBPKO_(\d+)$", iri)
    if match:
        return f"PBPKO_{match.group(1)}"
    match = re.search(r"PBPKO_\d+", iri)
    return match.group(0) if match else iri


def _as_str(value) -> str:
    return str(value) if value is not None else ""


def _to_bool(value: str) -> bool:
    return _as_str(value).strip().lower() in {"true", "1", "yes"}


def _to_int(value, default: int = 0) -> int:
    try:
        return int(str(value))
    except (TypeError, ValueError):
        return default


def _to_float(value, default: float = 0.0) -> float:
    try:
        return float(str(value))
    except (TypeError, ValueError):
        return default


def load_ontology_keys(ttl_path: Path) -> dict:
    graph = Graph()
    graph.parse(ttl_path, format="turtle")

    role_iris: dict[str, str] = {}
    scaffold_iris: dict[str, str] = {}
    route_iris: dict[str, str] = {}
    glyph_iris: dict[str, str] = {}
    category_iris: dict[str, str] = {}

    for subject, key in graph.subject_objects(PBPKG.roleKey):
        role_iris[str(key)] = str(subject)
    for subject, key in graph.subject_objects(PBPKG.scaffoldKey):
        scaffold_iris[str(key)] = str(subject)
    for subject, key in graph.subject_objects(PBPKG.routeKey):
        route_iris[str(key)] = str(subject)
    for subject, key in graph.subject_objects(PBPKG.glyphKey):
        glyph_iris[str(key)] = str(subject)
    for subject, key in graph.subject_objects(PBPKG.categoryKey):
        category_iris[str(key)] = str(subject)

    role_iri_to_key = {v: k for k, v in role_iris.items()}

    role_defaults: dict[str, dict] = {}
    for role_iri, role_key in role_iri_to_key.items():
        from rdflib import URIRef

        subj = URIRef(role_iri)
        default_band = graph.value(subj, PBPKG.defaultBand)
        default_region = graph.value(subj, PBPKG.defaultRegion)
        role_defaults[role_key] = {
            "band": _as_str(default_band) or None,
            "region": _as_str(default_region) or None,
        }

    # Center column bands (instances of pbpkg:CenterColumnBand).
    bands_from_ontology: list[dict] = []
    for subject, key in graph.subject_objects(PBPKG.bandKey):
        order = graph.value(subject, PBPKG.diagramOrder)
        row_type = graph.value(subject, PBPKG.rowType)
        bands_from_ontology.append(
            {
                "iri": str(subject),
                "key": str(key),
                "order": _to_int(order, 999),
                "rowType": _as_str(row_type) or "single",
            }
        )
    bands_from_ontology.sort(key=lambda b: b["order"])

    # Layout region subclasses (classes that carry pbpkg:regionKey).
    regions_from_ontology: list[dict] = []
    for subject, key in graph.subject_objects(PBPKG.regionKey):
        region_type = graph.value(subject, PBPKG.regionType)
        peripheral = graph.value(subject, PBPKG.isPeripheralRegion)
        peripheral_bool = False
        if peripheral is not None:
            peripheral_bool = _to_bool(str(peripheral))
        regions_from_ontology.append(
            {
                "iri": str(subject),
                "key": str(key),
                "type": _as_str(region_type) or "other_region",
                "peripheral": peripheral_bool,
            }
        )

    # Scaffold region order (declared on scaffold classes).
    scaffold_region_order: dict[str, list[str]] = {}
    scaffold_iri_to_key = {v: k for k, v in scaffold_iris.items()}
    for scaffold_iri, scaffold_key in scaffold_iri_to_key.items():
        from rdflib import URIRef

        order = graph.value(URIRef(scaffold_iri), PBPKG.regionOrder)
        if order:
            scaffold_region_order[scaffold_key] = [
                p.strip() for p in str(order).split(",") if p.strip()
            ]

    return {
        "roleIris": role_iris,
        "scaffoldIris": scaffold_iris,
        "routeIris": route_iris,
        "glyphIris": glyph_iris,
        "categoryIris": category_iris,
        "roleDefaults": role_defaults,
        "centerBandsFromOntology": bands_from_ontology,
        "regionsFromOntology": regions_from_ontology,
        "scaffoldRegionOrder": scaffold_region_order,
    }


def load_sssom_mappings(sssom_path: Path, role_iris: dict[str, str], category_iris: dict[str, str]) -> tuple[dict, dict, list]:
    iri_to_role_key = {v: k for k, v in role_iris.items()}
    iri_to_category_key = {v: k for k, v in category_iris.items()}

    roles: dict[str, str] = {}
    categories: dict[str, str] = {}
    blood_ids: set[str] = set()

    with sssom_path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle, delimiter="\t")
        for row in reader:
            subject = row.get("subject_id", "").strip()
            obj = row.get("object_id", "").strip()
            if not subject or not obj:
                continue

            pbpko_id = local_pbpko_id(subject)
            obj_local = obj.rsplit("#", 1)[-1] if "#" in obj else obj.rsplit("/", 1)[-1]
            predicate = row.get("predicate_id", "")

            if obj_local in ROLE_CLASSES and obj in iri_to_role_key:
                if pbpko_id not in roles or "exactMatch" in predicate:
                    roles[pbpko_id] = iri_to_role_key[obj]

            if obj_local in CATEGORY_CLASSES and obj in iri_to_category_key:
                if pbpko_id not in categories or "exactMatch" in predicate:
                    categories[pbpko_id] = iri_to_category_key[obj]

            if iri_to_category_key.get(obj) == "blood":
                blood_ids.add(pbpko_id)

    return roles, categories, sorted(blood_ids)


def load_glyph_mappings(glyph_csv: Path) -> dict:
    glyphs: dict[str, str] = {}
    parent_organs: dict[str, str] = {}
    semantic_types: dict[str, str] = {}
    focus_organs: dict[str, str] = {}
    pbpko_band: dict[str, str] = {}
    pbpko_band_rank: dict[str, int] = {}
    pbpko_region: dict[str, str] = {}

    with glyph_csv.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            pbpko_id = row.get("pbpko_id", "").strip()
            if not pbpko_id:
                continue
            glyph = row.get("glyph_key", "").strip()
            parent = row.get("parent_organ", "").strip()
            sem_type = row.get("semantic_type", "").strip()
            focus = row.get("focus_organ", "").strip()
            band = row.get("diagram_band", "").strip()
            rank = row.get("diagram_rank", "").strip()
            region = row.get("region_key", "").strip()
            if glyph:
                glyphs[pbpko_id] = glyph
            if parent:
                parent_organs[pbpko_id] = parent
            if sem_type:
                semantic_types[pbpko_id] = sem_type
            if focus:
                focus_organs[pbpko_id] = focus
            if band:
                pbpko_band[pbpko_id] = band
            if rank != "":
                pbpko_band_rank[pbpko_id] = _to_int(rank, 0)
            if region:
                pbpko_region[pbpko_id] = region

    return {
        "glyphs": glyphs,
        "parentOrgans": parent_organs,
        "semanticTypes": sem_type_map(semantic_types),
        "focusOrgans": focus_organs,
        "pbpkoBand": pbpko_band,
        "pbpkoBandRank": pbpko_band_rank,
        "pbpkoRegion": pbpko_region,
    }


def sem_type_map(values: dict) -> dict:
    """Identity passthrough kept for forward compatibility with future normalisation."""
    return values


def load_json_rules(path: Path) -> list:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def load_json_object(path: Path) -> dict:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def merge_center_bands(
    ontology_bands: list[dict],
    config_data: dict,
) -> tuple[list[dict], dict, dict]:
    """Return ordered center bands, roleToBand, and keyword fallback metadata."""
    config_bands = config_data.get("bands", []) if config_data else []
    by_key: dict[str, dict] = {}

    for band in ontology_bands:
        by_key[band["key"]] = {
            "key": band["key"],
            "order": band["order"],
            "rowType": band["rowType"],
            "peripheral": False,
            "iri": band.get("iri"),
        }

    for band in config_bands:
        key = band.get("key")
        if not key:
            continue
        merged = by_key.get(key, {})
        merged.update(
            {
                "key": key,
                "order": _to_int(band.get("order", merged.get("order", 999))),
                "rowType": band.get("rowType", merged.get("rowType", "single")),
                "peripheral": bool(band.get("peripheral", merged.get("peripheral", False))),
                "label": band.get("label"),
                "comment": band.get("comment"),
            }
        )
        if "iri" not in merged and "iri" in by_key.get(key, {}):
            merged["iri"] = by_key[key]["iri"]
        by_key[key] = merged

    bands = sorted(by_key.values(), key=lambda b: b["order"])
    role_to_band = dict(config_data.get("roleToBand", {})) if config_data else {}
    keyword_fallback = config_data.get("keywordFallback", []) if config_data else []
    portal_rank = config_data.get("portalOrganRank", []) if config_data else []
    systemic_rank = config_data.get("systemicRank", []) if config_data else []
    return bands, role_to_band, {
        "keywordFallback": keyword_fallback,
        "portalOrganRank": portal_rank,
        "systemicRank": systemic_rank,
    }


def merge_regions(
    ontology_regions: list[dict],
    config_data: dict,
    scaffold_region_order: dict[str, list[str]],
) -> tuple[list[dict], dict]:
    """Return the merged region descriptors and per-scaffold region order."""
    by_key: dict[str, dict] = {}

    for region in ontology_regions:
        by_key[region["key"]] = {
            "key": region["key"],
            "type": region["type"],
            "peripheral": region.get("peripheral", False),
            "iri": region.get("iri"),
        }

    for region in (config_data or {}).get("regions", []):
        key = region.get("key")
        if not key:
            continue
        merged = by_key.get(key, {})
        merged.update(
            {
                "key": key,
                "type": region.get("type", merged.get("type", "other_region")),
                "peripheral": bool(region.get("peripheral", merged.get("peripheral", False))),
            }
        )
        by_key[key] = merged

    region_order_by_scaffold: dict[str, list[str]] = {}

    for scaffold_key, order in scaffold_region_order.items():
        region_order_by_scaffold[scaffold_key] = list(order)

    for scaffold_key, scaffold_cfg in (config_data or {}).get("scaffolds", {}).items():
        order = scaffold_cfg.get("regionOrder")
        if order:
            region_order_by_scaffold[scaffold_key] = list(order)

    regions = list(by_key.values())
    return regions, region_order_by_scaffold


def build_scaffold_layout(
    scaffold_layout_cfg: dict,
    region_order_by_scaffold: dict[str, list[str]],
) -> dict:
    defaults = (scaffold_layout_cfg or {}).get("defaults", {})
    scaffolds_cfg = (scaffold_layout_cfg or {}).get("scaffolds", {})

    out: dict[str, dict] = {}
    for scaffold_key in set(list(region_order_by_scaffold.keys()) + list(scaffolds_cfg.keys())):
        merged: dict = dict(defaults)
        merged.update(scaffolds_cfg.get(scaffold_key, {}))
        merged["regionOrder"] = region_order_by_scaffold.get(scaffold_key) or merged.get(
            "regionOrder", []
        )
        out[scaffold_key] = merged
    return {
        "defaults": defaults,
        "scaffolds": out,
    }


def build_registry(
    ontology_path: Path,
    sssom_path: Path,
    glyph_csv: Path,
    scaffold_rules_path: Path,
    route_rules_path: Path,
    representation_profiles_path: Path,
    center_bands_path: Path,
    scaffold_layout_path: Path,
) -> dict:
    keys = load_ontology_keys(ontology_path)
    roles, categories, blood_ids = load_sssom_mappings(
        sssom_path, keys["roleIris"], keys["categoryIris"]
    )
    glyph_data = load_glyph_mappings(glyph_csv)

    center_bands_cfg = load_json_object(center_bands_path)
    scaffold_layout_cfg = load_json_object(scaffold_layout_path)

    center_bands, role_to_band, band_fallback = merge_center_bands(
        keys["centerBandsFromOntology"], center_bands_cfg
    )
    regions, region_order_by_scaffold = merge_regions(
        keys["regionsFromOntology"],
        scaffold_layout_cfg,
        keys["scaffoldRegionOrder"],
    )
    scaffold_layout = build_scaffold_layout(scaffold_layout_cfg, region_order_by_scaffold)

    # role_to_band: ontology defaults override config defaults when present.
    role_defaults_band = {
        role: info["band"]
        for role, info in keys["roleDefaults"].items()
        if info.get("band")
    }
    role_to_band = {**role_to_band, **role_defaults_band}

    role_to_region = {
        role: info["region"]
        for role, info in keys["roleDefaults"].items()
        if info.get("region")
    }

    elimination_ids = sorted(pid for pid, role in roles.items() if role == "excretion")
    kidney_ids = sorted(pid for pid in roles.keys() if pid == "PBPKO_00557")

    band_keys = {band["key"] for band in center_bands}
    band_coverage_warnings: list[str] = []
    for pbpko_id, band in glyph_data["pbpkoBand"].items():
        if band not in band_keys:
            band_coverage_warnings.append(
                f"pbpkoBand[{pbpko_id}]={band} is not a known band key"
            )

    return {
        "version": "0.4.0",
        "ontology": "https://w3id.org/pbpkg",
        "roles": roles,
        "categories": categories,
        "bloodOntologyIds": blood_ids,
        "eliminationOntologyIds": elimination_ids,
        "kidneyOntologyIds": kidney_ids,
        "glyphs": glyph_data["glyphs"],
        "parentOrgans": glyph_data["parentOrgans"],
        "semanticTypes": glyph_data["semanticTypes"],
        "focusOrgans": glyph_data["focusOrgans"],
        "pbpkoBand": glyph_data["pbpkoBand"],
        "pbpkoBandRank": glyph_data["pbpkoBandRank"],
        "pbpkoRegion": glyph_data["pbpkoRegion"],
        "roleIris": keys["roleIris"],
        "scaffoldIris": keys["scaffoldIris"],
        "routeIris": keys["routeIris"],
        "glyphIris": keys["glyphIris"],
        "categoryIris": keys["categoryIris"],
        "scaffoldRules": load_json_rules(scaffold_rules_path),
        "routeRules": load_json_rules(route_rules_path),
        "representationProfiles": load_json_rules(representation_profiles_path),
        "centerBands": center_bands,
        "roleToBand": role_to_band,
        "roleToRegion": role_to_region,
        "regions": regions,
        "scaffoldLayout": scaffold_layout,
        "bandFallback": band_fallback,
        "_diagnostics": {
            "bandCoverageWarnings": band_coverage_warnings,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build pbpkg browser registry JSON")
    parser.add_argument("--ontology", type=Path, default=Path("ontology/pbpkg.ttl"))
    parser.add_argument("--sssom", type=Path, default=Path("mappings/pbpko_to_pbpkg.sssom.tsv"))
    parser.add_argument("--glyphs", type=Path, default=Path("mappings/pbpko_to_pbpkg-glyphs.csv"))
    parser.add_argument("--scaffold-rules", type=Path, default=Path("config/pbpkg-scaffold-rules.json"))
    parser.add_argument("--route-rules", type=Path, default=Path("config/pbpkg-route-rules.json"))
    parser.add_argument(
        "--representation-profiles",
        type=Path,
        default=Path("config/pbpkg-representation-profiles.json"),
    )
    parser.add_argument(
        "--center-bands",
        type=Path,
        default=Path("config/pbpkg-center-bands.json"),
    )
    parser.add_argument(
        "--scaffold-layout",
        type=Path,
        default=Path("config/pbpkg-scaffold-layout.json"),
    )
    parser.add_argument("--output", type=Path, default=Path("visualizer/public/pbpkg-registry.json"))
    args = parser.parse_args()

    registry = build_registry(
        args.ontology,
        args.sssom,
        args.glyphs,
        args.scaffold_rules,
        args.route_rules,
        args.representation_profiles,
        args.center_bands,
        args.scaffold_layout,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(registry, indent=2, sort_keys=False) + "\n", encoding="utf-8")

    diagnostics = registry.get("_diagnostics", {})
    warnings = diagnostics.get("bandCoverageWarnings", [])

    band_count = len(registry["centerBands"])
    region_count = len(registry["regions"])
    scaffold_layout_count = len(registry["scaffoldLayout"]["scaffolds"])
    print(
        f"Wrote {args.output} "
        f"({len(registry['roles'])} roles, {len(registry['glyphs'])} glyphs, "
        f"{len(registry['scaffoldRules'])} scaffold rules, "
        f"{len(registry['routeRules'])} route rules, "
        f"{len(registry['representationProfiles'])} representation profiles, "
        f"{band_count} bands, {region_count} regions, "
        f"{scaffold_layout_count} scaffold layouts)"
    )

    if band_count == 0:
        print("ERROR: centerBands is empty; ontology vocabulary is missing.", file=sys.stderr)
        sys.exit(1)
    if region_count == 0:
        print("ERROR: regions is empty; ontology vocabulary is missing.", file=sys.stderr)
        sys.exit(1)
    if scaffold_layout_count == 0:
        print("ERROR: scaffoldLayout is empty; check config files.", file=sys.stderr)
        sys.exit(1)
    for warning in warnings:
        print(f"WARN: {warning}", file=sys.stderr)


if __name__ == "__main__":
    main()
