import ELK from "elkjs/lib/elk.bundled.js";
import { classifyRoute } from "./classifyRoute.js";
import { labelPointOnPath, simplifyPath } from "./geometry.js";
import { routeAllEdgesOrthogonal } from "./orthogonalRoutes.js";
import {
  isPortalVertical,
  isVerticallyStacked,
  verticalFaceAnchors,
} from "./routingGeometry.js";

const elk = new ELK();

function debugArrowRoute(location, message, data, hypothesisId) {
  // #region agent log
  fetch('http://127.0.0.1:7521/ingest/610e6ca4-81e6-4321-bde2-5e4406e118d0',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'6c689a'},body:JSON.stringify({sessionId:'6c689a',runId:'post-fix',hypothesisId,location,message,data,timestamp:Date.now()})}).catch(()=>{});
  // #endregion
}

/** PBPK circulation edges — keep semantic orthogonal templates. */
const SEMANTIC_ROUTE_TYPES = new Set([
  "arterial_to_organ",
  "organ_to_venous",
  "organ_to_arterial",
  "lung_to_arterial",
  "venous_to_lung",
  "venous_out",
  "to_arterial",
  "portal_to_liver",
  "gi_absorption",
  "bile_loop",
  "lymph_return",
]);

/**
 * Route edges for layout IR / verification; Joint rendering uses jointElk.applyEdgePointsToLink.
 * @param {Record<string, object>} nodesById
 * @param {Array<object>} edges
 * @param {object} [_cfg]
 */
export async function routeAllEdgesElk(nodesById, edges, _cfg = {}) {
  const semantic = routeAllEdgesOrthogonal(nodesById, edges, _cfg);
  const semanticByKey = new Map(semantic.map((e) => [`${e.from}→${e.to}`, e]));

  const out = [];
  for (const edge of edges) {
    const from = nodesById[edge.from];
    const to = nodesById[edge.to];
    if (!from || !to) {
      out.push({ ...edge, points: [], labelPoint: { x: 0, y: 0 } });
      continue;
    }

    const routeType = classifyRoute(from, to);
    if (SEMANTIC_ROUTE_TYPES.has(routeType)) {
      out.push(semanticByKey.get(`${edge.from}→${edge.to}`) || { ...edge, points: [] });
      continue;
    }

    if (routeType === "organ_to_organ" && (isVerticallyStacked(from, to) || isPortalVertical(from, to))) {
      out.push(semanticByKey.get(`${edge.from}→${edge.to}`) || { ...edge, points: [] });
      continue;
    }

    try {
      const points = await routePairWithElk(from, to);
      const snapped = snapPathEndpoints(points, from, to);
      const simplified = simplifyPath(snapped);
      debugArrowRoute("elkRoute.js:66", "per-edge ELK route snapped for rendering", {
        edge: { from: edge.from, to: edge.to },
        routeType,
        fromBox: { x: from.x, y: from.y, width: from.width, height: from.height },
        toBox: { x: to.x, y: to.y, width: to.width, height: to.height },
        elkPoints: points,
        snappedPoints: snapped,
        simplifiedPoints: simplified,
      }, "H1,H2");
      out.push({
        ...edge,
        routeType,
        points: simplified,
        labelPoint: labelPointOnPath(simplified, { from, to }),
        routedBy: "elk",
      });
    } catch {
      out.push(semanticByKey.get(`${edge.from}→${edge.to}`) || { ...edge, points: [] });
    }
  }

  return out;
}

/**
 * @param {object} from
 * @param {object} to
 */
async function routePairWithElk(from, to) {
  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height / 2 - (from.y + from.height / 2);

  let direction = "RIGHT";
  if (Math.abs(dy) >= Math.abs(dx)) {
    direction = dy >= 0 ? "DOWN" : "UP";
  } else {
    direction = dx >= 0 ? "RIGHT" : "LEFT";
  }

  const layout = await elk.layout({
    id: "root",
    layoutOptions: {
      "org.eclipse.elk.algorithm": "layered",
      "org.eclipse.elk.edgeRouting": "ORTHOGONAL",
      "org.eclipse.elk.direction": direction,
      "org.eclipse.elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "org.eclipse.elk.spacing.nodeNode": "48",
    },
    children: [
      { id: "from", width: from.width, height: from.height },
      { id: "to", width: to.width, height: to.height },
    ],
    edges: [{ id: "e", sources: ["from"], targets: ["to"] }],
  });

  const elkFrom = layout.children.find((c) => c.id === "from");
  const elkTo = layout.children.find((c) => c.id === "to");
  if (!elkFrom || !elkTo || !layout.edges[0]?.sections?.length) {
    return [];
  }

  const world = [];
  for (const section of layout.edges[0].sections) {
    for (const p of [section.startPoint, ...(section.bendPoints || []), section.endPoint]) {
      world.push({
        x: p.x - elkFrom.x + from.x,
        y: p.y - elkFrom.y + from.y,
      });
    }
  }

  return dedupePoints(world);
}

/**
 * @param {Array<{x:number,y:number}>} points
 * @param {object} from
 * @param {object} to
 */
function snapPathEndpoints(points, from, to) {
  if (points.length < 2) return points;

  const { start, end } = verticalFaceAnchors(from, to);
  const out = [...points];

  if (isVerticallyStacked(from, to) || isPortalVertical(from, to)) {
    out[0] = { ...start };
    out[out.length - 1] = { ...end };
    return out;
  }

  const fromCx = from.x + from.width / 2;
  const toCx = to.x + to.width / 2;
  const fromCy = from.y + from.height / 2;
  const toCy = to.y + to.height / 2;

  if (toCx > fromCx + 4) {
    out[0] = { x: from.x + from.width, y: fromCy };
    out[out.length - 1] = { x: to.x, y: toCy };
  } else if (toCx < fromCx - 4) {
    out[0] = { x: from.x, y: fromCy };
    out[out.length - 1] = { x: to.x + to.width, y: toCy };
  } else if (toCy < fromCy) {
    out[0] = { ...start };
    out[out.length - 1] = { ...end };
  } else {
    out[0] = { x: fromCx, y: from.y + from.height };
    out[out.length - 1] = { x: toCx, y: to.y };
  }

  return out;
}

/**
 * @param {Array<{x:number,y:number}>} points
 */
function dedupePoints(points) {
  if (!points.length) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = out[out.length - 1];
    const cur = points[i];
    if (Math.abs(prev.x - cur.x) > 0.5 || Math.abs(prev.y - cur.y) > 0.5) {
      out.push(cur);
    }
  }
  return out;
}
