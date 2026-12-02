/**
 * QA visual con Chrome real (playwright-core + Chrome instalado).
 *
 *   npm run dev            (en otra terminal)
 *   node scripts/qa.mjs [url]
 *
 * Guarda screenshots en shots/ y devuelve logs de consola + fps.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const URL = process.argv[2] || "http://localhost:5173/";
const OUT = path.resolve("shots");
fs.mkdirSync(OUT, { recursive: true });

const CHROME =
  process.env.CHROME_PATH ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe",
   "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

const args = [
  "--use-angle=d3d11",
  "--enable-gpu",
  "--ignore-gpu-blocklist",
  "--enable-unsafe-swiftshader",
  "--disable-features=CalculateNativeWinOcclusion",
];

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args });

async function shot(name, viewport, opts = {}) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: opts.dpr ?? 1,
    reducedMotion: opts.reduced ? "reduce" : "no-preference",
    hasTouch: opts.touch ?? false,
    isMobile: opts.touch ?? false,
  });
  const page = await ctx.newPage();
  const logs = [];
  page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 60000 });
  await page.waitForTimeout(opts.wait ?? 5200);
  if (opts.preset) {
    await page.evaluate((p) => window.__gargantua.setPreset(p), opts.preset);
    await page.waitForTimeout(1400);
  }
  if (opts.openPanel) {
    await page.click("#openPanel");
    await page.waitForTimeout(900);
  }
  const stats = await page.evaluate(() => window.__gargantua?.stats?.());
  await page.mouse.move(viewport.width / 2, viewport.height * 0.45);
  await page.waitForTimeout(420);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`✓ ${name}`, JSON.stringify(stats));
  if (logs.length) console.log("  logs:", logs.slice(0, 8).join(" | "));
  await ctx.close();
  return stats;
}

const which = process.argv[3] || "all";

if (which === "all" || which === "desktop") {
  await shot("desktop-1440x900", { width: 1440, height: 900 }, { dpr: 1.5 });
}
if (which === "all" || which === "real") {
  await shot("desktop-real", { width: 1440, height: 900 }, { dpr: 1.5, preset: "real" });
}
if (which === "all" || which === "schwarz") {
  await shot("desktop-schwarz", { width: 1440, height: 900 }, { dpr: 1.5, preset: "schwarz" });
}
if (which === "all" || which === "panel") {
  await shot("desktop-panel", { width: 1440, height: 900 }, { dpr: 1.5, openPanel: true });
}
if (which === "all" || which === "tablet") {
  await shot("tablet-768x1024", { width: 768, height: 1024 }, { dpr: 1, touch: true });
}
if (which === "all" || which === "mobile") {
  await shot("mobile-390x844", { width: 390, height: 844 }, { dpr: 2, touch: true });
}
if (which === "all" || which === "reduced") {
  await shot("reduced-motion", { width: 1440, height: 900 }, { reduced: true });
}

await browser.close();
