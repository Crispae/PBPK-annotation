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

const backendAssignment = {
  profileId: "minimal_or_sparse_pbpk",
  scaffold: "minimal_pbpk",
  description: "Assigned by mocked SHACL backend.",
  layout: { compact: true, scaleByVolume: false },
  routing: { elkRouting: false, fullGraphElk: false },
  matchedBy: ["MinimalPBPKModelShape"],
  source: "shacl",
  confidence: 0.95,
};

const layout = await layoutPBPK(graph, { layoutAssignment: backendAssignment });

console.log("template:", layout.template);
console.log("profile:", layout.profile?.id);
console.log("profile source:", layout.profile?.source);
console.log("routing:", layout.routing);

if (layout.template !== "minimal_pbpk") {
  console.error("FAIL: expected minimal_pbpk scaffold from backend override");
  process.exit(1);
}
if (layout.profile?.id !== "minimal_or_sparse_pbpk") {
  console.error("FAIL: expected minimal_or_sparse_pbpk profile from backend override");
  process.exit(1);
}
if (layout.profile?.source !== "shacl") {
  console.error("FAIL: expected profile source shacl");
  process.exit(1);
}
if (layout.routing?.elkRouting !== false) {
  console.error("FAIL: expected elkRouting false from backend override");
  process.exit(1);
}

console.log("OK");
