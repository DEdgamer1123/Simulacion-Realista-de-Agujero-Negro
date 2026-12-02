/** Video del TDE: 58 s de timeline -> ~20 s @ 12 fps. */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const FFMPEG = "C:/Users/Pc/Downloads/ffmpeg-8.0.1-essentials_build/bin/ffmpeg.exe";
const FR = path.resolve("out/tde");
fs.rmSync(FR, { recursive: true, force: true });
fs.mkdirSync(FR, { recursive: true });

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--hide-scrollbars"],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
await page.goto("http://localhost:4173/", { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
await page.waitForTimeout(2500);
await page.mouse.move(640, 360);
await page.evaluate(() => window.__gargantua.setPreset("star"));

const t0 = Date.now();
let i = 0;
while (Date.now() - t0 < 58000) {
  await page.screenshot({ path: path.join(FR, `f${String(i).padStart(4, "0")}.png`) });
  i++;
  const target = t0 + i * 220;
  const wait = target - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
}
const st = await page.evaluate(() => window.__gargantua.tdeDbg());
console.log("frames", i, "t", st.t.toFixed(1), st.phase);
await browser.close();

const run = (args) => {
  try {
    execFileSync(FFMPEG, args, { stdio: "pipe" });
  } catch (e) {
    console.log("ffmpeg err", String(e).slice(0, 300));
  }
};
run([
  "-y", "-framerate", "12", "-i", path.join(FR, "f%04d.png"),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-movflags", "+faststart",
  path.resolve("shots/tde.mp4"),
]);
const p = path.resolve("shots/tde.mp4");
console.log("tde.mp4", fs.existsSync(p) ? (fs.statSync(p).size / 1e6).toFixed(2) + " MB" : "missing");
