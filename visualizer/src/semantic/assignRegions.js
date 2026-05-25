import { REGION_TYPES } from "../layout/templates.js";
import { compareByCenterLayer } from "../layout/layers.js";
import { byStableLabel } from "../layout/geometry.js";
import {
  getRegionDescriptors,
  regionForOntologyClass,
  roleToRegion,
} from "../registry/pbpkgRegistry.js";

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

const PORTAL_BLOCK_KEY = "portal_block";
const ORGAN_STACK_KEY = "organ_stack";

/**
 * Initialise the region bag from the registry descriptors. Special handling
 * for `portal_block` (split into liver / portal) is preserved because the
 * downstream placement code expects those buckets.
 */
function emptyRegionBag() {
  const descriptors = getRegionDescriptors();
  if (!descriptors.length) {
    return seedFallbackRegions();
  }

  /** @type {Record<string, LayoutRegion>} */
  const out = {};
  for (const region of descriptors) {
    if (region.key === PORTAL_BLOCK_KEY) {
      out[region.key] = {
        id: region.key,
        type: region.type,
        liver: [],
        portal: [],
      };
    } else {
      out[region.key] = {
        id: region.key,
        type: region.type,
        nodes: [],
      };
    }
  }
  return out;
}

function seedFallbackRegions() {
  return {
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
}

/**
 * Assign canonical nodes to physiological regions for the chosen template.
 * @param {ReturnType<import('./normalizeGraph.js').normalizeToCanonicalGraph>} canonical
 * @param {string} template
 */
export function assignNodesToRegions(canonical, template) {
  const regions = emptyRegionBag();
  const assigned = new Set();

  for (const node of canonical.nodes) {
    if (assigned.has(node.id)) continue;
    const { regionId, source } = resolveRegion(node);
    node.regionSource = source;
    assignToRegion(regions, regionId, node);
    assigned.add(node.id);
  }

  sortRegionNodes(regions);
  return regions;
}

/**
 * Resolution order:
 *   1. PBPKO-class mapping (registry.pbpkoRegion[ontologyClass])
 *   2. Layout role default (registry.roleToRegion[role])
 *   3. Subcompartment / semanticType heuristics
 *   4. Final fallback: organ_stack
 *
 * @param {object} node
 * @returns {{ regionId: string, source: 'ontology'|'role'|'heuristic'|'fallback' }}
 */
function resolveRegion(node) {
  const known = new Set(Object.keys(emptyRegionBag()));

  if (node.subcompartmentType === "lumen" || node.subcompartmentType === "enterocyte") {
    if (node.role === "portal_in" || node.semanticType === "portal_organ") {
      return { regionId: "gi_strip", source: "heuristic" };
    }
    return { regionId: "gi_strip", source: "heuristic" };
  }

  const fromOntology = regionForOntologyClass(node.ontologyClass);
  if (fromOntology && known.has(fromOntology)) {
    return { regionId: fromOntology, source: "ontology" };
  }

  const fromRole = roleToRegion(node.role);
  if (fromRole && known.has(fromRole)) {
    return { regionId: fromRole, source: "role" };
  }

  if (node.semanticType === "venous_blood") return { regionId: "venous_column", source: "heuristic" };
  if (node.semanticType === "arterial_blood") return { regionId: "arterial_column", source: "heuristic" };
  if (node.semanticType === "lung") return { regionId: "lung_region", source: "heuristic" };
  if (node.semanticType === "elimination") return { regionId: "excretion_region", source: "heuristic" };
  if (node.semanticType === "lymph") return { regionId: "lymph_loop", source: "heuristic" };
  if (node.semanticType === "bile") return { regionId: "bile_loop", source: "heuristic" };

  if (node.semanticType === "liver" || (node.parentOrgan === "liver" && node.role === "liver")) {
    return { regionId: "portal_block", source: "heuristic" };
  }

  return { regionId: ORGAN_STACK_KEY, source: "fallback" };
}

/**
 * @param {Record<string, LayoutRegion>} regions
 * @param {string} regionId
 * @param {object} node
 */
function assignToRegion(regions, regionId, node) {
  let region = regions[regionId];
  if (!region) {
    region = regions[ORGAN_STACK_KEY];
    if (!region) return;
    region.nodes = region.nodes || [];
    region.nodes.push(node);
    return;
  }

  if (regionId === PORTAL_BLOCK_KEY) {
    const isLiverNode =
      node.role === "liver" || node.semanticType === "liver" || node.parentOrgan === "liver";
    if (isLiverNode) {
      region.liver = region.liver || [];
      region.liver.push(node);
    } else {
      region.portal = region.portal || [];
      region.portal.push(node);
    }
    return;
  }

  region.nodes = region.nodes || [];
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

  if (regions[ORGAN_STACK_KEY]?.nodes) {
    regions[ORGAN_STACK_KEY].nodes.sort(compareByCenterLayer);
  }
}
