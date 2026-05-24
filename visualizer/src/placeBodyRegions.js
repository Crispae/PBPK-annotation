import { getLayoutMetrics, nodeBox } from "./config.js";
import { buildCenterRows, layoutCenterRow } from "./centerRows.js";
import { centerStackExtents } from "./geometry.js";
import { regionOrderForTemplate } from "./bodyTemplates.js";
import { isBloodColumn } from "./semanticRole.js";
import { placeClassicPBPKLayout, placeFallbackLayout, stretchBloodColumns } from "./placeClassicLayout.js";

/**
 * Place nodes according to region assignments and body template.
 * Reuses the classic three-column scaffold for whole-body templates.
 * @param {Record<string, import('./assignRegions.js').LayoutRegion>} regions
 * @param {string} template
 * @param {Array<object>} allNodes
 * @param {object} cfg
 * @param {{ compact?: boolean }} policy
 */
export function placeBodyRegions(regions, template, allNodes, cfg, policy = {}) {
  const layoutCfg = { ...cfg, compact: policy.compact ?? cfg.compact };

  if (template === "minimal_pbpk") {
    placeMinimalLayout(regions, allNodes, layoutCfg);
    tagRegions(regions, allNodes);
    return { nodes: allNodes, tracks: null };
  }

  const visible = allNodes.filter((n) => !n.layoutHidden);
  const hasBlood = visible.some((n) => n.role === "venous" || n.role === "arterial");

  let tracks = null;
  if (hasBlood) {
    tracks = placeClassicPBPKLayout(visible, layoutCfg);
    placePeripheralRegions(regions, template, visible, layoutCfg, tracks);
  } else {
    placeFallbackLayout(visible, layoutCfg);
  }

  tagRegions(regions, allNodes);
  return { nodes: allNodes, tracks };
}

/**
 * @param {Record<string, import('./assignRegions.js').LayoutRegion>} regions
 * @param {string} template
 * @param {Array<object>} nodes
 * @param {object} cfg
 */
function placePeripheralRegions(regions, template, nodes, cfg, tracks) {
  const order = regionOrderForTemplate(template);
  if (!order.includes("gi_strip") && !order.includes("lymph_loop")) return;

  const metrics = getLayoutMetrics(cfg);
  const centerX = tracks?.centerLeft ?? cfg.margin + cfg.bloodColumnWidth + cfg.columnGap;
  const extents = centerStackExtents(nodes);
  if (!extents) return;

  let offsetY = extents.maxY + cfg.rowGap;

  if (regions.gi_strip?.nodes?.length) {
    layoutHorizontalStrip(regions.gi_strip.nodes, centerX, offsetY, cfg, metrics);
    offsetY += metrics.organH + cfg.rowGap;
  }

  if (regions.lymph_loop?.nodes?.length) {
    layoutHorizontalStrip(regions.lymph_loop.nodes, centerX, offsetY, cfg, metrics);
  }
}

/**
 * @param {Array<object>} stripNodes
 * @param {number} startX
 * @param {number} y
 * @param {object} cfg
 * @param {object} metrics
 */
function layoutHorizontalStrip(stripNodes, startX, y, cfg, metrics) {
  const { organW, organH, centerW, innerGap } = metrics;
  const totalW = stripNodes.length * organW + (stripNodes.length - 1) * innerGap;
  let x = startX + Math.max(0, (centerW - totalW) / 2);
  for (const node of stripNodes) {
    node.x = x;
    node.y = y;
    node.width = organW;
    node.height = organH;
    node.regionId = "gi_strip";
    x += organW + innerGap;
  }
}

/**
 * @param {Record<string, import('./assignRegions.js').LayoutRegion>} regions
 * @param {Array<object>} allNodes
 * @param {object} cfg
 */
function placeMinimalLayout(regions, allNodes, cfg) {
  const metrics = getLayoutMetrics(cfg);
  const order = ["lung_region", "organ_stack", "excretion_region"];
  const startX = cfg.margin + cfg.bloodColumnWidth + cfg.columnGap;
  let y = cfg.margin + cfg.titleBand;

  for (const regionId of order) {
    const region = regions[regionId];
    const nodes = region?.nodes || [];
    if (!nodes.length) continue;

    if (regionId === "organ_stack" && nodes.length > 3) {
      for (const row of buildCenterRows(nodes, { compact: true })) {
        const h = layoutCenterRow(row, startX, y, { ...cfg, compact: true, centerColumnWidth: cfg.centerColumnWidth });
        y += h + cfg.rowGap;
      }
      continue;
    }

    let x = startX;
    for (const node of nodes) {
      node.x = x;
      node.y = y;
      node.width = metrics.organW;
      node.height = metrics.organH;
      node.regionId = regionId;
      x += metrics.organW + cfg.intraGap;
    }
    y += metrics.organH + cfg.rowGap;
  }

  const blood = allNodes.filter((n) => isBloodColumn(n));
  for (const node of blood) {
    node.x = cfg.margin;
    node.width = cfg.bloodColumnWidth;
    node.height = nodeBox.height;
    node.y = cfg.margin;
  }
  stretchBloodColumns(allNodes.filter((n) => !n.layoutHidden));
}

/**
 * @param {Record<string, import('./assignRegions.js').LayoutRegion>} regions
 * @param {Array<object>} allNodes
 */
function tagRegions(regions, allNodes) {
  for (const [id, region] of Object.entries(regions)) {
    for (const node of region.nodes || []) {
      const n = allNodes.find((x) => x.id === node.id);
      if (n) n.regionId = id;
    }
    for (const node of region.liver || []) {
      const n = allNodes.find((x) => x.id === node.id);
      if (n) n.regionId = "portal_block";
    }
    for (const node of region.portal || []) {
      const n = allNodes.find((x) => x.id === node.id);
      if (n) n.regionId = "portal_block";
    }
  }
}
