import { regionOrderForTemplate, BODY_TEMPLATES } from "../templates.js";
import { centerStackExtents } from "../geometry.js";
import { computeLayoutTracks } from "../tracks.js";
import { hasBloodPools } from "../../semantic/roles.js";
import { layoutCenterRow } from "./centerRows.js";
import { placeClassicPBPKLayout, placeFallbackLayout } from "./classic.js";
import { placeMinimalLayout } from "./minimal.js";

/**
 * Place nodes according to region assignments and body template.
 * @param {Record<string, import('../../semantic/assignRegions.js').LayoutRegion>} regions
 * @param {string} template
 * @param {Array<object>} allNodes
 * @param {object} cfg
 * @param {{ compact?: boolean }} policy
 */
export function placeBodyRegions(regions, template, allNodes, cfg, policy = {}) {
  const layoutCfg = { ...cfg, compact: policy.compact ?? cfg.compact };

  if (template === BODY_TEMPLATES.minimal_pbpk) {
    const tracks = placeMinimalLayout(regions, allNodes, layoutCfg);
    tagRegions(regions, allNodes);
    return { nodes: allNodes, tracks };
  }

  const visible = allNodes.filter((n) => !n.layoutHidden);

  let tracks = null;
  if (hasBloodPools(visible)) {
    tracks = placeClassicPBPKLayout(visible, layoutCfg);
    placePeripheralRegions(regions, template, visible, layoutCfg, tracks);
  } else {
    placeFallbackLayout(visible, layoutCfg);
  }

  tagRegions(regions, allNodes);
  return { nodes: allNodes, tracks };
}

/**
 * @param {Record<string, import('../../semantic/assignRegions.js').LayoutRegion>} regions
 * @param {string} template
 * @param {Array<object>} nodes
 * @param {object} cfg
 * @param {ReturnType<typeof computeLayoutTracks> | null} tracks
 */
function placePeripheralRegions(regions, template, nodes, cfg, tracks) {
  const order = regionOrderForTemplate(template);
  if (!order.includes("gi_strip") && !order.includes("lymph_loop")) return;

  const centerX = tracks?.centerLeft ?? cfg.margin + cfg.bloodColumnWidth + cfg.columnGap;
  const extents = centerStackExtents(nodes);
  if (!extents) return;

  let offsetY = extents.maxY + cfg.rowGap;

  if (regions.gi_strip?.nodes?.length) {
    layoutPeripheralStrip(regions.gi_strip.nodes, centerX, offsetY, cfg, "gi_strip");
    offsetY += cfg.rowGap + (cfg.compact ? 54 : 64);
  }

  if (regions.lymph_loop?.nodes?.length) {
    layoutPeripheralStrip(regions.lymph_loop.nodes, centerX, offsetY, cfg, "lymph_loop");
  }
}

/**
 * @param {Array<object>} stripNodes
 * @param {number} startX
 * @param {number} y
 * @param {object} cfg
 * @param {string} regionId
 */
function layoutPeripheralStrip(stripNodes, startX, y, cfg, regionId) {
  const row = {
    type: stripNodes.length > 1 ? "horizontal" : "single",
    nodes: stripNodes,
    layer: regionId === "lymph_loop" ? "lymph" : "portal_group",
  };
  layoutCenterRow(row, startX, y, cfg);
  for (const node of stripNodes) {
    node.regionId = regionId;
  }
}

/**
 * @param {Record<string, import('../../semantic/assignRegions.js').LayoutRegion>} regions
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
