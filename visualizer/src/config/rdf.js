/** RDF namespaces and predicates for TTL parsing. */

export const NS = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  sbml: "https://w3id.org/pbpk-rdf/sbml#",
  pbpkrdf: "https://w3id.org/pbpk-rdf/schema#",
  pbpkg: "https://w3id.org/pbpkg#",
  skos: "http://www.w3.org/2004/02/skos/core#",
};

export const TYPES = {
  Model: `${NS.sbml}Model`,
  Compartment: `${NS.sbml}Compartment`,
  Species: `${NS.sbml}Species`,
  Reaction: `${NS.sbml}Reaction`,
  ReactionParticipant: `${NS.sbml}ReactionParticipant`,
};

export const PREDS = {
  type: `${NS.rdf}type`,
  label: `${NS.rdfs}label`,
  id: `${NS.sbml}id`,
  size: `${NS.sbml}size`,
  inCompartment: `${NS.sbml}inCompartment`,
  participantOfReaction: `${NS.sbml}participantOfReaction`,
  participantSpecies: `${NS.sbml}participantSpecies`,
  role: `${NS.sbml}role`,
  reversible: `${NS.sbml}reversible`,
  hasOntologyClass: `${NS.pbpkrdf}hasOntologyClass`,
  ontologyLabel: `${NS.pbpkrdf}ontologyLabel`,
};
