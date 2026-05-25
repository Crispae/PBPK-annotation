/** Role-based colors, fonts, and compartment styling. */

export const colors = {
  blood: { fill: "#fde8e8", stroke: "#c53030", text: "#742a2a" },
  venous: { fill: "#ebf8ff", stroke: "#2b6cb0", text: "#2a4365", hatch: "#bee3f8" },
  arterial: { fill: "#fde8e8", stroke: "#c53030", text: "#742a2a", hatch: "#fed7d7" },
  tissue: { fill: "#e6fffa", stroke: "#2c7a7b", text: "#234e52" },
  excretion: { fill: "#ebf8ff", stroke: "#2b6cb0", text: "#2a4365" },
  other: { fill: "#f7fafc", stroke: "#718096", text: "#2d3748" },
  edge: "#4a5568",
  edgeHighlight: "#c53030",
  edgeLabel: "#2d3748",
};

export const fonts = {
  title: "600 13px system-ui, sans-serif",
  subtitle: "11px system-ui, sans-serif",
  edge: "10px system-ui, sans-serif",
};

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
