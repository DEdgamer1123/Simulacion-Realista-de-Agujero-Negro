/**
 * Captura poster.webp (1600x900) y og.webp (1200x630) del render real.
 *
 *   npm run dev   (en otra terminal)
 *   node scripts/capture-poster.mjs [url]
 *
 * Usa la API __gargantua.capture() que dibuja un frame determinista con el
 * preset Pelicula, la camara por defecto y t = 0, y devuelve el PNG del
 * framebuffer real (no una ilustracion aparte).
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const URL = process.argv[2] || "http://localhost:5173/";
const CHROME =
  process.env.CHROME_PATH ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe",
   "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--enable-unsafe-swiftshader"],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("console", (m) => {
  if (m.type() === "error") console.log("console.error:", m.text());
});
await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
await page.waitForTimeout(1500);

fs.mkdirSync("out", { recursive: true });

async function grab(w, h, name) {
  const dataUrl = await page.evaluate(
    ([ww, hh]) => window.__gargantua.capture(ww, hh, 0, "film"),
    [w, h],
  );
  if (!dataUrl || !dataUrl.startsWith("data:image/png")) throw new Error("captura vacia");
  const buf = Buffer.from(dataUrl.split(",")[1], "base64");
  fs.writeFileSync(path.join("out", `${name}.png`), buf);
  return buf.length;
}

const p1 = await grab(1600, 900, "poster-1600x900");
console.log("poster png", (p1 / 1e6).toFixed(2), "MB");
const p2 = await grab(1600, 840, "og-1600x840");
console.log("og png", (p2 / 1e6).toFixed(2), "MB");

await browser.close();

// conversion a webp con Python/PIL
const py = `
from PIL import Image
im = Image.open('out/poster-1600x900.png').convert('RGB')
im.save('public/poster.webp', quality=88, method=6)
og = Image.open('out/og-1600x840.png').convert('RGB').resize((1200, 630), Image.LANCZOS)
og.save('public/og.webp', quality=88, method=6)
im.resize((800, 450), Image.LANCZOS).save('out/poster-preview.png')
import os
for f in ['public/poster.webp', 'public/og.webp']:
    print(f, round(os.path.getsize(f) / 1e3, 1), 'KB')
`;
fs.writeFileSync("out/_conv.py", py);
console.log(execFileSync("python", ["out/_conv.py"], { encoding: "utf8" }));
