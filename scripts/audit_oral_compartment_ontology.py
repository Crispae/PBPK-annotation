#!/usr/bin/env python3
"""Audit PBPKO compartment annotation and PBPKG role coverage for oral TTL corpus."""

from __future__ import annotations

import argparse
import csv
import re
from collections import Counter, defaultdict
from pathlib import Path

from rdflib import Graph, Namespace, RDF, URIRef

ROOT = Path(__file__).resolve().parents[1]
SBML = Namespace("https://w3id.org/pbpk-rdf/sbml#")
PBPKRDF = Namespace("https://w3id.org/pbpk-rdf/schema#")
OBO = Namespace("http://purl.obolibrary.org/obo/")
COMPARTMENT_ROOT = URIRef(f"{OBO}PBPKO_00446")


def local_pbpko_id(iri: str) -> str:
    match = re.search(r"PBPKO_\d+", str(iri))
    return match.group(0) if match else str(iri)


def load_role_mapped_ids(sssom_path: Path) -> set[str]:
    mapped: set[str] = set()
    role_suffixes = {
        "VenousBloodRole",
        "ArterialBloodRole",
        "LungRole",
        "LiverRole",
        "PortalOrganRole",
        "EliminationRole",
        "TissueRole",
        "OtherRole",
    }
    with sssom_path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle, delimiter="\t")
        for row in reader:
            obj = row.get("object_id", "")
            if any(obj.endswith(s) for s in role_suffixes):
                mapped.add(local_pbpko_id(row.get("subject_id", "")))
    return mapped


def audit_ttl(ttl_path: Path) -> dict:
    graph = Graph()
    graph.parse(ttl_path, format="turtle")

    compartments = list(graph.subjects(RDF.type, SBML.Compartment))
    annotated = []
    unannotated = []
    pbpko_ids: list[str] = []

    for subject in compartments:
        comp_id = graph.value(subject, SBML.id)
        comp_id = str(comp_id) if comp_id else subject.split("/")[-1]
        ont = graph.value(subject, PBPKRDF.hasOntologyClass)
        if ont:
            pbpko_id = local_pbpko_id(str(ont))
            pbpko_ids.append(pbpko_id)
            annotated.append(comp_id)
        else:
            unannotated.append(comp_id)

    return {
        "model": ttl_path.stem,
        "compartments": len(compartments),
        "annotated": len(annotated),
        "unannotated": len(unannotated),
        "unannotated_ids": ";".join(unannotated),
        "pbpko_ids": pbpko_ids,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit oral TTL compartment ontology coverage.")
    parser.add_argument(
        "--ttl-dir",
        type=Path,
        default=ROOT / "output" / "oral" / "ttl",
        help="Directory with oral model TTL files.",
    )
    parser.add_argument(
        "--extra-ttl",
        type=Path,
        nargs="*",
        default=[ROOT / "output" / "euromix.ttl"],
        help="Additional TTL files (e.g. euromix.ttl).",
    )
    parser.add_argument(
        "--sssom",
        type=Path,
        default=ROOT / "mappings" / "pbpko_to_pbpkg.sssom.tsv",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "output" / "oral" / "ontology_audit.csv",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=ROOT / "output" / "oral" / "ontology_audit_summary.txt",
    )
    args = parser.parse_args()

    ttl_files = sorted(args.ttl_dir.glob("*.ttl"))
    ttl_files.extend(p for p in args.extra_ttl if p.exists())

    role_mapped = load_role_mapped_ids(args.sssom)
    rows = [audit_ttl(path) for path in ttl_files]

    all_pbpko = Counter(pid for row in rows for pid in row["pbpko_ids"])
    missing_role = sorted(pid for pid in all_pbpko if pid not in role_mapped)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=["model", "compartments", "annotated", "unannotated", "unannotated_ids"],
        )
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row[k] for k in writer.fieldnames})

    total_comp = sum(r["compartments"] for r in rows)
    total_unannotated = sum(r["unannotated"] for r in rows)
    unannotated_by_id = Counter()
    for row in rows:
        for cid in row["unannotated_ids"].split(";"):
            if cid:
                unannotated_by_id[cid] += 1

    lines = [
        "Oral corpus ontology audit",
        "=========================",
        f"Models: {len(rows)}",
        f"Compartments: {total_comp}",
        f"Unannotated compartments: {total_unannotated}",
        f"Unique PBPKO classes on compartments: {len(all_pbpko)}",
        f"PBPKO classes missing PBPKG role mapping: {len(missing_role)}",
        "",
    ]
    if missing_role:
        lines.append("Missing role mappings:")
        for pid in missing_role:
            lines.append(f"  {pid} (count={all_pbpko[pid]})")
    if unannotated_by_id:
        lines.extend(["", "Unannotated compartment IDs (frequency):"])
        for cid, count in unannotated_by_id.most_common(30):
            lines.append(f"  {cid}: {count}")

    args.summary.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(args.summary.read_text(encoding="utf-8"))
    return 1 if total_unannotated > 0 or missing_role else 0


if __name__ == "__main__":
    raise SystemExit(main())
