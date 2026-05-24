#!/usr/bin/env node
/** Assert all edge paths use only horizontal/vertical segments. */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");

const { parseTtl } = await import("../src/parseTtl.js");
const { extractGraph } = await import("../src/extractGraph.js");
const { createLayout } = await import("../src/createLayout.js");
const { isOrthogonalPath } = await import("../src/geometry.js");

function segmentOverlaps(a, b) {
  const horiz = (s) => Math.abs(s[0].y - s[1].y) < 0.5;
  const segKey = (p, q) =>
    horiz([p, q])
      ? `h:${p.y.toFixed(0)}:${Math.min(p.x, q.x).toFixed(0)}-${Math.max(p.x, q.x).toFixed(0)}`
      : `v:${p.x.toFixed(0)}:${Math.min(p.y, q.y).toFixed(0)}-${Math.max(p.y, q.y).toFixed(0)}`;

  const keysA = [];
  for (let i = 0; i < a.length - 1; i += 1) keysA.push(segKey(a[i], a[i + 1]));

  for (let i = 0; i < b.length - 1; i += 1) {
    const key = segKey(b[i], b[i + 1]);
    if (keysA.includes(key)) return true;
  }
  return false;
}

const ttl = readFileSync(resolve(root, "output/euromix.ttl"), "utf-8");
const graph = extractGraph(parseTtl(ttl));
const layout = await createLayout(graph);

let bad = 0;
let overlaps = 0;
for (let i = 0; i < layout.edges.length; i += 1) {
  const pts = layout.edges[i].points || [];
  if (!isOrthogonalPath(pts)) bad += 1;
  for (let j = i + 1; j < layout.edges.length; j += 1) {
    if (segmentOverlaps(pts, layout.edges[j].points || [])) overlaps += 1;
  }
}

const venous = layout.nodes.find((n) => n.semanticRole === "venous");
const arterial = layout.nodes.find((n) => n.semanticRole === "arterial");
console.log("nodes:", layout.nodes.length, "edges:", layout.edges.length);
console.log("venous:", venous?.id, "arterial:", arterial?.id);
console.log("template:", layout.template, "displayMode:", layout.displayMode);
console.log("non-orthogonal edges:", bad);
console.log("shared segment overlaps:", overlaps);

if (bad > 0 || !venous || !arterial) process.exit(1);
console.log("OK");
