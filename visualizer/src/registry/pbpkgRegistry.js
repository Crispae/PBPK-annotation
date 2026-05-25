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
