import ELK from "elkjs/lib/elk.bundled.js";
import { simplifyPath } from "../layout/geometry.js";
import { avoidNodeObstacles } from "./orthogonalRoutes.js";

const elk = new ELK();

const DEFAULT_LABEL_WIDTH = 56;
const DEFAULT_LABEL_HEIGHT = 18;

/** @typedef {{ id: string, width?: number, height?: number, x?: number, y?: number, children?: unknown[], edges?: unknown[], layoutOptions?: Record<string, string> }} ElkNode */
/** @typedef {{ id: string, sources: string[], targets: string[], sections?: Array<{ startPoint: {x:number,y:number}, endPoint: {x:number,y:number}, bendPoints?: Array<{x:number,y:number}> }>, labels?: Array<{ x?: number, y?: number, width?: number, height?: number, text?: string }> }} ElkExtendedEdge */

/**
 * ELK graph with semantic node positions fixed; only edge paths are computed.
 * Uses elk.fixed (not elk.layered) to avoid spider-like global re-layering on PBPK schematics.
 *
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number }>} fixedPositions
 */
export function getElkGraph(graph, fixedPositions) {
  /** @type {ElkNode} */
  const elkGraph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "fixed",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.edgeNode": "12",
      "elk.spacing.edgeEdge": "8",
      "elk.spacing.edgeLabel": "6",
    },
    children: [],
    edges: [],
  };

  graph.getElements().forEach((element) => {
    if (String(element.id).startsWith("__")) return;
    const size = element.size();
    const pos = fixedPositions[element.id] ?? element.position();
    elkGraph.children.push({
      id: String(element.id),
      width: size.width,
      height: size.height,
      x: pos.x,
      y: pos.y,
    });
  });

  graph.getLinks().forEach((link) => {
    const sourceId = link.get("source")?.id ?? link.source()?.id;
    const targetId = link.get("target")?.id ?? link.target()?.id;
    if (!sourceId || !targetId) return;

    elkGraph.edges.push({
      id: String(link.id),
      sources: [String(sourceId)],
      targets: [String(targetId)],
      labels: link.labels().map((label) => ({
        text: getLinkLabelText(label),
        width: label.size?.width ?? DEFAULT_LABEL_WIDTH,
        height: label.size?.height ?? DEFAULT_LABEL_HEIGHT,
        layoutOptions: { "edgeLabels.inline": "true" },
      })),
    });
  });

  return elkGraph;
}

/**
 * Compute edge routes while preserving semantic compartment positions.
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number, width?: number, height?: number }>} semanticPositions
 * @returns {Promise<Array<{linkId: string, from: string, to: string, points: Array<{x:number,y:number}>, routedBy: string}>>}
 */
export async function computeFullGraphElkRoutes(graph, semanticPositions) {
  const elkGraph = getElkGraph(graph, semanticPositions);
  const nodesById = buildRouteNodesById(graph, semanticPositions);
  const allNodes = Object.values(nodesById);

  let elkResult;
  try {
    elkResult = await elk.layout(elkGraph);
  } catch (error) {
    console.warn("ELK fixed routing failed:", error);
    return [];
  }

  restoreSemanticElements(graph, semanticPositions);

  /** @type {Array<{linkId: string, from: string, to: string, points: Array<{x:number,y:number}>, routedBy: string}>} */
  const routes = [];
  for (const edge of /** @type {ElkExtendedEdge[]} */ (elkResult.edges || [])) {
    const { sections } = edge;
    if (!sections?.length) continue;

    const sourceId = edge.sources[0];
    const targetId = edge.targets[0];
    const from = nodesById[sourceId];
    const to = nodesById[targetId];
    const section = sections[0];
    const points =
      from && to
        ? avoidNodeObstacles(
            simplifyPath([section.startPoint, ...(section.bendPoints || []), section.endPoint]),
            from,
            to,
            allNodes
          )
        : simplifyPath([section.startPoint, ...(section.bendPoints || []), section.endPoint]);
    if (points.length < 2) continue;

    routes.push({
      linkId: String(edge.id),
      from: sourceId,
      to: targetId,
      points,
      routedBy: "full-graph-elk-fixed",
    });
  }

  return routes;
}

/**
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number, width?: number, height?: number }>} semanticPositions
 */
function buildRouteNodesById(graph, semanticPositions) {
  /** @type {Record<string, {id:string,x:number,y:number,width:number,height:number}>} */
  const nodesById = {};
  graph.getElements().forEach((element) => {
    if (String(element.id).startsWith("__")) return;
    const id = String(element.id);
    const size = element.size();
    const pos = semanticPositions[id] ?? element.position();
    nodesById[id] = {
      id,
      x: pos.x,
      y: pos.y,
      width: pos.width ?? size.width,
      height: pos.height ?? size.height,
    };
  });
  return nodesById;
}

/**
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number, width?: number, height?: number }>} semanticPositions
 */
function restoreSemanticElements(graph, semanticPositions) {
  for (const element of graph.getElements()) {
    if (String(element.id).startsWith("__")) continue;
    const pos = semanticPositions[element.id];
    if (pos) element.position(pos.x, pos.y);
  }
}

/**
 * @param {import('@joint/core').dia.Link.Label} label
 */
function getLinkLabelText(label) {
  const text = label.attrs?.text?.text;
  return typeof text === "string" && text.length ? text : "-";
}
