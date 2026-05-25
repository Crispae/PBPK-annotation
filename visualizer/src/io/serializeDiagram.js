import { NS } from "../config/rdf.js";
import { classifyRoute } from "../routing/classifyRoute.js";
import { roleIri, routeTypeIri, scaffoldIri } from "../registry/pbpkgRegistry.js";

const PBPKG = "https://w3id.org/pbpkg#";

/**
 * Serialize layout result to Turtle diagram instances.
 * @param {object} layout
 * @param {object} [options]
 * @param {string} [options.diagramId]
 */
export function serializeDiagramToTurtle(layout, options = {}) {
  const model = layout.model || {};
  const modelIri = model.iri || `https://w3id.org/pbpk-model/${model.id || "model"}/model`;
  const diagramId = options.diagramId || "1";
  const base = modelIri.replace(/\/model$/, "");
  const diagramIri = `${base}/diagram/${diagramId}`;
  const prefixBlock = `@prefix pbpkg: <${PBPKG}> .
@prefix sbml: <${NS.sbml}> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

`;

  const lines = [];
  lines.push(`<${diagramIri}> a pbpkg:DiagramView ;`);
  lines.push(`  pbpkg:ofModel <${modelIri}> ;`);
  if (layout.template) {
    const scaffold = scaffoldIri(layout.template);
    if (scaffold) lines.push(`  pbpkg:usesScaffold <${scaffold}> ;`);
  }
  if (layout.layoutMode) {
    lines.push(`  pbpkg:layoutMode ${turtleString(layout.layoutMode)} ;`);
  }
  if (layout.displayMode) {
    lines.push(`  pbpkg:displayMode ${turtleString(layout.displayMode)} ;`);
  }

  const nodeIris = new Map();
  for (const node of layout.nodes || []) {
    if (node.layoutHidden) continue;
    const nodeIri = `${diagramIri}/node/${encodeSegment(node.id)}`;
    nodeIris.set(node.id, nodeIri);
  }

  for (const nodeIri of nodeIris.values()) {
    lines.push(`  pbpkg:hasNode <${nodeIri}> ;`);
  }

  const nodesById = Object.fromEntries((layout.nodes || []).map((n) => [n.id, n]));
  const routedEdges = (layout.edges || []).filter((e) => e.from && e.to && e.routeType != null);
  const canonicalEdges =
    routedEdges.length > 0
      ? routedEdges
      : (layout.layoutIR?.edges || layout.edges?.map((e) => ({ from: e.from, to: e.to })) || []);

  /** @type {Array<{iri: string, from: string, to: string, routeType: string}>} */
  const flowEdges = [];
  for (const edge of canonicalEdges) {
    const fromNode = nodesById[edge.from];
    const toNode = nodesById[edge.to];
    if (!fromNode || !toNode || fromNode.layoutHidden || toNode.layoutHidden) continue;
    const edgeIri = `${diagramIri}/edge/${encodeSegment(edge.from)}-${encodeSegment(edge.to)}`;
    const routeType = edge.routeType || classifyRoute(fromNode, toNode);
    flowEdges.push({ iri: edgeIri, from: edge.from, to: edge.to, routeType });
    lines.push(`  pbpkg:hasEdge <${edgeIri}> ;`);
  }

  lines[lines.length - 1] = lines[lines.length - 1].replace(/ ;$/, " .");
  lines.push("");

  for (const node of layout.nodes || []) {
    if (node.layoutHidden) continue;
    const nodeIri = nodeIris.get(node.id);
    const role = node.semanticRole || node.role || "other";
    const roleClass = roleIri(role);
    lines.push(`<${nodeIri}> a pbpkg:CompartmentNode ;`);
    if (node.iri) lines.push(`  pbpkg:depicts <${node.iri}> ;`);
    if (roleClass) lines.push(`  pbpkg:hasSemanticRole <${roleClass}> ;`);
    if (node.x != null) lines.push(`  pbpkg:x "${node.x}"^^xsd:decimal ;`);
    if (node.y != null) lines.push(`  pbpkg:y "${node.y}"^^xsd:decimal ;`);
    if (node.width != null) lines.push(`  pbpkg:width "${node.width}"^^xsd:decimal ;`);
    if (node.height != null) lines.push(`  pbpkg:height "${node.height}"^^xsd:decimal ;`);
    lines[lines.length - 1] = lines[lines.length - 1].replace(/ ;$/, " .");
    lines.push("");
  }

  for (const edge of flowEdges) {
    const fromIri = nodeIris.get(edge.from);
    const toIri = nodeIris.get(edge.to);
    const routeClass = routeTypeIri(edge.routeType);
    lines.push(`<${edge.iri}> a pbpkg:FlowEdge ;`);
    if (fromIri) lines.push(`  pbpkg:flowFrom <${fromIri}> ;`);
    if (toIri) lines.push(`  pbpkg:flowTo <${toIri}> ;`);
    if (routeClass) lines.push(`  pbpkg:routeType <${routeClass}> ;`);
    lines[lines.length - 1] = lines[lines.length - 1].replace(/ ;$/, " .");
    lines.push("");
  }

  return prefixBlock + lines.join("\n");
}

/**
 * @param {string} value
 */
function turtleString(value) {
  return JSON.stringify(String(value));
}

/**
 * @param {string} segment
 */
function encodeSegment(segment) {
  return encodeURIComponent(segment).replace(/%/g, "_");
}

/**
 * @param {object} layout
 * @param {string} filename
 */
export function downloadDiagramTtl(layout, filename = "pbpk-diagram.ttl") {
  const turtle = serializeDiagramToTurtle(layout);
  const blob = new Blob([turtle], { type: "text/turtle;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
