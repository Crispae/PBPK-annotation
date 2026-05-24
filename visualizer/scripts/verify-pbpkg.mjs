#!/usr/bin/env node
/** Smoke test: PBPKG registry role resolution and diagram TTL export. */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");

const { parseTtl } = await import("../src/parseTtl.js");
const { extractGraph } = await import("../src/extractGraph.js");
const { assignSemanticRoles } = await import("../src/semanticRole.js");
const { createLayout } = await import("../src/createLayout.js");
const { serializeDiagramToTurtle } = await import("../src/serializeDiagram.js");
const { getPbpkgRegistry, roleForOntologyClass } = await import("../src/pbpkgRegistry.js");

const registry = getPbpkgRegistry();
if (!registry.roles.PBPKO_00561 || registry.roles.PBPKO_00561 !== "venous") {
  console.error("Registry missing venous blood mapping for PBPKO_00561");
  process.exit(1);
}
if (!registry.roles.PBPKO_00552 || registry.roles.PBPKO_00552 !== "arterial") {
  console.error("Registry missing arterial blood mapping for PBPKO_00552");
  process.exit(1);
}

const euromixPath = resolve(root, "output/euromix.ttl");
const ttl = readFileSync(euromixPath, "utf-8");
const graph = extractGraph(parseTtl(ttl));
const roleNodes = assignSemanticRoles(graph.nodes);

const venous = roleNodes.find((n) => n.id === "Ven" || n.id === "ven");
const arterial = roleNodes.find((n) => n.id === "Art" || n.id === "art");
const lung = roleNodes.find((n) => n.id === "Air" || n.id === "air" || n.id === "lung");

if (venous?.ontologyClass && roleForOntologyClass(venous.ontologyClass) !== "venous") {
  console.warn("Venous node role from registry:", roleForOntologyClass(venous.ontologyClass));
}
if (arterial?.ontologyClass && roleForOntologyClass(arterial.ontologyClass) !== "arterial") {
  console.warn("Arterial node role from registry:", roleForOntologyClass(arterial.ontologyClass));
}

const hasVenousRole = roleNodes.some((n) => n.semanticRole === "venous");
const hasArterialRole = roleNodes.some((n) => n.semanticRole === "arterial");
if (!hasVenousRole || !hasArterialRole) {
  console.error("Expected venous and arterial semantic roles in euromix layout roles");
  process.exit(1);
}

const layout = await createLayout(graph);
const diagramTtl = serializeDiagramToTurtle(layout);
const tripleHints = [
  "pbpkg:DiagramView",
  "pbpkg:CompartmentNode",
  "pbpkg:FlowEdge",
  "pbpkg:hasSemanticRole",
  "pbpkg:depicts",
];
for (const hint of tripleHints) {
  if (!diagramTtl.includes(hint)) {
    console.error(`Diagram TTL missing expected term: ${hint}`);
    process.exit(1);
  }
}

const nodeCount = layout.nodes.filter((n) => !n.layoutHidden).length;
if ((diagramTtl.match(/pbpkg:CompartmentNode/g) || []).length !== nodeCount) {
  console.error(`Expected ${nodeCount} compartment nodes in diagram TTL`);
  process.exit(1);
}

console.log("PBPKG registry:", Object.keys(registry.roles).length, "role mappings");
console.log("euromix roles: venous=", hasVenousRole, "arterial=", hasArterialRole, "lung=", Boolean(lung));
console.log("diagram TTL length:", diagramTtl.length, "chars");
console.log("OK");
