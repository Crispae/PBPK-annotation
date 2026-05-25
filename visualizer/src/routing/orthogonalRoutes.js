/** @typedef {{x:number,y:number,width:number,height:number,role?:string,semanticRole?:string,id?:string,cy?:number,anchors?:object}} LayoutNode */

import { assignLanes } from "./assignLanes.js";
import { classifyRoute } from "./classifyRoute.js";
import { edgeRouting } from "../config/layoutDefaults.js";
import { labelPointOnPath, simplifyPath } from "../layout/geometry.js";
import {
  centerY,
  clampY,
  isPortalVertical,
  isVerticallyStacked,
  stackGutterX,
  verticalFaceAnchors,
} from "./routingGeometry.js";

const { channelPad: CHANNEL_PAD } = edgeRouting;
const FACE_PAD = 4;
const OBSTACLE_PAD = 14;
const BEND_PENALTY = 18;

/**
 * Route all edges with 90° bends only; stagger lanes per departure bus.
 * @param {Record<string, LayoutNode>} nodesById
 * @param {Array<{from:string,to:string}>} edges
 * @param {object} [_layoutCfg]
 */
export function routeAllEdgesOrthogonal(nodesById, edges, _layoutCfg = {}) {
  const laneMap = assignLanes(nodesById, edges);
  const allNodes = Object.values(nodesById).filter(hasGeometry);

  return edges.map((edge) => {
    const from = nodesById[edge.from];
    const to = nodesById[edge.to];
    if (!from || !to) {
      return { ...edge, points: [], labelPoint: { x: 0, y: 0 } };
    }
    const lane = laneMap.get(edge) || { laneOffset: 0, channelOffset: 0, index: 0, count: 1 };
    const routeType = classifyRoute(from, to);
    const points = avoidNodeObstacles(
      simplifyPath(buildPath(from, to, routeType, lane)),
      from,
      to,
      allNodes
    );
    return {
      ...edge,
      routeType,
      points,
      labelPoint: labelPointOnPath(points, { from, to }),
    };
  });
}

/**
 * Replace paths that run through unrelated compartments with an obstacle-aware
 * Manhattan route. Endpoints are allowed to touch only their source/target boxes.
 *
 * Strategy:
 *   1. If the input path is already orthogonal and clear of all non-endpoint
 *      obstacles, snap its endpoints to the centred face anchors and return.
 *   2. Otherwise run an A* Manhattan search between the outside stubs. The
 *      search is constrained to horizontal/vertical moves only.
 *   3. If A* fails or the result has a diagonal segment, fall back to an L-
 *      shape via `appendBridge` so the output is *always* orthogonal.
 *
 * @param {Array<{x:number,y:number}>} points
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {Array<LayoutNode>} allNodes
 */
export function avoidNodeObstacles(points, from, to, allNodes) {
  if (points.length < 2) return points;

  const sourceSide = sideForPathEndpoint(points, from, true);
  const targetSide = sideForPathEndpoint(points, to, false);
  const sourceAnchor = centeredSidePoint(from, sourceSide);
  const targetAnchor = centeredSidePoint(to, targetSide);
  const sourceStub = outsideStubPoint(from, sourceSide);
  const targetStub = outsideStubPoint(to, targetSide);

  const otherObstacles = allNodes.filter(
    (node) => hasGeometry(node) && node !== from && node !== to
  );

  // Fast path: original orthogonal route is already safe – just normalise its
  // endpoints to the face centres.
  if (isOrthogonalPoints(points) && !pathIntersectsObstacles(points, otherObstacles)) {
    return centerEndpointAnchors(points, from, to);
  }

  // Slow path: A* between the outside stubs treating *all* nodes as obstacles.
  const obstacles = allNodes.filter(hasGeometry);
  const middle = routeManhattanAroundObstacles(sourceStub, targetStub, obstacles);

  if (middle.length >= 2) {
    const candidate = simplifyPath([sourceAnchor, ...middle, targetAnchor]);
    if (isOrthogonalPoints(candidate)) return candidate;
  }

  return fallbackOrthogonalBridge(
    sourceAnchor,
    sourceStub,
    targetStub,
    targetAnchor,
    sourceSide,
    targetSide
  );
}

/**
 * @param {Array<{x:number,y:number}>} points
 */
function isOrthogonalPoints(points) {
  for (let i = 1; i < points.length; i += 1) {
    const dx = Math.abs(points[i].x - points[i - 1].x);
    const dy = Math.abs(points[i].y - points[i - 1].y);
    if (dx > 0.5 && dy > 0.5) return false;
  }
  return true;
}

/**
 * Always-orthogonal fallback. Builds [anchor → stub → corner → stub → anchor].
 * The corner is chosen so the segments leaving each stub are aligned with the
 * face they exit (horizontal for left/right, vertical for top/bottom).
 * @param {{x:number,y:number}} sourceAnchor
 * @param {{x:number,y:number}} sourceStub
 * @param {{x:number,y:number}} targetStub
 * @param {{x:number,y:number}} targetAnchor
 * @param {'left'|'right'|'top'|'bottom'} sourceSide
 * @param {'left'|'right'|'top'|'bottom'} targetSide
 */
function fallbackOrthogonalBridge(
  sourceAnchor,
  sourceStub,
  targetStub,
  targetAnchor,
  sourceSide,
  targetSide
) {
  const out = [sourceAnchor, sourceStub];
  const srcHoriz = isHorizontalSide(sourceSide);
  const tgtHoriz = isHorizontalSide(targetSide);

  if (srcHoriz && tgtHoriz) {
    const midX = (sourceStub.x + targetStub.x) / 2;
    if (Math.abs(sourceStub.y - targetStub.y) > 0.5) {
      out.push({ x: midX, y: sourceStub.y });
      out.push({ x: midX, y: targetStub.y });
    }
  } else if (!srcHoriz && !tgtHoriz) {
    const midY = (sourceStub.y + targetStub.y) / 2;
    if (Math.abs(sourceStub.x - targetStub.x) > 0.5) {
      out.push({ x: sourceStub.x, y: midY });
      out.push({ x: targetStub.x, y: midY });
    }
  } else if (srcHoriz && !tgtHoriz) {
    out.push({ x: targetStub.x, y: sourceStub.y });
  } else {
    out.push({ x: sourceStub.x, y: targetStub.y });
  }

  out.push(targetStub);
  out.push(targetAnchor);
  return simplifyPath(out);
}

/**
 * Keep arrowheads attached to the center of the selected compartment side.
 * Lane fan-out happens outside the box, never by sliding the endpoint on the border.
 * @param {Array<{x:number,y:number}>} points
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 */
function centerEndpointAnchors(points, from, to) {
  const sourceSide = sideForPathEndpoint(points, from, true);
  const targetSide = sideForPathEndpoint(points, to, false);
  const sourceAnchor = centeredSidePoint(from, sourceSide);
  const targetAnchor = centeredSidePoint(to, targetSide);
  const sourceStub = outsideStubPoint(from, sourceSide);
  const targetStub = outsideStubPoint(to, targetSide);
  const middle = points.slice(1, -1);
  const out = [sourceAnchor, sourceStub];

  if (middle.length) {
    appendBridge(
      out,
      sourceStub,
      middle[0],
      isHorizontalSide(sourceSide) ? "source-horizontal" : "source-vertical"
    );
    for (let i = 1; i < middle.length; i += 1) out.push(middle[i]);
    appendBridge(
      out,
      out[out.length - 1],
      targetStub,
      isHorizontalSide(targetSide) ? "target-horizontal" : "target-vertical"
    );
  } else {
    appendBridge(
      out,
      sourceStub,
      targetStub,
      isHorizontalSide(sourceSide) ? "source-horizontal" : "source-vertical"
    );
  }

  out.push(targetAnchor);
  return simplifyPath(out);
}

/**
 * @param {{x:number,y:number}} start
 * @param {{x:number,y:number}} end
 * @param {Array<LayoutNode>} obstacles
 */
function routeManhattanAroundObstacles(start, end, obstacles) {
  const rects = obstacles.map((node) => expandRect(node, OBSTACLE_PAD));
  const xs = uniqueSorted([start.x, end.x]);
  const ys = uniqueSorted([start.y, end.y]);

  for (const rect of rects) {
    xs.push(rect.x - CHANNEL_PAD, rect.x + rect.width + CHANNEL_PAD);
    ys.push(rect.y - CHANNEL_PAD, rect.y + rect.height + CHANNEL_PAD);
  }

  if (rects.length) {
    const minX = Math.min(start.x, end.x, ...rects.map((r) => r.x)) - OBSTACLE_PAD * 2;
    const maxX = Math.max(start.x, end.x, ...rects.map((r) => r.x + r.width)) + OBSTACLE_PAD * 2;
    const minY = Math.min(start.y, end.y, ...rects.map((r) => r.y)) - OBSTACLE_PAD * 2;
    const maxY = Math.max(start.y, end.y, ...rects.map((r) => r.y + r.height)) + OBSTACLE_PAD * 2;
    xs.push(minX, maxX);
    ys.push(minY, maxY);
  }

  for (const rect of rects) {
    xs.push(rect.x, rect.x + rect.width);
    ys.push(rect.y, rect.y + rect.height);
  }

  const gridXs = uniqueSorted(xs);
  const gridYs = uniqueSorted(ys);
  const startKey = pointKey(start);
  const endKey = pointKey(end);
  /** @type {Map<string, {x:number,y:number}>} */
  const pointsByKey = new Map();
  for (const x of gridXs) {
    for (const y of gridYs) {
      pointsByKey.set(pointKey({ x, y }), { x, y });
    }
  }

  /** @type {Map<string, {cost:number, estimate:number, previous:string|null, direction:string|null}>} */
  const state = new Map([[startKey, { cost: 0, estimate: manhattan(start, end), previous: null, direction: null }]]);
  /** @type {Set<string>} */
  const open = new Set([startKey]);
  /** @type {Set<string>} */
  const closed = new Set();

  while (open.size) {
    const currentKey = bestOpenKey(open, state);
    if (!currentKey) break;
    if (currentKey === endKey) return reconstructPath(currentKey, state, pointsByKey);
    open.delete(currentKey);
    closed.add(currentKey);

    const current = pointsByKey.get(currentKey);
    const currentState = state.get(currentKey);
    if (!current || !currentState) continue;

    for (const next of neighbors(current, gridXs, gridYs, rects)) {
      const nextKey = pointKey(next.point);
      if (closed.has(nextKey)) continue;
      const bendCost =
        currentState.direction && currentState.direction !== next.direction ? BEND_PENALTY : 0;
      const nextCost = currentState.cost + manhattan(current, next.point) + bendCost;
      const previous = state.get(nextKey);
      if (previous && previous.cost <= nextCost) continue;
      state.set(nextKey, {
        cost: nextCost,
        estimate: nextCost + manhattan(next.point, end),
        previous: currentKey,
        direction: next.direction,
      });
      open.add(nextKey);
    }
  }

  return [];
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {string} routeType
 * @param {{laneOffset:number, channelOffset:number}} lane
 */
function buildPath(from, to, routeType, lane) {
  const { laneOffset, channelOffset } = lane;

  switch (routeType) {
    case "arterial_to_organ":
      return routeArterialToOrgan(from, to, laneOffset, channelOffset);
    case "organ_to_venous":
      return routeOrganToVenous(from, to, laneOffset, channelOffset);
    case "organ_to_arterial":
    case "lung_to_arterial":
    case "to_arterial":
      return routeOrganToArterial(from, to, laneOffset, channelOffset);
    case "venous_to_lung":
    case "venous_out":
      return routeVenousOut(from, to, laneOffset, channelOffset);
    case "portal_to_liver":
    case "gi_absorption":
      if (isPortalVertical(from, to)) return routePortalVertical(from, to, laneOffset);
      return routePortalToLiver(from, to, laneOffset);
    case "bile_loop":
      return routeBileLoop(from, to, laneOffset);
    case "lymph_return":
      return routeLymphReturn(from, to, laneOffset);
    case "organ_to_organ":
    case "other":
    default:
      if (isVerticallyStacked(from, to)) return routeVerticalStackLink(from, to, laneOffset);
      return routeOrganLink(from, to, laneOffset);
  }
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {number} laneOffset
 * @param {number} channelOffset
 */
function routeArterialToOrgan(from, to, laneOffset, channelOffset) {
  const enterY = clampY(to, centerY(to) + laneOffset);
  const exitY = clampY(from, enterY);
  const gutterX = from.x - CHANNEL_PAD - channelOffset;

  if (Math.abs(exitY - enterY) < 1) {
    return [
      { x: from.x, y: exitY },
      { x: to.x + to.width, y: enterY },
    ];
  }
  return [
    { x: from.x, y: exitY },
    { x: gutterX, y: exitY },
    { x: gutterX, y: enterY },
    { x: to.x + to.width, y: enterY },
  ];
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {number} laneOffset
 * @param {number} channelOffset
 */
function routeOrganToVenous(from, to, laneOffset, channelOffset) {
  const exitY = clampY(from, centerY(from) + laneOffset);
  const enterY = clampY(to, exitY);
  const gutterX = to.x + to.width + CHANNEL_PAD + channelOffset;

  if (Math.abs(exitY - enterY) < 1) {
    return [
      { x: from.x, y: exitY },
      { x: to.x + to.width, y: enterY },
    ];
  }
  return [
    { x: from.x, y: exitY },
    { x: gutterX, y: exitY },
    { x: gutterX, y: enterY },
    { x: to.x + to.width, y: enterY },
  ];
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {number} laneOffset
 * @param {number} channelOffset
 */
function routeOrganToArterial(from, to, laneOffset, channelOffset) {
  const exitY = clampY(from, centerY(from) + laneOffset);
  const enterY = clampY(to, exitY);
  const gutterX = to.x - CHANNEL_PAD - channelOffset;

  if (Math.abs(exitY - enterY) < 1) {
    return [
      { x: from.x + from.width, y: exitY },
      { x: to.x, y: enterY },
    ];
  }
  return [
    { x: from.x + from.width, y: exitY },
    { x: gutterX, y: exitY },
    { x: gutterX, y: enterY },
    { x: to.x, y: enterY },
  ];
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {number} laneOffset
 * @param {number} channelOffset
 */
function routeVenousOut(from, to, laneOffset, channelOffset) {
  const exitY = clampY(from, centerY(to) + laneOffset);
  const enterY = clampY(to, centerY(to) + laneOffset);
  const gutterX = from.x + from.width + CHANNEL_PAD + channelOffset;

  if (Math.abs(exitY - enterY) < 1) {
    return [
      { x: from.x + from.width, y: exitY },
      { x: to.x, y: enterY },
    ];
  }
  return [
    { x: from.x + from.width, y: exitY },
    { x: gutterX, y: exitY },
    { x: gutterX, y: enterY },
    { x: to.x, y: enterY },
  ];
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {number} laneOffset
 */
function routePortalToLiver(from, to, laneOffset) {
  const faceGap = Math.abs(from.x - (to.x + to.width));
  const mostlyVertical =
    Math.abs(centerY(to) - centerY(from)) > Math.abs((to.x + to.width / 2) - (from.x + from.width / 2));
  if (mostlyVertical || faceGap <= CHANNEL_PAD * 2) {
    return routeBetweenVerticalFaces(
      anchorOnVerticalFace(from, to, "out", laneOffset),
      anchorOnVerticalFace(to, from, "in", laneOffset)
    );
  }

  const y = clampY(from, centerY(from) + laneOffset);
  const targetY = centerY(to);
  if (Math.abs(y - targetY) < 1) {
    return [
      { x: from.x, y },
      { x: to.x + to.width, y: targetY },
    ];
  }
  const midX = offsetMidpoint(from.x, to.x + to.width, CHANNEL_PAD);
  return [
    { x: from.x, y },
    { x: midX, y },
    { x: midX, y: targetY },
    { x: to.x + to.width, y: targetY },
  ];
}

/** Gut → liver when stacked vertically (portal below hepatic layer). */
function routePortalVertical(from, to, laneOffset) {
  const { start, end } = verticalFaceAnchors(from, to, laneOffset);
  return routeBetweenVerticalFaces(start, end);
}

/** Skin stacks and other vertically adjacent organs — corridor outside boxes. */
function routeVerticalStackLink(from, to, laneOffset) {
  const { start, end } = verticalFaceAnchors(from, to, laneOffset);
  return routeBetweenVerticalFaces(start, end);
}

/**
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {number} laneOffset
 */
function routeOrganLink(from, to, laneOffset) {
  const start = anchorOnSide(from, to, "out", laneOffset);
  const end = anchorOnSide(to, from, "in", laneOffset);
  return routeBetweenAnchors(start, end);
}

/** Peripheral bottom loop for enterohepatic / biliary return. */
function routeBileLoop(from, to, laneOffset) {
  const start = anchorOnSide(from, to, "out", laneOffset);
  const end = anchorOnSide(to, from, "in", laneOffset);
  const loopY = Math.max(from.y, to.y) + Math.max(from.height, to.height) + CHANNEL_PAD + laneOffset;
  return [
    start,
    { x: start.x, y: loopY },
    { x: end.x, y: loopY },
    end,
  ];
}

/** Outer-side return lane for lymphatic recirculation. */
function routeLymphReturn(from, to, laneOffset) {
  const start = anchorOnSide(from, to, "out", laneOffset);
  const end = anchorOnSide(to, from, "in", laneOffset);
  const sideX = Math.max(from.x + from.width, to.x + to.width) + CHANNEL_PAD * 2 + laneOffset;
  return [
    start,
    { x: sideX, y: start.y },
    { x: sideX, y: end.y },
    end,
  ];
}

/**
 * @param {{x:number,y:number}} start
 * @param {{x:number,y:number}} end
 */
function routeBetweenAnchors(start, end) {
  if (Math.abs(start.x - end.x) < 1 || Math.abs(start.y - end.y) < 1) {
    return [
      { x: start.x, y: start.y },
      { x: end.x, y: end.y },
    ];
  }

  const horizontalFirst = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
  if (horizontalFirst) {
    return [
      { x: start.x, y: start.y },
      { x: end.x, y: start.y },
      { x: end.x, y: end.y },
    ];
  }
  return [
    { x: start.x, y: start.y },
    { x: start.x, y: end.y },
    { x: end.x, y: end.y },
  ];
}

/**
 * Top/bottom attachments should leave and enter components vertically, with bends in the gap.
 * @param {{x:number,y:number}} start
 * @param {{x:number,y:number}} end
 */
function routeBetweenVerticalFaces(start, end) {
  if (Math.abs(start.x - end.x) < 1 || Math.abs(start.y - end.y) < 1) {
    return [
      { x: start.x, y: start.y },
      { x: end.x, y: end.y },
    ];
  }

  const midY = (start.y + end.y) / 2;
  return [
    { x: start.x, y: start.y },
    { x: start.x, y: midY },
    { x: end.x, y: midY },
    { x: end.x, y: end.y },
  ];
}

/**
 * Keep elbow midpoints from landing directly beside either component.
 * @param {number} startX
 * @param {number} endX
 * @param {number} clearance
 */
function offsetMidpoint(startX, endX, clearance) {
  const midX = (startX + endX) / 2;
  if (Math.abs(midX - startX) < clearance) {
    return startX + Math.sign(midX - startX || endX - startX || 1) * clearance;
  }
  if (Math.abs(midX - endX) < clearance) {
    return endX + Math.sign(midX - endX || startX - endX || -1) * clearance;
  }
  return midX;
}

/**
 * @param {Array<{x:number,y:number}>} points
 * @param {LayoutNode} node
 * @param {boolean} isSource
 * @returns {'left'|'right'|'top'|'bottom'}
 */
function sideForPathEndpoint(points, node, isSource) {
  const endpoint = isSource ? points[0] : points[points.length - 1];
  const adjacent = isSource ? points[1] : points[points.length - 2];
  if (!adjacent) return sideForEndpoint(endpoint, node);

  const boundarySide = sideForEndpoint(endpoint, node);
  if (
    (boundarySide === "left" && Math.abs(endpoint.x - node.x) < 0.5) ||
    (boundarySide === "right" && Math.abs(endpoint.x - (node.x + node.width)) < 0.5)
  ) {
    return boundarySide;
  }

  const dx = adjacent.x - endpoint.x;
  const dy = adjacent.y - endpoint.y;
  if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.5) {
    if (isSource) return dx > 0 ? "right" : "left";
    return dx > 0 ? "right" : "left";
  }
  if (Math.abs(dy) > 0.5) {
    if (isSource) return dy > 0 ? "bottom" : "top";
    return dy > 0 ? "bottom" : "top";
  }
  return sideForEndpoint(endpoint, node);
}

/**
 * @param {{x:number,y:number}} point
 * @param {LayoutNode} node
 * @returns {'left'|'right'|'top'|'bottom'}
 */
function sideForEndpoint(point, node) {
  const distances = [
    { side: "left", distance: Math.abs(point.x - node.x) },
    { side: "right", distance: Math.abs(point.x - (node.x + node.width)) },
    { side: "top", distance: Math.abs(point.y - node.y) },
    { side: "bottom", distance: Math.abs(point.y - (node.y + node.height)) },
  ];
  distances.sort((a, b) => a.distance - b.distance);
  return /** @type {'left'|'right'|'top'|'bottom'} */ (distances[0].side);
}

/**
 * @param {LayoutNode} node
 * @param {'left'|'right'|'top'|'bottom'} side
 */
function centeredSidePoint(node, side) {
  const cx = node.x + node.width / 2;
  const cy = centerY(node);
  if (side === "left") return { x: node.x, y: cy };
  if (side === "right") return { x: node.x + node.width, y: cy };
  if (side === "top") return { x: cx, y: node.y };
  return { x: cx, y: node.y + node.height };
}

/**
 * @param {LayoutNode} node
 * @param {'left'|'right'|'top'|'bottom'} side
 */
function outsideStubPoint(node, side) {
  const center = centeredSidePoint(node, side);
  if (side === "left") return { x: node.x - CHANNEL_PAD, y: center.y };
  if (side === "right") return { x: node.x + node.width + CHANNEL_PAD, y: center.y };
  if (side === "top") return { x: center.x, y: node.y - CHANNEL_PAD };
  return { x: center.x, y: node.y + node.height + CHANNEL_PAD };
}

/** @param {'left'|'right'|'top'|'bottom'} side */
function isHorizontalSide(side) {
  return side === "left" || side === "right";
}

/**
 * @param {Array<{x:number,y:number}>} out
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @param {'source-horizontal'|'source-vertical'|'target-horizontal'|'target-vertical'} mode
 */
function appendBridge(out, from, to, mode) {
  if (Math.abs(from.x - to.x) < 0.5 || Math.abs(from.y - to.y) < 0.5) {
    out.push(to);
    return;
  }

  if (mode === "source-horizontal" || mode === "target-horizontal") {
    out.push({
      x: mode === "source-horizontal" ? from.x : to.x,
      y: mode === "source-horizontal" ? to.y : from.y,
    });
  } else {
    out.push({
      x: mode === "source-vertical" ? to.x : from.x,
      y: mode === "source-vertical" ? from.y : to.y,
    });
  }
  out.push(to);
}

/** @param {unknown} node */
function hasGeometry(node) {
  return (
    node &&
    Number.isFinite(node.x) &&
    Number.isFinite(node.y) &&
    Number.isFinite(node.width) &&
    Number.isFinite(node.height)
  );
}

/**
 * @param {LayoutNode} node
 * @param {number} pad
 */
function expandRect(node, pad) {
  return {
    x: node.x - pad,
    y: node.y - pad,
    width: node.width + pad * 2,
    height: node.height + pad * 2,
  };
}

/**
 * @param {Array<{x:number,y:number}>} points
 * @param {Array<LayoutNode>} obstacles
 */
function pathIntersectsObstacles(points, obstacles) {
  const rects = obstacles.map((node) => expandRect(node, 1));
  for (let i = 0; i < points.length - 1; i += 1) {
    if (rects.some((rect) => segmentIntersectsRect(points[i], points[i + 1], rect))) return true;
  }
  return false;
}

/**
 * @param {{x:number,y:number}} a
 * @param {{x:number,y:number}} b
 * @param {{x:number,y:number,width:number,height:number}} rect
 */
function segmentIntersectsRect(a, b, rect) {
  const eps = 0.001;
  const left = rect.x + eps;
  const right = rect.x + rect.width - eps;
  const top = rect.y + eps;
  const bottom = rect.y + rect.height - eps;

  if (Math.abs(a.x - b.x) < 0.5) {
    const x = a.x;
    if (x <= left || x >= right) return false;
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    return maxY > top && minY < bottom;
  }

  if (Math.abs(a.y - b.y) < 0.5) {
    const y = a.y;
    if (y <= top || y >= bottom) return false;
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    return maxX > left && minX < right;
  }

  return true;
}

/**
 * @param {{x:number,y:number}} point
 */
function pointKey(point) {
  return `${roundCoord(point.x)},${roundCoord(point.y)}`;
}

/** @param {number} value */
function roundCoord(value) {
  return Math.round(value * 100) / 100;
}

/** @param {Array<number>} values */
function uniqueSorted(values) {
  return [...new Set(values.map(roundCoord))].sort((a, b) => a - b);
}

/**
 * @param {{x:number,y:number}} a
 * @param {{x:number,y:number}} b
 */
function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * @param {Set<string>} open
 * @param {Map<string, {estimate:number}>} state
 */
function bestOpenKey(open, state) {
  let best = null;
  let bestEstimate = Infinity;
  for (const key of open) {
    const estimate = state.get(key)?.estimate ?? Infinity;
    if (estimate < bestEstimate) {
      best = key;
      bestEstimate = estimate;
    }
  }
  return best;
}

/**
 * @param {{x:number,y:number}} point
 * @param {Array<number>} xs
 * @param {Array<number>} ys
 * @param {Array<{x:number,y:number,width:number,height:number}>} rects
 */
function neighbors(point, xs, ys, rects) {
  const out = [];
  const xi = xs.indexOf(roundCoord(point.x));
  const yi = ys.indexOf(roundCoord(point.y));
  const candidates = [
    xi > 0 ? { point: { x: xs[xi - 1], y: point.y }, direction: "h" } : null,
    xi < xs.length - 1 ? { point: { x: xs[xi + 1], y: point.y }, direction: "h" } : null,
    yi > 0 ? { point: { x: point.x, y: ys[yi - 1] }, direction: "v" } : null,
    yi < ys.length - 1 ? { point: { x: point.x, y: ys[yi + 1] }, direction: "v" } : null,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (!rects.some((rect) => segmentIntersectsRect(point, candidate.point, rect))) {
      out.push(candidate);
    }
  }
  return out;
}

/**
 * @param {string} endKey
 * @param {Map<string, {previous:string|null}>} state
 * @param {Map<string, {x:number,y:number}>} pointsByKey
 */
function reconstructPath(endKey, state, pointsByKey) {
  const out = [];
  let key = endKey;
  while (key) {
    const point = pointsByKey.get(key);
    if (!point) break;
    out.push(point);
    key = state.get(key)?.previous ?? null;
  }
  return out.reverse();
}

/**
 * @param {LayoutNode} node
 * @param {LayoutNode} toward
 * @param {'in'|'out'} direction
 * @param {number} laneOffset
 */
function anchorOnVerticalFace(node, toward, direction, laneOffset) {
  const cx = clampX(node, toward.x + toward.width / 2 + laneOffset);
  const downward = centerY(toward) >= centerY(node);
  if (downward) {
    return direction === "out"
      ? { x: cx, y: node.y + node.height }
      : { x: cx, y: node.y + node.height };
  }
  return direction === "out"
    ? { x: cx, y: node.y }
    : { x: cx, y: node.y };
}

/**
 * @param {LayoutNode} node
 * @param {LayoutNode} toward
 * @param {'in'|'out'} direction
 * @param {number} laneOffset
 */
function anchorOnSide(node, toward, direction, laneOffset) {
  const anchors = node.anchors;
  const role = node.role || node.semanticRole;
  const cy = clampY(node, centerY(node) + laneOffset);
  const tx = toward.x + toward.width / 2;
  const ty = toward.y + toward.height / 2;

  if (role === "venous") {
    return direction === "out"
      ? anchors?.right || { x: node.x + node.width, y: cy }
      : anchors?.left || { x: node.x, y: clampY(node, ty + laneOffset) };
  }
  if (role === "arterial") {
    return direction === "out"
      ? anchors?.left || { x: node.x, y: clampY(node, ty + laneOffset) }
      : anchors?.right || { x: node.x + node.width, y: cy };
  }

  const cx = node.x + node.width / 2;
  const dx = tx - cx;
  const dy = ty - cy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      return anchors?.right || { x: node.x + node.width, y: cy };
    }
    return anchors?.left || { x: node.x, y: cy };
  }

  if (dy >= 0) {
    return anchors?.bottom || { x: cx, y: node.y + node.height };
  }
  return anchors?.top || { x: cx, y: node.y };
}

/** @param {LayoutNode} node */
function clampX(node, x) {
  return Math.max(node.x + FACE_PAD, Math.min(node.x + node.width - FACE_PAD, x));
}

export { isOrthogonalPath, labelPointOnPath as labelPointOnOrthogonalPath } from "../layout/geometry.js";
