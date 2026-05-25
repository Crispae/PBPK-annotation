from __future__ import annotations

from rdflib import Graph, Literal, Namespace, URIRef
from rdflib.namespace import RDF, RDFS

SBML = Namespace("https://w3id.org/pbpk-rdf/sbml#")
PBPKRDF = Namespace("https://w3id.org/pbpk-rdf/schema#")
PBPKG = Namespace("https://w3id.org/pbpkg#")


def load_ttl(text: str) -> Graph:
    graph = Graph()
    graph.parse(data=text, format="turtle")
    return graph


def literal_value(graph: Graph, subject: URIRef, predicate: URIRef) -> str | None:
    for value in graph.objects(subject, predicate):
        if isinstance(value, Literal):
            return str(value)
        return str(value)
    return None


def object_value(graph: Graph, subject: URIRef, predicate: URIRef) -> URIRef | None:
    for value in graph.objects(subject, predicate):
        if isinstance(value, URIRef):
            return value
    return None


def local_id_from_iri(iri: str) -> str:
    if "#" in iri:
        return iri.rsplit("#", 1)[-1]
    return iri.rsplit("/", 1)[-1]


def short_ontology_id(iri: str | None) -> str | None:
    if not iri:
        return None
    if "PBPKO_" in iri:
        import re

        match = re.search(r"PBPKO_\d+", iri)
        if match:
            return match.group(0)
    return local_id_from_iri(iri)


def subjects_with_type(graph: Graph, type_iri: URIRef, fragment: str) -> list[URIRef]:
    seen: set[str] = set()
    out: list[URIRef] = []
    for subject in graph.subjects(RDF.type, type_iri):
        iri = str(subject)
        if fragment not in iri or iri in seen:
            continue
        seen.add(iri)
        out.append(subject)
    return out


def find_model(graph: Graph, node_ids: set[str]) -> dict:
    for subject in graph.subjects(RDF.type, SBML.Model):
        model_id = literal_value(graph, subject, SBML.id) or local_id_from_iri(str(subject))
        label = literal_value(graph, subject, RDFS.label) or model_id
        return {"id": model_id, "label": label, "iri": str(subject)}
    if node_ids:
        fallback = sorted(node_ids)[0]
        return {"id": fallback, "label": fallback, "iri": None}
    return {"id": "unknown", "label": "Unknown model", "iri": None}


def model_subject(graph: Graph, model: dict) -> URIRef:
    if model.get("iri"):
        return URIRef(model["iri"])
    for subject in graph.subjects(RDF.type, SBML.Model):
        return subject
    return URIRef("urn:pbpkg:model")
