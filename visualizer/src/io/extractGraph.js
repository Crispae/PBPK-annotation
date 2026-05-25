import { categoryForOntologyClass } from "../registry/pbpkgRegistry.js";
import { PREDS, TYPES } from "../config/rdf.js";
import { literalOf, localIdFromIri, objectOf, shortOntologyId } from "./parseTtl.js";

/**
 * @param {import('n3').Store} store
 */
export function extractGraph(store) {
  const compartmentSubjects = subjectsWithType(store, TYPES.Compartment, "/compartment/");
  const speciesSubjects = subjectsWithType(store, TYPES.Species, "/species/");
  const reactionSubjects = subjectsWithType(store, TYPES.Reaction, "/reaction/");

  const speciesCompartment = new Map();
  const speciesIds = new Map();
  for (const speciesIri of speciesSubjects) {
    const compIri = objectOf(store, speciesIri, PREDS.inCompartment);
    if (compIri) speciesCompartment.set(speciesIri, compIri);
    speciesIds.set(speciesIri, literalOf(store, speciesIri, PREDS.id) || localIdFromIri(speciesIri));
  }

  const nodes = compartmentSubjects.map((iri) => buildNode(store, iri)).filter((n) => n.id);
  const nodeIds = new Set(nodes.map((n) => n.id));

  const reactionParticipants = new Map();
  for (const quad of store.getQuads(null, PREDS.type, TYPES.ReactionParticipant, null)) {
    const participantIri = quad.subject.value;
    const reactionIri = objectOf(store, participantIri, PREDS.participantOfReaction);
    if (!reactionIri) continue;
    if (!reactionParticipants.has(reactionIri)) {
      reactionParticipants.set(reactionIri, { reactants: [], products: [] });
    }
    const role = (literalOf(store, participantIri, PREDS.role) || "").toLowerCase();
    const speciesIri = objectOf(store, participantIri, PREDS.participantSpecies);
    if (!speciesIri) continue;
    const bucket = reactionParticipants.get(reactionIri);
    if (role === "reactant") bucket.reactants.push(speciesIri);
    else if (role === "product") bucket.products.push(speciesIri);
  }

  const edgeMap = new Map();

  for (const reactionIri of reactionSubjects) {
    const reactionId = literalOf(store, reactionIri, PREDS.id) || localIdFromIri(reactionIri);
    const reversible = literalOf(store, reactionIri, PREDS.reversible) === "true";
    const bucket = reactionParticipants.get(reactionIri) || { reactants: [], products: [] };

    for (const reactantIri of bucket.reactants) {
      for (const productIri of bucket.products) {
        const fromCompIri = speciesCompartment.get(reactantIri);
        const toCompIri = speciesCompartment.get(productIri);
        if (!fromCompIri || !toCompIri || fromCompIri === toCompIri) continue;

        const from = localIdFromIri(fromCompIri);
        const to = localIdFromIri(toCompIri);
        if (!nodeIds.has(from) || !nodeIds.has(to)) continue;

        const key = `${from}→${to}`;
        if (!edgeMap.has(key)) {
          edgeMap.set(key, {
            from,
            to,
            reactions: [],
            reversible: false,
            species: new Set(),
          });
        }
        const edge = edgeMap.get(key);
        if (!edge.reactions.includes(reactionId)) edge.reactions.push(reactionId);
        if (reversible) edge.reversible = true;
        edge.species.add(speciesIds.get(reactantIri) || reactantIri);
        edge.species.add(speciesIds.get(productIri) || productIri);
      }
    }
  }

  const edges = [...edgeMap.values()].map((e) => ({
    from: e.from,
    to: e.to,
    reactions: e.reactions,
    reversible: e.reversible,
    species: [...e.species],
  }));

  const model = findModel(store, nodes);
  return { model, nodes, edges };
}

function subjectsWithType(store, typeIri, iriFragment) {
  const seen = new Set();
  const out = [];
  for (const quad of store.getQuads(null, PREDS.type, typeIri, null)) {
    const iri = quad.subject.value;
    if (!iri.includes(iriFragment) || seen.has(iri)) continue;
    seen.add(iri);
    out.push(iri);
  }
  return out;
}

function buildNode(store, compartmentIri) {
  const id = literalOf(store, compartmentIri, PREDS.id) || localIdFromIri(compartmentIri);
  const label = literalOf(store, compartmentIri, PREDS.label) || id;
  const ontologyClassIri = objectOf(store, compartmentIri, PREDS.hasOntologyClass);
  const ontologyClass = shortOntologyId(ontologyClassIri);
  const ontologyLabel = literalOf(store, compartmentIri, PREDS.ontologyLabel) || "";
  const sizeRaw = literalOf(store, compartmentIri, PREDS.size);
  const size = sizeRaw != null ? Number(sizeRaw) : null;

  return {
    id,
    iri: compartmentIri,
    label,
    ontologyLabel,
    ontologyClass,
    size: Number.isFinite(size) ? size : null,
    category: categorize(ontologyClass),
  };
}

/**
 * Ontology-only node category from PBPKG registry.
 * @param {string|null|undefined} ontologyClass
 */
function categorize(ontologyClass) {
  const mapped = categoryForOntologyClass(ontologyClass);
  if (mapped) return mapped;
  return ontologyClass ? "tissue" : "other";
}

function findModel(store, nodes) {
  for (const quad of store.getQuads(null, PREDS.type, TYPES.Model, null)) {
    const iri = quad.subject.value;
    const id = literalOf(store, iri, PREDS.id) || localIdFromIri(iri);
    const label = literalOf(store, iri, PREDS.label) || id;
    return { iri, id, label, compartmentCount: nodes.length };
  }
  const prefix = nodes[0]?.iri?.split("/compartment/")[0];
  const modelId = prefix ? localIdFromIri(prefix.replace(/\/model$/, "").split("/").pop() || "model") : "model";
  return {
    iri: prefix ? `${prefix}/model` : "",
    id: modelId,
    label: modelId,
    compartmentCount: nodes.length,
  };
}
