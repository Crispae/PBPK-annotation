import ELK from "elkjs/lib/elk.bundled.js";
import { simplifyPath } from "../geometry.js";

const elk = new ELK();

const DEFAULT_LABEL_WIDTH = 56;
const DEFAULT_LABEL_HEIGHT = 18;

/** @typedef {{ id: string, width?: number, height?: number, x?: number, y?: number, children?: unknown[], edges?: unknown[], layoutOptions?: Record<string, string> }} ElkNode */
/** @typedef {{ id: string, sources: string[], targets: string[], sections?: Array<{ startPoint: {x:number,y:number}, endPoint: {x:number,y:number}, bendPoints?: Array<{x:number,y:number}> }>, labels?: Array<{ x?: number, y?: number, width?: number, height?: number, text?: string }> }} ElkExtendedEdge */

/**
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number }>} fixedPositions
 */
export function getElkGraph(graph, fixedPositions) {
  /** @type {ElkNode} */
  const elkGraph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "28",
      "elk.layered.spacing.nodeNodeBetweenLayers": "40",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.nodePlacement.strategy": "FIXED",
      "elk.layered.mergeEdges": "false",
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
      layoutOptions: {
        "org.eclipse.elk.fixed": "true",
        "org.eclipse.elk.position": `(${pos.x}, ${pos.y})`,
      },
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
 * Compute full-graph ELK routes while preserving semantic node positions.
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Record<string, { x: number, y: number, width?: number, height?: number }>} semanticPositions
 * @returns {Promise<Array<{linkId: string, from: string, to: string, points: Array<{x:number,y:number}>, routedBy: string}>>}
 */
export async function computeFullGraphElkRoutes(graph, semanticPositions) {
  const elkGraph = getElkGraph(graph, semanticPositions);

  let elkResult;
  try {
    elkResult = await elk.layout(elkGraph);
  } catch (error) {
    console.warn("ELK layout failed:", error);
    return [];
  }

  /** @type {Record<string, { x: number, y: number }>} */
  const elkPositions = {};
  for (const child of elkResult.children || []) {
    elkPositions[child.id] = { x: child.x ?? 0, y: child.y ?? 0 };
  }

  restoreSemanticElements(graph, semanticPositions);

  /** @type {Array<{linkId: string, from: string, to: string, points: Array<{x:number,y:number}>, routedBy: string}>} */
  const routes = [];
  for (const edge of /** @type {ElkExtendedEdge[]} */ (elkResult.edges || [])) {
    const { sections } = edge;
    if (!sections?.length) continue;

    const sourceId = edge.sources[0];
    const targetId = edge.targets[0];
    const section = transformSection(sections[0], sourceId, targetId, elkPositions, semanticPositions);
    const points = simplifyPath([section.startPoint, ...section.bendPoints, section.endPoint]);
    if (points.length < 2) continue;

    routes.push({
      linkId: String(edge.id),
      from: sourceId,
      to: targetId,
      points,
      routedBy: "full-graph-elk",
    });
  }

  return routes;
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
 * @param {object} section
 * @param {string} sourceId
 * @param {string} targetId
 * @param {Record<string, { x: number, y: number }>} elkPos
 * @param {Record<string, { x: number, y: number }>} semanticPos
 */
function transformSection(section, sourceId, targetId, elkPos, semanticPos) {
  const dS = positionDelta(sourceId, elkPos, semanticPos);
  const dT = positionDelta(targetId, elkPos, semanticPos);

  const startPoint = shiftPoint(section.startPoint, dS);
  const endPoint = shiftPoint(section.endPoint, dT);
  const bendPoints = (section.bendPoints || []).map((p, i, arr) => {
    const t = (i + 1) / (arr.length + 1);
    return shiftPoint(p, {
      x: dS.x * (1 - t) + dT.x * t,
      y: dS.y * (1 - t) + dT.y * t,
    });
  });

  return { startPoint, endPoint, bendPoints };
}

/**
 * @param {string} nodeId
 * @param {Record<string, { x: number, y: number }>} elkPos
 * @param {Record<string, { x: number, y: number }>} semanticPos
 */
function positionDelta(nodeId, elkPos, semanticPos) {
  const e = elkPos[nodeId];
  const s = semanticPos[nodeId];
  if (!e || !s) return { x: 0, y: 0 };
  return { x: s.x - e.x, y: s.y - e.y };
}

/**
 * @param {{x:number,y:number}} p
 * @param {{ x: number, y: number }} d
 */
function shiftPoint(p, d) {
  return { x: p.x + d.x, y: p.y + d.y };
}

/**
 * @param {import('@joint/core').dia.Link.Label} label
 */
function getLinkLabelText(label) {
  const text = label.attrs?.text?.text;
  return typeof text === "string" && text.length ? text : "-";
}
