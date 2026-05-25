/** Shared geometry helpers for deterministic schematic layout. */

/**
 * @param {string} text
 */
export function norm(text) {
  return (text || "").toLowerCase().trim();
}

/**
 * @param {{label?: string, id?: string}} a
 * @param {{label?: string, id?: string}} b
 */
export function byStableLabel(a, b) {
  return norm(a.label).localeCompare(norm(b.label)) || norm(a.id).localeCompare(norm(b.id));
}

/**
 * @param {{x:number,y:number,width:number,height:number}} node
 */
export function buildAnchors(node) {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  return {
    left: { x: node.x, y: cy },
    right: { x: node.x + node.width, y: cy },
    top: { x: cx, y: node.y },
    bottom: { x: cx, y: node.y + node.height },
  };
}

/**
 * @param {Array<object>} nodes
 */
export function enrichNodeGeometry(nodes) {
  for (const node of nodes) {
    node.cx = node.x + node.width / 2;
    node.cy = node.y + node.height / 2;
    node.anchors = buildAnchors(node);
  }
  return nodes;
}

/**
 * Remove collinear points; keep only 90° bends.
 * @param {Array<{x:number,y:number}>} points
 */
export function simplifyPath(points) {
  if (points.length <= 2) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    const collinear =
      (Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5) ||
      (Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5);
    if (!collinear) out.push(curr);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * @param {Array<{x:number,y:number,width:number,height:number}>} nodes
 */
export function centerStackExtents(nodes) {
  const center = nodes.filter((n) => n.role !== "venous" && n.role !== "arterial");
  if (!center.length) return null;
  const minY = Math.min(...center.map((n) => n.y));
  const maxY = Math.max(...center.map((n) => n.y + n.height));
  return { minY, maxY, height: maxY - minY };
}

/**
 * @param {Array<object>} nodes
 * @param {Array<object>} edges
 * @param {number} pad
 */
export function computeBounds(nodes, edges, pad = 40) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.width);
    maxY = Math.max(maxY, node.y + node.height);
  }

  for (const edge of edges) {
    for (const p of edge.points || []) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, width: 600, height: 400 };
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  };
}

/**
 * Label position on an edge path, kept outside compartment boxes when possible.
 * @param {Array<{x:number,y:number}>} points
 * @param {{ from?: {x:number,y:number,width:number,height:number}, to?: {x:number,y:number,width:number,height:number} }} [options]
 */
export function labelPointOnPath(points, options = {}) {
  if (!points || points.length < 2) return { x: 0, y: 0 };

  const { from, to } = options;
  let best = null;
  let bestLen = -1;

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (len > bestLen) {
      bestLen = len;
      best = { a, b, vertical: Math.abs(a.x - b.x) < 0.5 };
    }
  }

  if (!best) return { x: points[0].x, y: points[0].y - 6 };

  const vertical = Math.abs(best.a.x - best.b.x) < 0.5;
  let x = (best.a.x + best.b.x) / 2;
  let y = (best.a.y + best.b.y) / 2;
  const pad = 12;

  if (vertical) {
    const towardTarget = to ? (to.x >= x ? pad : -pad) : pad;
    x += towardTarget;
  } else {
    y -= pad;
  }

  return { x, y };
}

/**
 * @param {{x:number,y:number}} point
 * @param {{x:number,y:number,width:number,height:number}} node
 */
function pointInNode(point, node) {
  const pad = 2;
  return (
    point.x >= node.x + pad &&
    point.x <= node.x + node.width - pad &&
    point.y >= node.y + pad &&
    point.y <= node.y + node.height - pad
  );
}

/**
 * @param {Array<{x:number,y:number}>} points
 */
/**
 * SVG path with only M/L commands — exact orthogonal polyline, no Joint connector rounding.
 * @param {Array<{x:number,y:number}>} points
 */
export function orthogonalPathD(points) {
  if (!points?.length) return "";
  const [first, ...rest] = points;
  let d = `M ${first.x} ${first.y}`;
  for (const p of rest) {
    d += ` L ${p.x} ${p.y}`;
  }
  return d;
}

export function isOrthogonalPath(points) {
  for (let i = 1; i < points.length; i += 1) {
    const dx = Math.abs(points[i].x - points[i - 1].x);
    const dy = Math.abs(points[i].y - points[i - 1].y);
    if (dx > 0.5 && dy > 0.5) return false;
    if (dx < 0.5 && dy < 0.5) return false;
  }
  return true;
}
