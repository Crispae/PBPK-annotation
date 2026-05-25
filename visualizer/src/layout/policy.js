import { BODY_TEMPLATES } from "./templates.js";

export const DISPLAY_MODES = {
  detailed: "detailed",
  balanced: "balanced",
  compact: "compact",
};

const ANCHOR_ROLES = new Set(["venous", "arterial", "lung", "liver", "portal_in"]);

/**
 * @param {number} nodeCount
 * @param {ReturnType<import('../semantic/classifyModel.js').classifyModel>} semantic
 */
export function chooseDisplayMode(nodeCount, semantic) {
  if (nodeCount < 20) return DISPLAY_MODES.detailed;
  if (nodeCount <= 60) return DISPLAY_MODES.balanced;
  return DISPLAY_MODES.compact;
}

/**
 * Mark nodes for collapse/expand and enable compact row pairing.
 * @param {Array<object>} nodes
 * @param {ReturnType<import('../semantic/classifyModel.js').classifyModel>} semantic
 * @param {string} displayMode
 * @param {object} cfg
 */
export function applyCollapsePolicy(nodes, semantic, displayMode, cfg) {
  const compact = displayMode === DISPLAY_MODES.compact || cfg.compact === true;
  const expandMajorOnly = displayMode === DISPLAY_MODES.balanced;

  for (const node of nodes) {
    node.layoutCollapsed = false;
    node.layoutHidden = false;

    if (ANCHOR_ROLES.has(node.role)) {
      node.expandability = node.expandability === "collapsed" ? "collapsed" : node.expandability;
      continue;
    }

    if (displayMode === DISPLAY_MODES.detailed) continue;

    if (expandMajorOnly && node.importance !== "major" && node.subcompartmentType) {
      if (node.expandability === "expandable") node.layoutCollapsed = true;
    }

    if (displayMode === DISPLAY_MODES.compact && node.importance === "minor" && node.role === "tissue") {
      node.layoutCollapsed = true;
    }
  }

  return { compact, displayMode };
}

/**
 * For minimal PBPK, group lumped tissue nodes into visual clusters.
 * @param {Array<object>} nodes
 * @param {string} template
 */
export function lumpMinimalTissues(nodes, template) {
  if (template !== BODY_TEMPLATES.minimal_pbpk) return nodes;

  const tissues = nodes.filter((n) => n.role === "tissue" && !n.layoutHidden);
  if (tissues.length <= 3) return nodes;

  const lumpLabel = tissues.map((n) => n.id).join("+");
  for (const node of tissues) {
    node.lumpGroup = lumpLabel;
    node.importance = "lumped";
  }
  return nodes;
}
