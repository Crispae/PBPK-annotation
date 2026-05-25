#!/usr/bin/env node
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const ttlName = process.env.TTL || "Deepika.ttl";
const ttlPath = resolve(root, "..", "output", "oral", "ttl", ttlName);
const outPath = resolve(root, "screenshots", `streamlined-${ttlName.replace(/\.ttl$/, "")}.png`);

const port = process.env.PORT || 5173;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

await page.goto(`http://localhost:${port}/`);
await page.locator("#ttl-input").setInputFiles(ttlPath);
await page.waitForSelector("#paper-mount:not(.hidden)", { timeout: 15000 });
await page.waitForTimeout(1000);

const zoomTimes = Number(process.env.ZOOM || 0);
for (let i = 0; i < zoomTimes; i += 1) {
  await page.locator("button:has-text('+')").click();
  await page.waitForTimeout(50);
}
await page.screenshot({ path: outPath, fullPage: false });
console.log("Wrote", outPath);
await browser.close();
