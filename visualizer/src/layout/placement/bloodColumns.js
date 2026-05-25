import { nodeBox } from "../../config/layoutDefaults.js";
import { centerStackExtents } from "../geometry.js";
import { isBloodColumn } from "../../semantic/roles.js";

/**
 * Place venous/arterial/lymph track X positions.
 * @param {Array<object>} nodes
 * @param {object} cfg
 * @param {ReturnType<import('../tracks.js').computeLayoutTracks>} tracks
 */
export function placeBloodTrackPositions(nodes, cfg, tracks) {
  const venous = nodes.filter((n) => n.role === "venous");
  const arterial = nodes.filter((n) => n.role === "arterial");
  for (const n of venous) {
    n.x = tracks.venousX;
    n.width = cfg.bloodColumnWidth;
    n.track = "venous";
  }

  for (const n of arterial) {
    n.x = tracks.arterialX;
    n.width = cfg.bloodColumnWidth;
    n.track = "arterial";
  }

  if (tracks.lymphX != null) {
    for (const n of nodes.filter((node) => node.semanticType === "lymph")) {
      n.x = tracks.lymphX;
      n.width = cfg.bloodColumnWidth;
      n.track = "lymph";
    }
  }

}

/**
 * Stretch venous/arterial bars to span center organ stack height.
 * @param {Array<object>} nodes
 */
export function stretchBloodColumns(nodes) {
  const extents = centerStackExtents(nodes);
  if (!extents) return;

  for (const node of nodes) {
    if (isBloodColumn(node)) {
      node.y = extents.minY;
      node.height = extents.height;
    }
  }
}

/**
 * Place blood nodes on a track — single bar stretch or vertical stack.
 * @param {Array<object>} bloodNodes
 * @param {number} trackX
 * @param {{ minY: number, maxY: number, height: number } | null} extents
 * @param {object} cfg
 */
export function placeBloodTrackNodes(bloodNodes, trackX, extents, cfg) {
  if (!bloodNodes.length) return;

  if (bloodNodes.length === 1 && extents) {
    const [node] = bloodNodes;
    node.x = trackX;
    node.y = extents.minY;
    node.width = cfg.bloodColumnWidth;
    node.height = extents.height;
    return;
  }

  const stackStartY = extents ? extents.minY : cfg.margin + cfg.titleBand;
  const stepY = nodeBox.height + Math.max(8, Math.round(cfg.rowGap * 0.5));
  let y = stackStartY;

  for (const node of bloodNodes) {
    node.x = trackX;
    node.y = y;
    node.width = cfg.bloodColumnWidth;
    node.height = nodeBox.height;
    y += stepY;
  }
}

/**
 * Classic layout: set track X then stretch blood columns to center stack.
 * @param {Array<object>} nodes
 * @param {object} cfg
 * @param {ReturnType<import('../tracks.js').computeLayoutTracks>} tracks
 */
export function placeBloodColumns(nodes, cfg, tracks) {
  placeBloodTrackPositions(nodes, cfg, tracks);
  stretchBloodColumns(nodes);
}
