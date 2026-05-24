/** Visual layout and styling defaults (I-Adopt-style config). */

export const NS = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  sbml: "https://w3id.org/pbpk-rdf/sbml#",
  pbpkrdf: "https://w3id.org/pbpk-rdf/schema#",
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

/** PBPKO class IRIs treated as blood compartments. */
export const BLOOD_ONTOLOGY_IDS = new Set([
  "PBPKO_00552",
  "PBPKO_00561",
  "PBPKO_00464",
  "PBPKO_00448",
]);

/** PBPKO classes for elimination sinks (urine, etc.) — layout + styling. */
export const ELIMINATION_ONTOLOGY_IDS = new Set(["PBPKO_00556"]);

/** Kidney is a perfused organ in most PBPK models; stack with tissues, not elimination row. */
export const KIDNEY_ONTOLOGY_IDS = new Set(["PBPKO_00557"]);

/** @deprecated Use ELIMINATION_ONTOLOGY_IDS; kept for imports that grouped kidney + urine. */
export const EXCRETION_ONTOLOGY_IDS = new Set([
  ...ELIMINATION_ONTOLOGY_IDS,
  ...KIDNEY_ONTOLOGY_IDS,
]);

/** Classic PBPK diagram layout (venous | organs | arterial). */
export const semanticLayout = {
  margin: 40,
  titleBand: 8,
  bloodColumnWidth: 52,
  centerColumnWidth: 320,
  columnGap: 56,
  rowGap: 28,
  intraGap: 16,
  totalWidth: 520,
  /** Circulatory track centers as fractions of canvas width (ResearchGate-style schematic). */
  trackFractions: {
    venous: 0.15,
    lymph: 0.28,
    center: 0.5,
    arterial: 0.85,
  },
  /** Horizontal spread between portal organs (fraction of center column width). */
  portalSpread: 0.2,
  /** When true, pair systemic tissues on one row to save vertical space. */
  compact: false,
  /** Scale organ box area by compartment size (blood flow proxy) when size is in TTL. */
  scaleByVolume: false,
};

/** Edge routing: orthogonal segments only; separate lanes reduce overlap. */
export const edgeRouting = {
  laneSpacing: 9,
  channelPad: 12,
  gutter: 12,
  channelLaneStep: 6,
  maxPerChannel: 4,
};

/**
 * @param {typeof semanticLayout} cfg
 */
export function getLayoutMetrics(cfg) {
  const scale = cfg.compact ? 0.85 : 1;
  return {
    organW: Math.round(nodeBox.width * scale),
    organH: Math.round(nodeBox.height * scale),
    centerW: cfg.centerColumnWidth,
    innerGap: cfg.intraGap,
  };
}

export const nodeBox = {
  width: 150,
  height: 64,
  rx: 8,
  headerHeight: 22,
};

export const colors = {
  blood: { fill: "#fde8e8", stroke: "#c53030", text: "#742a2a" },
  venous: { fill: "#ebf8ff", stroke: "#2b6cb0", text: "#2a4365", hatch: "#bee3f8" },
  arterial: { fill: "#fde8e8", stroke: "#c53030", text: "#742a2a", hatch: "#fed7d7" },
  tissue: { fill: "#e6fffa", stroke: "#2c7a7b", text: "#234e52" },
  excretion: { fill: "#ebf8ff", stroke: "#2b6cb0", text: "#2a4365" },
  other: { fill: "#f7fafc", stroke: "#718096", text: "#2d3748" },
  edge: "#4a5568",
  edgeHighlight: "#c53030",
  edgeLabel: "#2d3748",
};

export const fonts = {
  title: "600 13px system-ui, sans-serif",
  subtitle: "11px system-ui, sans-serif",
  edge: "10px system-ui, sans-serif",
};
