/**
 * Benchmark robusto: 3 repeticiones por configuracion, se reporta la mejor
 * mediana (la maquina tiene contencion variable: iGPU compartida con el SO).
 *   node scripts/bench2.mjs [url]
 */
import { chromium } from "playwright-core";
import fs from "node:fs";

const URL = process.argv[2] || "http://localhost:5173/";
const CHROME =
  process.env.CHROME_PATH ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe",
   "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--disable-background-timer-throttling"],
});

const configs = [
  ["1440x900 dpr1.5 (auto)", { width: 1440, height: 900 }, 1.5, ""],
  ["1440x900 dpr1.5 scale=0.7 steps=120", { width: 1440, height: 900 }, 1.5, "?scale=0.7&steps=120"],
  ["1440x900 dpr1.5 scale=0.55 steps=96", { width: 1440, height: 900 }, 1.5, "?scale=0.55&steps=96"],
  ["768x1024 dpr1 (auto)", { width: 768, height: 1024 }, 1, ""],
  ["390x844 dpr2 (auto)", { width: 390, height: 844 }, 2, ""],
];

for (const [name, vp, dsf, qs] of configs) {
  const runs = [];
  for (let r = 0; r < 3; r++) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dsf });
    const page = await ctx.newPage();
    await page.goto(URL + qs, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
    await page.waitForTimeout(7000);
    const res = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const t = [];
          let last = performance.now();
          let n = 0;
          const tick = (now) => {
            t.push(now - last);
            last = now;
            if (++n < 150) requestAnimationFrame(tick);
            else {
              t.sort((a, b) => a - b);
              resolve({ med: t[Math.floor(t.length / 2)], stats: window.__gargantua.stats() });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    runs.push(res);
    await ctx.close();
  }
  runs.sort((a, b) => a.med - b.med);
  const best = runs[0];
  console.log(
    `${name}: ${(1000 / best.med).toFixed(0)} fps (${best.med.toFixed(1)} ms) · steps ${best.stats.steps} · scale ${best.stats.scale}`,
  );
}

await browser.close();
