from __future__ import annotations

from rdflib import Graph, URIRef
from rdflib.namespace import RDF, SH

from .paths import PROFILES_PATH, REGISTRY_PATH, SHAPES_PATH
from .registry import (
    center_bands,
    load_profiles,
    load_registry,
    region_descriptors,
    region_order_for_scaffold,
    scaffold_layout,
)
from .schemas import LayoutAssignment, LayoutOptions, ProfileCandidate, RoutingOptions, SemanticFeatures


PROFILE_SHAPE_QUERY = """
PREFIX pbpkg: <https://w3id.org/pbpkg#>
PREFIX sh: <http://www.w3.org/ns/shacl#>
SELECT ?shape ?profileId ?scaffold ?priority WHERE {
  ?shape a sh:NodeShape ;
         pbpkg:profileId ?profileId ;
         pbpkg:recommendedScaffold ?scaffold ;
         pbpkg:profilePriority ?priority .
  FILTER EXISTS {
    GRAPH <urn:pbpkg:validation> {
      ?shape sh:sparql ?sparql .
      ?sparql sh:select ?select .
    }
  }
}
"""


def _profile_config(profile_id: str) -> dict:
    for profile in load_profiles(PROFILES_PATH):
        if profile.get("id") == profile_id:
            return profile
    return {
        "id": profile_id,
        "description": "",
        "layout": {},
        "routing": {},
    }


def _shape_definitions(shapes_graph: Graph) -> list[dict]:
    shapes: list[dict] = []
    for shape in shapes_graph.subjects(RDF.type, SH.NodeShape):
        profile_id = shapes_graph.value(shape, URIRef("https://w3id.org/pbpkg#profileId"))
        scaffold = shapes_graph.value(shape, URIRef("https://w3id.org/pbpkg#recommendedScaffold"))
        priority = shapes_graph.value(shape, URIRef("https://w3id.org/pbpkg#profilePriority"))
        if not profile_id or not scaffold:
            continue
        sparql_select = None
        for sparql_node in shapes_graph.objects(shape, SH.sparql):
            sparql_select = shapes_graph.value(sparql_node, SH.select)
            if sparql_select:
                break
        if not sparql_select:
            continue
        try:
            priority_int = int(str(priority))
        except (TypeError, ValueError):
            priority_int = 999
        shapes.append(
            {
                "shapeIri": str(shape),
                "profileId": str(profile_id),
                "scaffold": str(scaffold),
                "priority": priority_int,
                "select": str(sparql_select),
            }
        )
    return shapes


def _shape_matches(data_graph: Graph, model_iri: URIRef, select_query: str) -> bool:
    try:
        rows = list(data_graph.query(select_query, initBindings={"this": model_iri}))
    except Exception:
        return False
    return len(rows) > 0


def find_profile_candidates(data_graph: Graph, model_iri: URIRef) -> list[ProfileCandidate]:
    shapes_graph = Graph()
    shapes_graph.parse(SHAPES_PATH, format="turtle")
    candidates: list[ProfileCandidate] = []
    for shape in _shape_definitions(shapes_graph):
        if _shape_matches(data_graph, model_iri, shape["select"]):
            candidates.append(
                ProfileCandidate(
                    shapeIri=shape["shapeIri"],
                    profileId=shape["profileId"],
                    scaffold=shape["scaffold"],
                    priority=shape["priority"],
                )
            )
    candidates.sort(key=lambda item: item.priority)
    return candidates


def _layout_snapshot(scaffold_key: str) -> dict:
    """Echo the diagram-layout vocabulary from the registry."""
    registry = load_registry(REGISTRY_PATH)
    return {
        "centerBands": center_bands(registry),
        "regions": region_descriptors(registry),
        "regionOrder": region_order_for_scaffold(registry, scaffold_key),
        "scaffoldLayout": scaffold_layout(registry, scaffold_key),
        "roleToBand": dict(registry.get("roleToBand", {})),
        "roleToRegion": dict(registry.get("roleToRegion", {})),
    }


def assign_layout_profile(data_graph: Graph, model_iri: URIRef, features: SemanticFeatures) -> LayoutAssignment:
    candidates = find_profile_candidates(data_graph, model_iri)
    if not candidates:
        fallback = _profile_config("generic_fallback")
        scaffold = fallback.get("scaffold", "whole_body_classic")
        return LayoutAssignment(
            profileId=fallback["id"],
            scaffold=scaffold,
            description=fallback.get("description", ""),
            layout=LayoutOptions(**(fallback.get("layout") or {})),
            routing=RoutingOptions(**(fallback.get("routing") or {})),
            matchedBy=[],
            priority=999,
            source="fallback",
            **_layout_snapshot(scaffold),
        )

    chosen = candidates[0]
    profile = _profile_config(chosen.profileId)
    scaffold = profile.get("scaffold", chosen.scaffold)
    return LayoutAssignment(
        profileId=chosen.profileId,
        scaffold=scaffold,
        description=profile.get("description", ""),
        layout=LayoutOptions(**(profile.get("layout") or {})),
        routing=RoutingOptions(**(profile.get("routing") or {})),
        matchedBy=[candidate.shapeIri.rsplit("#", 1)[-1] for candidate in candidates],
        priority=chosen.priority,
        source="shacl",
        **_layout_snapshot(scaffold),
    )
