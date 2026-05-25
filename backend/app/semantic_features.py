from __future__ import annotations

from rdflib import Graph, Literal, URIRef
from rdflib.namespace import XSD

from .paths import REGISTRY_PATH
from .rdf_loader import PBPKG, model_subject
from .registry import (
    focus_organ_for_ontology_class,
    glyph_for_ontology_class,
    load_registry,
    role_for_ontology_class,
)
from .schemas import SemanticFeatures


def assign_semantic_roles(nodes: list[dict], registry: dict) -> list[dict]:
    enriched = []
    for node in nodes:
        mapped = role_for_ontology_class(registry, node.get("ontologyClass"))
        role = mapped or "other"
        role_source = "ontology" if mapped else ("unmapped_class" if node.get("ontologyClass") else "unmapped")
        enriched.append({**node, "role": role, "roleSource": role_source})
    return enriched


def has_blood_pools(nodes: list[dict]) -> bool:
    return any(node.get("role") in {"venous", "arterial"} for node in nodes)


def node_has_lumen_glyph(node: dict, registry: dict) -> bool:
    return glyph_for_ontology_class(registry, node.get("ontologyClass")) == "lumen"


def node_has_lymph_glyph(node: dict, registry: dict) -> bool:
    return glyph_for_ontology_class(registry, node.get("ontologyClass")) == "lymph"


def node_has_bile_glyph(node: dict, registry: dict) -> bool:
    return glyph_for_ontology_class(registry, node.get("ontologyClass")) == "bile"


def detect_bile_loop(edges: list[dict], node_by_id: dict[str, dict], registry: dict) -> bool:
    for edge in edges:
        from_node = node_by_id.get(edge.get("from"))
        to_node = node_by_id.get(edge.get("to"))
        if not from_node or not to_node:
            continue
        if node_has_bile_glyph(from_node, registry) or node_has_bile_glyph(to_node, registry):
            return True
    return False


def detect_focus_organ(nodes: list[dict], registry: dict) -> str | None:
    for node in nodes:
        focus = focus_organ_for_ontology_class(registry, node.get("ontologyClass"))
        if focus:
            return focus
    return None


def classify_model(graph_data: dict) -> SemanticFeatures:
    registry = load_registry(REGISTRY_PATH)
    nodes = assign_semantic_roles(graph_data.get("nodes", []), registry)
    edges = graph_data.get("edges", [])
    node_by_id = {node["id"]: node for node in nodes}

    has_arterial = any(node.get("role") == "arterial" for node in nodes)
    has_venous = any(node.get("role") == "venous" for node in nodes)
    has_liver = any(node.get("role") == "liver" for node in nodes)
    has_portal = any(node.get("role") == "portal_in" for node in nodes)
    has_gi_absorption = any(
        node.get("role") == "portal_in" or node_has_lumen_glyph(node, registry) for node in nodes
    )
    has_lymph = any(node_has_lymph_glyph(node, registry) for node in nodes)
    has_bile_loop = detect_bile_loop(edges, node_by_id, registry)
    tissue_count = sum(1 for node in nodes if node.get("role") == "tissue")
    organ_count = sum(1 for node in nodes if node.get("role") not in {"venous", "arterial"})
    blood_pools = has_blood_pools(nodes)
    is_whole_body = blood_pools and tissue_count >= 2
    is_minimal_pbpk = (
        not blood_pools
        or (organ_count <= 6 and tissue_count <= 3 and not has_portal and not has_liver)
        or len(nodes) <= 8
    )
    focus_organ = detect_focus_organ(nodes, registry)
    unmapped_count = sum(
        1 for node in nodes if str(node.get("roleSource", "")).startswith("unmapped")
    )
    node_count = len(nodes)
    unmapped_ratio = unmapped_count / node_count if node_count else 0.0

    return SemanticFeatures(
        nodeCount=node_count,
        edgeCount=len(edges),
        organCount=organ_count,
        tissueCount=tissue_count,
        unmappedRoleCount=unmapped_count,
        unmappedRoleRatio=unmapped_ratio,
        hasBloodPools=blood_pools,
        hasVenous=has_venous,
        hasArterial=has_arterial,
        hasLiver=has_liver,
        hasPortal=has_portal,
        hasGIAbsorption=has_gi_absorption,
        hasLymph=has_lymph,
        hasBileLoop=has_bile_loop,
        isMinimalPBPK=is_minimal_pbpk,
        isWholeBody=is_whole_body,
        focusOrgan=focus_organ,
        focusOrgan_set=focus_organ is not None,
    )


def materialize_model_facts(graph: Graph, model: dict, features: SemanticFeatures, nodes: list[dict]) -> URIRef:
    registry = load_registry(REGISTRY_PATH)
    subject = model_subject(graph, model)

    def set_bool(prop: URIRef, value: bool) -> None:
        graph.set((subject, prop, Literal(value, datatype=XSD.boolean)))

    def set_int(prop: URIRef, value: int) -> None:
        graph.set((subject, prop, Literal(value, datatype=XSD.integer)))

    def set_float(prop: URIRef, value: float) -> None:
        graph.set((subject, prop, Literal(value, datatype=XSD.decimal)))

    set_int(PBPKG.nodeCount, features.nodeCount)
    set_int(PBPKG.organCount, features.organCount)
    set_int(PBPKG.tissueCount, features.tissueCount)
    set_int(PBPKG.edgeCount, features.edgeCount)
    set_float(PBPKG.unmappedRoleRatio, features.unmappedRoleRatio)
    set_bool(PBPKG.hasBloodPools, features.hasBloodPools)
    set_bool(PBPKG.hasVenous, features.hasVenous)
    set_bool(PBPKG.hasArterial, features.hasArterial)
    set_bool(PBPKG.hasLiver, features.hasLiver)
    set_bool(PBPKG.hasPortal, features.hasPortal)
    set_bool(PBPKG.hasGIAbsorption, features.hasGIAbsorption)
    set_bool(PBPKG.hasLymph, features.hasLymph)
    set_bool(PBPKG.hasBileLoop, features.hasBileLoop)
    set_bool(PBPKG.isMinimalPBPK, features.isMinimalPBPK)
    set_bool(PBPKG.isWholeBody, features.isWholeBody)
    set_bool(PBPKG.focusOrganSet, features.focusOrgan_set)
    if features.focusOrgan:
        graph.set((subject, PBPKG.focusOrganSet, Literal(features.focusOrgan)))

    for node in assign_semantic_roles(nodes, registry):
        if node.get("iri"):
            comp = URIRef(node["iri"])
            graph.set((comp, PBPKG.layoutRole, Literal(node.get("role", "other"))))
            glyph = glyph_for_ontology_class(registry, node.get("ontologyClass"))
            if glyph:
                graph.set((comp, PBPKG.semanticType, Literal(glyph)))

    return subject
