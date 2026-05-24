#!/usr/bin/env node
/** Headless browser screenshot of euromix layout. */
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const ttlPath = resolve(root, "..", "output", "euromix.ttl");
const outPath = resolve(root, "screenshots", "euromix.png");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

await page.goto("http://localhost:5174/");
const input = page.locator("#ttl-input");
await input.setInputFiles(ttlPath);
await page.waitForSelector("#paper-mount:not(.hidden)", { timeout: 15000 });

const stats = await page.locator("#model-stats").innerText();
const paths = await page.evaluate(() => {
  const pathEls = [...document.querySelectorAll(".joint-link .connection, .edge-path")];
  let nan = 0;
  let diagonal = 0;
  for (const p of pathEls) {
    const d = p.getAttribute("d") || "";
    if (d.includes("NaN")) nan += 1;
    const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
    for (let i = 0; i + 3 < nums.length; i += 2) {
      const dx = Math.abs(nums[i + 2] - nums[i]);
      const dy = Math.abs(nums[i + 3] - nums[i + 1]);
      if (dx > 1 && dy > 1) diagonal += 1;
    }
  }
  return { pathCount: pathEls.length, nanPaths: nan, diagonalSegments: diagonal };
});

console.log("Stats:", stats.replace(/\n/g, " | "));
console.log("Paths:", paths);

await page.screenshot({ path: outPath, fullPage: true });
console.log("Wrote", outPath);
await browser.close();

if (paths.nanPaths > 0 || paths.diagonalSegments > 0) process.exit(1);
