#!/usr/bin/env node
/**
 * Verify that the PBPKG registry exposes a non-empty diagram-layout
 * vocabulary (centerBands, regions, roleToBand, scaffoldLayout) and that
 * every mapped PBPKO compartment resolves to a band and a region.
 *
 * Run after `python3 scripts/build_pbpkg_registry.py`:
 *   node visualizer/scripts/verify-bands.mjs
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const registryPath = resolve(root, "visualizer/public/pbpkg-registry.json");

const registry = JSON.parse(readFileSync(registryPath, "utf-8"));

/** @type {string[]} */
const failures = [];

function require(condition, message) {
  if (!condition) failures.push(message);
}

require(Array.isArray(registry.centerBands) && registry.centerBands.length > 0, "centerBands empty");
require(Array.isArray(registry.regions) && registry.regions.length > 0, "regions empty");
require(registry.scaffoldLayout && registry.scaffoldLayout.defaults, "scaffoldLayout.defaults missing");

const bandKeys = new Set((registry.centerBands || []).map((b) => b.key));
const regionKeys = new Set((registry.regions || []).map((r) => r.key));

for (const required of ["upper", "cardio", "portal_group", "hepatic", "systemic", "excretion"]) {
  require(bandKeys.has(required), `band missing: ${required}`);
}

for (const required of [
  "venous_column",
  "arterial_column",
  "lung_region",
  "organ_stack",
  "portal_block",
  "excretion_region",
]) {
  require(regionKeys.has(required), `region missing: ${required}`);
}

// roleToBand must cover every role except venous/arterial (which live in
// the side blood columns).
const sideRoles = new Set(["venous", "arterial"]);
for (const role of Object.keys(registry.roleIris || {})) {
  if (sideRoles.has(role)) continue;
  require(
    typeof (registry.roleToBand || {})[role] === "string",
    `roleToBand missing for role=${role}`
  );
}

// Every layout role must resolve to a region.
for (const role of Object.keys(registry.roleIris || {})) {
  require(
    typeof (registry.roleToRegion || {})[role] === "string",
    `roleToRegion missing for role=${role}`
  );
}

// CSV band values must use known band keys.
for (const [pbpko, band] of Object.entries(registry.pbpkoBand || {})) {
  require(bandKeys.has(band), `pbpkoBand[${pbpko}]=${band} not in centerBands`);
}

// Every mapped PBPKO class must resolve to a band (either CSV or role default).
for (const [pbpko, role] of Object.entries(registry.roles || {})) {
  if (sideRoles.has(role)) continue;
  const band = registry.pbpkoBand?.[pbpko] || registry.roleToBand?.[role];
  require(band && bandKeys.has(band), `no band resolved for ${pbpko} (role=${role})`);
}

// Every mapped PBPKO class must resolve to a region.
for (const [pbpko, role] of Object.entries(registry.roles || {})) {
  const region = registry.pbpkoRegion?.[pbpko] || registry.roleToRegion?.[role];
  require(region && regionKeys.has(region), `no region resolved for ${pbpko} (role=${role})`);
}

// Scaffold layout must have a regionOrder for every scaffold.
for (const scaffoldKey of Object.keys(registry.scaffoldIris || {})) {
  const order = registry.scaffoldLayout?.scaffolds?.[scaffoldKey]?.regionOrder;
  require(Array.isArray(order) && order.length > 0, `regionOrder missing for ${scaffoldKey}`);
}

if (failures.length) {
  console.error("verify-bands failed:");
  for (const f of failures) console.error("  -", f);
  process.exit(1);
}

console.log("verify-bands OK");
console.log(
  `  bands=${registry.centerBands.length}, regions=${registry.regions.length}, scaffolds=${Object.keys(
    registry.scaffoldLayout.scaffolds || {}
  ).length}`
);
console.log(`  roles=${Object.keys(registry.roleIris || {}).length}, pbpkoBand=${Object.keys(registry.pbpkoBand || {}).length}`);
