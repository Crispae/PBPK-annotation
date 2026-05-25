#!/usr/bin/env node
/** Probe rendered link path data to verify cubic corners are applied. */
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const ttlPath = resolve(root, "..", "output", "oral", "ttl", process.env.TTL || "Husoy.ttl");

const port = process.env.PORT || 5173;
const url = `http://localhost:${port}/`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

await page.goto(url);
const input = page.locator("#ttl-input");
await input.setInputFiles(ttlPath);
await page.waitForSelector("#paper-mount:not(.hidden)", { timeout: 15000 });
await page.waitForTimeout(800);

const data = await page.evaluate(() => {
  const links = [...document.querySelectorAll(".joint-type-standard-link, [model-id]")];
  const sample = [];
  let cubicCount = 0;
  let totalCount = 0;
  const allPaths = [...document.querySelectorAll("path[d]")];
  for (const p of allPaths) {
    const d = p.getAttribute("d") || "";
    if (!d || !d.startsWith("M")) continue;
    totalCount += 1;
    const hasCubic = /\bC\b/.test(d);
    if (hasCubic) cubicCount += 1;
    if (sample.length < 6) sample.push({ d: d.slice(0, 240), hasCubic, sel: p.getAttribute("joint-selector") });
  }
  return { totalCount, cubicCount, sample, linkCount: links.length };
});

console.log(JSON.stringify(data, null, 2));
await browser.close();
