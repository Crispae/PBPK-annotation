import {
  roleForOntologyClass,
  roleIri,
} from "./pbpkgRegistry.js";

/** @typedef {'venous'|'arterial'|'lung'|'liver'|'portal_in'|'excretion'|'tissue'|'other'} SemanticRole */

export const ROLE_PRIORITY = [
  "venous",
  "arterial",
  "lung",
  "liver",
  "portal_in",
  "excretion",
  "tissue",
  "other",
];

export const LAYOUT_MODE = {
  schematic: "schematic",
  degraded: "degraded",
};

export const LAYOUT_DESCRIPTION = {
  schematic:
    "Semantically constrained schematic: nodes on a venous | organs | arterial scaffold; orthogonal edge routing with lane separation.",
  degraded:
    "Degraded mode: no venous/arterial blood pools — vertical semantic list only. Add Art/Ven/Blood for the full scaffold.",
};

/**
 * Ontology-only role assignment via PBPKO → PBPKG registry.
 * @param {object} node
 * @returns {SemanticRole}
 */
export function inferSemanticRole(node) {
  return roleForOntologyClass(node.ontologyClass) ?? "other";
}

/**
 * @param {Array<object>} nodes
 */
export function assignSemanticRoles(nodes) {
  return nodes.map((node) => {
    const mapped = roleForOntologyClass(node.ontologyClass);
    const role = mapped ?? "other";
    return {
      ...node,
      role,
      semanticRole: role,
      pbpkgRoleIri: roleIri(role),
      roleSource: mapped ? "ontology" : node.ontologyClass ? "unmapped_class" : "unmapped",
    };
  });
}

/**
 * @param {Array<object>} nodes
 */
export function hasBloodPools(nodes) {
  return nodes.some((n) => n.role === "venous" || n.role === "arterial");
}

export function isBloodColumn(node) {
  const role = node.role || node.semanticRole;
  return role === "venous" || role === "arterial";
}

export function isOrgan(node) {
  const role = node.role || node.semanticRole;
  return role && !isBloodColumn(node);
}

export const FALLBACK_ROLE_ORDER = ["lung", "venous", "arterial", "liver", "portal_in", "excretion", "tissue", "other"];

/**
 * @param {Array<object>} nodes
 */
export function countUnmappedRoles(nodes) {
  return nodes.filter((n) => n.roleSource && n.roleSource.startsWith("unmapped")).length;
}

/**
 * @param {Array<object>} nodes
 */
export function unmappedCompartmentIds(nodes) {
  return nodes.filter((n) => n.roleSource && n.roleSource.startsWith("unmapped")).map((n) => n.id);
}
