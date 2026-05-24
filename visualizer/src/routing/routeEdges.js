import { routeAllEdgesElk } from "../elkRoute.js";
import { routeAllEdgesOrthogonal } from "../orthogonalRoutes.js";

/**
 * @param {Record<string, object>} nodesById
 * @param {Array<{ from: string, to: string }>} canonicalEdges
 * @param {{ useElk?: boolean }} [options]
 */
export async function routeEdges(nodesById, canonicalEdges, options = {}) {
  return options.useElk
    ? await routeAllEdgesElk(nodesById, canonicalEdges)
    : routeAllEdgesOrthogonal(nodesById, canonicalEdges);
}

/**
 * @param {import('@joint/core').dia.Graph} graph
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

/**
 * @param {object} layoutGraph
 */
export function canonicalEdgesFromLayout(layoutGraph) {
  return layoutGraph.edges.map((e) => ({
    from: e.from,
    to: e.to,
    reactions: e.reactions,
    reversible: e.reversible,
  }));
}
