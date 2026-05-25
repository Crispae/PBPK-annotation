/**
 * Body-scaffold helpers backed by the PBPKG registry.
 *
 * The registry (built from `ontology/pbpkg.ttl` and the scaffold-layout JSON)
 * is the source of truth for both the available scaffold keys and the region
 * order for each scaffold.  The constants in this file are kept solely as
 * stable string aliases for older imports.
 */

import {
  getRegionDescriptors,
  regionOrderForScaffold,
  getPbpkgRegistry,
} from "../registry/pbpkgRegistry.js";

/**
 * Canonical scaffold keys.  Values are the same strings declared in
 * `pbpkg.ttl` (`pbpkg:scaffoldKey`) and used everywhere else.
 */
export const BODY_TEMPLATES = {
  whole_body_classic: "whole_body_classic",
  whole_body_with_gi: "whole_body_with_gi",
  whole_body_with_lymph: "whole_body_with_lymph",
  minimal_pbpk: "minimal_pbpk",
  organ_focused_pbpk: "organ_focused_pbpk",
  pulmonary_pbpk: "pulmonary_pbpk",
  cns_barrier_pbpk: "cns_barrier_pbpk",
};

/**
 * Region key → region type map. Materialised lazily from the registry so the
 * legacy `REGION_TYPES.lung_region` style accesses keep working.
 */
export const REGION_TYPES = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const descriptor = getRegionDescriptors().find((r) => r.key === prop);
      return descriptor?.type;
    },
    ownKeys() {
      return getRegionDescriptors().map((r) => r.key);
    },
    getOwnPropertyDescriptor() {
      return { enumerable: true, configurable: true };
    },
  }
);

/** Convenience: ordered list of region descriptors. */
export function getAllRegions() {
  return getRegionDescriptors();
}

/** Human-readable descriptions for each scaffold. */
export function templateDescription(template) {
  const desc = TEMPLATE_DESCRIPTIONS[template];
  if (desc) return desc;
  return "Semantic PBPK layout.";
}

export const TEMPLATE_DESCRIPTIONS = {
  whole_body_classic:
    "Classic whole-body scaffold: venous | organs | arterial with lung closure.",
  whole_body_with_gi:
    "Whole-body with GI absorption strip and portal/liver first-pass block.",
  whole_body_with_lymph:
    "Whole-body with lymphatic return lanes for biologic/macromolecule models.",
  minimal_pbpk:
    "Compact lumped-tissue scaffold for minimal PBPK models.",
  organ_focused_pbpk:
    "Organ-focused layout emphasizing a single physiological subsystem.",
  pulmonary_pbpk:
    "Pulmonary delivery scaffold with expanded airway/alveolar region.",
  cns_barrier_pbpk:
    "CNS/barrier scaffold with layered brain subcompartments.",
};

/**
 * Region ordering for a scaffold, sourced from the registry. Falls back to
 * a sensible default when the scaffold key has no override.
 * @param {string} template
 */
export function regionOrderForTemplate(template) {
  const fromRegistry = regionOrderForScaffold(template);
  if (fromRegistry.length) return fromRegistry;

  // Fallback when the registry has not been initialised (older snapshots).
  const fallback = regionOrderForScaffold(BODY_TEMPLATES.whole_body_classic);
  if (fallback.length) return fallback;

  return [
    "lung_region",
    "excretion_region",
    "organ_stack",
    "portal_block",
    "venous_column",
    "arterial_column",
  ];
}

/** Validate scaffold keys against the registry on load. */
export function knownScaffoldKeys() {
  const registry = getPbpkgRegistry();
  return Object.keys(registry.scaffoldIris || {});
}
