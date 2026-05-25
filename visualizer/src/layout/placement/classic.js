import { getLayoutMetrics, nodeBox } from "../../config/layoutDefaults.js";
import { buildCenterRows, layoutCenterRow } from "./centerRows.js";
import { computeLayoutTracks } from "../tracks.js";
import { isBloodColumn, ROLE_SORT_ORDER } from "../../semantic/roles.js";
import { placeBloodColumns } from "./bloodColumns.js";

/**
 * Grid-based PBPK scaffold: venous (left) | center organs | arterial (right).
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

  placeBloodColumns(nodes, cfg, tracks);
  return tracks;
}

/**
 * @param {Array<object>} nodes
 * @param {object} cfg
 */
export function placeFallbackLayout(nodes, cfg) {
  const metrics = getLayoutMetrics(cfg);
  const tracks = computeLayoutTracks(cfg, { hasVenous: false, hasArterial: false });
  const sorted = [...nodes].sort(
    (a, b) => ROLE_SORT_ORDER.indexOf(a.role) - ROLE_SORT_ORDER.indexOf(b.role)
  );
  const startX = tracks.centerLeft;
  let y = cfg.margin;

  for (const node of sorted) {
    const w = isBloodColumn(node) ? cfg.bloodColumnWidth : (node.width ?? metrics.organW);
    const h = isBloodColumn(node) ? nodeBox.minHeight : (node.height ?? metrics.organH);
    node.x = isBloodColumn(node) ? cfg.margin : startX;
    node.y = y;
    if (isBloodColumn(node)) {
      node.width = w;
      node.height = h;
    }
    y += h + cfg.rowGap;
  }
}

export { stretchBloodColumns } from "./bloodColumns.js";
