/**
 * Captura video por secuencia de screenshots (mas robusto que recordVideo en
 * este entorno) y lo ensambla con ffmpeg.
 *   node scripts/capture-video.mjs [url]
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const URL = process.argv[2] || "http://localhost:4173/";
const OUT = path.resolve("shots");
const FR = path.resolve("out/frames");
const FFMPEG = "C:/Users/Pc/Downloads/ffmpeg-8.0.1-essentials_build/bin/ffmpeg.exe";
fs.rmSync(FR, { recursive: true, force: true });
fs.mkdirSync(FR, { recursive: true });

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--hide-scrollbars"],
});

async function seq(prefix, frames, w, h, ascii) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
  await page.waitForTimeout(3000);
  if (ascii) {
    await page.click("#asciiBtn");
    await page.waitForTimeout(1500);
  }
  await page.mouse.move(w / 2, h * 0.5);
  for (let i = 0; i < frames; i++) {
    await page.screenshot({ path: path.join(FR, `${prefix}${String(i).padStart(4, "0")}.png`) });
  }
  await ctx.close();
}

await seq("a", 110, 1280, 720, false);
await seq("s", 60, 1280, 720, true);
await browser.close();
console.log("frames ok");

const run = (args) => {
  try {
    execFileSync(FFMPEG, args, { stdio: "pipe" });
  } catch (e) {
    console.log("ffmpeg err", String(e).slice(0, 200));
  }
};
run(["-y", "-framerate", "12", "-i", path.join(FR, "a%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(OUT, "anim.mp4")]);
run(["-y", "-framerate", "12", "-i", path.join(FR, "a%04d.png"), "-vf", "fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", path.join(OUT, "anim.gif")]);
run(["-y", "-framerate", "10", "-i", path.join(FR, "s%04d.png"), "-vf", "fps=10,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=24[p];[b][p]paletteuse", path.join(OUT, "anim-ascii.gif")]);
for (const f of ["anim.mp4", "anim.gif", "anim-ascii.gif"]) {
  const p = path.join(OUT, f);
  if (fs.existsSync(p)) console.log(f, (fs.statSync(p).size / 1e6).toFixed(2), "MB");
}
