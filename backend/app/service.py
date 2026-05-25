from __future__ import annotations

from rdflib import Graph

from .extract_graph import extract_graph
from .layout_assignment import assign_layout_profile, find_profile_candidates
from .rdf_loader import load_ttl
from .schemas import LayoutAssignmentResponse, SemanticFeatures, ValidateResponse
from .semantic_features import classify_model, materialize_model_facts
from .shacl_validator import validate_with_shacl


def analyze_ttl(text: str) -> tuple[Graph, dict, SemanticFeatures]:
    graph = load_ttl(text)
    graph_data = extract_graph(graph)
    features = classify_model(graph_data)
    materialize_model_facts(graph, graph_data["model"], features, graph_data["nodes"])
    return graph, graph_data, features


def validate_ttl(text: str) -> ValidateResponse:
    graph, graph_data, features = analyze_ttl(text)
    conforms, validation_report = validate_with_shacl(graph)
    return ValidateResponse(
        conforms=conforms,
        modelId=graph_data["model"].get("id"),
        features=features,
        validationReport=validation_report,
    )


def layout_assignment_for_ttl(text: str) -> LayoutAssignmentResponse:
    graph, graph_data, features = analyze_ttl(text)
    conforms, validation_report = validate_with_shacl(graph)
    from .rdf_loader import model_subject

    model_iri = model_subject(graph, graph_data["model"])
    candidates = find_profile_candidates(graph, model_iri)
    assignment = assign_layout_profile(graph, model_iri, features)
    
    return LayoutAssignmentResponse(
        conforms=conforms,
        modelId=graph_data["model"].get("id"),
        features=features,
        assignment=assignment,
        candidates=candidates,
        validationReport=validation_report,
    )
