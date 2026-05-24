/**
 * JointJS ↔ ELK bridge (pattern from JointJS + elkjs example).
 * PBPK: compartment positions come from layoutPBPK; ELK supplies orthogonal edge geometry.
 */

import { dia, g, util } from "@joint/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { orthogonalPathD, simplifyPath } from "./geometry.js";

const elk = new ELK();

const DEFAULT_LABEL_WIDTH = 56;
const DEFAULT_LABEL_HEIGHT = 18;

function debugArrowRoute(location, message, data, hypothesisId) {
  // #region agent log
  fetch('http://127.0.0.1:7521/ingest/610e6ca4-81e6-4321-bde2-5e4406e118d0',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'6c689a'},body:JSON.stringify({sessionId:'6c689a',runId:'post-fix',hypothesisId,location,message,data,timestamp:Date.now()})}).catch(()=>{});
  // #endregion
}

/**
 * @param {import('@joint/core').dia.Link.Label} label
 */
function getLinkLabelText(label) {
  const text = label.attrs?.text?.text;
  return typeof text === "string" && text.length ? text : "-";
}

/** @typedef {{ id: string, width?: number, height?: number, x?: number, y?: number, children?: unknown[], edges?: unknown[], layoutOptions?: Record<string, string> }} ElkNode */
/** @typedef {{ id: string, sources: string[], targets: string[], sections?: Array<{ startPoint: dia.Point, endPoint: dia.Point, bendPoints?: dia.Point[] }>, labels?: Array<{ x?: number, y?: number, width?: number, height?: number, text?: string }> }} ElkExtendedEdge */

/**
 * @param {dia.Graph} graph - Joint graph (compartment elements + flow links only).
 * @param {Record<string, { x: number, y: number }>} fixedPositions - semantic compartment positions.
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
 * Full-graph ELK edge routing on the Joint graph (Joint+ELK example flow).
 * Compartment positions stay on the PBPK scaffold; only edge sections are applied as SVG paths.
 * @param {dia.Graph} graph
 * @param {Record<string, { x: number, y: number, width?: number, height?: number }>} semanticPositions
 * @returns {Promise<number>} count of links updated from ELK sections
 */
export async function applyFullGraphElkRoutes(graph, semanticPositions) {
  const elkGraph = getElkGraph(graph, semanticPositions);

  let elkResult;
  try {
    elkResult = await elk.layout(elkGraph);
  } catch (error) {
    console.warn("ELK layout failed:", error);
    return 0;
  }

  /** @type {Record<string, { x: number, y: number }>} */
  const elkPositions = {};
  for (const child of elkResult.children || []) {
    elkPositions[child.id] = { x: child.x ?? 0, y: child.y ?? 0 };
  }

  restoreSemanticElements(graph, semanticPositions);

  let updated = 0;
  for (const edge of /** @type {ElkExtendedEdge[]} */ (elkResult.edges || [])) {
    const { sections } = edge;
    if (!sections?.length) continue;

    const link = graph.getCell(edge.id);
    if (!link?.isLink()) continue;

    const sourceId = edge.sources[0];
    const targetId = edge.targets[0];
    const section = transformSection(sections[0], sourceId, targetId, elkPositions, semanticPositions);
    const points = simplifyPath([section.startPoint, ...section.bendPoints, section.endPoint]);
    debugArrowRoute("jointElk.js:124", "full graph ELK section transformed", {
      linkId: String(edge.id),
      sourceId,
      targetId,
      rawSection: sections[0],
      transformedSection: section,
      simplifiedPoints: points,
    }, "H2");
    if (points.length < 2) continue;

    applyEdgePointsToLink(link, points);
    updated += 1;
  }

  return updated;
}

/** @deprecated Use applyFullGraphElkRoutes */
export async function layoutJointGraphWithElk(graph, semanticPositions) {
  return applyFullGraphElkRoutes(graph, semanticPositions);
}

/**
 * Apply precomputed orthogonal route as an explicit SVG path (bypasses Joint connector rounding).
 * @param {dia.Link} link
 * @param {Array<{x:number,y:number}>} points
 * @param {{ x: number, y: number }} [labelPoint]
 */
export function applyEdgePointsToLink(link, points, labelPoint) {
  const sourceEl = link.getSourceElement();
  const targetEl = link.getTargetElement();
  if (!sourceEl || !targetEl || points.length < 2) return;

  const sourceBBox = sourceEl.getBBox();
  const targetBBox = targetEl.getBBox();
  const sourceEnd = getLinkEnd(sourceEl, points[0]);
  const targetEnd = getLinkEnd(targetEl, points[points.length - 1]);
  debugArrowRoute("jointElk.js:157", "applying route points to Joint link", {
    linkId: String(link.id),
    routeType: link.get("pbpkData")?.routeType,
    sourceId: sourceEl.id,
    targetId: targetEl.id,
    sourceBBox: sourceBBox.toJSON ? sourceBBox.toJSON() : sourceBBox,
    targetBBox: targetBBox.toJSON ? targetBBox.toJSON() : targetBBox,
    points,
    firstSegment: { from: points[0], to: points[1] },
    lastSegment: { from: points[points.length - 2], to: points[points.length - 1] },
    sourceAnchor: sourceEnd.anchor,
    targetAnchor: targetEnd.anchor,
  }, "H1,H3");

  /** @type {Record<string, unknown>} */
  const attrs = {
    vertices: points.slice(1, -1),
    router: null,
    connector: { name: "normal" },
    source: sourceEnd,
    target: targetEnd,
  };

  if (link.labels().length) {
    const polyline = new g.Polyline(points);
    const labels = util.cloneDeep(link.labels());
    labels[0].position = getLinkLabelPosition(polyline, labelPoint);
    attrs.labels = labels;
  }

  link.set("pbpkRoute", points);
  link.set(attrs);
  debugArrowRoute("jointElk.js:187", "Joint link model after route set", {
    linkId: String(link.id),
    source: link.get("source"),
    target: link.get("target"),
    vertices: link.get("vertices"),
    connector: link.get("connector"),
    router: link.get("router"),
  }, "H3,H4");
  link.attr({
    line: {
      connection: true,
      strokeLinejoin: "miter",
      strokeLinecap: "butt",
    },
    wrapper: {
      connection: true,
      strokeLinejoin: "miter",
    },
  });
  link.removeAttr("line/d");
  link.removeAttr("wrapper/d");
}

/**
 * @param {dia.Element} endElement
 * @param {dia.Point} endPoint
 */
export function getLinkEnd(endElement, endPoint) {
  const delta = endElement.getRelativePointFromAbsolute(endPoint);
  return {
    id: endElement.id,
    anchor: {
      name: "topLeft",
      args: {
        dx: delta.x,
        dy: delta.y,
        useModelGeometry: true,
      },
    },
    connectionPoint: { name: "anchor" },
  };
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
 * @param {dia.Point} p
 * @param {{ x: number, y: number }} d
 */
function shiftPoint(p, d) {
  return { x: p.x + d.x, y: p.y + d.y };
}

/**
 * @param {dia.Graph} graph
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
 * Current compartment positions from the live Joint graph (for edit + re-route).
 * @param {dia.Graph} graph
 */
export function captureCompartmentPositions(graph) {
  /** @type {Record<string, { x: number, y: number, width?: number, height?: number }>} */
  const out = {};
  graph.getElements().forEach((el) => {
    if (String(el.id).startsWith("__")) return;
    const p = el.position();
    const s = el.size();
    out[el.id] = { x: p.x, y: p.y, width: s.width, height: s.height };
  });
  return out;
}

/**
 * @param {dia.Link} link
 * @param {Array<object>} edgeLabels
 * @param {g.Polyline} polyline
 * @param {Record<string, { x: number, y: number }>} semanticPositions
 * @param {Record<string, { x: number, y: number }>} elkPositions
 */
function getLinkLabels(link, edgeLabels, polyline, semanticPositions, elkPositions) {
  const labels = util.cloneDeep(link.labels());
  edgeLabels.forEach((edgeLabel, index) => {
    if (!labels[index]) return;
    const labelPoint = {
      x: (edgeLabel.x ?? 0) + (edgeLabel.width ?? 0) / 2,
      y: (edgeLabel.y ?? 0) + (edgeLabel.height ?? 0) / 2,
    };
    const sourceId = link.getSourceElement()?.id;
    const targetId = link.getTargetElement()?.id;
    const dS = sourceId ? positionDelta(sourceId, elkPositions, semanticPositions) : { x: 0, y: 0 };
    const dT = targetId ? positionDelta(targetId, elkPositions, semanticPositions) : { x: 0, y: 0 };
    const shifted = shiftPoint(labelPoint, {
      x: (dS.x + dT.x) / 2,
      y: (dS.y + dT.y) / 2,
    });
    labels[index].position = getLinkLabelPosition(polyline, shifted);
  });
  return labels;
}

/**
 * @param {g.Polyline} polyline
 * @param {dia.Point} labelPosition
 */
/**
 * @param {g.Polyline} polyline
 * @param {{ x: number, y: number } | undefined} labelPosition
 */
function getLinkLabelPosition(polyline, labelPosition) {
  const length =
    labelPosition && polyline.length() > 0
      ? polyline.closestPointLength(labelPosition)
      : polyline.length() / 2;
  const distance = polyline.length() > 0 ? length / polyline.length() : 0.5;
  return { distance, offset: { x: 0, y: -10 } };
}
