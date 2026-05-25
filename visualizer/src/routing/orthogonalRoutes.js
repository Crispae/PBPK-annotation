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

/**
 * Route all edges with 90° bends only; stagger lanes per departure bus.
 * @param {Record<string, LayoutNode>} nodesById
 * @param {Array<{from:string,to:string}>} edges
 * @param {object} [_layoutCfg]
 */
export function routeAllEdgesOrthogonal(nodesById, edges, _layoutCfg = {}) {
  const laneMap = assignLanes(nodesById, edges);

  return edges.map((edge) => {
    const from = nodesById[edge.from];
    const to = nodesById[edge.to];
    if (!from || !to) {
      return { ...edge, points: [], labelPoint: { x: 0, y: 0 } };
    }
    const lane = laneMap.get(edge) || { laneOffset: 0, channelOffset: 0, index: 0, count: 1 };
    const routeType = classifyRoute(from, to);
    const points = simplifyPath(buildPath(from, to, routeType, lane));
    return {
      ...edge,
      routeType,
      points,
      labelPoint: labelPointOnPath(points, { from, to }),
    };
  });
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
  const { start, end } = verticalFaceAnchors(from, to);
  return routeBetweenVerticalFaces(start, end);
}

/** Skin stacks and other vertically adjacent organs — corridor outside boxes. */
function routeVerticalStackLink(from, to, laneOffset) {
  const { start, end } = verticalFaceAnchors(from, to);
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
      return direction === "out"
        ? anchors?.right || { x: node.x + node.width, y: cy }
        : anchors?.left || { x: node.x, y: clampY(node, ty + laneOffset) };
    }
    return direction === "out"
      ? anchors?.left || { x: node.x, y: cy }
      : anchors?.right || { x: node.x + node.width, y: clampY(node, ty + laneOffset) };
  }

  if (dy >= 0) {
    return direction === "out"
      ? anchors?.bottom || { x: cx, y: node.y + node.height }
      : anchors?.top || { x: clampX(node, tx), y: node.y };
  }
  return direction === "out"
    ? anchors?.top || { x: cx, y: node.y }
    : anchors?.bottom || { x: clampX(node, tx), y: node.y + node.height };
}

/** @param {LayoutNode} node */
function clampX(node, x) {
  return Math.max(node.x + FACE_PAD, Math.min(node.x + node.width - FACE_PAD, x));
}

export { isOrthogonalPath, labelPointOnPath as labelPointOnOrthogonalPath } from "../layout/geometry.js";
