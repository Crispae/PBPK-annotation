import { REGION_TYPES } from "../layout/templates.js";
import { compareByCenterLayer } from "../layout/layers.js";
import { byStableLabel } from "../layout/geometry.js";

/**
 * @typedef {object} LayoutRegion
 * @property {string} id
 * @property {string} type
 * @property {Array<object>} [nodes]
 * @property {Array<object>} [liver]
 * @property {Array<object>} [portal]
 * @property {Array<object>} [gi]
 * @property {Array<object>} [lymph]
 * @property {Array<object>} [bile]
 */

/**
 * Assign canonical nodes to physiological regions for the chosen template.
 * @param {ReturnType<import('./normalizeGraph.js').normalizeToCanonicalGraph>} canonical
 * @param {string} template
 */
export function assignNodesToRegions(canonical, template) {
  const nodes = canonical.nodes;
  /** @type {Record<string, LayoutRegion>} */
  const regions = {
    venous_column: { id: "venous_column", type: REGION_TYPES.venous_column, nodes: [] },
    arterial_column: { id: "arterial_column", type: REGION_TYPES.arterial_column, nodes: [] },
    lung_region: { id: "lung_region", type: REGION_TYPES.lung_region, nodes: [] },
    organ_stack: { id: "organ_stack", type: REGION_TYPES.organ_stack, nodes: [] },
    excretion_region: { id: "excretion_region", type: REGION_TYPES.excretion_region, nodes: [] },
    portal_block: { id: "portal_block", type: REGION_TYPES.portal_block, liver: [], portal: [] },
    gi_strip: { id: "gi_strip", type: REGION_TYPES.gi_strip, nodes: [] },
    lymph_loop: { id: "lymph_loop", type: REGION_TYPES.lymph_loop, nodes: [] },
    bile_loop: { id: "bile_loop", type: REGION_TYPES.bile_loop, nodes: [] },
  };

  const assigned = new Set();

  for (const node of nodes) {
    if (assigned.has(node.id)) continue;
    const regionId = pickRegion(node, template);
    assignToRegion(regions, regionId, node);
    assigned.add(node.id);
  }

  sortRegionNodes(regions);
  return regions;
}

/**
 * @param {object} node
 * @param {string} template
 */
function pickRegion(node, template) {
  if (node.semanticType === "venous_blood") return "venous_column";
  if (node.semanticType === "arterial_blood") return "arterial_column";
  if (node.semanticType === "lung") return "lung_region";
  if (node.semanticType === "elimination") return "excretion_region";
  if (node.semanticType === "lymph") return "lymph_loop";
  if (node.semanticType === "bile") return "bile_loop";

  if (node.semanticType === "liver" || (node.parentOrgan === "liver" && node.role === "liver")) {
    return "portal_block";
  }
  if (node.role === "portal_in" || node.semanticType === "portal_organ") {
    if (node.subcompartmentType === "lumen" || node.subcompartmentType === "enterocyte") {
      return "gi_strip";
    }
    return "portal_block";
  }
  if (node.subcompartmentType === "lumen" || node.subcompartmentType === "enterocyte") {
    return "gi_strip";
  }
  if (node.role === "liver") return "portal_block";
  return "organ_stack";
}

/**
 * @param {Record<string, LayoutRegion>} regions
 * @param {string} regionId
 * @param {object} node
 */
function assignToRegion(regions, regionId, node) {
  const region = regions[regionId];
  if (!region) {
    regions.organ_stack.nodes.push(node);
    return;
  }

  if (regionId === "portal_block") {
    if (node.role === "liver" || node.semanticType === "liver" || node.parentOrgan === "liver") {
      region.liver.push(node);
    } else {
      region.portal.push(node);
    }
    return;
  }

  region.nodes.push(node);
}

/**
 * @param {Record<string, LayoutRegion>} regions
 */
function sortRegionNodes(regions) {
  for (const region of Object.values(regions)) {
    if (region.nodes) region.nodes.sort(byStableLabel);
    if (region.liver) region.liver.sort(byStableLabel);
    if (region.portal) region.portal.sort(byStableLabel);
  }

  regions.organ_stack.nodes.sort(compareByCenterLayer);
}
