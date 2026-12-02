/** Fases finales del TDE (espera por t del modelo, no por reloj) + ASCII. */
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--hide-scrollbars"],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
await page.goto("http://localhost:4173/", { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
await page.waitForTimeout(2200);
await page.mouse.move(720, 450);
await page.evaluate(() => window.__gargantua.setPreset("star"));

const shots = [
  [3.5, "tde-orbit"],
  [9.2, "tde-orbit2"],
  [11.6, "tde-disruption"],
  [17.5, "tde-stream"],
  [22.5, "tde-stream2"],
  [29.5, "tde-accretion"],
  [45, "tde-engulfed"],
];

async function until(t) {
  await page.waitForFunction((tt) => window.__gargantua.tdeDbg().t >= tt, t, { timeout: 120000 });
}

for (const [t, name] of shots) {
  await until(t);
  const st = await page.evaluate(() => {
    const d = window.__gargantua.tdeDbg();
    const s = window.__gargantua.stats();
    return { t: +d.t.toFixed(1), n: d.n, fps: Math.round(1000 / s.medianMs) };
  });
  console.log(name, JSON.stringify(st));
  await page.screenshot({ path: `shots/${name}.png` });
  if (name === "tde-stream2") {
    await page.click("#asciiBtn");
    await page.waitForTimeout(1800);
    await page.screenshot({ path: "shots/ascii-tde.png" });
    await page.click("#asciiBtn");
    await page.waitForTimeout(600);
  }
}
await browser.close();
console.log("done");
