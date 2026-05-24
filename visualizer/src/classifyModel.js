import { norm } from "./geometry.js";
import { assignSemanticRoles, hasBloodPools } from "./semanticRole.js";

/** @typedef {import('./normalizeGraph.js').CanonicalNode} CanonicalNode */

const PORTAL_TERMS = ["gut", "stomach", "intestin", "splenic", "spleen", "cecum", "colon", "pancreas", "mesenteric"];
const GI_TERMS = ["gut", "stomach", "intestin", "lumen", "duoden", "jejun", "ileum", "cecum", "colon"];
const LYMPH_TERMS = ["lymph", "lymphatic"];
const BILE_TERMS = ["bile", "feces", "faeces", "enterohepatic"];
const BARRIER_TERMS = ["brain", "bbb", "blood-brain", "placenta", "csf", "cns"];
const PULMONARY_TERMS = ["airway", "alveolar", "inhalation", "pulmonary"];
const SUBCOMP_TERMS = [
  "interstitial",
  "intracellular",
  "cellular",
  "hepatocyte",
  "endothelial",
  "endothelium",
  "plasma",
  "vascular",
  "tubule",
  "filtrate",
  "enterocyte",
  "lumen",
  "rbc",
  "erythrocyte",
];

/**
 * Derive model-level PBPK variation flags before layout.
 * @param {{ nodes: Array<object>, edges: Array<object> }} graph
 */
export function classifyModel(graph) {
  const nodes = assignSemanticRoles(graph.nodes);
  const edges = graph.edges || [];
  const nodeById = Object.fromEntries(nodes.map((n) => [n.id, n]));

  const hasArterial = nodes.some((n) => n.role === "arterial");
  const hasVenous = nodes.some((n) => n.role === "venous");
  const hasLung = nodes.some((n) => n.role === "lung");
  const hasLiver = nodes.some((n) => n.role === "liver");
  const hasPortal = nodes.some((n) => n.role === "portal_in");
  const hasGIAbsorption = nodes.some((n) => matchesAny(n, GI_TERMS));
  const hasLymph = nodes.some((n) => matchesAny(n, LYMPH_TERMS));
  const hasBileLoop = detectBileLoop(edges, nodeById);
  const hasOrganSubcompartments = detectSubcompartments(nodes);
  const tissueCount = nodes.filter((n) => n.role === "tissue").length;
  const organCount = nodes.filter((n) => n.role !== "venous" && n.role !== "arterial").length;
  const isWholeBody = hasBloodPools(nodes) && tissueCount >= 2;
  const isMinimalPBPK =
    !hasBloodPools(nodes) ||
    (organCount <= 6 && tissueCount <= 3 && !hasPortal && !hasLiver) ||
    nodes.length <= 8;
  const hasPulmonaryAbsorption =
    hasLung && nodes.some((n) => matchesAny(n, PULMONARY_TERMS) && n.role !== "lung");
  const focusOrgan = detectFocusOrgan(nodes);
  const dominantMode = inferDominantMode(nodes, edges);

  return {
    hasArterial,
    hasVenous,
    hasLung,
    hasPortal,
    hasLiver,
    hasGIAbsorption,
    hasLymph,
    hasBileLoop,
    hasOrganSubcompartments,
    isMinimalPBPK,
    isWholeBody,
    hasPulmonaryAbsorption,
    focusOrgan,
    dominantMode,
    nodeCount: nodes.length,
    tissueCount,
    organCount,
  };
}

/**
 * @param {object} node
 * @param {string[]} terms
 */
function matchesAny(node, terms) {
  const text = norm(`${node.label} ${node.ontologyLabel} ${node.id}`);
  return terms.some((t) => text.includes(t) || norm(node.id).includes(t));
}

/**
 * @param {Array<object>} edges
 * @param {Record<string, object>} nodeById
 */
function detectBileLoop(edges, nodeById) {
  for (const edge of edges) {
    const from = nodeById[edge.from];
    const to = nodeById[edge.to];
    if (!from || !to) continue;
    const ft = norm(`${from.label} ${from.id}`);
    const tt = norm(`${to.label} ${to.id}`);
    if (ft.includes("bile") && (tt.includes("gut") || tt.includes("intestin") || tt.includes("feces"))) {
      return true;
    }
    if (tt.includes("bile") && (ft.includes("liver") || ft.includes("hepat"))) {
      return true;
    }
  }
  return false;
}

/**
 * @param {Array<object>} nodes
 */
function detectSubcompartments(nodes) {
  return nodes.some((n) => {
    const text = norm(`${n.label} ${n.ontologyLabel} ${n.id}`);
    if (SUBCOMP_TERMS.some((t) => text.includes(t))) return true;
    return /[_-](pl|is|ic|lum|cell|hep|endo|plasma|vasc|tub|urine|bile)/i.test(n.id);
  });
}

/**
 * @param {Array<object>} nodes
 */
function detectFocusOrgan(nodes) {
  const barrier = nodes.find((n) => matchesAny(n, BARRIER_TERMS));
  if (barrier) {
    if (matchesAny(barrier, ["brain", "bbb", "csf", "cns"])) return "brain";
    if (matchesAny(barrier, ["placenta"])) return "placenta";
  }
  return null;
}

/**
 * @param {Array<object>} nodes
 * @param {Array<object>} edges
 */
function inferDominantMode(nodes, edges) {
  const subcomp = detectSubcompartments(nodes);
  const perfusionOnly = nodes.every((n) => {
    const text = norm(`${n.label} ${n.id}`);
    return !SUBCOMP_TERMS.some((t) => text.includes(t));
  });
  if (subcomp && !perfusionOnly) return "permeability";
  if (subcomp) return "hybrid";
  return "perfusion";
}
