import { applyRoutedEdges } from "./render/applyRoutes.js";
import { buildNodesByIdFromGraph, routeEdges } from "./routing/routeEdges.js";

/**
 * @param {dia.Graph} graph
 * @param {Array<object>} layoutNodes
 * @param {Array<{ from: string, to: string }>} canonicalEdges
 * @param {{ useElk?: boolean }} [options]
 * @returns {Promise<Array<object>>}
 */
export async function recomputeAndApplyRoutes(graph, layoutNodes, canonicalEdges, options = {}) {
  const routed = await recomputeRoutes(graph, layoutNodes, canonicalEdges, options);
  applyRoutedEdges(graph, routed);
  return routed;
}

/**
 * @param {dia.Graph} graph
 * @param {Array<object>} layoutNodes
 * @param {Array<{ from: string, to: string }>} canonicalEdges
 * @param {{ useElk?: boolean }} [options]
 * @returns {Promise<Array<object>>}
 */
export async function recomputeRoutes(graph, layoutNodes, canonicalEdges, options = {}) {
  const nodesById = buildNodesByIdFromGraph(graph, layoutNodes);
  return routeEdges(nodesById, canonicalEdges, options);
}
