import { getLayoutMetrics } from "../../config/layoutDefaults.js";
import { byStableLabel } from "../geometry.js";

/** Reusable local organ microarchitecture motifs. */
export const ORGAN_MOTIFS = {
  single_box_organ: "single_box_organ",
  vascular_interstitial_cellular: "vascular_interstitial_cellular",
  plasma_rbc_interstitial_cellular: "plasma_rbc_interstitial_cellular",
  gut_lumen_enterocyte_portal: "gut_lumen_enterocyte_portal",
  liver_vascular_hepatocyte_bile: "liver_vascular_hepatocyte_bile",
  kidney_plasma_tubule_urine: "kidney_plasma_tubule_urine",
  lung_air_alveolar_blood: "lung_air_alveolar_blood",
  lymph_interstitial_return: "lymph_interstitial_return",
  barrier_endothelial_layers: "barrier_endothelial_layers",
};

/**
 * @param {string|null} parentOrgan
 * @param {Array<object>} group
 * @param {ReturnType<import('./classifyModel.js').classifyModel>} semantic
 */
export function chooseOrganMotif(parentOrgan, group, semantic) {
  if (!group || group.length <= 1) return ORGAN_MOTIFS.single_box_organ;

  const types = new Set(group.map((n) => n.subcompartmentType).filter(Boolean));

  if (parentOrgan === "liver" && (semantic.hasBileLoop || types.has("bile"))) {
    return ORGAN_MOTIFS.liver_vascular_hepatocyte_bile;
  }
  if (parentOrgan === "gut" && (semantic.hasGIAbsorption || types.has("lumen") || types.has("enterocyte"))) {
    return ORGAN_MOTIFS.gut_lumen_enterocyte_portal;
  }
  if (parentOrgan === "kidney" && (types.has("tubule") || types.has("filtrate") || types.has("urine"))) {
    return ORGAN_MOTIFS.kidney_plasma_tubule_urine;
  }
  if (parentOrgan === "lung" && group.length > 1) {
    return ORGAN_MOTIFS.lung_air_alveolar_blood;
  }
  if (parentOrgan === "brain") return ORGAN_MOTIFS.barrier_endothelial_layers;
  if (semantic.hasLymph && types.has("lymph")) return ORGAN_MOTIFS.lymph_interstitial_return;
  if (types.has("rbc")) return ORGAN_MOTIFS.plasma_rbc_interstitial_cellular;
  if (types.has("interstitial") || types.has("cellular") || types.has("endothelial")) {
    return ORGAN_MOTIFS.vascular_interstitial_cellular;
  }
  return ORGAN_MOTIFS.single_box_organ;
}

/**
 * Build motif dispatch map and expand subcompartments inside organ shells.
 * @param {Array<object>} nodes
 * @param {ReturnType<import('./normalizeGraph.js').normalizeToCanonicalGraph>} canonical
 * @param {ReturnType<import('./classifyModel.js').classifyModel>} semantic
 * @param {string} displayMode
 * @param {object} cfg
 */
export function expandLocalMotifs(nodes, canonical, semantic, displayMode, cfg) {
  const metrics = getLayoutMetrics(cfg);
  /** @type {Record<string, string>} */
  const motifs = {};

  for (const [parentOrgan, group] of canonical.organGroups.entries()) {
    if (!parentOrgan || group.length <= 1) continue;

    const visible = group.filter((n) => !n.layoutHidden && !n.layoutCollapsed);
    if (visible.length <= 1) continue;

    const motif = chooseOrganMotif(parentOrgan, visible, semantic);
    motifs[parentOrgan] = motif;

    // A single-box motif means "do not sub-layout this group inside one shell".
    // Keeping scaffold positions prevents small minimal models from re-clumping.
    if (motif === ORGAN_MOTIFS.single_box_organ) continue;

    const shouldExpand =
      displayMode === "detailed" ||
      visible.some((n) => n.expandability === "forced-expand") ||
      visible.some((n) => n.importance === "major");

    if (!shouldExpand) continue;

    const shell = findOrganShell(nodes, parentOrgan, visible);
    if (!shell) continue;

    layoutMotifInsideShell(motif, visible, shell, metrics, cfg);
  }

  return motifs;
}

/**
 * @param {Array<object>} nodes
 * @param {string} parentOrgan
 * @param {Array<object>} group
 */
function findOrganShell(nodes, parentOrgan, group) {
  const primary = nodes.find(
    (n) =>
      n.parentOrgan === parentOrgan &&
      !n.subcompartmentType &&
      (n.role === parentOrgan || n.id.toLowerCase().includes(parentOrgan))
  );
  if (primary) return primary;

  const sorted = [...group].sort(byStableLabel);
  return nodes.find((n) => n.id === sorted[0]?.id) || sorted[0];
}

/**
 * @param {string} motif
 * @param {Array<object>} group
 * @param {object} shell
 * @param {object} metrics
 * @param {object} cfg
 */
function layoutMotifInsideShell(motif, group, shell, metrics, cfg) {
  const ordered = orderForMotif(motif, group);
  const subW = Math.max(48, Math.floor((shell.width - cfg.intraGap * (ordered.length - 1)) / ordered.length));
  const subH = Math.max(36, Math.floor(shell.height * 0.55));
  const startY = shell.y + shell.height - subH - 8;
  let x = shell.x + (shell.width - (subW * ordered.length + cfg.intraGap * (ordered.length - 1))) / 2;

  for (const node of ordered) {
    node.x = x;
    node.y = startY;
    node.width = subW;
    node.height = subH;
    node.motifChild = true;
    node.parentShellId = shell.id;
    x += subW + cfg.intraGap;
  }

  shell.motif = motif;
  shell.isMotifShell = ordered.length > 1;
}

/**
 * @param {string} motif
 * @param {Array<object>} group
 */
function orderForMotif(motif, group) {
  const rank = motifRank(motif);
  return [...group].sort((a, b) => {
    const ra = rank.indexOf(a.subcompartmentType);
    const rb = rank.indexOf(b.subcompartmentType);
    return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb) || byStableLabel(a, b);
  });
}

/**
 * @param {string} motif
 */
function motifRank(motif) {
  switch (motif) {
    case ORGAN_MOTIFS.gut_lumen_enterocyte_portal:
      return ["lumen", "enterocyte", "plasma", "vascular"];
    case ORGAN_MOTIFS.liver_vascular_hepatocyte_bile:
      return ["vascular", "plasma", "cellular", "bile"];
    case ORGAN_MOTIFS.kidney_plasma_tubule_urine:
      return ["plasma", "filtrate", "tubule", "urine"];
    case ORGAN_MOTIFS.lung_air_alveolar_blood:
      return ["lumen", "interstitial", "plasma", "vascular"];
    case ORGAN_MOTIFS.barrier_endothelial_layers:
      return ["vascular", "endothelial", "interstitial", "cellular"];
    case ORGAN_MOTIFS.lymph_interstitial_return:
      return ["interstitial", "lymph", "vascular"];
    default:
      return ["vascular", "plasma", "rbc", "interstitial", "cellular", "endothelial"];
  }
}
