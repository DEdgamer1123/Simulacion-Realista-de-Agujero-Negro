/** Captura la vista ASCII con el preset Schwarzschild (a=0) para el README. */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--hide-scrollbars"],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto("http://localhost:4173/", { waitUntil: "commit", timeout: 120000 });
await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 120000 });
await page.waitForTimeout(1800);
await page.mouse.move(720, 450);
await page.evaluate(() => window.__gargantua.setPreset("schwarz"));
await page.waitForTimeout(1800);
await page.click("#asciiBtn");
await page.waitForTimeout(1800);
await page.screenshot({ path: "shots/ascii-schwarz.png" });
await browser.close();

const py = `
from PIL import Image
im = Image.open('shots/ascii-schwarz.png').convert('RGB')
im.thumbnail((1500,1500), Image.LANCZOS)
im.save('docs/ascii.webp', 'WEBP', quality=88, method=6)
print(im.size)
`;
fs.writeFileSync("out/_ascii_schwarz.py", py);
console.log(execFileSync("python", ["out/_ascii_schwarz.py"], { encoding: "utf8" }));
