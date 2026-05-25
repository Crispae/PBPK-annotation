from __future__ import annotations

from rdflib import Graph, URIRef
from rdflib.namespace import RDF, RDFS

from .paths import REGISTRY_PATH
from .rdf_loader import (
    SBML,
    PBPKRDF,
    find_model,
    literal_value,
    local_id_from_iri,
    object_value,
    short_ontology_id,
    subjects_with_type,
)
from .registry import load_registry


def extract_graph(graph: Graph) -> dict:
    registry = load_registry(REGISTRY_PATH)
    compartment_subjects = subjects_with_type(graph, SBML.Compartment, "/compartment/")
    species_subjects = subjects_with_type(graph, SBML.Species, "/species/")
    reaction_subjects = subjects_with_type(graph, SBML.Reaction, "/reaction/")

    species_compartment: dict[str, str] = {}
    species_ids: dict[str, str] = {}
    for species_iri in species_subjects:
        comp_iri = object_value(graph, species_iri, SBML.inCompartment)
        if comp_iri:
            species_compartment[str(species_iri)] = str(comp_iri)
        species_ids[str(species_iri)] = literal_value(graph, species_iri, SBML.id) or local_id_from_iri(
            str(species_iri)
        )

    nodes = [build_node(graph, iri, registry) for iri in compartment_subjects]
    nodes = [node for node in nodes if node.get("id")]
    node_ids = {node["id"] for node in nodes}

    reaction_participants: dict[str, dict[str, list[str]]] = {}
    for participant_iri in graph.subjects(RDF.type, SBML.ReactionParticipant):
        reaction_iri = object_value(graph, participant_iri, SBML.participantOfReaction)
        if not reaction_iri:
            continue
        reaction_key = str(reaction_iri)
        bucket = reaction_participants.setdefault(reaction_key, {"reactants": [], "products": []})
        role = (literal_value(graph, participant_iri, SBML.role) or "").lower()
        species_iri = object_value(graph, participant_iri, SBML.participantSpecies)
        if not species_iri:
            continue
        if role == "reactant":
            bucket["reactants"].append(str(species_iri))
        elif role == "product":
            bucket["products"].append(str(species_iri))

    edge_map: dict[str, dict] = {}
    for reaction_iri in reaction_subjects:
        reaction_id = literal_value(graph, reaction_iri, SBML.id) or local_id_from_iri(str(reaction_iri))
        reversible = literal_value(graph, reaction_iri, SBML.reversible) == "true"
        bucket = reaction_participants.get(str(reaction_iri), {"reactants": [], "products": []})

        for reactant_iri in bucket["reactants"]:
            for product_iri in bucket["products"]:
                from_comp = species_compartment.get(reactant_iri)
                to_comp = species_compartment.get(product_iri)
                if not from_comp or not to_comp or from_comp == to_comp:
                    continue
                from_id = local_id_from_iri(from_comp)
                to_id = local_id_from_iri(to_comp)
                if from_id not in node_ids or to_id not in node_ids:
                    continue
                key = f"{from_id}->{to_id}"
                edge = edge_map.setdefault(
                    key,
                    {"from": from_id, "to": to_id, "reactions": [], "reversible": False, "species": set()},
                )
                if reaction_id not in edge["reactions"]:
                    edge["reactions"].append(reaction_id)
                if reversible:
                    edge["reversible"] = True
                edge["species"].add(species_ids.get(reactant_iri, reactant_iri))
                edge["species"].add(species_ids.get(product_iri, product_iri))

    edges = [
        {
            "from": edge["from"],
            "to": edge["to"],
            "reactions": edge["reactions"],
            "reversible": edge["reversible"],
            "species": sorted(edge["species"]),
        }
        for edge in edge_map.values()
    ]

    model = find_model(graph, node_ids)
    return {"model": model, "nodes": nodes, "edges": edges}


def build_node(graph: Graph, compartment_iri: URIRef, registry: dict) -> dict:
    node_id = literal_value(graph, compartment_iri, SBML.id) or local_id_from_iri(str(compartment_iri))
    label = literal_value(graph, compartment_iri, RDFS.label) or node_id
    ontology_iri = object_value(graph, compartment_iri, PBPKRDF.hasOntologyClass)
    ontology_class = short_ontology_id(str(ontology_iri) if ontology_iri else None)
    ontology_label = literal_value(graph, compartment_iri, PBPKRDF.ontologyLabel) or ""
    size_raw = literal_value(graph, compartment_iri, SBML.size)
    size = float(size_raw) if size_raw is not None else None
    if size is not None and not isinstance(size, float):
        try:
            size = float(size)
        except ValueError:
            size = None

    category = registry.get("categories", {}).get(ontology_class, "other") if ontology_class else "other"
    return {
        "id": node_id,
        "iri": str(compartment_iri),
        "label": label,
        "ontologyLabel": ontology_label,
        "ontologyClass": ontology_class,
        "size": size,
        "category": category,
    }

