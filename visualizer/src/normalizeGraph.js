import { norm } from "./geometry.js";
import { assignSemanticRoles } from "./semanticRole.js";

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

const PARENT_PATTERNS = [
  { organ: "liver", terms: ["liver", "hepatic", "hepatocyte"] },
  { organ: "gut", terms: ["gut", "intestin", "stomach", "colon", "duoden", "jejun", "ileum", "cecum", "enterocyte"] },
  { organ: "kidney", terms: ["kidney", "renal", "nephr", "tubule", "filtrate", "glomer"] },
  { organ: "lung", terms: ["lung", "alveolar", "airway", "pulmonary"] },
  { organ: "brain", terms: ["brain", "bbb", "csf", "cns"] },
  { organ: "skin", terms: ["skin", "dermis", "epiderm", "corneum"] },
  { organ: "spleen", terms: ["spleen", "splenic"] },
  { organ: "pancreas", terms: ["pancreas"] },
  { organ: "heart", terms: ["heart", "cardiac", "myocard"] },
  { organ: "muscle", terms: ["muscle", "skeletal"] },
  { organ: "fat", terms: ["fat", "adipose"] },
  { organ: "bone", terms: ["bone", "marrow"] },
];

const SUBCOMP_PATTERNS = [
  { type: "interstitial", terms: ["interstitial", "_is", "-is"] },
  { type: "cellular", terms: ["intracellular", "cellular", "hepatocyte", "_ic", "-ic", "cell"] },
  { type: "plasma", terms: ["plasma", "_pl", "-pl"] },
  { type: "vascular", terms: ["vascular", "blood pool", "_vasc"] },
  { type: "lumen", terms: ["lumen", "luminal", "_lum"] },
  { type: "bile", terms: ["bile", "canalicular"] },
  { type: "urine", terms: ["urine", "bladder"] },
  { type: "lymph", terms: ["lymph"] },
  { type: "filtrate", terms: ["filtrate", "glomer"] },
  { type: "tubule", terms: ["tubule", "nephr"] },
  { type: "enterocyte", terms: ["enterocyte"] },
  { type: "endothelial", terms: ["endothelial", "endothelium"] },
  { type: "rbc", terms: ["rbc", "erythrocyte", "red blood"] },
];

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
  const text = norm(`${node.label} ${node.ontologyLabel} ${node.id}`);
  const parentOrgan = inferParentOrgan(node, text);
  const subcompartmentType = inferSubcompartmentType(text, node.id);
  const semanticType = mapSemanticType(node, parentOrgan, subcompartmentType);
  const importance = inferImportance(node, text, semantic);
  const expandability = inferExpandability(subcompartmentType, semantic, importance);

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
 * @param {object} node
 * @param {string} text
 */
function inferParentOrgan(node, text) {
  for (const { organ, terms } of PARENT_PATTERNS) {
    if (terms.some((t) => text.includes(t) || norm(node.id).includes(t))) return organ;
  }
  if (node.role === "liver") return "liver";
  if (node.role === "lung") return "lung";
  if (node.role === "portal_in") return "gut";
  if (node.role === "excretion") return "kidney";
  if (node.role === "tissue") {
    if (text.includes("rich")) return "rich_tissue";
    if (text.includes("poor")) return "poor_tissue";
    return node.id.toLowerCase();
  }
  return null;
}

/**
 * @param {string} text
 * @param {string} id
 * @returns {SubcompartmentType}
 */
function inferSubcompartmentType(text, id) {
  const idNorm = norm(id);
  for (const { type, terms } of SUBCOMP_PATTERNS) {
    if (terms.some((t) => text.includes(t) || idNorm.includes(t.replace("_", "")))) {
      return /** @type {SubcompartmentType} */ (type);
    }
  }
  return null;
}

/**
 * @param {object} node
 * @param {string|null} parentOrgan
 * @param {SubcompartmentType} subcompartmentType
 * @returns {SemanticType}
 */
function mapSemanticType(node, parentOrgan, subcompartmentType) {
  if (node.role === "venous") return "venous_blood";
  if (node.role === "arterial") return "arterial_blood";
  if (node.role === "lung") return "lung";
  if (node.role === "liver") return subcompartmentType ? "organ" : "liver";
  if (node.role === "portal_in") return "portal_organ";
  if (node.role === "excretion") return "elimination";
  if (subcompartmentType === "lymph") return "lymph";
  if (subcompartmentType === "bile") return "bile";
  if (parentOrgan === "brain") return "barrier";
  if (subcompartmentType) return "organ";
  if (node.role === "tissue") return "organ";
  return "other";
}

/**
 * @param {object} node
 * @param {string} text
 * @param {object} semantic
 */
function inferImportance(node, text, semantic) {
  if (node.role === "venous" || node.role === "arterial" || node.role === "lung" || node.role === "liver") {
    return "major";
  }
  if (semantic.isMinimalPBPK && node.role === "tissue") return "lumped";
  if (text.includes("rich") || text.includes("poor") || text.includes("kidney")) return "major";
  return "minor";
}

/**
 * @param {SubcompartmentType} subcompartmentType
 * @param {object} semantic
 * @param {string} importance
 */
function inferExpandability(subcompartmentType, semantic, importance) {
  if (!subcompartmentType) return "collapsed";
  if (importance === "major" || semantic.hasBileLoop || semantic.hasGIAbsorption) return "forced-expand";
  if (semantic.hasOrganSubcompartments) return "expandable";
  return "collapsed";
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
