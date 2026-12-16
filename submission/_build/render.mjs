// Renders every slide in composer.html to an exact-size PNG with headless Chromium (Playwright).
// Adapted from hackathon-kit/templates/devpost: each slide states its own size in window.SIZES.
//
//   NODE_PATH=<any folder whose node_modules has playwright> node render.mjs <outDir> [slideKey ...]
//
// No slide keys renders all of them. Each slide is written to <outDir>/<slideKey>.png.
// Exits 1 if any text spills out of its box or the slide, or a file is over the size limit.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Playwright is resolved from NODE_PATH first, then from this folder.
const require = createRequire(path.join(process.env.NODE_PATH || HERE, "noop.js"));
const { chromium } = require("playwright");

const PAGE = pathToFileURL(path.join(HERE, "composer.html")).href;
const [outDir, ...wanted] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: node render.mjs <outDir> [slideKey ...]");
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

let bad = 0;
const fail = (...m) => { bad++; console.error(...m); };
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 2400, height: 1600 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
// Any missing image or font shows up here instead of as a quietly broken slide.
page.on("console", (m) => { if (m.type() === "error") fail("console:", m.text()); });
page.on("pageerror", (e) => fail("pageerror:", e.message));
page.on("requestfailed", (r) => fail("failed:", r.url()));

await page.goto(PAGE);
await page.waitForFunction(() => Array.isArray(window.SLIDES), null, { timeout: 30000 });
const all = await page.evaluate(() => window.SLIDES);
const sizes = await page.evaluate(() => window.SIZES);

for (const key of wanted.length ? wanted : all) {
  const [width, height] = sizes[key] || [2400, 1600];
  await page.setViewportSize({ width, height });
  // about:blank first, so a hash-only change still reloads the page and READY starts false.
  await page.goto("about:blank");
  await page.goto(PAGE + "#" + key);
  await page.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  // Screenshot crops hide their overflow on purpose; everything else must fit.
  const spills = await page.evaluate(([W, H]) => [...document.querySelectorAll("#stage *")].flatMap((el) => {
    if (el.closest(".shot") || el.closest("svg")) return [];
    const r = el.getBoundingClientRect();
    const out = r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1;
    const inner = el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).display !== "inline";
    // Boxes with a set height must hold their text, with some room left at the bottom.
    const last = el.style.height && el.lastElementChild;
    const tall = last && el.id !== "stage" && last.getBoundingClientRect().bottom > r.bottom - 10;
    return out || inner || tall ? [`${el.className || el.tagName}: ${el.textContent.trim().slice(0, 50)}`] : [];
  }), [width, height]);
  for (const s of spills) fail("spill", key, s);
  const out = path.join(outDir, key + ".png");
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width, height } });
  const mb = fs.statSync(out).size / 1048576;
  // Devpost takes 5 MB per image, YouTube 2 MB per thumbnail.
  const limit = key.startsWith("youtube") ? 2 : 5;
  if (mb > limit) fail("too big", key, mb.toFixed(1));
  console.log("ok", key, `${width}x${height}`, `${mb.toFixed(2)} MB`);
}
await browser.close();
process.exit(bad ? 1 : 0);
