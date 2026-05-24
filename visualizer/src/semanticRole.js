import {
  BLOOD_ONTOLOGY_IDS,
  ELIMINATION_ONTOLOGY_IDS,
  KIDNEY_ONTOLOGY_IDS,
} from "./config.js";
import { norm } from "./geometry.js";

/** @typedef {'venous'|'arterial'|'lung'|'liver'|'portal_in'|'excretion'|'tissue'|'other'} SemanticRole */

/** First match wins — deterministic, no double roles. */
export const ROLE_PRIORITY = [
  "venous",
  "arterial",
  "lung",
  "liver",
  "portal_in",
  "excretion",
  "tissue",
  "other",
];

export const LAYOUT_MODE = {
  schematic: "schematic",
  degraded: "degraded",
};

export const LAYOUT_DESCRIPTION = {
  schematic:
    "Semantically constrained schematic: nodes on a venous | organs | arterial scaffold; orthogonal edge routing with lane separation.",
  degraded:
    "Degraded mode: no venous/arterial blood pools — vertical semantic list only. Add Art/Ven/Blood for the full scaffold.",
};

/**
 * @param {object} node
 * @returns {SemanticRole}
 */
export function inferSemanticRole(node) {
  const id = norm(node.id);
  const text = norm(`${node.label} ${node.ontologyLabel} ${node.id}`);

  const rules = [
    () => matchVenous(node, id, text),
    () => matchLung(node, id, text),
    () => matchArterial(node, id, text),
    () => matchLiver(node, id, text),
    () => matchPortalIn(node, id, text),
    () => matchExcretion(node, id, text),
    () => matchKidneyTissue(node, id, text),
    () => matchTissue(node, id, text),
    () => "other",
  ];

  for (const rule of rules) {
    const role = rule();
    if (role) return role;
  }
  return "other";
}

/**
 * @param {Array<object>} nodes
 */
export function assignSemanticRoles(nodes) {
  return nodes.map((node) => {
    const role = inferSemanticRole(node);
    return { ...node, role, semanticRole: role };
  });
}

/**
 * @param {Array<object>} nodes
 */
export function hasBloodPools(nodes) {
  return nodes.some((n) => n.role === "venous" || n.role === "arterial");
}

/**
 * @param {object} node
 */
export function isBloodColumn(node) {
  const role = node.role || node.semanticRole;
  return role === "venous" || role === "arterial";
}

/**
 * @param {object} node
 */
export function isOrgan(node) {
  const role = node.role || node.semanticRole;
  return role && !isBloodColumn(node);
}

/** Fallback vertical order when blood pools are missing. */
export const FALLBACK_ROLE_ORDER = ["lung", "venous", "arterial", "liver", "portal_in", "excretion", "tissue", "other"];

function matchVenous(node, id, text) {
  if (node.ontologyClass === "PBPKO_00561") return "venous";
  if (id === "ven" || id === "venous" || id === "cv") return "venous";
  if (text.includes("venous blood") || text.includes("venous compartment")) return "venous";
  return null;
}

function matchArterial(node, id, text) {
  if (node.ontologyClass === "PBPKO_00552") return "arterial";
  if (id === "art" || id === "arterial") return "arterial";
  if (text.includes("arterial blood") || text.includes("arterial compartment")) return "arterial";
  if (
    node.ontologyClass &&
    BLOOD_ONTOLOGY_IDS.has(node.ontologyClass) &&
    node.ontologyClass !== "PBPKO_00448" &&
    !text.includes("venous") &&
    !text.includes("lung") &&
    !text.includes("alveolar")
  ) {
    return "arterial";
  }
  return null;
}

function matchLung(node, id, text) {
  if (node.ontologyClass === "PBPKO_00448") return "lung";
  if (id === "air" || id === "lung" || text.includes("alveolar") || text.includes("lung compartment")) {
    return "lung";
  }
  return null;
}

function matchLiver(node, id, text) {
  if (text.includes("liver") || text.includes("hepatic") || id === "liver") return "liver";
  return null;
}

function matchPortalIn(node, id, text) {
  const portalTerms = ["gut", "stomach", "intestin", "splenic", "spleen", "cecum", "colon", "pancreas", "mesenteric"];
  if (portalTerms.some((t) => text.includes(t) || id.includes(t))) return "portal_in";
  return null;
}

function matchExcretion(node, id, text) {
  if (node.ontologyClass && ELIMINATION_ONTOLOGY_IDS.has(node.ontologyClass)) return "excretion";
  if (["urine", "bladder", "feces", "faeces"].includes(id)) return "excretion";
  if ((text.includes("urine") || text.includes("excret") || text.includes("feces")) && !text.includes("kidney")) {
    return "excretion";
  }
  return null;
}

function matchKidneyTissue(node, id, text) {
  if (node.ontologyClass && KIDNEY_ONTOLOGY_IDS.has(node.ontologyClass)) return "tissue";
  if (id === "kidney" || (text.includes("kidney") && !text.includes("urine"))) return "tissue";
  return null;
}

function matchTissue(node, id, text) {
  if (node.category === "tissue") return "tissue";
  if (node.ontologyClass && !BLOOD_ONTOLOGY_IDS.has(node.ontologyClass)) return "tissue";
  return null;
}
