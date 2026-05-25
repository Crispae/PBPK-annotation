import { norm, byStableLabel } from "./geometry.js";
import { isPlasmaHubCompartment } from "../semantic/roles.js";

/**
 * PBPK center-column functional layers (top → bottom), aligned with standard schematics.
 */
export const CENTER_LAYER_ORDER = [
  "upper",
  "cardio",
  "portal_group",
  "hepatic",
  "systemic",
  "excretion",
  "other",
];

const PORTAL_ORGAN_RANK = [
  ["spleen", "splenic"],
  ["gut", "stomach", "intestin", "colon", "cecum", "mesenteric"],
  ["pancreas"],
];

const SYSTEMIC_RANK = [
  ["kidney", "renal"],
  ["rich", "heart", "cardiac", "brain", "liver"],
  ["muscle", "bone", "marrow"],
  ["poor", "slow"],
  ["fat", "adipose"],
  ["skin", "dermis", "corneum"],
];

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

export function compareByCenterLayer(a, b) {
  const la = centerLayerOf(a);
  const lb = centerLayerOf(b);
  const diff = CENTER_LAYER_ORDER.indexOf(la) - CENTER_LAYER_ORDER.indexOf(lb);
  if (diff !== 0) return diff;
  if (la === "portal_group") return comparePortalOrgan(a, b);
  if (la === "systemic") return compareSystemicTissue(a, b);
  return byStableLabel(a, b);
}

function compareCardio(a, b) {
  const lung = (n) => n.role === "lung" || /lung|alveolar|air/i.test(`${n.label} ${n.id}`);
  if (lung(a) && !lung(b)) return -1;
  if (!lung(a) && lung(b)) return 1;
  return byStableLabel(a, b);
}

function comparePortalOrgan(a, b) {
  const ra = portalRank(a);
  const rb = portalRank(b);
  if (ra !== rb) return ra - rb;
  return byStableLabel(a, b);
}

function portalRank(node) {
  const text = norm(`${node.label} ${node.id}`);
  for (let i = 0; i < PORTAL_ORGAN_RANK.length; i += 1) {
    if (PORTAL_ORGAN_RANK[i].some((t) => text.includes(t))) return i;
  }
  return PORTAL_ORGAN_RANK.length;
}

function compareSystemicTissue(a, b) {
  const ra = systemicRank(a);
  const rb = systemicRank(b);
  if (ra !== rb) return ra - rb;
  return byStableLabel(a, b);
}

function systemicRank(node) {
  const text = norm(`${node.label} ${node.ontologyLabel} ${node.id}`);
  for (let i = 0; i < SYSTEMIC_RANK.length; i += 1) {
    if (SYSTEMIC_RANK[i].some((t) => text.includes(t))) return i;
  }
  return SYSTEMIC_RANK.length;
}

function matchesTerms(text, id, terms) {
  return terms.some((t) => text.includes(t) || id.includes(t));
}
