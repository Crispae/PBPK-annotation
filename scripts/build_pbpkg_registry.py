#!/usr/bin/env python3
"""Build browser JSON registry from pbpkg ontology and PBPKO bridge mappings."""

from __future__ import annotations

import argparse
import csv
import json
import re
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

    return {
        "roleIris": role_iris,
        "scaffoldIris": scaffold_iris,
        "routeIris": route_iris,
        "glyphIris": glyph_iris,
        "categoryIris": category_iris,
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


def load_glyph_mappings(glyph_csv: Path) -> tuple[dict, dict, dict, dict]:
    glyphs: dict[str, str] = {}
    parent_organs: dict[str, str] = {}
    semantic_types: dict[str, str] = {}
    focus_organs: dict[str, str] = {}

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
            if glyph:
                glyphs[pbpko_id] = glyph
            if parent:
                parent_organs[pbpko_id] = parent
            if sem_type:
                semantic_types[pbpko_id] = sem_type
            if focus:
                focus_organs[pbpko_id] = focus

    return glyphs, parent_organs, semantic_types, focus_organs


def load_json_rules(path: Path) -> list:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def build_registry(
    ontology_path: Path,
    sssom_path: Path,
    glyph_csv: Path,
    scaffold_rules_path: Path,
    route_rules_path: Path,
    representation_profiles_path: Path,
) -> dict:
    keys = load_ontology_keys(ontology_path)
    roles, categories, blood_ids = load_sssom_mappings(
        sssom_path, keys["roleIris"], keys["categoryIris"]
    )
    glyphs, parent_organs, semantic_types, focus_organs = load_glyph_mappings(glyph_csv)

    elimination_ids = sorted(pid for pid, role in roles.items() if role == "excretion")
    kidney_ids = sorted(pid for pid in roles.keys() if pid == "PBPKO_00557")

    return {
        "version": "0.3.0",
        "ontology": "https://w3id.org/pbpkg",
        "roles": roles,
        "categories": categories,
        "bloodOntologyIds": blood_ids,
        "eliminationOntologyIds": elimination_ids,
        "kidneyOntologyIds": kidney_ids,
        "glyphs": glyphs,
        "parentOrgans": parent_organs,
        "semanticTypes": semantic_types,
        "focusOrgans": focus_organs,
        "roleIris": keys["roleIris"],
        "scaffoldIris": keys["scaffoldIris"],
        "routeIris": keys["routeIris"],
        "glyphIris": keys["glyphIris"],
        "categoryIris": keys["categoryIris"],
        "scaffoldRules": load_json_rules(scaffold_rules_path),
        "routeRules": load_json_rules(route_rules_path),
        "representationProfiles": load_json_rules(representation_profiles_path),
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
    parser.add_argument("--output", type=Path, default=Path("visualizer/public/pbpkg-registry.json"))
    args = parser.parse_args()

    registry = build_registry(
        args.ontology,
        args.sssom,
        args.glyphs,
        args.scaffold_rules,
        args.route_rules,
        args.representation_profiles,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(registry, indent=2, sort_keys=False) + "\n", encoding="utf-8")
    print(
        f"Wrote {args.output} "
        f"({len(registry['roles'])} roles, {len(registry['glyphs'])} glyphs, "
        f"{len(registry['scaffoldRules'])} scaffold rules, "
        f"{len(registry['routeRules'])} route rules, "
        f"{len(registry['representationProfiles'])} representation profiles)"
    )


if __name__ == "__main__":
    main()
