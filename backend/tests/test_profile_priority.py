from __future__ import annotations

from backend.app.layout_assignment import assign_layout_profile, find_profile_candidates
from backend.app.paths import PROFILES_PATH
from backend.app.registry import load_profiles
from backend.app.schemas import SemanticFeatures
from backend.app.semantic_features import materialize_model_facts
from backend.app.rdf_loader import Graph, load_ttl, model_subject


def _graph_with_features(features: SemanticFeatures):
    ttl = """
@prefix sbml: <https://w3id.org/pbpk-rdf/sbml#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

<http://example.org/model> a sbml:Model ;
    sbml:id "TestModel" ;
    rdfs:label "Test" .
"""
    graph = load_ttl(ttl)
    model = {"id": "TestModel", "label": "Test", "iri": "http://example.org/model"}
    materialize_model_facts(graph, model, features, [])
    return graph, model_subject(graph, model)


def test_whole_body_gi_beats_minimal_when_both_match() -> None:
    features = SemanticFeatures(
        nodeCount=12,
        edgeCount=20,
        organCount=10,
        tissueCount=1,
        hasBloodPools=True,
        hasGIAbsorption=True,
        isWholeBody=False,
        isMinimalPBPK=True,
        unmappedRoleRatio=0.1,
    )
    graph, model_iri = _graph_with_features(features)
    candidates = find_profile_candidates(graph, model_iri)
    profile_ids = [candidate.profileId for candidate in candidates]
    assert "whole_body_gi_first_pass" in profile_ids
    assert "minimal_or_sparse_pbpk" in profile_ids
    assignment = assign_layout_profile(graph, model_iri, features)
    assert assignment.profileId == "whole_body_gi_first_pass"


def test_profile_config_matches_json_registry() -> None:
    profiles = load_profiles(PROFILES_PATH)
    ids = {profile["id"] for profile in profiles}
    assert "minimal_or_sparse_pbpk" in ids
    assert "whole_body_standard" in ids
