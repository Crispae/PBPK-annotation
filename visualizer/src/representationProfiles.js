import { getRepresentationProfiles } from "./pbpkgRegistry.js";
import { chooseScaffold } from "./chooseScaffold.js";

/** @typedef {{ id: string, priority?: number, description?: string, when?: Record<string, unknown>, scaffold?: string, layout?: Record<string, unknown>, routing?: Record<string, unknown> }} RepresentationProfileRule */

/** @type {RepresentationProfileRule[]} */
const DEFAULT_PROFILE_RULES = [
  {
    id: "whole_body_standard",
    priority: 10,
    description: "Whole-body PBPK with blood pools and ontology-supported mapping.",
    when: { hasBloodPools: true, isWholeBody: true, unmappedRoleRatio_lte: 0.2 },
    scaffold: "whole_body_classic",
    layout: { compact: false, scaleByVolume: true },
    routing: { elkRouting: true, fullGraphElk: false },
  },
  {
    id: "whole_body_gi_first_pass",
    priority: 12,
    description: "Whole-body PBPK with portal/GI first-pass flow.",
    when: { hasBloodPools: true, hasGIAbsorption: true, unmappedRoleRatio_lte: 0.25 },
    scaffold: "whole_body_with_gi",
    layout: { compact: false, scaleByVolume: true },
    routing: { elkRouting: true, fullGraphElk: false },
  },
  {
    id: "minimal_or_sparse_pbpk",
    priority: 30,
    description: "Small/minimal PBPK with sparse organ roles.",
    when: { isMinimalPBPK: true },
    scaffold: "minimal_pbpk",
    layout: { compact: true, scaleByVolume: false },
    routing: { elkRouting: false, fullGraphElk: false },
  },
  {
    id: "generic_fallback",
    priority: 999,
    description: "Fallback profile for unknown PBPK graph representations.",
    when: {},
    scaffold: "whole_body_classic",
    layout: { compact: true, scaleByVolume: false },
    routing: { elkRouting: false, fullGraphElk: false },
  },
];

/**
 * Select a representation profile and return matched profile metadata.
 * @param {{
 *   semantic: Record<string, unknown>,
 *   canonicalNodes: Array<object>,
 *   edgeCount: number,
 * }} input
 */
export function selectRepresentationProfile(input) {
  const features = buildProfileFeatures(input.semantic, input.canonicalNodes, input.edgeCount);
  const rules = getSortedProfileRules();
  const matchedRule = rules.find((rule) => matchesWhen(rule.when || {}, features)) || DEFAULT_PROFILE_RULES.at(-1);

  const scaffold = matchedRule?.scaffold || chooseScaffold(input.semantic);
  const confidence = computeProfileConfidence(features, matchedRule);

  return {
    id: matchedRule?.id || "generic_fallback",
    description: matchedRule?.description || "Fallback profile.",
    scaffold,
    layout: matchedRule?.layout || {},
    routing: matchedRule?.routing || {},
    confidence,
    matchedBy: Object.keys(matchedRule?.when || {}),
    features,
  };
}

/**
 * Concrete semantic IR payload for downstream renderers/exporters.
 * @param {{
 *   semantic: Record<string, unknown>,
 *   canonicalNodes: Array<object>,
 *   canonicalEdges: Array<object>,
 *   profile: ReturnType<typeof selectRepresentationProfile>,
 *   scaffold: string,
 * }} input
 */
export function buildSemanticIR(input) {
  const nodeRoleCounts = countBy(input.canonicalNodes, (node) => String(node.role || "other"));
  const nodeSemanticTypeCounts = countBy(input.canonicalNodes, (node) => String(node.semanticType || "other"));
  const edgeRouteClassCounts = countBy(input.canonicalEdges, (edge) => String(edge.routeType || "unclassified"));

  const mappedNodes = input.canonicalNodes.filter((node) => node.roleSource === "ontology");
  const mappingCoverage = input.canonicalNodes.length
    ? mappedNodes.length / input.canonicalNodes.length
    : 0;

  return {
    schemaVersion: "pbpkg.semantic-ir.v1",
    scaffold: input.scaffold,
    profile: {
      id: input.profile.id,
      confidence: input.profile.confidence,
      matchedBy: input.profile.matchedBy,
    },
    graphStats: {
      nodeCount: input.canonicalNodes.length,
      edgeCount: input.canonicalEdges.length,
      mappedNodeCount: mappedNodes.length,
      unmappedNodeCount: input.canonicalNodes.length - mappedNodes.length,
      mappingCoverage,
    },
    nodeRoleCounts,
    nodeSemanticTypeCounts,
    edgeRouteClassCounts,
    semanticFlags: input.semantic,
  };
}

/**
 * @param {Record<string, unknown>} semantic
 * @param {Array<object>} nodes
 * @param {number} edgeCount
 */
function buildProfileFeatures(semantic, nodes, edgeCount) {
  const unmappedCount = nodes.filter(
    (node) => typeof node.roleSource === "string" && node.roleSource.startsWith("unmapped")
  ).length;
  const bloodPools = nodes.filter((node) => node.role === "venous" || node.role === "arterial").length;
  const subcompartmentCount = nodes.filter((node) => Boolean(node.subcompartmentType)).length;
  const organGroups = new Set(nodes.map((node) => node.parentOrgan).filter(Boolean));
  const nodeCount = nodes.length;

  return {
    ...semantic,
    nodeCount,
    edgeCount,
    hasBloodPools: bloodPools > 0,
    bloodPoolCount: bloodPools,
    subcompartmentCount,
    hasSubcompartments: subcompartmentCount > 0,
    organGroupCount: organGroups.size,
    unmappedRoleCount: unmappedCount,
    unmappedRoleRatio: nodeCount ? unmappedCount / nodeCount : 0,
  };
}

function getSortedProfileRules() {
  const rules = getRepresentationProfiles();
  const source = Array.isArray(rules) && rules.length ? rules : DEFAULT_PROFILE_RULES;
  return [...source].sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
}

/**
 * @param {Record<string, unknown>} when
 * @param {Record<string, unknown>} features
 */
function matchesWhen(when, features) {
  for (const [key, expected] of Object.entries(when)) {
    if (key.endsWith("_lte")) {
      const field = key.slice(0, -4);
      if (Number(features[field]) > Number(expected)) return false;
      continue;
    }
    if (key.endsWith("_gte")) {
      const field = key.slice(0, -4);
      if (Number(features[field]) < Number(expected)) return false;
      continue;
    }
    if (key.endsWith("_set")) {
      const field = key.slice(0, -4);
      if (Boolean(features[field]) !== Boolean(expected)) return false;
      continue;
    }
    if (features[key] !== expected) return false;
  }
  return true;
}

/**
 * @param {Record<string, unknown>} features
 * @param {RepresentationProfileRule | undefined} matchedRule
 */
function computeProfileConfidence(features, matchedRule) {
  const whenCount = Object.keys(matchedRule?.when || {}).length;
  const coverage = 1 - Math.max(0, Math.min(1, Number(features.unmappedRoleRatio ?? 0)));
  const specificity = Math.min(1, whenCount / 6);
  const hasBloodBoost = features.hasBloodPools ? 0.1 : 0;
  return Math.max(0.15, Math.min(0.99, 0.45 + coverage * 0.35 + specificity * 0.1 + hasBloodBoost));
}

/**
 * @template T
 * @param {Array<T>} items
 * @param {(item: T) => string} keyFn
 */
function countBy(items, keyFn) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const item of items) {
    const key = keyFn(item);
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}
