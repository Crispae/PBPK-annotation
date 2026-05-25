import { getLayoutMetrics, nodeBox } from "../../config/layoutDefaults.js";
import { partitionByCenterLayer } from "../layers.js";

/**
 * @typedef {{ type: 'single', nodes: object[] } | { type: 'horizontal', nodes: object[], layer?: string } | { type: 'hepatic', nodes: object[] }} CenterRow
 */

/**
 * Build center-column rows in medical-illustration layer order (Y-axis).
 * @param {Array<object>} centerNodes
 * @param {{ compact?: boolean }} options
 * @returns {CenterRow[]}
 */
export function buildCenterRows(centerNodes, options = {}) {
  const buckets = partitionByCenterLayer(centerNodes);
  const rows = [];

  for (const layer of ["upper", "cardio"]) {
    for (const n of buckets[layer]) {
      rows.push({ type: "single", nodes: [n], layer });
    }
  }

  if (buckets.portal_group.length) {
    rows.push({ type: "horizontal", nodes: buckets.portal_group, layer: "portal_group" });
  }

  for (const n of buckets.hepatic) {
    rows.push({ type: "hepatic", nodes: [n], layer: "hepatic" });
  }

  appendSystemicRows(rows, buckets.systemic, options);

  for (const n of buckets.excretion) {
    rows.push({ type: "single", nodes: [n], layer: "excretion" });
  }

  for (const n of buckets.other) {
    rows.push({ type: "single", nodes: [n], layer: "other" });
  }

  return rows;
}

/**
 * @param {CenterRow[]} rows
 * @param {object[]} systemic
 * @param {{ compact?: boolean }} options
 */
function appendSystemicRows(rows, systemic, options) {
  if (!systemic.length) return;

  if (options.compact && systemic.length > 2) {
    for (let i = 0; i < systemic.length; i += 2) {
      rows.push({
        type: "horizontal",
        nodes: systemic.slice(i, i + 2),
        layer: "systemic",
      });
    }
    return;
  }

  for (const n of systemic) {
    rows.push({ type: "single", nodes: [n], layer: "systemic" });
  }
}

/**
 * @param {object} node
 * @param {number} x
 * @param {number} y
 * @param {number} [w]
 * @param {number} [h]
 */
export function placeNode(node, x, y, w, h) {
  node.x = x;
  node.y = y;
  if (w != null) node.width = w;
  if (h != null) node.height = h;
}

/** @param {Array<object>} nodes */
function rowDimensions(nodes, organW, organH, innerGap) {
  const totalW =
    nodes.reduce((sum, node) => sum + (node.width ?? organW), 0) +
    Math.max(0, nodes.length - 1) * innerGap;
  const maxH = Math.max(...nodes.map((node) => node.height ?? organH));
  return { totalW, maxH };
}

/**
 * @param {CenterRow} row
 * @param {number} startX
 * @param {number} y
 * @param {object} cfg
 * @returns {number} row height
 */
export function layoutCenterRow(row, startX, y, cfg) {
  const metrics = getLayoutMetrics(cfg);
  const { organW, organH, centerW, innerGap } = metrics;

  if (row.type === "hepatic") {
    const node = row.nodes[0];
    if (node) {
      const w = node.width ?? organW;
      const h = node.height ?? organH;
      placeNode(node, startX + (centerW - w) / 2, y, w, h);
      return h;
    }
    return organH;
  }

  if (row.type === "horizontal") {
    return layoutHorizontalRow(row.nodes, startX, y, cfg, metrics, row.layer === "portal_group");
  }

  const nodes = row.nodes;
  if (nodes.length === 1) {
    const node = nodes[0];
    const w = node.width ?? organW;
    const h = node.height ?? organH;
    placeNode(node, startX + (centerW - w) / 2, y, w, h);
    return h;
  }

  return layoutHorizontalRow(nodes, startX, y, cfg, metrics, false);
}

/**
 * Portal band: Spleen | Gut | Pancreas spread evenly across center track.
 * @param {Array<object>} nodes
 * @param {number} startX
 * @param {number} y
 * @param {object} cfg
 * @param {object} metrics
 * @param {boolean} isPortalBand
 */
function layoutHorizontalRow(nodes, startX, y, cfg, metrics, isPortalBand) {
  const { organW, organH, centerW, innerGap } = metrics;
  const n = nodes.length;
  if (n === 0) return 0;

  const { totalW, maxH } = rowDimensions(nodes, organW, organH, innerGap);
  const spread = isPortalBand ? (cfg.portalSpread ?? 0.2) * centerW : 0;
  const bandW = isPortalBand && n > 1 ? Math.max(totalW, spread * (n - 1) + (nodes[0].width ?? organW)) : totalW;

  if (isPortalBand && n > 1) {
    const firstW = nodes[0].width ?? organW;
    const lastW = nodes[n - 1].width ?? organW;
    const firstCenter = startX + (centerW - bandW) / 2 + firstW / 2;
    const lastCenter = startX + (centerW + bandW) / 2 - lastW / 2;
    for (let i = 0; i < n; i += 1) {
      const centerX =
        n === 1 ? startX + centerW / 2 : firstCenter + (i * (lastCenter - firstCenter)) / (n - 1);
      placeNode(nodes[i], Math.round(centerX - nodes[i].width / 2), y);
      nodes[i].layoutLayer = "portal_group";
    }
    return maxH;
  }

  let x = startX + (centerW - totalW) / 2;
  for (const node of nodes) {
    placeNode(node, x, y);
    x += (node.width ?? organW) + innerGap;
  }
  return maxH;
}
