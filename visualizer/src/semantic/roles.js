import { roleForOntologyClass, roleIri } from "../registry/pbpkgRegistry.js";
import { norm } from "../layout/geometry.js";

/** @typedef {'venous'|'arterial'|'lung'|'liver'|'portal_in'|'excretion'|'tissue'|'other'} SemanticRole */

export const ROLE_SORT_ORDER = [
  "lung",
  "venous",
  "arterial",
  "liver",
  "portal_in",
  "excretion",
  "tissue",
  "other",
];

/** @deprecated Use ROLE_SORT_ORDER */
export const ROLE_PRIORITY = ROLE_SORT_ORDER.filter((r) => r !== "lung");

/** @deprecated Use ROLE_SORT_ORDER */
export const FALLBACK_ROLE_ORDER = ROLE_SORT_ORDER;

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

/** Central plasma pool in lumped/oral PBPK models (no separate venous/arterial compartments). */
export function isPlasmaHubCompartment(node) {
  if (node.semanticType === "plasma") return true;
  if (node.ontologyClass === "PBPKO_00488") return true;
  const text = norm(`${node.label} ${node.id}`);
  return text.includes("plasma");
}

/** Lumped/oral models that use a single plasma compartment instead of venous/arterial pools. */
export function hasPlasmaHub(nodes) {
  return nodes.some((n) => isPlasmaHubCompartment(n));
}

/** Models that should use the schematic scaffold (not the degraded vertical list). */
export function hasSchematicLayout(nodes) {
  return hasBloodPools(nodes) || hasPlasmaHub(nodes);
}

export function isBloodColumn(node) {
  const role = node.role || node.semanticRole;
  return role === "venous" || role === "arterial";
}

export function isOrgan(node) {
  const role = node.role || node.semanticRole;
  return role && !isBloodColumn(node);
}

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
