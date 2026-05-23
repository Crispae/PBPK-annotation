"""Convert raw SBML/XML to RDF/Turtle with Morph-KGC.

The pipeline intentionally ignores embedded SBML annotation blocks. It prepares a
namespace-free XML view for stable XPath-based RML mappings, materializes RDF
with Morph-KGC, and then adds a small curated PBPKO annotation layer.
"""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path
from typing import Iterable
from xml.etree import ElementTree as ET

from rdflib import Graph, Namespace, URIRef
from rdflib.namespace import DCTERMS, RDF, RDFS


SBML_NS = "https://w3id.org/pbpk-rdf/sbml#"
PBPKRDF_NS = "https://w3id.org/pbpk-rdf/schema#"
PBPKO_NS = "http://purl.obolibrary.org/obo/"
SBML = Namespace(SBML_NS)
PBPKRDF = Namespace(PBPKRDF_NS)


def local_name(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[1]
    return tag


def strip_namespaces_and_annotations(element: ET.Element) -> None:
    element.tag = local_name(element.tag)
    for child in list(element):
        if local_name(child.tag) == "annotation":
            element.remove(child)
            continue
        strip_namespaces_and_annotations(child)


def first_child(parent: ET.Element, name: str) -> ET.Element | None:
    for child in parent:
        if child.tag == name:
            return child
    return None


def iter_children(parent: ET.Element | None, name: str) -> Iterable[ET.Element]:
    if parent is None:
        return []
    return (child for child in parent if child.tag == name)


def label_for(element: ET.Element) -> str:
    return element.attrib.get("name") or element.attrib.get("id") or element.tag


OPTIONAL_MODEL_ATTRS = ("substanceUnits", "timeUnits", "volumeUnits", "extentUnits")


def collect_optional_attribute_warnings(prepared_tree: ET.ElementTree) -> list[str]:
    """Report optional SBML attributes that are absent and therefore not mapped to RDF."""
    warnings: list[str] = []
    model = first_child(prepared_tree.getroot(), "model")
    if model is None:
        return warnings

    missing_model = [attr for attr in OPTIONAL_MODEL_ATTRS if attr not in model.attrib]
    if missing_model:
        warnings.append(
            "Model missing optional attributes (not mapped to RDF): "
            + ", ".join(missing_model)
        )

    compartments = list(iter_children(first_child(model, "listOfCompartments"), "compartment"))
    if compartments:
        without_metaid = sum(1 for c in compartments if "metaid" not in c.attrib)
        if without_metaid:
            warnings.append(
                f"Compartments without metaid: {without_metaid}/{len(compartments)} (not mapped to RDF)"
            )

    species_list = list(iter_children(first_child(model, "listOfSpecies"), "species"))
    without_compartment = [s.attrib.get("id", "") for s in species_list if not s.attrib.get("compartment")]
    if without_compartment:
        warnings.append(
            f"Species without compartment: {len(without_compartment)} "
            f"({', '.join(without_compartment)}) — inCompartment triple omitted"
        )

    parameters = list(iter_children(first_child(model, "listOfParameters"), "parameter"))
    without_units = [p.attrib.get("id", "") for p in parameters if not p.attrib.get("units")]
    if without_units:
        warnings.append(
            f"Parameters without units: {len(without_units)} "
            f"({', '.join(without_units)}) — units triple omitted"
        )

    without_value = [p.attrib.get("id", "") for p in parameters if not p.attrib.get("value")]
    if without_value:
        warnings.append(
            f"Parameters without value: {len(without_value)} "
            f"({', '.join(without_value)}) — value triple omitted"
        )

    return warnings


def prepare_sbml_xml(input_path: Path, prepared_path: Path) -> ET.ElementTree:
    tree = ET.parse(input_path)
    root = tree.getroot()
    strip_namespaces_and_annotations(root)

    model = first_child(root, "model")
    if model is None:
        raise ValueError(f"No SBML model element found in {input_path}")

    model_id = model.attrib.get("id") or model.attrib.get("metaid") or input_path.stem
    model.attrib.setdefault("id", model_id)
    model.attrib["label"] = label_for(model)
    model.attrib["sourceFile"] = input_path.name

    for list_name, child_name in [
        ("listOfCompartments", "compartment"),
        ("listOfSpecies", "species"),
        ("listOfParameters", "parameter"),
        ("listOfReactions", "reaction"),
        ("listOfUnitDefinitions", "unitDefinition"),
    ]:
        container = first_child(model, list_name)
        for child in iter_children(container, child_name):
            child.attrib["modelId"] = model_id
            child.attrib["label"] = label_for(child)

    unit_definitions = first_child(model, "listOfUnitDefinitions")
    for unit_definition in iter_children(unit_definitions, "unitDefinition"):
        units = first_child(unit_definition, "listOfUnits")
        for index, unit in enumerate(iter_children(units, "unit"), start=1):
            unit.attrib["modelId"] = model_id
            unit.attrib["unitDefinitionId"] = unit_definition.attrib.get("id", "")
            unit.attrib["componentIndex"] = str(index)

    participants = ET.Element("listOfReactionParticipants")
    reactions = first_child(model, "listOfReactions")
    participant_index = 1
    for reaction in iter_children(reactions, "reaction"):
        reaction_id = reaction.attrib.get("id", f"reaction_{participant_index}")
        for list_name, role in [
            ("listOfReactants", "reactant"),
            ("listOfProducts", "product"),
            ("listOfModifiers", "modifier"),
        ]:
            container = first_child(reaction, list_name)
            for species_reference in iter_children(container, "speciesReference"):
                participant = ET.SubElement(participants, "participant")
                participant.attrib["modelId"] = model_id
                participant.attrib["reaction"] = reaction_id
                participant.attrib["role"] = role
                participant.attrib["participantIndex"] = str(participant_index)
                participant.attrib["species"] = species_reference.attrib.get("species", "")
                participant.attrib["stoichiometry"] = species_reference.attrib.get("stoichiometry", "1")
                if "constant" in species_reference.attrib:
                    participant.attrib["constant"] = species_reference.attrib["constant"]
                participant_index += 1
    model.append(participants)

    prepared_path.parent.mkdir(parents=True, exist_ok=True)
    ET.indent(tree, space="  ")
    tree.write(prepared_path, encoding="utf-8", xml_declaration=True)
    return tree


def load_lookup(lookup_path: Path) -> list[dict[str, str]]:
    with lookup_path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def matching_terms(
    lookup: list[dict[str, str]],
    element_type: str,
    element_id: str,
    label: str,
) -> list[dict[str, str]]:
    element_id_lower = element_id.lower()
    label_lower = label.lower()
    matches: list[dict[str, str]] = []
    for row in lookup:
        if row["element_type"] != element_type:
            continue
        match_text = row["match_text"].lower()
        match_kind = row["match_kind"]
        if match_kind == "exact_id" and element_id_lower == match_text:
            matches.append(row)
        elif match_kind == "exact_name" and label_lower == match_text:
            matches.append(row)
        elif match_kind == "prefix_id" and element_id_lower.startswith(match_text):
            matches.append(row)
    return matches


def write_annotation_matches(
    prepared_tree: ET.ElementTree,
    lookup_path: Path,
    output_path: Path,
) -> int:
    lookup = load_lookup(lookup_path)
    root = prepared_tree.getroot()
    model = first_child(root, "model")
    if model is None:
        return 0

    model_id = model.attrib["id"]
    rows: list[dict[str, str]] = []
    seen_matches: set[tuple[str, str, str, str]] = set()
    for list_name, child_name, element_type in [
        ("listOfCompartments", "compartment", "compartment"),
        ("listOfParameters", "parameter", "parameter"),
    ]:
        container = first_child(model, list_name)
        for child in iter_children(container, child_name):
            element_id = child.attrib.get("id", "")
            for term in matching_terms(lookup, element_type, element_id, label_for(child)):
                match_key = (model_id, element_type, element_id, term["ontology_iri"])
                if match_key in seen_matches:
                    continue
                seen_matches.add(match_key)
                rows.append(
                    {
                        "model_id": model_id,
                        "element_type": element_type,
                        "element_id": element_id,
                        "ontology_iri": term["ontology_iri"],
                        "ontology_label": term["ontology_label"],
                    }
                )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=["model_id", "element_type", "element_id", "ontology_iri", "ontology_label"],
        )
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


def materialize_with_morph_kgc(config_path: Path) -> Graph:
    try:
        import morph_kgc
    except ImportError as exc:
        raise RuntimeError(
            "Morph-KGC is not installed. Install dependencies with: "
            "python -m pip install -r requirements.txt"
        ) from exc

    return morph_kgc.materialize(str(config_path))


def bind_namespaces(graph: Graph) -> None:
    graph.bind("sbml", SBML)
    graph.bind("pbpkrdf", PBPKRDF)
    graph.bind("pbpko", Namespace("http://purl.obolibrary.org/obo/"))
    graph.bind("dcterms", DCTERMS)
    graph.bind("rdfs", RDFS)


def count_xml(prepared_tree: ET.ElementTree, list_name: str, child_name: str) -> int:
    model = first_child(prepared_tree.getroot(), "model")
    container = first_child(model, list_name) if model is not None else None
    return sum(1 for _ in iter_children(container, child_name))


def count_rdf_type(graph: Graph, class_iri: URIRef) -> int:
    return sum(1 for _ in graph.subjects(RDF.type, class_iri))


def write_validation_report(
    report_path: Path,
    prepared_tree: ET.ElementTree,
    graph: Graph,
    annotation_matches: int,
    warnings: list[str],
) -> None:
    lines = [
        "SBML to Turtle validation report",
        "================================",
        "",
        f"Total RDF triples: {len(graph)}",
        f"PBPKO annotation matches materialized by Morph-KGC: {annotation_matches}",
        "",
        "Entity counts",
        "-------------",
        f"Compartments in XML: {count_xml(prepared_tree, 'listOfCompartments', 'compartment')}",
        f"Compartments in RDF: {count_rdf_type(graph, SBML.Compartment)}",
        f"Species in XML: {count_xml(prepared_tree, 'listOfSpecies', 'species')}",
        f"Species in RDF: {count_rdf_type(graph, SBML.Species)}",
        f"Parameters in XML: {count_xml(prepared_tree, 'listOfParameters', 'parameter')}",
        f"Parameters in RDF: {count_rdf_type(graph, SBML.Parameter)}",
        f"Reactions in XML: {count_xml(prepared_tree, 'listOfReactions', 'reaction')}",
        f"Reactions in RDF: {count_rdf_type(graph, SBML.Reaction)}",
        f"Unit definitions in XML: {count_xml(prepared_tree, 'listOfUnitDefinitions', 'unitDefinition')}",
        f"Unit definitions in RDF: {count_rdf_type(graph, SBML.UnitDefinition)}",
        "",
        "Optional attribute warnings",
        "---------------------------",
    ]
    if warnings:
        lines.extend(f"- {warning}" for warning in warnings)
    else:
        lines.append("- None")

    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Convert SBML/XML to RDF/Turtle using Morph-KGC.")
    parser.add_argument("--input", default="euromix.sbml", type=Path, help="Input SBML XML file.")
    parser.add_argument("--config", default="config/morph_kgc.ini", type=Path, help="Morph-KGC config file.")
    parser.add_argument("--prepared", default="data/sbml_prepared.xml", type=Path, help="Prepared XML for RML.")
    parser.add_argument("--lookup", default="data/pbpk_term_lookup.csv", type=Path, help="PBPKO lookup CSV.")
    parser.add_argument(
        "--annotation-matches",
        default="data/pbpk_annotation_matches.csv",
        type=Path,
        help="Prepared PBPKO annotation matches consumed by Morph-KGC.",
    )
    parser.add_argument("--output", default="output/euromix.ttl", type=Path, help="Output Turtle file.")
    parser.add_argument("--report", default="output/validation_report.txt", type=Path, help="Validation report.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    prepared_tree = prepare_sbml_xml(args.input, args.prepared)
    warnings = collect_optional_attribute_warnings(prepared_tree)
    annotation_matches = write_annotation_matches(prepared_tree, args.lookup, args.annotation_matches)
    graph = materialize_with_morph_kgc(args.config)
    bind_namespaces(graph)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    graph.serialize(destination=args.output, format="turtle")
    write_validation_report(args.report, prepared_tree, graph, annotation_matches, warnings)

    print(f"Wrote {args.output} with {len(graph)} triples")
    print(f"Wrote {args.report}")
    if warnings:
        print(f"Warnings: {len(warnings)} optional attribute(s) not mapped (see report)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
