import { assignSemanticRoles } from "./semanticRole.js";
import {
  resolveExpandability,
  resolveImportance,
  resolveParentOrgan,
  resolveSemanticType,
  resolveSubcompartmentType,
} from "./resolveCanonical.js";

/** @typedef {'arterial_blood'|'venous_blood'|'lung'|'organ'|'portal_organ'|'liver'|'elimination'|'dose_site'|'lymph'|'bile'|'barrier'|'lumped_tissue'|'other'} SemanticType */

/** @typedef {'vascular'|'plasma'|'rbc'|'interstitial'|'cellular'|'lumen'|'bile'|'urine'|'lymph'|'filtrate'|'tubule'|'enterocyte'|'endothelial'|null} SubcompartmentType */

/**
 * @typedef {object} CanonicalNode
 * @property {string} id
 * @property {SemanticType} semanticType
 * @property {string|null} parentOrgan
 * @property {SubcompartmentType} subcompartmentType
 * @property {'major'|'minor'|'lumped'} importance
 * @property {'collapsed'|'expandable'|'forced-expand'} expandability
 * @property {string} role
 */

/**
 * Convert raw graph nodes into canonical physiological nodes.
 * @param {{ nodes: Array<object>, edges: Array<object> }} graph
 * @param {ReturnType<import('./classifyModel.js').classifyModel>} semantic
 */
export function normalizeToCanonicalGraph(graph, semantic) {
  const roleNodes = assignSemanticRoles(graph.nodes);
  const canonicalNodes = roleNodes.map((node) => normalizeNode(node, semantic));

  const groups = groupByParentOrgan(canonicalNodes);
  for (const node of canonicalNodes) {
    const group = groups.get(node.parentOrgan);
    if (group && group.length > 1 && node.subcompartmentType) {
      node.expandability = node.expandability === "collapsed" ? "expandable" : node.expandability;
    }
  }

  return {
    nodes: canonicalNodes,
    edges: graph.edges || [],
    model: graph.model,
    organGroups: groups,
  };
}

/**
 * @param {object} node
 * @param {object} semantic
 * @returns {CanonicalNode & object}
 */
function normalizeNode(node, semantic) {
  const parentOrgan = resolveParentOrgan(node);
  const subcompartmentType = resolveSubcompartmentType(node);
  const semanticType = resolveSemanticType(node, parentOrgan, subcompartmentType);
  const importance = resolveImportance(node, semantic);
  const expandability = resolveExpandability(subcompartmentType, semantic, importance);

  return {
    ...node,
    semanticType,
    parentOrgan,
    subcompartmentType,
    importance,
    expandability,
  };
}

/**
 * @param {Array<CanonicalNode & object>} nodes
 */
export function groupByParentOrgan(nodes) {
  /** @type {Map<string|null, Array<CanonicalNode & object>>} */
  const groups = new Map();
  for (const node of nodes) {
    const key = node.parentOrgan;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(node);
  }
  return groups;
}
