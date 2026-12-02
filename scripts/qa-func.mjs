/**
 * QA funcional: contraste real sobre el render, teclado, reduced-motion,
 * fallback sin WebGL2 y contexto perdido.
 *
 *   node scripts/qa-func.mjs [url]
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

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu", "--enable-unsafe-swiftshader"],
});

function lin(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function lum(r, g, b) {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(l1, l2) {
  const a = Math.max(l1, l2) + 0.05;
  const b = Math.min(l1, l2) + 0.05;
  return a / b;
}

/* ---------- 1. contraste sobre el render ---------- */
async function contrastCheck(viewport, dsf, preset) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
  if (preset) {
    await page.evaluate((p) => window.__gargantua.setPreset(p), preset);
  }
  await page.waitForTimeout(2500);
  // caja de cada bloque de texto
  const boxes = await page.evaluate(() => {
    const sel = [".chrome-tl h1", ".chrome-tl .u-descriptor", "#openPanel", "#resetView", ".chrome-bl", "#caption", "#hint", ".presets", ".chrome-br"];
    const out = [];
    for (const s of sel) {
      const el = document.querySelector(s);
      if (!el) continue;
      for (const node of el.querySelectorAll("h1,p,button,span")) {
        const r = node.getBoundingClientRect();
        if (r.width > 2 && r.height > 2) {
          out.push({ sel: s, x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(node).color });
        }
      }
      if (el.matches("h1,p")) {
        const r = el.getBoundingClientRect();
        out.push({ sel: s, x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(el).color });
      }
    }
    return out;
  });
  // fondo sin chrome
  await page.addStyleTag({ content: ".chrome{visibility:hidden!important}" });
  await page.waitForTimeout(150);
  const buf = await page.screenshot();
  fs.writeFileSync(path.join(OUT, `contrast-${viewport.width}.png`), buf);
  await ctx.close();

  // medir en Node con un decoder PNG (via sharp no disponible): usamos el meta
  // de PIL a traves de python para no anadir dependencias.
  fs.writeFileSync(path.join(OUT, `_boxes-${viewport.width}.json`), JSON.stringify({ boxes, dpr: dsf }));
}

await contrastCheck({ width: 1440, height: 900 }, 1, null);
await contrastCheck({ width: 390, height: 844 }, 2, null);

/* ---------- 2. teclado ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.focus("#scene");
  const before = await page.evaluate(() => window.__gargantua.stats());
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const paused = await page.getAttribute("#pauseBtn", "aria-pressed");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const resumed = await page.getAttribute("#pauseBtn", "aria-pressed");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("+");
  await page.waitForTimeout(600);
  const focusVisible = await page.evaluate(() => {
    const el = document.activeElement;
    return el ? el.id : null;
  });
  await page.keyboard.press("0");
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, "teclado.png") });
  console.log(
    `teclado: pausa=${paused} reanudar=${resumed} foco=${focusVisible} stats=${JSON.stringify(before)}`,
  );
  await ctx.close();
}

/* ---------- 3. reduced motion ---------- */
{
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const paused = await page.getAttribute("#pauseBtn", "aria-pressed");
  await page.click("#openPanel");
  await page.waitForTimeout(600);
  const resumeVisible = await page.isVisible("#resumeMotion");
  await page.screenshot({ path: path.join(OUT, "reduced-panel.png") });
  console.log(`reduced-motion: pausado al inicio=${paused} boton reanudar=${resumeVisible}`);
  await ctx.close();
}

/* ---------- 4. fallback sin WebGL2 ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (type === "webgl2" || type === "webgl") return null;
      return orig.call(this, type, ...rest);
    };
  });
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  const visible = await page.isVisible("#fallback");
  const poster = await page.isVisible("#fallbackPoster");
  await page.screenshot({ path: path.join(OUT, "fallback.png") });
  console.log(`fallback sin webgl2: visible=${visible} poster=${poster}`);
  await ctx.close();
}

/* ---------- 5. contexto perdido ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__gargantua?.ready?.(), null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const c = document.getElementById("scene");
    const ext = c.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    ext?.loseContext();
  });
  await page.waitForTimeout(800);
  const toast = await page.isVisible("#toast");
  await page.screenshot({ path: path.join(OUT, "context-lost.png") });
  console.log(`contexto perdido: toast=${toast}`);
  await ctx.close();
}

await browser.close();
