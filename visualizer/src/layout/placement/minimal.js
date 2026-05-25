import { buildCenterRows, layoutCenterRow } from "./centerRows.js";
import { centerStackExtents } from "../geometry.js";
import { computeLayoutTracks } from "../tracks.js";
import { isBloodColumn } from "../../semantic/roles.js";
import { placeBloodTrackNodes } from "./bloodColumns.js";

/**
 * All non-blood compartments for minimal/oral scaffolds (organ stack + GI + portal/liver).
 * @param {Record<string, import('../../semantic/assignRegions.js').LayoutRegion>} regions
 */
export function collectMinimalCenterNodes(regions) {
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
 * Minimal/oral PBPK scaffold: vertical center stack with optional blood tracks.
 * @param {Record<string, import('../../semantic/assignRegions.js').LayoutRegion>} regions
 * @param {Array<object>} allNodes
 * @param {object} cfg
 */
export function placeMinimalLayout(regions, allNodes, cfg) {
  const centerNodes = allNodes.filter((n) => !isBloodColumn(n));
  const hasVenous = allNodes.some((n) => n.role === "venous");
  const hasArterial = allNodes.some((n) => n.role === "arterial");
  const tracks = computeLayoutTracks(cfg, { hasVenous, hasArterial, hasLymph: false });
  const startX = tracks.centerLeft;
  const rowCfg = { ...cfg, compact: cfg.compact ?? false };
  let y = cfg.margin + cfg.titleBand;

  const lungNodes = regions.lung_region?.nodes || [];
  if (lungNodes.length) {
    const row = {
      type: lungNodes.length > 1 ? "horizontal" : "single",
      nodes: lungNodes,
      layer: "upper",
    };
    const h = layoutCenterRow(row, startX, y, rowCfg);
    y += h + cfg.rowGap;
  }

  const centerCompartments = collectMinimalCenterNodes(regions);
  const organRows = buildCenterRows(centerCompartments, { compact: rowCfg.compact });
  for (const row of organRows) {
    const h = layoutCenterRow(row, startX, y, rowCfg);
    y += h + cfg.rowGap;
  }

  const excretionNodes = regions.excretion_region?.nodes || [];
  if (excretionNodes.length) {
    const row = {
      type: excretionNodes.length > 1 ? "horizontal" : "single",
      nodes: excretionNodes,
      layer: "excretion",
    };
    const h = layoutCenterRow(row, startX, y, rowCfg);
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
