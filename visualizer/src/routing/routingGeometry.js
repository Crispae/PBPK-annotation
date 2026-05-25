/** Geometry helpers for edge anchors and label placement outside compartments. */

const FACE_PAD = 4;

/**
 * @param {{x:number,y:number,width:number,height:number}} node
 * @param {{x:number,y:number}} point
 */
export function pointInNode(point, node) {
  const pad = 2;
  return (
    point.x >= node.x + pad &&
    point.x <= node.x + node.width - pad &&
    point.y >= node.y + pad &&
    point.y <= node.y + node.height - pad
  );
}

/**
 * @param {{x:number,y:number,width:number,height:number}} a
 * @param {{x:number,y:number,width:number,height:number}} b
 */
export function horizontalOverlap(a, b) {
  const left = Math.max(a.x, b.x);
  const right = Math.min(a.x + a.width, b.x + b.width);
  return Math.max(0, right - left);
}

/**
 * Vertically stacked organs share horizontal band (typical PBPK micro-stack).
 * @param {{x:number,y:number,width:number,height:number}} from
 * @param {{x:number,y:number,width:number,height:number}} to
 */
export function isVerticallyStacked(from, to) {
  const overlap = horizontalOverlap(from, to);
  const minW = Math.min(from.width, to.width);
  if (overlap < minW * 0.35) return false;

  const gap =
    to.y >= from.y + from.height
      ? to.y - (from.y + from.height)
      : from.y >= to.y + to.height
        ? from.y - (to.y + to.height)
        : -1;
  return gap >= -8;
}

/**
 * Portal gut above liver (first-pass), not side-by-side portal column.
 * @param {{x:number,y:number,width:number,height:number,role?:string}} from
 * @param {{x:number,y:number,width:number,height:number,role?:string}} to
 */
export function isPortalVertical(from, to) {
  if (from.role !== "portal_in" || to.role !== "liver") return false;
  const overlap = horizontalOverlap(from, to);
  return overlap >= Math.min(from.width, to.width) * 0.35 && to.y >= from.y + from.height - 12;
}

/**
 * @param {{x:number,y:number,width:number,height:number}} from
 * @param {{x:number,y:number,width:number,height:number}} to
 */
export function sharedCenterX(from, to) {
  const left = Math.max(from.x, to.x);
  const right = Math.min(from.x + from.width, to.x + to.width);
  return (left + right) / 2;
}

/**
 * @param {{x:number,y:number,width:number,height:number}} from
 * @param {{x:number,y:number,width:number,height:number}} to
 * @param {number} gutterPad
 * @param {number} laneOffset
 */
export function stackGutterX(from, to, gutterPad, laneOffset) {
  return Math.max(from.x + from.width, to.x + to.width) + gutterPad + laneOffset;
}

/**
 * @param {{x:number,y:number,width:number,height:number}} node
 */
export function centerY(node) {
  return node.cy ?? node.y + node.height / 2;
}

/**
 * @param {{x:number,y:number,width:number,height:number}} node
 * @param {number} y
 */
export function clampY(node, y) {
  return Math.max(node.y + FACE_PAD, Math.min(node.y + node.height - FACE_PAD, y));
}

/**
 * Top / bottom face anchors for vertical inter-organ links.
 *
 * `lateralOffset` shifts the attachment X inside the shared face overlap so
 * multiple parallel edges between the same pair (e.g. LiverIC ↔ LiverVC with
 * J7 and J8) get distinct vertical lanes instead of stacking on top of each
 * other. The offset is clamped to the shared-face overlap window so the
 * arrowhead never leaves the box face.
 *
 * @param {{x:number,y:number,width:number,height:number}} from
 * @param {{x:number,y:number,width:number,height:number}} to
 * @param {number} [lateralOffset]
 */
export function verticalFaceAnchors(from, to, lateralOffset = 0) {
  const cx = sharedCenterX(from, to);
  const leftOverlap = Math.max(from.x, to.x);
  const rightOverlap = Math.min(from.x + from.width, to.x + to.width);
  const halfWindow = Math.max(0, (rightOverlap - leftOverlap) / 2 - FACE_PAD);
  const clampedOffset =
    halfWindow <= 0
      ? 0
      : Math.max(-halfWindow, Math.min(halfWindow, lateralOffset));
  const shiftedX = cx + clampedOffset;
  const upward = centerY(to) < centerY(from);
  if (upward) {
    return {
      start: { x: shiftedX, y: from.y },
      end: { x: shiftedX, y: to.y + to.height },
      upward: true,
    };
  }
  return {
    start: { x: shiftedX, y: from.y + from.height },
    end: { x: shiftedX, y: to.y },
    upward: false,
  };
}
