"""Tiered PBPKO matcher for SBML compartments and parameters."""

from __future__ import annotations

import csv
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable
from xml.etree import ElementTree as ET

try:
    from rapidfuzz import fuzz
except ImportError as exc:
    raise ImportError("rapidfuzz is required. Install with: pip install rapidfuzz") from exc

from pbpko_index import normalize_label

MATCH_FIELDS = [
    "model_id",
    "element_type",
    "element_id",
    "sbml_label",
    "ontology_iri",
    "ontology_label",
    "match_method",
    "match_tier",
    "confidence",
    "matched_on",
    "review_status",
]

SKOS_EXACT = "http://www.w3.org/2004/02/skos/core#exactMatch"
SKOS_CLOSE = "http://www.w3.org/2004/02/skos/core#closeMatch"

AUTO_FIELDS = MATCH_FIELDS + ["skos_predicate", "skos_predicate_iri"]

TIER_ORDER = {"T1": 1, "T2": 2, "T3": 3, "T4": 4, "T5": 5}

def normalize_id(text: str) -> str:
    text = text.lower().strip().replace("_", "")
    for suffix in ("vc", "ic"):
        if text.endswith(suffix) and len(text) > len(suffix) + 2:
            text = text[: -len(suffix)]
            break
    for prefix in ("scv", "scf", "scq", "sckp"):
        if text.startswith(prefix) and len(text) > len(prefix) + 1:
            text = text[len(prefix) :]
            break
    return normalize_label(text)


def tokenize(text: str) -> set[str]:
    return {token for token in normalize_label(text).split() if len(token) > 1}


@dataclass(frozen=True)
class IndexTerm:
    ontology_iri: str
    label: str
    abbreviation: str
    pbpk_category: str
    normalized_label: str


@dataclass(frozen=True)
class Synonym:
    alias: str
    normalized_alias: str
    ontology_iri: str
    element_type: str


@dataclass(frozen=True)
class Candidate:
    model_id: str
    element_type: str
    element_id: str
    sbml_label: str
    norm_id: str
    norm_label: str
    tokens: frozenset[str]


@dataclass(frozen=True)
class MatchCandidate:
    ontology_iri: str
    ontology_label: str
    match_method: str
    match_tier: str
    confidence: float
    matched_on: str


def load_index(index_path: Path) -> list[IndexTerm]:
    terms: list[IndexTerm] = []
    with index_path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            terms.append(
                IndexTerm(
                    ontology_iri=row["ontology_iri"],
                    label=row["label"],
                    abbreviation=(row.get("abbreviation") or "").strip(),
                    pbpk_category=row["pbpk_category"],
                    normalized_label=row["normalized_label"],
                )
            )
    return terms


def load_synonyms(synonyms_path: Path) -> list[Synonym]:
    if not synonyms_path.exists():
        return []
    synonyms: list[Synonym] = []
    with synonyms_path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            synonyms.append(
                Synonym(
                    alias=row["alias"],
                    normalized_alias=row.get("normalized_alias") or normalize_label(row["alias"]),
                    ontology_iri=row["ontology_iri"],
                    element_type=row["element_type"],
                )
            )
    return synonyms


def index_by_category(terms: list[IndexTerm]) -> dict[str, list[IndexTerm]]:
    grouped: dict[str, list[IndexTerm]] = {"compartment": [], "parameter": []}
    for term in terms:
        if term.pbpk_category in grouped:
            grouped[term.pbpk_category].append(term)
    return grouped


def synonyms_by_type(synonyms: list[Synonym]) -> dict[str, dict[str, Synonym]]:
    grouped: dict[str, dict[str, Synonym]] = {"compartment": {}, "parameter": {}}
    for syn in synonyms:
        if syn.element_type in grouped:
            grouped[syn.element_type][syn.normalized_alias] = syn
            grouped[syn.element_type][normalize_id(syn.alias)] = syn
    return grouped


def first_child(parent: ET.Element | None, name: str) -> ET.Element | None:
    if parent is None:
        return None
    for child in parent:
        if child.tag == name:
            return child
    return None


def iter_children(parent: ET.Element | None, name: str) -> Iterable[ET.Element]:
    if parent is None:
        return []
    return (child for child in parent if child.tag == name)


def extract_candidates(prepared_tree: ET.ElementTree) -> list[Candidate]:
    root = prepared_tree.getroot()
    model = first_child(root, "model")
    if model is None:
        return []

    model_id = model.attrib.get("id", "")
    candidates: list[Candidate] = []
    for list_name, child_name, element_type in [
        ("listOfCompartments", "compartment", "compartment"),
        ("listOfParameters", "parameter", "parameter"),
    ]:
        container = first_child(model, list_name)
        for child in iter_children(container, child_name):
            element_id = child.attrib.get("id", "")
            sbml_label = child.attrib.get("label") or child.attrib.get("name") or element_id
            norm_id = normalize_id(element_id)
            norm_label = normalize_label(sbml_label)
            tokens = frozenset(tokenize(element_id) | tokenize(sbml_label))
            candidates.append(
                Candidate(
                    model_id=model_id,
                    element_type=element_type,
                    element_id=element_id,
                    sbml_label=sbml_label,
                    norm_id=norm_id,
                    norm_label=norm_label,
                    tokens=tokens,
                )
            )
    return candidates


def pick_best(matches: list[MatchCandidate]) -> MatchCandidate | None:
    if not matches:
        return None

    def sort_key(match: MatchCandidate) -> tuple:
        tier_rank = TIER_ORDER.get(match.match_tier, 99)
        label_len = len(match.ontology_label)
        return (-match.confidence, tier_rank, label_len)

    matches.sort(key=sort_key)
    best = matches[0]
    if len(matches) == 1:
        return best

    second = matches[1]
    if (
        abs(best.confidence - second.confidence) < 0.01
        and best.ontology_iri != second.ontology_iri
        and TIER_ORDER.get(best.match_tier, 99) == TIER_ORDER.get(second.match_tier, 99)
    ):
        return None
    return best


def match_t1(candidate: Candidate, terms: list[IndexTerm]) -> list[MatchCandidate]:
    hits: list[MatchCandidate] = []
    keys = {candidate.element_id.lower(), candidate.norm_id}
    for term in terms:
        abbr = term.abbreviation.lower().strip()
        if not abbr or len(abbr) < 2:
            continue
        if abbr in keys or candidate.element_id.lower() == abbr:
            hits.append(
                MatchCandidate(
                    term.ontology_iri,
                    term.label,
                    "exact_id",
                    "T1",
                    1.0,
                    f"abbreviation:{abbr}",
                )
            )
    return hits


def match_t2(candidate: Candidate, terms: list[IndexTerm]) -> list[MatchCandidate]:
    hits: list[MatchCandidate] = []
    keys = {candidate.norm_id, candidate.norm_label} - {"",}
    for term in terms:
        if term.normalized_label in keys:
            hits.append(
                MatchCandidate(
                    term.ontology_iri,
                    term.label,
                    "exact_normalized_name",
                    "T2",
                    0.95,
                    f"normalized:{term.normalized_label}",
                )
            )
    return hits


def match_t3(
    candidate: Candidate,
    synonyms: dict[str, Synonym],
    terms_by_iri: dict[str, IndexTerm],
) -> list[MatchCandidate]:
    hits: list[MatchCandidate] = []
    keys = [
        candidate.element_id.lower(),
        candidate.norm_id,
        candidate.norm_label,
        normalize_label(candidate.element_id),
    ]
    seen: set[str] = set()
    for key in keys:
        if not key or key in seen:
            continue
        seen.add(key)
        syn = synonyms.get(key)
        if syn is None:
            continue
        term = terms_by_iri.get(syn.ontology_iri)
        if term is None:
            continue
        hits.append(
            MatchCandidate(
                term.ontology_iri,
                term.label,
                "curated_synonym",
                "T3",
                0.90,
                f"synonym:{key}",
            )
        )
    return hits


def match_t4(candidate: Candidate, terms: list[IndexTerm]) -> list[MatchCandidate]:
    hits: list[MatchCandidate] = []
    if not candidate.tokens:
        return hits
    for term in terms:
        term_tokens = tokenize(term.label)
        if not term_tokens:
            continue
        overlap = candidate.tokens & term_tokens
        if not overlap:
            continue
        ratio = len(overlap) / max(len(candidate.tokens), len(term_tokens))
        if ratio < 0.5:
            continue
        confidence = round(0.75 + 0.10 * min(ratio, 1.0), 3)
        hits.append(
            MatchCandidate(
                term.ontology_iri,
                term.label,
                "token_overlap",
                "T4",
                confidence,
                f"tokens:{','.join(sorted(overlap))}",
            )
        )
    return hits


def match_t5(candidate: Candidate, terms: list[IndexTerm]) -> list[MatchCandidate]:
    hits: list[MatchCandidate] = []
    query_strings = [candidate.norm_id, candidate.norm_label]
    for query in query_strings:
        if not query or len(query) < 2:
            continue
        for term in terms:
            if not term.normalized_label:
                continue
            score = fuzz.token_set_ratio(query, term.normalized_label) / 100.0
            if score < 0.60:
                continue
            confidence = round(0.60 + 0.14 * (score - 0.60) / 0.40, 3)
            confidence = min(confidence, 0.74)
            hits.append(
                MatchCandidate(
                    term.ontology_iri,
                    term.label,
                    "rapidfuzz",
                    "T5",
                    confidence,
                    f"fuzz:{query}->{term.normalized_label}:{score:.2f}",
                )
            )
    return hits


def match_one(
    candidate: Candidate,
    terms: list[IndexTerm],
    synonyms: dict[str, Synonym],
    terms_by_iri: dict[str, IndexTerm],
) -> MatchCandidate | None:
    for tier_fn in (
        lambda: match_t1(candidate, terms),
        lambda: match_t2(candidate, terms),
        lambda: match_t3(candidate, synonyms, terms_by_iri),
        lambda: match_t4(candidate, terms),
        lambda: match_t5(candidate, terms),
    ):
        hits = tier_fn()
        if hits:
            best = pick_best(hits)
            if best is not None:
                return best
    return None


def skos_fields(confidence: float) -> tuple[str, str]:
    if confidence >= 0.95:
        return "exactMatch", SKOS_EXACT
    return "closeMatch", SKOS_CLOSE


def classify_match(
    match: MatchCandidate | None,
    auto_threshold: float,
    review_threshold: float,
) -> str:
    if match is None:
        return "unmapped"
    if match.confidence >= auto_threshold:
        return "auto"
    if match.confidence >= review_threshold:
        return "pending_review"
    return "unmapped"


def match_model(
    prepared_tree: ET.ElementTree,
    index_path: Path,
    synonyms_path: Path,
    auto_threshold: float = 0.85,
    review_threshold: float = 0.60,
) -> tuple[list[dict[str, str]], list[dict[str, str]], list[dict[str, str]], dict[str, object]]:
    if not index_path.exists():
        raise FileNotFoundError(
            f"PBPKO term index not found: {index_path}\n"
            "Build it once with: python src/pbpko_index.py --owl pbpko.owl"
        )

    terms = load_index(index_path)
    synonyms = load_synonyms(synonyms_path)
    grouped = index_by_category(terms)
    syn_grouped = synonyms_by_type(synonyms)
    terms_by_iri = {t.ontology_iri: t for t in terms}

    auto_rows: list[dict[str, str]] = []
    review_rows: list[dict[str, str]] = []
    unmapped_rows: list[dict[str, str]] = []

    candidates = extract_candidates(prepared_tree)
    stats = {
        "compartment_total": 0,
        "parameter_total": 0,
        "compartment_auto": 0,
        "compartment_review": 0,
        "compartment_unmapped": 0,
        "parameter_auto": 0,
        "parameter_review": 0,
        "parameter_unmapped": 0,
        "unmapped_compartments": [],
        "unmapped_parameters": [],
        "review_samples": [],
    }

    for candidate in candidates:
        category_terms = grouped.get(candidate.element_type, [])
        category_synonyms = syn_grouped.get(candidate.element_type, {})
        if candidate.element_type == "compartment":
            stats["compartment_total"] += 1
        else:
            stats["parameter_total"] += 1

        match = match_one(candidate, category_terms, category_synonyms, terms_by_iri)
        status = classify_match(match, auto_threshold, review_threshold)

        if match is None or status == "unmapped":
            unmapped_rows.append(
                {
                    "model_id": candidate.model_id,
                    "element_type": candidate.element_type,
                    "element_id": candidate.element_id,
                    "sbml_label": candidate.sbml_label,
                    "ontology_iri": "",
                    "ontology_label": "",
                    "match_method": match.match_method if match else "",
                    "match_tier": match.match_tier if match else "",
                    "confidence": f"{match.confidence:.3f}" if match else "",
                    "matched_on": match.matched_on if match else "",
                    "review_status": "unmapped",
                }
            )
            if candidate.element_type == "compartment":
                stats["compartment_unmapped"] += 1
                stats["unmapped_compartments"].append(candidate.element_id)
            else:
                stats["parameter_unmapped"] += 1
                stats["unmapped_parameters"].append(candidate.element_id)
            continue

        row = {
            "model_id": candidate.model_id,
            "element_type": candidate.element_type,
            "element_id": candidate.element_id,
            "sbml_label": candidate.sbml_label,
            "ontology_iri": match.ontology_iri,
            "ontology_label": match.ontology_label,
            "match_method": match.match_method,
            "match_tier": match.match_tier,
            "confidence": f"{match.confidence:.3f}",
            "matched_on": match.matched_on,
            "review_status": status,
        }

        if status == "auto":
            auto_row = dict(row)
            skos_name, skos_iri = skos_fields(match.confidence)
            auto_row["skos_predicate"] = skos_name
            auto_row["skos_predicate_iri"] = skos_iri
            auto_rows.append(auto_row)
            if candidate.element_type == "compartment":
                stats["compartment_auto"] += 1
            else:
                stats["parameter_auto"] += 1
        else:
            review_rows.append(row)
            if len(stats["review_samples"]) < 5:
                stats["review_samples"].append(
                    (candidate.element_id, match.ontology_label, match.confidence, match.match_method)
                )
            if candidate.element_type == "compartment":
                stats["compartment_review"] += 1
            else:
                stats["parameter_review"] += 1

    return auto_rows, review_rows, unmapped_rows, stats


def write_csv(path: Path, fieldnames: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def write_match_outputs(
    auto_path: Path,
    review_path: Path,
    unmapped_path: Path,
    auto_rows: list[dict[str, str]],
    review_rows: list[dict[str, str]],
    unmapped_rows: list[dict[str, str]],
    include_review: bool = False,
) -> int:
    write_csv(auto_path, AUTO_FIELDS, auto_rows)
    write_csv(review_path, MATCH_FIELDS, review_rows)
    write_csv(unmapped_path, MATCH_FIELDS, unmapped_rows)
    materialized = len(auto_rows)
    if include_review:
        combined = []
        for r in auto_rows + review_rows:
            skos_name, skos_iri = skos_fields(float(r["confidence"]))
            combined.append({**r, "skos_predicate": skos_name, "skos_predicate_iri": skos_iri})
        write_csv(auto_path, AUTO_FIELDS, combined)
        materialized = len(combined)
    return materialized


def format_coverage_report(stats: dict[str, object]) -> str:
    def pct(annotated: int, total: int) -> str:
        if total == 0:
            return "0%"
        return f"{int(round(100 * annotated / total))}%"

    comp_total = int(stats["compartment_total"])
    comp_annotated = int(stats["compartment_auto"]) + int(stats["compartment_review"])
    param_total = int(stats["parameter_total"])
    param_annotated = int(stats["parameter_auto"]) + int(stats["parameter_review"])

    lines = [
        "Annotation coverage",
        "-------------------",
        (
            f"Compartments: {comp_annotated}/{comp_total} annotated ({pct(comp_annotated, comp_total)})  "
            f"[auto: {stats['compartment_auto']}, review: {stats['compartment_review']}, "
            f"unmapped: {stats['compartment_unmapped']}]"
        ),
        (
            f"Parameters:   {param_annotated}/{param_total} annotated ({pct(param_annotated, param_total)})  "
            f"[auto: {stats['parameter_auto']}, review: {stats['parameter_review']}, "
            f"unmapped: {stats['parameter_unmapped']}]"
        ),
        "",
    ]
    unmapped_comp = stats.get("unmapped_compartments") or []
    if unmapped_comp:
        shown = ", ".join(unmapped_comp[:15])
        if len(unmapped_comp) > 15:
            shown += ", ..."
        lines.append(f"Unmapped compartments: {shown}")
    unmapped_param = stats.get("unmapped_parameters") or []
    if unmapped_param:
        shown = ", ".join(unmapped_param[:15])
        if len(unmapped_param) > 15:
            shown += ", ..."
        lines.append(f"Unmapped parameters: {shown}")
    review_samples = stats.get("review_samples") or []
    if review_samples:
        lines.append("")
        lines.append("Review queue (top 5):")
        for element_id, label, confidence, method in review_samples:
            lines.append(f"  {element_id} -> {label} ({confidence:.2f}, {method})")
    return "\n".join(lines) + "\n"
