import { norm, byStableLabel } from "./geometry.js";

/**
 * PBPK center-column functional layers (top → bottom), aligned with standard schematics.
 * @see https://www.researchgate.net/figure/Schematic-diagram-of-the-PBPK-model
 */
export const CENTER_LAYER_ORDER = [
  "upper", // brain, BBB, placenta
  "cardio", // lung, heart
  "portal_group", // spleen, gut, pancreas — horizontal band
  "hepatic", // liver below portal drainage
  "systemic", // kidney, richly perfused, muscle, adipose, skin, …
  "excretion", // urine, feces, clearance sinks
  "other",
];

/** Portal organs: fixed left-to-right order in the horizontal band. */
const PORTAL_ORGAN_RANK = [
  ["spleen", "splenic"],
  ["gut", "stomach", "intestin", "colon", "cecum", "mesenteric"],
  ["pancreas"],
];

/** Systemic tissue band (below liver): kidney → perfused → structural → storage → surface. */
const SYSTEMIC_RANK = [
  ["kidney", "renal"],
  ["rich", "heart", "cardiac", "brain", "liver"], // liver only if mis-tagged
  ["muscle", "bone", "marrow"],
  ["poor", "slow"],
  ["fat", "adipose"],
  ["skin", "dermis", "corneum"],
];

/**
 * @param {object} node
 */
/** Central plasma pool in lumped/oral PBPK models (no separate venous/arterial compartments). */
export function isPlasmaHubCompartment(node) {
  if (node.semanticType === "plasma") return true;
  if (node.ontologyClass === "PBPKO_00488") return true;
  const text = norm(`${node.label} ${node.id}`);
  return text.includes("plasma");
}

export function centerLayerOf(node) {
  const text = norm(`${node.label} ${node.ontologyLabel} ${node.id}`);
  const id = norm(node.id);

  if (isPlasmaHubCompartment(node)) return "cardio";
  if (node.role === "excretion") return "excretion";
  if (node.role === "liver") return "hepatic";
  if (node.role === "portal_in") return "portal_group";
  if (node.role === "lung") return "cardio";
  if (matchesTerms(text, id, ["brain", "bbb", "blood-brain", "placenta", "csf", "cns"])) {
    return "upper";
  }
  if (matchesTerms(text, id, ["heart", "cardiac", "myocard"])) return "cardio";
  if (node.role === "tissue") return "systemic";
  return "other";
}

/**
 * @param {Array<object>} centerNodes
 */
export function partitionByCenterLayer(centerNodes) {
  /** @type {Record<string, object[]>} */
  const buckets = Object.fromEntries(CENTER_LAYER_ORDER.map((k) => [k, []]));

  for (const node of centerNodes) {
    const layer = centerLayerOf(node);
    buckets[layer].push(node);
  }

  buckets.upper.sort(byStableLabel);
  buckets.cardio.sort(compareCardio);
  buckets.portal_group.sort(comparePortalOrgan);
  buckets.hepatic.sort(byStableLabel);
  buckets.systemic.sort(compareSystemicTissue);
  buckets.excretion.sort(byStableLabel);
  buckets.other.sort(byStableLabel);

  return buckets;
}

/**
 * @param {object} a
 * @param {object} b
 */
export function compareByCenterLayer(a, b) {
  const la = centerLayerOf(a);
  const lb = centerLayerOf(b);
  const diff = CENTER_LAYER_ORDER.indexOf(la) - CENTER_LAYER_ORDER.indexOf(lb);
  if (diff !== 0) return diff;
  if (la === "portal_group") return comparePortalOrgan(a, b);
  if (la === "systemic") return compareSystemicTissue(a, b);
  return byStableLabel(a, b);
}

/**
 * @param {object} a
 * @param {object} b
 */
function compareCardio(a, b) {
  const lung = (n) => n.role === "lung" || /lung|alveolar|air/i.test(`${n.label} ${n.id}`);
  if (lung(a) && !lung(b)) return -1;
  if (!lung(a) && lung(b)) return 1;
  return byStableLabel(a, b);
}

/**
 * @param {object} a
 * @param {object} b
 */
function comparePortalOrgan(a, b) {
  const ra = portalRank(a);
  const rb = portalRank(b);
  if (ra !== rb) return ra - rb;
  return byStableLabel(a, b);
}

/**
 * @param {object} node
 */
function portalRank(node) {
  const text = norm(`${node.label} ${node.id}`);
  for (let i = 0; i < PORTAL_ORGAN_RANK.length; i += 1) {
    if (PORTAL_ORGAN_RANK[i].some((t) => text.includes(t))) return i;
  }
  return PORTAL_ORGAN_RANK.length;
}

/**
 * @param {object} a
 * @param {object} b
 */
function compareSystemicTissue(a, b) {
  const ra = systemicRank(a);
  const rb = systemicRank(b);
  if (ra !== rb) return ra - rb;
  return byStableLabel(a, b);
}

/**
 * @param {object} node
 */
function systemicRank(node) {
  const text = norm(`${node.label} ${node.ontologyLabel} ${node.id}`);
  for (let i = 0; i < SYSTEMIC_RANK.length; i += 1) {
    if (SYSTEMIC_RANK[i].some((t) => text.includes(t))) return i;
  }
  return SYSTEMIC_RANK.length;
}

/**
 * @param {string} text
 * @param {string} id
 * @param {string[]} terms
 */
function matchesTerms(text, id, terms) {
  return terms.some((t) => text.includes(t) || id.includes(t));
}
