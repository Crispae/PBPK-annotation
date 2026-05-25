import { getLayoutMetrics, nodeBox } from "./config.js";
import { buildCenterRows, layoutCenterRow } from "./centerRows.js";
import { centerStackExtents } from "./geometry.js";
import { regionOrderForTemplate } from "./bodyTemplates.js";
import { computeLayoutTracks } from "./layoutTracks.js";
import { isBloodColumn } from "./semanticRole.js";
import { placeClassicPBPKLayout, placeFallbackLayout } from "./placeClassicLayout.js";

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
    const tracks = placeMinimalLayout(regions, allNodes, layoutCfg);
    tagRegions(regions, allNodes);
    return { nodes: allNodes, tracks };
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
  const centerNodes = allNodes.filter((n) => !isBloodColumn(n));
  const hasVenous = allNodes.some((n) => n.role === "venous");
  const hasArterial = allNodes.some((n) => n.role === "arterial");
  const tracks = computeLayoutTracks(cfg, { hasVenous, hasArterial, hasLymph: false });
  const startX = tracks.centerLeft;
  let y = cfg.margin + cfg.titleBand;

  const lungNodes = regions.lung_region?.nodes || [];
  if (lungNodes.length) {
    const row = {
      type: lungNodes.length > 1 ? "horizontal" : "single",
      nodes: lungNodes,
      layer: "upper",
    };
    const h = layoutCenterRow(row, startX, y, { ...cfg, compact: false });
    y += h + cfg.rowGap;
  }

  const centerCompartments = collectMinimalCenterNodes(regions);
  const organRows = buildCenterRows(centerCompartments, { compact: false });
  for (const row of organRows) {
    const h = layoutCenterRow(row, startX, y, { ...cfg, compact: false });
    y += h + cfg.rowGap;
  }

  const excretionNodes = regions.excretion_region?.nodes || [];
  if (excretionNodes.length) {
    const row = {
      type: excretionNodes.length > 1 ? "horizontal" : "single",
      nodes: excretionNodes,
      layer: "excretion",
    };
    const h = layoutCenterRow(row, startX, y, { ...cfg, compact: false });
    y += h + cfg.rowGap;
  }

  const extents = centerStackExtents(centerNodes);
  placeBloodTrackNodes(
    allNodes.filter((n) => n.role === "venous"),
    tracks.venousX,
    extents,
    cfg
  );
  placeBloodTrackNodes(
    allNodes.filter((n) => n.role === "arterial"),
    tracks.arterialX,
    extents,
    cfg
  );

  return tracks;
}

/**
 * All non-blood compartments for minimal/oral scaffolds (organ stack + GI + portal/liver).
 * @param {Record<string, import('./assignRegions.js').LayoutRegion>} regions
 */
function collectMinimalCenterNodes(regions) {
  const seen = new Set();
  /** @type {Array<object>} */
  const nodes = [];

  const add = (list) => {
    for (const node of list || []) {
      if (!node?.id || seen.has(node.id)) continue;
      seen.add(node.id);
      nodes.push(node);
    }
  };

  add(regions.organ_stack?.nodes);
  add(regions.gi_strip?.nodes);
  add(regions.portal_block?.portal);
  add(regions.portal_block?.liver);
  return nodes;
}

/**
 * @param {Array<object>} bloodNodes
 * @param {number} trackX
 * @param {{ minY: number, maxY: number, height: number } | null} extents
 * @param {object} cfg
 */
function placeBloodTrackNodes(bloodNodes, trackX, extents, cfg) {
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
