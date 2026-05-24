/**
 * Compatibility facade for older imports.
 *
 * New code should import fixed-position ELK computation from `routing/elkFullGraph.js`
 * and JointJS route application from `render/applyRoutes.js`.
 */

import { computeFullGraphElkRoutes, getElkGraph } from "./routing/elkFullGraph.js";
import {
  applyEdgePointsToLink,
  applyRoutedEdges,
  captureCompartmentPositions,
  getLinkEnd,
} from "./render/applyRoutes.js";

export {
  applyEdgePointsToLink,
  captureCompartmentPositions,
  getElkGraph,
  getLinkEnd,
};

/**
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number, width?: number, height?: number }>} semanticPositions
 * @returns {Promise<number>}
 */
export async function applyFullGraphElkRoutes(graph, semanticPositions) {
  const routes = await computeFullGraphElkRoutes(graph, semanticPositions);
  return applyRoutedEdges(graph, routes);
}

/** @deprecated Use applyFullGraphElkRoutes */
export async function layoutJointGraphWithElk(graph, semanticPositions) {
  return applyFullGraphElkRoutes(graph, semanticPositions);
}
