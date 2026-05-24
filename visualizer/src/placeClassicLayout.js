import { getLayoutMetrics, nodeBox } from "./config.js";
import { buildCenterRows, layoutCenterRow } from "./centerRows.js";
import { centerStackExtents } from "./geometry.js";
import { computeLayoutTracks } from "./layoutTracks.js";
import { isBloodColumn } from "./semanticRole.js";

/**
 * Grid-based PBPK scaffold: venous (left) | center organs | arterial (right).
 * Y-order follows functional layers; portal organs are horizontal above liver.
 * @param {Array<object>} nodes
 * @param {object} cfg
 */
export function placeClassicPBPKLayout(nodes, cfg) {
  const hasVenous = nodes.some((n) => n.role === "venous");
  const hasArterial = nodes.some((n) => n.role === "arterial");
  const hasLymph = nodes.some((n) => n.semanticType === "lymph");
  const centerNodes = nodes.filter((n) => !isBloodColumn(n));

  const tracks = computeLayoutTracks(cfg, { hasVenous, hasArterial, hasLymph });
  const centerX = tracks.centerLeft;
  const rows = buildCenterRows(centerNodes, { compact: cfg.compact });

  let y = cfg.margin + cfg.titleBand;
  for (const row of rows) {
    const rowHeight = layoutCenterRow(row, centerX, y, cfg);
    y += rowHeight + cfg.rowGap;
  }

  placeBloodColumnPositions(nodes, cfg, tracks);
  stretchBloodColumns(nodes);

  return tracks;
}

/**
 * @param {Array<object>} nodes
 * @param {object} cfg
 * @param {ReturnType<typeof computeLayoutTracks>} tracks
 */
function placeBloodColumnPositions(nodes, cfg, tracks) {
  const venous = nodes.filter((n) => n.role === "venous");
  const arterial = nodes.filter((n) => n.role === "arterial");
  const lymph = nodes.filter((n) => n.semanticType === "lymph");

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
    for (const n of lymph) {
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
 * @param {Array<object>} nodes
 * @param {object} cfg
 */
export function placeFallbackLayout(nodes, cfg) {
  const metrics = getLayoutMetrics(cfg);
  const tracks = computeLayoutTracks(cfg, { hasVenous: false, hasArterial: false });
  const order = ["lung", "venous", "arterial", "liver", "portal_in", "excretion", "tissue", "other"];
  const sorted = [...nodes].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  const startX = tracks.centerLeft;
  let y = cfg.margin;

  for (const node of sorted) {
    const w = isBloodColumn(node) ? cfg.bloodColumnWidth : metrics.organW;
    const h = isBloodColumn(node) ? nodeBox.height : metrics.organH;
    node.x = isBloodColumn(node) ? cfg.margin : startX;
    node.y = y;
    node.width = w;
    node.height = h;
    y += h + cfg.rowGap;
  }
}
