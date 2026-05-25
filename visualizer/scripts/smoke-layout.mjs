import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseTtl } from "../src/io/parseTtl.js";
import { extractGraph } from "../src/io/extractGraph.js";
import { layoutPBPK } from "../src/layout/engine.js";
import { fetchLayoutAssignment, toLayoutAssignmentOverride } from "../src/io/layoutAssignmentApi.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ttlPath = join(root, "output/oral/ttl/Loccisano.ttl");
const text = readFileSync(ttlPath, "utf8");
const store = parseTtl(text);
const graph = extractGraph(store);

const apiBase = process.env.LAYOUT_API_URL || process.env.VITE_LAYOUT_API_URL || "http://127.0.0.1:8000";
let layoutAssignment;
try {
  const response = await fetchLayoutAssignment(text, { baseUrl: apiBase });
  layoutAssignment = toLayoutAssignmentOverride(response.assignment);
} catch (error) {
  console.error(`FAIL: backend layout assignment required (${apiBase}).`);
  console.error(error instanceof Error ? error.message : error);
  console.error("Start the API: ./scripts/run_layout_api.sh");
  process.exit(1);
}

const layout = await layoutPBPK(graph, { layoutAssignment });

console.log("template:", layout.template);
console.log("layoutMode:", layout.layoutMode);
console.log("profile:", layout.profile?.id);
console.log("profile source:", layout.profile?.source);
console.log("routing:", layout.routing);

const positions = new Set();
for (const n of layout.nodes) {
  console.log(`${n.id}: x=${n.x} y=${n.y} role=${n.role}`);
  positions.add(`${n.x},${n.y}`);
}

if (positions.size !== layout.nodes.length) {
  console.error("FAIL: duplicate positions detected");
  process.exit(1);
}
if (layout.layoutMode !== "schematic") {
  console.error("FAIL: expected schematic layout mode");
  process.exit(1);
}
if (layout.profile?.id !== "minimal_or_sparse_pbpk") {
  console.error("FAIL: expected minimal_or_sparse_pbpk from backend assignment");
  process.exit(1);
}
console.log("OK");
