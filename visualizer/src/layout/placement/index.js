import { regionOrderForTemplate, BODY_TEMPLATES } from "../templates.js";
import { centerStackExtents } from "../geometry.js";
import { computeLayoutTracks } from "../tracks.js";
import { hasBloodPools } from "../../semantic/roles.js";
import { layoutCenterRow } from "./centerRows.js";
import { placeClassicPBPKLayout, placeFallbackLayout } from "./classic.js";
import { placeMinimalLayout } from "./minimal.js";
import { getPeripheralRegions, getRegionByKey } from "../../registry/pbpkgRegistry.js";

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
 * Walk every region flagged `peripheral === true` in the registry and lay it
 * out below the center stack.  The set of strips is no longer hardcoded.
 * @param {Record<string, import('../../semantic/assignRegions.js').LayoutRegion>} regions
 * @param {string} template
 * @param {Array<object>} nodes
 * @param {object} cfg
 * @param {ReturnType<typeof computeLayoutTracks> | null} tracks
 */
function placePeripheralRegions(regions, template, nodes, cfg, tracks) {
  const order = regionOrderForTemplate(template);
  const peripheralKeys = new Set(getPeripheralRegions().map((r) => r.key));

  const peripheralInOrder = order.filter((key) => peripheralKeys.has(key));
  if (!peripheralInOrder.length) return;

  const centerX = tracks?.centerLeft ?? cfg.margin + cfg.bloodColumnWidth + cfg.columnGap;
  const extents = centerStackExtents(nodes);
  if (!extents) return;

  let offsetY = extents.maxY + cfg.rowGap;

  for (const regionKey of peripheralInOrder) {
    const region = regions[regionKey];
    if (!region?.nodes?.length) continue;
    layoutPeripheralStrip(region.nodes, centerX, offsetY, cfg, regionKey);
    offsetY += cfg.rowGap + (cfg.compact ? 54 : 64);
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
  const descriptor = getRegionByKey(regionId);
  const layer = pickPeripheralLayer(descriptor, regionId);
  const row = {
    type: stripNodes.length > 1 ? "horizontal" : "single",
    nodes: stripNodes,
    layer,
  };
  layoutCenterRow(row, startX, y, cfg);
  for (const node of stripNodes) {
    node.regionId = regionId;
  }
}

function pickPeripheralLayer(descriptor, regionId) {
  const type = descriptor?.type || "";
  if (type === "lymph_region" || regionId === "lymph_loop") return "lymph";
  if (type === "bile_region" || regionId === "bile_loop") return "bile";
  if (type === "gi_region" || regionId === "gi_strip") return "portal_group";
  return regionId;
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
