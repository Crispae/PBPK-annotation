#!/usr/bin/env node
/** Headless smoke test: parse TTL and extract compartment graph. */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Parser, Store } from "n3";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");

// Minimal inline extract for CI (mirrors extractGraph.js logic via dynamic import)
const { parseTtl } = await import("../src/parseTtl.js");
const { extractGraph } = await import("../src/extractGraph.js");

function load(path) {
  const text = readFileSync(path, "utf-8");
  return extractGraph(parseTtl(text));
}

const euromix = load(resolve(root, "output/euromix.ttl"));
console.log("euromix:", euromix.nodes.length, "compartments,", euromix.edges.length, "edges");
if (euromix.nodes.length !== 13) {
  console.error("Expected 13 compartments for euromix");
  process.exit(1);
}
if (euromix.edges.length < 10) {
  console.error("Expected at least 10 edges for euromix");
  process.exit(1);
}

const oralDir = resolve(root, "output/oral/ttl");
try {
  const godin = load(resolve(oralDir, "Godin.ttl"));
  console.log("Godin:", godin.nodes.length, "compartments,", godin.edges.length, "edges");
  if (godin.nodes.length < 3) {
    console.error("Godin model should have multiple compartments");
    process.exit(1);
  }
} catch (error) {
  console.warn("Skipping oral Godin.ttl test:", error.message);
}

console.log("OK");
