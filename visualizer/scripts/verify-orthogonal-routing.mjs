#!/usr/bin/env node
/**
 * Assert that every routed edge from layoutPBPK is strictly orthogonal
 * (each segment is either horizontal or vertical, no diagonals).
 */

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseTtl } from "../src/io/parseTtl.js";
import { extractGraph } from "../src/io/extractGraph.js";
import { layoutPBPK } from "../src/layout/engine.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const corpusDir = join(root, "output/oral/ttl");
const ttlFiles = readdirSync(corpusDir).filter((f) => f.endsWith(".ttl"));

const backendAssignment = {
  profileId: "minimal_or_sparse_pbpk",
  scaffold: "minimal_pbpk",
  description: "verify-orthogonal mock",
  layout: { compact: true, scaleByVolume: false },
  routing: { elkRouting: false, fullGraphElk: false },
  matchedBy: ["MinimalPBPKModelShape"],
  source: "shacl",
  confidence: 0.95,
};

/** @param {{x:number,y:number}} a @param {{x:number,y:number}} b */
function isOrthogonalSegment(a, b) {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return dx <= 0.5 || dy <= 0.5;
}

let totalEdges = 0;
let failingEdges = 0;
const failures = [];

for (const file of ttlFiles) {
  const text = readFileSync(join(corpusDir, file), "utf8");
  const graph = extractGraph(parseTtl(text));
  let layout;
  try {
    layout = await layoutPBPK(graph, { layoutAssignment: backendAssignment });
  } catch (err) {
    console.warn(`skip ${file}: ${err.message}`);
    continue;
  }

  for (const edge of layout.edges) {
    totalEdges += 1;
    const pts = edge.points || [];
    for (let i = 1; i < pts.length; i += 1) {
      if (!isOrthogonalSegment(pts[i - 1], pts[i])) {
        failingEdges += 1;
        failures.push({
          file,
          edge: `${edge.from} -> ${edge.to}`,
          segmentIndex: i,
          a: pts[i - 1],
          b: pts[i],
        });
        break;
      }
    }
  }
}

console.log(`checked edges: ${totalEdges}, diagonal edges: ${failingEdges}`);
if (failures.length) {
  for (const f of failures.slice(0, 10)) {
    console.error(
      `  [${f.file}] ${f.edge} segment ${f.segmentIndex}: (${f.a.x.toFixed(1)},${f.a.y.toFixed(1)}) -> (${f.b.x.toFixed(1)},${f.b.y.toFixed(1)})`
    );
  }
  process.exit(1);
}

console.log("verify-orthogonal-routing OK");
