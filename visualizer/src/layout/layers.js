/**
 * Center-column band assignment driven by the PBPKG registry.
 *
 * Resolution order for a node's band:
 *   1. PBPKO-class mapping (registry.pbpkoBand[node.ontologyClass]).
 *   2. Layout role default (registry.roleToBand[node.role]).
 *   3. Keyword heuristics from registry.bandFallback (last-resort safety net).
 *
 * Each node receives a `bandSource` marker so the UI can flag "keyword"
 * fallbacks and we can audit gaps in the SSSOM / CSV mapping.
 */

import { norm, byStableLabel } from "./geometry.js";
import { isPlasmaHubCompartment } from "../semantic/roles.js";
import {
  getCenterBands,
  getCenterBandOrder,
  bandForOntologyClass,
  bandRankForOntologyClass,
  roleToBand,
  getBandFallback,
} from "../registry/pbpkgRegistry.js";

const KEYWORD_FALLBACK_BAND = "other";

/** Default ordered list of band keys (top -> bottom). */
function bandOrder() {
  const order = getCenterBandOrder();
  return order.length ? order : [KEYWORD_FALLBACK_BAND];
}

/** Registry-defined band descriptors keyed by `key`. */
function bandIndex() {
  const out = Object.create(null);
  for (const band of getCenterBands()) out[band.key] = band;
  if (!(KEYWORD_FALLBACK_BAND in out)) {
    out[KEYWORD_FALLBACK_BAND] = { key: KEYWORD_FALLBACK_BAND, rowType: "single", order: 999 };
  }
  return out;
}

/**
 * Determine the center band for a node and record the resolution source.
 * @param {object} node
 */
export function centerLayerOf(node) {
  const { key, source } = resolveBand(node);
  node.bandSource = source;
  node.bandKey = key;
  return key;
}

/**
 * @param {object} node
 * @returns {{ key: string, source: 'ontology'|'role'|'keyword'|'fallback' }}
 */
function resolveBand(node) {
  const known = new Set(getCenterBandOrder());

  if (isPlasmaHubCompartment(node) && known.has("cardio")) {
    return { key: "cardio", source: "role" };
  }

  const fromOntology = bandForOntologyClass(node.ontologyClass);
  if (fromOntology && known.has(fromOntology)) {
    return { key: fromOntology, source: "ontology" };
  }

  const fromRole = roleToBand(node.role);
  if (fromRole && known.has(fromRole)) {
    return { key: fromRole, source: "role" };
  }

  const keyword = keywordFallback(node, known);
  if (keyword) return { key: keyword, source: "keyword" };

  return { key: KEYWORD_FALLBACK_BAND, source: "fallback" };
}

/**
 * Last-resort keyword matcher; only consulted when no ontology / role mapping
 * resolves the node. Terms come from registry.bandFallback.
 */
function keywordFallback(node, known) {
  const { keywordFallback } = getBandFallback();
  if (!keywordFallback?.length) return null;

  const text = norm(`${node.label || ""} ${node.ontologyLabel || ""} ${node.id || ""}`);
  const id = norm(node.id || "");

  for (const entry of keywordFallback) {
    if (!entry?.band || !known.has(entry.band)) continue;
    const terms = entry.terms || [];
    if (terms.some((t) => text.includes(t) || id.includes(t))) {
      return entry.band;
    }
  }
  return null;
}

/**
 * Partition center-column nodes into ordered band buckets.
 * @param {Array<object>} centerNodes
 * @returns {Record<string, object[]>}
 */
export function partitionByCenterLayer(centerNodes) {
  const order = bandOrder();
  /** @type {Record<string, object[]>} */
  const buckets = Object.fromEntries(order.map((k) => [k, []]));
  if (!(KEYWORD_FALLBACK_BAND in buckets)) buckets[KEYWORD_FALLBACK_BAND] = [];

  for (const node of centerNodes) {
    const layer = centerLayerOf(node);
    if (!buckets[layer]) buckets[layer] = [];
    buckets[layer].push(node);
  }

  for (const key of Object.keys(buckets)) {
    buckets[key].sort(makeBandComparator(key));
  }

  return buckets;
}

/**
 * @param {object} a
 * @param {object} b
 */
export function compareByCenterLayer(a, b) {
  const order = bandOrder();
  const la = centerLayerOf(a);
  const lb = centerLayerOf(b);
  const ia = order.indexOf(la);
  const ib = order.indexOf(lb);
  if (ia !== ib) return ia - ib;
  return makeBandComparator(la)(a, b);
}

/**
 * Within-band ordering: PBPKO rank first, then per-band keyword rank, then label.
 * @param {string} bandKey
 */
function makeBandComparator(bandKey) {
  const bands = bandIndex();
  const band = bands[bandKey];
  const rowType = band?.rowType ?? "single";
  const fallback = getBandFallback();

  return (a, b) => {
    const ra = ontologyRank(a);
    const rb = ontologyRank(b);
    if (ra != null && rb != null && ra !== rb) return ra - rb;
    if (ra != null && rb == null) return -1;
    if (ra == null && rb != null) return 1;

    if (bandKey === "cardio") {
      const lungA = isLungNode(a);
      const lungB = isLungNode(b);
      if (lungA && !lungB) return -1;
      if (!lungA && lungB) return 1;
    }

    if (bandKey === "portal_group" && fallback.portalOrganRank?.length) {
      const pa = keywordRank(a, fallback.portalOrganRank);
      const pb = keywordRank(b, fallback.portalOrganRank);
      if (pa !== pb) return pa - pb;
    }

    if (bandKey === "systemic" && fallback.systemicRank?.length) {
      const sa = keywordRank(a, fallback.systemicRank);
      const sb = keywordRank(b, fallback.systemicRank);
      if (sa !== sb) return sa - sb;
    }

    return byStableLabel(a, b);
  };
}

function ontologyRank(node) {
  return bandRankForOntologyClass(node.ontologyClass);
}

function isLungNode(node) {
  if (node.role === "lung") return true;
  const text = norm(`${node.label || ""} ${node.id || ""}`);
  return /lung|alveolar|air/i.test(text);
}

function keywordRank(node, table) {
  const text = norm(`${node.label || ""} ${node.ontologyLabel || ""} ${node.id || ""}`);
  for (let i = 0; i < table.length; i += 1) {
    const terms = table[i] || [];
    if (terms.some((t) => text.includes(t))) return i;
  }
  return table.length;
}
