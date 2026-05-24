/** Top-level body scaffold templates for PBPK layout. */

export const BODY_TEMPLATES = {
  whole_body_classic: "whole_body_classic",
  whole_body_with_gi: "whole_body_with_gi",
  whole_body_with_lymph: "whole_body_with_lymph",
  minimal_pbpk: "minimal_pbpk",
  organ_focused_pbpk: "organ_focused_pbpk",
  pulmonary_pbpk: "pulmonary_pbpk",
  cns_barrier_pbpk: "cns_barrier_pbpk",
};

/** Region slots within a body template (meta-layout, not final positions). */
export const REGION_TYPES = {
  venous_column: "blood_bus",
  arterial_column: "blood_bus",
  lung_region: "organ_region",
  organ_stack: "organ_region",
  excretion_region: "elimination_region",
  portal_block: "portal_region",
  gi_strip: "gi_region",
  lymph_loop: "lymph_region",
  bile_loop: "bile_region",
};

export const TEMPLATE_DESCRIPTIONS = {
  [BODY_TEMPLATES.whole_body_classic]:
    "Classic whole-body scaffold: venous | organs | arterial with lung closure.",
  [BODY_TEMPLATES.whole_body_with_gi]:
    "Whole-body with GI absorption strip and portal/liver first-pass block.",
  [BODY_TEMPLATES.whole_body_with_lymph]:
    "Whole-body with lymphatic return lanes for biologic/macromolecule models.",
  [BODY_TEMPLATES.minimal_pbpk]:
    "Compact lumped-tissue scaffold for minimal PBPK models.",
  [BODY_TEMPLATES.organ_focused_pbpk]:
    "Organ-focused layout emphasizing a single physiological subsystem.",
  [BODY_TEMPLATES.pulmonary_pbpk]:
    "Pulmonary delivery scaffold with expanded airway/alveolar region.",
  [BODY_TEMPLATES.cns_barrier_pbpk]:
    "CNS/barrier scaffold with layered brain subcompartments.",
};

/**
 * @param {ReturnType<import('./classifyModel.js').classifyModel>} semantic
 * @param {ReturnType<import('./normalizeGraph.js').normalizeToCanonicalGraph>} canonical
 */
export function chooseBodyTemplate(semantic, canonical) {
  if (semantic.isMinimalPBPK && !semantic.isWholeBody) return BODY_TEMPLATES.minimal_pbpk;
  if (semantic.hasPulmonaryAbsorption && semantic.tissueCount <= 2) return BODY_TEMPLATES.pulmonary_pbpk;
  if (semantic.focusOrgan === "brain") return BODY_TEMPLATES.cns_barrier_pbpk;
  if (semantic.hasLymph) return BODY_TEMPLATES.whole_body_with_lymph;
  if (semantic.hasGIAbsorption || semantic.hasPortal || semantic.hasLiver) {
    return BODY_TEMPLATES.whole_body_with_gi;
  }
  if (semantic.organCount <= 4 && semantic.focusOrgan) return BODY_TEMPLATES.organ_focused_pbpk;
  return BODY_TEMPLATES.whole_body_classic;
}

/**
 * Region ordering for each template (top-to-bottom placement pass).
 * @param {string} template
 */
export function regionOrderForTemplate(template) {
  switch (template) {
    case BODY_TEMPLATES.minimal_pbpk:
      return ["lung_region", "organ_stack", "excretion_region", "venous_column", "arterial_column"];
    case BODY_TEMPLATES.pulmonary_pbpk:
      return ["lung_region", "gi_strip", "organ_stack", "portal_block", "excretion_region", "venous_column", "arterial_column"];
    case BODY_TEMPLATES.cns_barrier_pbpk:
      return ["lung_region", "organ_stack", "portal_block", "excretion_region", "venous_column", "arterial_column"];
    case BODY_TEMPLATES.whole_body_with_lymph:
      return ["lung_region", "organ_stack", "gi_strip", "portal_block", "lymph_loop", "excretion_region", "venous_column", "arterial_column"];
    case BODY_TEMPLATES.whole_body_with_gi:
      return ["lung_region", "excretion_region", "organ_stack", "portal_block", "gi_strip", "venous_column", "arterial_column"];
    default:
      return ["lung_region", "excretion_region", "organ_stack", "portal_block", "venous_column", "arterial_column"];
  }
}
