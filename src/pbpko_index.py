"""One-time bootstrap: build PBPKO term index from pbpko.owl.

Run manually when setting up the project or when the ontology version changes.
Not imported by the per-model SBML conversion pipeline.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from rdflib import Graph, Literal, URIRef
from rdflib.namespace import OWL, RDF, RDFS

OBO = "http://purl.obolibrary.org/obo/"
IAO_0000118 = URIRef(f"{OBO}IAO_0000118")
COMPARTMENT_ROOT = URIRef(f"{OBO}PBPKO_00446")
PARAMETER_ROOT = URIRef(f"{OBO}PBPKO_00006")


def normalize_label(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"\bcompartment\b", "", text)
    text = re.sub(r"\bparameter\b", "", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def short_iri(uri: str) -> str:
    if uri.startswith(OBO):
        return uri[len(OBO) :]
    return uri


def class_category(graph: Graph, cls: URIRef) -> str | None:
    if cls == COMPARTMENT_ROOT or (cls, RDFS.subClassOf, COMPARTMENT_ROOT) in graph:
        return "compartment"
    if cls == PARAMETER_ROOT or (cls, RDFS.subClassOf, PARAMETER_ROOT) in graph:
        return "parameter"
    if cls in graph.transitive_subjects(RDFS.subClassOf, COMPARTMENT_ROOT):
        return "compartment"
    if cls in graph.transitive_subjects(RDFS.subClassOf, PARAMETER_ROOT):
        return "parameter"
    return None


def literal_value(graph: Graph, subject: URIRef, predicate: URIRef) -> str:
    for obj in graph.objects(subject, predicate):
        if isinstance(obj, Literal):
            return str(obj)
        return str(obj)
    return ""


def build_index(owl_path: Path) -> list[dict[str, str]]:
    graph = Graph()
    graph.parse(owl_path)

    rows: list[dict[str, str]] = []
    for cls in graph.subjects(RDF.type, OWL.Class):
        if not isinstance(cls, URIRef):
            continue
        category = class_category(graph, cls)
        if category is None:
            continue

        label = literal_value(graph, cls, RDFS.label)
        if not label:
            continue

        abbreviation = re.sub(r"\s+", " ", literal_value(graph, cls, IAO_0000118)).strip()
        parents = [short_iri(str(p)) for p in graph.objects(cls, RDFS.subClassOf) if isinstance(p, URIRef)]
        parent_class = parents[0] if parents else ""

        rows.append(
            {
                "ontology_iri": str(cls),
                "label": label,
                "abbreviation": abbreviation,
                "pbpk_category": category,
                "normalized_label": normalize_label(label),
                "parent_class": parent_class,
            }
        )

    rows.sort(key=lambda r: (r["pbpk_category"], r["label"]))
    return rows


def write_index(rows: list[dict[str, str]], output_path: Path, meta_path: Path | None, owl_path: Path) -> None:
    fieldnames = [
        "ontology_iri",
        "label",
        "abbreviation",
        "pbpk_category",
        "normalized_label",
        "parent_class",
    ]
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    if meta_path:
        compartment_count = sum(1 for r in rows if r["pbpk_category"] == "compartment")
        parameter_count = sum(1 for r in rows if r["pbpk_category"] == "parameter")
        meta = {
            "ontology_file": str(owl_path),
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_terms": len(rows),
            "compartment_terms": compartment_count,
            "parameter_terms": parameter_count,
        }
        meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build PBPKO term index from OWL (one-time bootstrap).")
    parser.add_argument("--owl", default="pbpko.owl", type=Path, help="Path to pbpko.owl")
    parser.add_argument("--output", default="data/pbpko_term_index.csv", type=Path, help="Output CSV path")
    parser.add_argument(
        "--meta",
        default="data/pbpko_term_index.meta.json",
        type=Path,
        help="Optional metadata JSON path",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not args.owl.exists():
        raise FileNotFoundError(f"Ontology not found: {args.owl}")

    rows = build_index(args.owl)
    write_index(rows, args.output, args.meta, args.owl)
    print(f"Wrote {args.output} with {len(rows)} terms")
    if args.meta:
        print(f"Wrote {args.meta}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
