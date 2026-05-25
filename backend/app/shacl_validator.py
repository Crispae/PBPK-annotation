from __future__ import annotations

import re

from rdflib import Graph, URIRef
from rdflib.namespace import RDF, SH

from .paths import ONTOLOGY_PATH, SHAPES_PATH
from .schemas import ValidationMessage


def validate_with_shacl(data_graph: Graph) -> tuple[bool, list[ValidationMessage]]:
    try:
        import pyshacl
    except ImportError as exc:
        raise RuntimeError("pyshacl is required for SHACL validation") from exc

    shapes_graph = _validation_shapes_graph()

    conforms, _, results_text = pyshacl.validate(
        data_graph,
        shacl_graph=shapes_graph,
        inference="none",
        abort_on_first=False,
        allow_infos=True,
        allow_warnings=True,
        advanced=True,
    )

    messages = _parse_validation_report(str(results_text))
    return bool(conforms), messages


def _validation_shapes_graph() -> Graph:
    shapes_graph = Graph()
    shapes_graph.parse(SHAPES_PATH, format="turtle")
    if ONTOLOGY_PATH.exists():
        shapes_graph.parse(ONTOLOGY_PATH, format="turtle")

    profile_id = URIRef("https://w3id.org/pbpkg#profileId")
    to_remove: list[tuple] = []
    for shape in shapes_graph.subjects(RDF.type, SH.NodeShape):
        if (shape, profile_id, None) in shapes_graph:
            for triple in list(shapes_graph.triples((shape, None, None))):
                to_remove.append(triple)
            for triple in list(shapes_graph.triples((None, None, shape))):
                to_remove.append(triple)
    for triple in to_remove:
        shapes_graph.remove(triple)
    return shapes_graph


def _parse_validation_report(report_text: str) -> list[ValidationMessage]:
    if not report_text.strip():
        return []

    messages: list[ValidationMessage] = []
    conforms = "Conforms: True" in report_text
    if not conforms and "Conforms: False" not in report_text:
        return [ValidationMessage(severity="info", message=report_text[:1000])]

    blocks = re.split(r"\n(?=Constraint Violation|Constraint Warning|Constraint Info)", report_text)
    for block in blocks:
        block = block.strip()
        if not block or block.startswith("Validation Report") or block.startswith("Conforms:"):
            continue
        severity = "violation"
        if block.startswith("Constraint Warning"):
            severity = "warning"
        elif block.startswith("Constraint Info"):
            severity = "info"

        message_match = re.search(r"Message:\s*(.+?)(?:\n\t|\nSource Shape:|\Z)", block, re.S)
        focus_match = re.search(r"Focus Node:\s*(\S+)", block)
        shape_match = re.search(r"Source Shape:\s*(\S+)", block)
        message = message_match.group(1).strip() if message_match else block.splitlines()[0]
        messages.append(
            ValidationMessage(
                severity=severity,
                message=message,
                focusNode=focus_match.group(1) if focus_match else None,
                sourceShape=shape_match.group(1) if shape_match else None,
            )
        )
    return messages
