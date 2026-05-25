import {
  categoryForOntologyClass,
  focusOrganForOntologyClass,
  glyphForOntologyClass,
  parentOrganForOntologyClass,
  roleForOntologyClass,
  semanticTypeForOntologyClass,
} from "../registry/pbpkgRegistry.js";
import { isBloodColumn, isOrgan } from "./roles.js";

/** @typedef {'arterial_blood'|'venous_blood'|'lung'|'organ'|'portal_organ'|'liver'|'elimination'|'dose_site'|'lymph'|'bile'|'barrier'|'lumped_tissue'|'other'} SemanticType */

/** @typedef {'vascular'|'plasma'|'rbc'|'interstitial'|'cellular'|'lumen'|'bile'|'urine'|'lymph'|'filtrate'|'tubule'|'enterocyte'|'endothelial'|null} SubcompartmentType */

const ROLE_TO_SEMANTIC_TYPE = {
  venous: "venous_blood",
  arterial: "arterial_blood",
  lung: "lung",
  liver: "liver",
  portal_in: "portal_organ",
  excretion: "elimination",
};

/**
 * @param {object} node
 * @returns {SubcompartmentType}
 */
export function resolveSubcompartmentType(node) {
  const glyph = glyphForOntologyClass(node.ontologyClass);
  if (glyph) return /** @type {SubcompartmentType} */ (glyph);
  return null;
}

/**
 * @param {object} node
 * @returns {string|null}
 */
export function resolveParentOrgan(node) {
  const fromOntology = parentOrganForOntologyClass(node.ontologyClass);
  if (fromOntology) return fromOntology;

  const role = node.role || node.semanticRole;
  if (role === "liver") return "liver";
  if (role === "lung") return "lung";
  if (role === "portal_in") return "gut";
  if (role === "excretion") return "kidney";
  if (role === "tissue" && node.ontologyClass === "PBPKO_00557") return "kidney";
  return null;
}

/**
 * @param {object} node
 * @param {string|null} parentOrgan
 * @param {SubcompartmentType} subcompartmentType
 * @returns {SemanticType}
 */
export function resolveSemanticType(node, parentOrgan, subcompartmentType) {
  const fromOntology = semanticTypeForOntologyClass(node.ontologyClass);
  if (fromOntology) return /** @type {SemanticType} */ (fromOntology);

  const role = node.role || node.semanticRole;
  if (subcompartmentType === "lymph") return "lymph";
  if (subcompartmentType === "bile") return "bile";
  if (parentOrgan === "brain") return "barrier";
  if (ROLE_TO_SEMANTIC_TYPE[role]) return ROLE_TO_SEMANTIC_TYPE[role];
  if (subcompartmentType) return "organ";
  if (role === "tissue") return "organ";
  return "other";
}

/**
 * @param {object} node
 * @param {object} semantic
 */
export function resolveImportance(node, semantic) {
  const role = node.role || node.semanticRole;
  if (role === "venous" || role === "arterial" || role === "lung" || role === "liver") {
    return "major";
  }
  if (semantic.isMinimalPBPK && role === "tissue") {
    if (node.ontologyClass === "PBPKO_00488" || node.semanticType === "plasma") return "major";
    return "lumped";
  }
  if (role === "tissue" && node.ontologyClass === "PBPKO_00557") return "major";
  if (node.ontologyClass === "PBPKO_00453" || node.ontologyClass === "PBPKO_00454") return "major";
  return "minor";
}

/**
 * @param {SubcompartmentType} subcompartmentType
 * @param {object} semantic
 * @param {string} importance
 */
export function resolveExpandability(subcompartmentType, semantic, importance) {
  if (!subcompartmentType) return "collapsed";
  if (importance === "major" || semantic.hasBileLoop || semantic.hasGIAbsorption) return "forced-expand";
  if (semantic.hasOrganSubcompartments) return "expandable";
  return "collapsed";
}

/**
 * @param {object} node
 */
export function resolveFocusOrgan(node) {
  return focusOrganForOntologyClass(node.ontologyClass);
}

/**
 * @param {object} node
 */
export function nodeHasLymphGlyph(node) {
  return glyphForOntologyClass(node.ontologyClass) === "lymph";
}

/**
 * @param {object} node
 */
export function nodeHasBileGlyph(node) {
  return glyphForOntologyClass(node.ontologyClass) === "bile";
}

/**
 * @param {object} node
 */
export function nodeHasLumenGlyph(node) {
  return glyphForOntologyClass(node.ontologyClass) === "lumen";
}

export { isBloodColumn, isOrgan, roleForOntologyClass };
