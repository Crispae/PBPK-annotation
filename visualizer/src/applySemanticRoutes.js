import { routeAllEdgesElk } from "./elkRoute.js";
import { routeAllEdgesOrthogonal } from "./orthogonalRoutes.js";
import { applyEdgePointsToLink } from "./jointElk.js";

/**
 * @param {dia.Graph} graph
 * @param {Array<object>} layoutNodes
 * @param {Array<{ from: string, to: string }>} canonicalEdges
 * @param {{ useElk?: boolean }} [options]
 * @returns {Promise<Array<object>>}
 */
export async function recomputeAndApplyRoutes(graph, layoutNodes, canonicalEdges, options = {}) {
  const nodesById = buildNodesByIdFromGraph(graph, layoutNodes);
  const routed = options.useElk
    ? await routeAllEdgesElk(nodesById, canonicalEdges)
    : routeAllEdgesOrthogonal(nodesById, canonicalEdges);

  for (const edge of routed) {
    const link = graph.getCell(`flow:${edge.from}->${edge.to}`);
    if (link?.isLink() && edge.points?.length >= 2) {
      applyEdgePointsToLink(link, edge.points, edge.labelPoint);
    }
  }

  return routed;
}

/**
 * @param {dia.Graph} graph
 * @param {Array<object>} layoutNodes
 */
export function buildNodesByIdFromGraph(graph, layoutNodes) {
  /** @type {Record<string, object>} */
  const nodesById = {};
  for (const node of layoutNodes) {
    const el = graph.getCell(node.id);
    if (!el?.isElement()) {
      nodesById[node.id] = node;
      continue;
    }
    const p = el.position();
    const s = el.size();
    nodesById[node.id] = { ...node, x: p.x, y: p.y, width: s.width, height: s.height };
  }
  return nodesById;
}
