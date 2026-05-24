import { colors, fonts } from "./config.js";

/**
 * @param {object} node
 */
export function paletteFor(node) {
  const role = node.semanticRole || node.role;
  if (role === "venous") return colors.venous;
  if (role === "arterial") return colors.arterial;
  if (role === "excretion") return colors.excretion;
  return colors[node.category] || colors.other;
}

export function nodeTooltipText(node) {
  const lines = [
    `Compartment: ${node.id}`,
    `Label: ${node.label}`,
    `Role: ${node.semanticRole || "—"}`,
  ];
  if (node.pbpkgRoleIri) lines.push(`PBPKG role: ${node.pbpkgRoleIri}`);
  if (node.semanticType) lines.push(`Semantic: ${node.semanticType}`);
  if (node.parentOrgan) lines.push(`Organ: ${node.parentOrgan}`);
  if (node.motif) lines.push(`Motif: ${node.motif}`);
  if (node.ontologyLabel) lines.push(`PBPKO: ${node.ontologyLabel}`);
  if (node.ontologyClass) lines.push(`Class: ${node.ontologyClass}`);
  if (node.size != null) lines.push(`Size: ${node.size}`);
  lines.push(`Category: ${node.category}`);
  return lines.join("\n");
}

export { colors, fonts };
