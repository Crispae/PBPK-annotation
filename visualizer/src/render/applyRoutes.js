import { g, util } from "@joint/core";

/**
 * @param {import('@joint/core').dia.Graph} graph
 * @param {Array<{linkId?: string, from?: string, to?: string, points?: Array<{x:number,y:number}>, labelPoint?: {x:number,y:number}, routedBy?: string}>} routes
 * @returns {number}
 */
export function applyRoutedEdges(graph, routes) {
  let applied = 0;
  for (const route of routes) {
    const linkId = route.linkId ?? (route.from && route.to ? `flow:${route.from}->${route.to}` : null);
    if (!linkId || route.points?.length < 2) continue;
    const link = graph.getCell(linkId);
    if (link?.isLink()) {
      applyEdgePointsToLink(link, route.points, route.labelPoint, route.routedBy);
      applied += 1;
    }
  }
  return applied;
}

/**
 * Apply precomputed orthogonal route to a JointJS link.
 * @param {import('@joint/core').dia.Link} link
 * @param {Array<{x:number,y:number}>} points
 * @param {{ x: number, y: number }} [labelPoint]
 * @param {string} [routeSource]
 */
export function applyEdgePointsToLink(link, points, labelPoint, routeSource = "unknown") {
  const sourceEl = link.getSourceElement();
  const targetEl = link.getTargetElement();
  if (!sourceEl || !targetEl || points.length < 2) return;

  const sourceEnd = getLinkEnd(sourceEl, points[0]);
  const targetEnd = getLinkEnd(targetEl, points[points.length - 1]);

  /** @type {Record<string, unknown>} */
  const attrs = {
    vertices: points.slice(1, -1),
    router: null,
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
  link.set("pbpkRouteSource", routeSource);
  link.set(attrs);

  link.connector("straight", { cornerType: "point" });

  link.attr({
    line: {
      connection: true,
      strokeLinejoin: "round",
      strokeLinecap: "round",
    },
    wrapper: {
      connection: true,
      strokeLinejoin: "round",
    },
  });
  link.removeAttr("line/d");
  link.removeAttr("wrapper/d");
}

/**
 * @param {import('@joint/core').dia.Element} endElement
 * @param {{x:number,y:number}} endPoint
 */
export function getLinkEnd(endElement, endPoint) {
  const bbox = endElement.getBBox();
  const clamped = clampPointToBBoxEdge(endPoint, bbox);
  const delta = endElement.getRelativePointFromAbsolute(clamped);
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
 * @param {{x:number,y:number}} point
 * @param {{x:number,y:number,width:number,height:number}} bbox
 */
function clampPointToBBoxEdge(point, bbox) {
  const cx = bbox.x + bbox.width / 2;
  const cy = bbox.y + bbox.height / 2;
  const dx = point.x - cx;
  const dy = point.y - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: cx, y: bbox.y + bbox.height };
  }

  const scaleX = dx !== 0 ? (bbox.width / 2) / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? (bbox.height / 2) / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY);
  return { x: cx + dx * scale, y: cy + dy * scale };
}

/**
 * While a compartment is dragged, drop fixed route vertices and use boundary
 * anchors so incident links stay visually attached to the moving box.
 * @param {import('@joint/core').dia.Graph} graph
 * @param {string} elementId
 */
export function stretchConnectedLinks(graph, elementId) {
  const element = graph.getCell(elementId);
  if (!element?.isElement()) return;

  for (const link of graph.getConnectedLinks(element)) {
    const source = link.getSourceElement();
    const target = link.getTargetElement();
    if (!source || !target) continue;

    link.set({
      vertices: [],
      router: null,
      source: {
        id: source.id,
        anchor: { name: "center" },
        connectionPoint: { name: "boundary", args: { stroke: true } },
      },
      target: {
        id: target.id,
        anchor: { name: "center" },
        connectionPoint: { name: "boundary", args: { stroke: true } },
      },
    });
    link.connector("straight", { cornerType: "point" });
    link.attr({
      line: { connection: true },
      wrapper: { connection: true },
    });
    link.removeAttr("line/d");
    link.removeAttr("wrapper/d");
  }
}

/**
 * Current compartment positions from the live Joint graph.
 * @param {import('@joint/core').dia.Graph} graph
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
 * Keep layoutGraph node geometry aligned with live Joint element positions.
 * @param {import('@joint/core').dia.Graph} graph
 * @param {{ nodes: Array<{ id: string, x?: number, y?: number, width?: number, height?: number }> }} layoutGraph
 */
export function syncLayoutNodePositions(graph, layoutGraph) {
  for (const node of layoutGraph.nodes) {
    const el = graph.getCell(node.id);
    if (!el?.isElement()) continue;
    const p = el.position();
    const s = el.size();
    node.x = p.x;
    node.y = p.y;
    node.width = s.width;
    node.height = s.height;
  }
}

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
