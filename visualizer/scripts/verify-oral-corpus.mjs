#!/usr/bin/env node
/** Corpus-wide layout verifier for oral TTL + euromix (strict ontology mode). */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");

const { parseTtl } = await import("../src/parseTtl.js");
const { extractGraph } = await import("../src/extractGraph.js");
const { assignSemanticRoles, countUnmappedRoles } = await import("../src/semanticRole.js");
const { createLayout } = await import("../src/createLayout.js");

const oralDir = resolve(root, "output/oral/ttl");
const euromixPath = resolve(root, "output/euromix.ttl");
const auditPath = resolve(root, "output/oral/layout_audit.csv");

/** @type {Array<{file:string, compartments:number, edges:number, unmapped:number, scaffold:string, layoutMode:string, error:string}>} */
const rows = [];
let failures = 0;

const ttlFiles = [
  ...readdirSync(oralDir)
    .filter((f) => f.endsWith(".ttl"))
    .map((f) => resolve(oralDir, f)),
  euromixPath,
];

for (const filePath of ttlFiles) {
  const name = basename(filePath);
  /** @type {{file:string, compartments:number, edges:number, unmapped:number, scaffold:string, layoutMode:string, error:string}} */
  const row = {
    file: name,
    compartments: 0,
    edges: 0,
    unmapped: 0,
    scaffold: "",
    layoutMode: "",
    error: "",
  };

  try {
    const ttl = readFileSync(filePath, "utf-8");
    const graph = extractGraph(parseTtl(ttl));
    row.compartments = graph.nodes.length;
    row.edges = graph.edges.length;

    const roleNodes = assignSemanticRoles(graph.nodes);
    row.unmapped = countUnmappedRoles(roleNodes);

    const layout = await createLayout(graph, { orthogonalOnly: true });
    row.scaffold = layout.template || "";
    row.layoutMode = layout.layoutMode || "";

    if (row.unmapped > 0) {
      failures += 1;
      row.error = `unmapped_roles=${row.unmapped}`;
    }
  } catch (error) {
    failures += 1;
    row.error = error instanceof Error ? error.message : String(error);
  }

  rows.push(row);
  const status = row.error ? "FAIL" : "OK";
  console.log(`${status} ${name} compartments=${row.compartments} unmapped=${row.unmapped} scaffold=${row.scaffold}`);
}

mkdirSync(dirname(auditPath), { recursive: true });
const header = "file,compartments,edges,unmapped,scaffold,layout_mode,error\n";
const body = rows
  .map((r) =>
    [r.file, r.compartments, r.edges, r.unmapped, r.scaffold, r.layoutMode, csvEscape(r.error)].join(",")
  )
  .join("\n");
writeFileSync(auditPath, header + body + "\n", "utf-8");

console.log(`\nWrote ${auditPath}`);
console.log(`Models: ${rows.length}, failures: ${failures}`);

if (failures > 0) {
  process.exit(1);
}

/**
 * @param {string} value
 */
function csvEscape(value) {
  if (!value) return "";
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}
