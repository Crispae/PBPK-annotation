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

  const layoutCfg = collapseGeometryForBloodPools(cfg, {
    hasVenous,
    hasArterial,
    hasLymph,
  });

  const tracks = computeLayoutTracks(layoutCfg, { hasVenous, hasArterial, hasLymph });
  const centerX = tracks.centerLeft;
  const rows = buildCenterRows(centerNodes, { compact: layoutCfg.compact });

  let y = layoutCfg.margin + layoutCfg.titleBand;
  let previousLayer = null;
  for (const row of rows) {
    const rowHeight = layoutCenterRow(row, centerX, y, layoutCfg);
    const nextLayer = row.layer ?? null;
    const isSameBand = previousLayer != null && nextLayer === previousLayer;
    const gap = isSameBand
      ? (layoutCfg.intraGap ?? Math.round(layoutCfg.rowGap * 0.45))
      : layoutCfg.rowGap;
    y += rowHeight + gap;
    previousLayer = nextLayer;
  }

  placeBloodColumns(nodes, layoutCfg, tracks);
  return tracks;
}

/**
 * Collapse the horizontal scaffold geometry when the model only has one blood
 * pool side (or none).  A canvas designed for venous | center | arterial wastes
 * a lot of room when only an arterial column exists – the center stack ends up
 * floating ~250 px right of the remaining blood pool.
 *
 * We shrink `totalWidth` to fit only the columns we will actually draw, and
 * reduce `centerColumnWidth` proportionally so the surviving column hugs the
 * organ stack.
 *
 * @param {object} cfg
 * @param {{ hasVenous:boolean, hasArterial:boolean, hasLymph:boolean }} flags
 */
function collapseGeometryForBloodPools(cfg, { hasVenous, hasArterial, hasLymph }) {
  const bloodCount = (hasVenous ? 1 : 0) + (hasArterial ? 1 : 0);
  if (bloodCount >= 2) return cfg;

  const bw = cfg.bloodColumnWidth;
  const gap = cfg.columnGap;
  const margin = cfg.margin;
  const minCenter = Math.max(220, Math.round(cfg.centerColumnWidth * 0.5));
  const requestedCenter = Math.min(cfg.centerColumnWidth, Math.round(cfg.centerColumnWidth * 0.65));
  const centerColumnWidth = Math.max(minCenter, requestedCenter);

  const sideColumns = bloodCount * (bw + gap);
  const totalWidth = margin * 2 + sideColumns + centerColumnWidth;

  const centerFraction =
    bloodCount === 0
      ? 0.5
      : hasVenous
        ? (margin + bw + gap + centerColumnWidth / 2) / totalWidth
        : (totalWidth - margin - centerColumnWidth / 2) / totalWidth;
  const venousFraction =
    bloodCount === 0 || !hasVenous ? 0.05 : (margin + bw / 2) / totalWidth;
  const arterialFraction =
    bloodCount === 0 || !hasArterial ? 0.95 : (totalWidth - margin - bw / 2) / totalWidth;

  return {
    ...cfg,
    totalWidth,
    centerColumnWidth,
    trackFractions: {
      ...(cfg.trackFractions || {}),
      venous: venousFraction,
      center: centerFraction,
      arterial: arterialFraction,
      lymph: hasLymph ? (cfg.trackFractions?.lymph ?? 0.28) : null,
    },
  };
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
