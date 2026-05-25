import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseTtl } from "../src/io/parseTtl.js";
import { extractGraph } from "../src/io/extractGraph.js";
import { layoutPBPK } from "../src/layout/engine.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ttlPath = join(root, "output/oral/ttl/Loccisano.ttl");
const text = readFileSync(ttlPath, "utf8");
const store = parseTtl(text);
const graph = extractGraph(store);
const layout = await layoutPBPK(graph);

console.log("template:", layout.template);
console.log("layoutMode:", layout.layoutMode);
console.log("profile:", layout.profile?.id);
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
console.log("OK");
