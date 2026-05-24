import {
  nodeHasBileGlyph,
  nodeHasLumenGlyph,
  nodeHasLymphGlyph,
  resolveFocusOrgan,
  resolveSubcompartmentType,
} from "./resolveCanonical.js";
import { assignSemanticRoles, hasBloodPools } from "./semanticRole.js";

/** @typedef {import('./normalizeGraph.js').CanonicalNode} CanonicalNode */

/**
 * Derive model-level PBPK variation flags from ontology-backed roles and glyphs.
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
  const hasGIAbsorption = nodes.some((n) => n.role === "portal_in" || nodeHasLumenGlyph(n));
  const hasLymph = nodes.some((n) => nodeHasLymphGlyph(n));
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
    hasLung && nodes.some((n) => n.role !== "lung" && n.ontologyClass === "PBPKO_00454");
  const focusOrgan = detectFocusOrgan(nodes);
  const dominantMode = inferDominantMode(nodes);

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
 * @param {Array<object>} edges
 * @param {Record<string, object>} nodeById
 */
function detectBileLoop(edges, nodeById) {
  for (const edge of edges) {
    const from = nodeById[edge.from];
    const to = nodeById[edge.to];
    if (!from || !to) continue;
    if (nodeHasBileGlyph(from) || nodeHasBileGlyph(to)) return true;
  }
  return false;
}

/**
 * @param {Array<object>} nodes
 */
function detectSubcompartments(nodes) {
  return nodes.some((n) => Boolean(resolveSubcompartmentType(n)));
}

/**
 * @param {Array<object>} nodes
 */
function detectFocusOrgan(nodes) {
  for (const node of nodes) {
    const focus = resolveFocusOrgan(node);
    if (focus) return focus;
  }
  return null;
}

/**
 * @param {Array<object>} nodes
 */
function inferDominantMode(nodes) {
  const subcomp = detectSubcompartments(nodes);
  const perfusionOnly = nodes.every((n) => !resolveSubcompartmentType(n));
  if (subcomp && !perfusionOnly) return "permeability";
  if (subcomp) return "hybrid";
  return "perfusion";
}
