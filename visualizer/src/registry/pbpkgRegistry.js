import fallbackRegistry from "../../public/pbpkg-registry.json" with { type: "json" };

/** @typedef {import('../../public/pbpkg-registry.json')} PbpkgRegistryData */

/** @type {PbpkgRegistryData} */
let registry = normalizeRegistry(fallbackRegistry);

/** @param {PbpkgRegistryData} data */
function normalizeRegistry(data) {
  return {
    ...data,
    bloodOntologyIds: data.bloodOntologyIds || [],
    eliminationOntologyIds: data.eliminationOntologyIds || [],
    kidneyOntologyIds: data.kidneyOntologyIds || [],
    glyphs: data.glyphs || {},
    parentOrgans: data.parentOrgans || {},
    semanticTypes: data.semanticTypes || {},
    focusOrgans: data.focusOrgans || {},
    scaffoldRules: data.scaffoldRules || [],
    routeRules: data.routeRules || [],
    representationProfiles: data.representationProfiles || [],
    centerBands: data.centerBands || [],
    regions: data.regions || [],
    roleToBand: data.roleToBand || {},
    roleToRegion: data.roleToRegion || {},
    pbpkoBand: data.pbpkoBand || {},
    pbpkoBandRank: data.pbpkoBandRank || {},
    pbpkoRegion: data.pbpkoRegion || {},
    scaffoldLayout: data.scaffoldLayout || { defaults: {}, scaffolds: {} },
    bandFallback: data.bandFallback || {
      keywordFallback: [],
      portalOrganRank: [],
      systemicRank: [],
    },
  };
}

/** @param {PbpkgRegistryData} data */
export function initPbpkgRegistry(data) {
  registry = normalizeRegistry(data);
}

export async function loadPbpkgRegistry(url = "/pbpkg-registry.json") {
  if (typeof fetch === "function" && typeof globalThis.document !== "undefined") {
    try {
      const response = await fetch(url);
      if (response.ok) {
        initPbpkgRegistry(await response.json());
      }
    } catch {
      /* bundled fallback */
    }
  }
  return registry;
}

export function getPbpkgRegistry() {
  return registry;
}

export function roleForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.roles[pbpkoId] ?? null;
}

export function categoryForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.categories[pbpkoId] ?? null;
}

export function glyphForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.glyphs[pbpkoId] ?? null;
}

export function parentOrganForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.parentOrgans[pbpkoId] ?? null;
}

export function semanticTypeForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.semanticTypes[pbpkoId] ?? null;
}

export function focusOrganForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.focusOrgans[pbpkoId] ?? null;
}

export function roleIri(role) {
  return registry.roleIris[role];
}

export function routeTypeIri(routeType) {
  return registry.routeIris[routeType];
}

export function scaffoldIri(scaffoldKey) {
  return registry.scaffoldIris[scaffoldKey];
}

export function getScaffoldRules() {
  return registry.scaffoldRules;
}

export function getRouteRules() {
  return registry.routeRules;
}

export function getRepresentationProfiles() {
  return registry.representationProfiles;
}

export function getBloodOntologyIds() {
  return new Set(registry.bloodOntologyIds);
}

export function getEliminationOntologyIds() {
  return new Set(registry.eliminationOntologyIds);
}

export function getKidneyOntologyIds() {
  return new Set(registry.kidneyOntologyIds);
}

export function isBloodOntologyClass(pbpkoId) {
  return Boolean(pbpkoId && registry.bloodOntologyIds.includes(pbpkoId));
}

export function isEliminationOntologyClass(pbpkoId) {
  return Boolean(pbpkoId && registry.eliminationOntologyIds.includes(pbpkoId));
}

export function isKidneyOntologyClass(pbpkoId) {
  return Boolean(pbpkoId && registry.kidneyOntologyIds.includes(pbpkoId));
}

/** Ordered list of center column band descriptors (top -> bottom). */
export function getCenterBands() {
  return [...registry.centerBands].sort(
    (a, b) => (a.order ?? 999) - (b.order ?? 999)
  );
}

/** Ordered list of band keys (top -> bottom). */
export function getCenterBandOrder() {
  return getCenterBands().map((band) => band.key);
}

/** Lookup a single band descriptor by key. */
export function getCenterBandByKey(key) {
  return registry.centerBands.find((band) => band.key === key) || null;
}

/** All layout region descriptors known to the registry. */
export function getRegionDescriptors() {
  return [...registry.regions];
}

/** Peripheral region descriptors (placed outside the center column). */
export function getPeripheralRegions() {
  return registry.regions.filter((region) => region.peripheral === true);
}

/** Lookup a region descriptor by key. */
export function getRegionByKey(key) {
  return registry.regions.find((region) => region.key === key) || null;
}

/** Map a layout role to its default band key, or null. */
export function roleToBand(role) {
  if (!role) return null;
  return registry.roleToBand[role] ?? null;
}

/** Map a layout role to its default region key, or null. */
export function roleToRegion(role) {
  if (!role) return null;
  return registry.roleToRegion[role] ?? null;
}

/** Resolve a band key from a PBPKO ontology class (CSV-driven). */
export function bandForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.pbpkoBand[pbpkoId] ?? null;
}

/** Resolve a band rank (within-band sort order) from a PBPKO ontology class. */
export function bandRankForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.pbpkoBandRank[pbpkoId] ?? null;
}

/** Resolve a region key from a PBPKO ontology class (CSV-driven). */
export function regionForOntologyClass(pbpkoId) {
  if (!pbpkoId) return null;
  return registry.pbpkoRegion[pbpkoId] ?? null;
}

/**
 * Merged scaffold geometry for the given scaffold key.
 * Falls back to scaffoldLayout.defaults when no override is found.
 */
export function scaffoldLayout(scaffoldKey) {
  const layout = registry.scaffoldLayout || { defaults: {}, scaffolds: {} };
  const defaults = layout.defaults || {};
  const overrides = (layout.scaffolds || {})[scaffoldKey] || {};
  return { ...defaults, ...overrides };
}

/** Region order for a scaffold (falls back to the defaults). */
export function regionOrderForScaffold(scaffoldKey) {
  const merged = scaffoldLayout(scaffoldKey);
  if (Array.isArray(merged.regionOrder)) return [...merged.regionOrder];
  return [];
}

/** Keyword heuristics used by the layout engine when no mapping is available. */
export function getBandFallback() {
  return registry.bandFallback || {
    keywordFallback: [],
    portalOrganRank: [],
    systemicRank: [],
  };
}
