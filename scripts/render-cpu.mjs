/**
 * Render de referencia en CPU (float64) para validar la fisica y la composicion
 * antes de portar al shader. No es la app: es el banco de pruebas.
 *
 *   node scripts/render-cpu.mjs --preset film --w 640 --h 360 --out out/film.png
 */
import fs from "node:fs";
import path from "node:path";
import {
  traceRay, initialState, cameraBasis, pixelDir, localComponents,
  horizon, isco, diskTemp, blackbodyLinear, diskTexture, redshift, T_REF,
} from "./geodesic.mjs";
import { traceKerr } from "./trace-kerk.mjs";
import { writePNG } from "./png.mjs";

const DEG = Math.PI / 180;

export const PRESETS = {
  film: { a: 0.6, rin: 9.26, rout: 18.7, tMode: "uniform", tPeak: 4500, doppler: false, exposure: 1.0 },
  real: { a: 0.998, rin: null, rout: 12, tMode: "profile", tPeak: 8000, doppler: true, exposure: 0.42 },
  schwarz: { a: 0.0, rin: 9.26, rout: 18.7, tMode: "uniform", tPeak: 4500, doppler: false, exposure: 1.0 },
};

/* ---------- cielo ---------- */

export function loadHDR(file) {
  const buf = fs.readFileSync(file);
  // header
  let p = 0;
  let line = "";
  while (true) {
    line = "";
    while (buf[p] !== 0x0a) line += String.fromCharCode(buf[p++]);
    p++;
    if (line === "") break;
  }
  line = "";
  while (buf[p] !== 0x0a) line += String.fromCharCode(buf[p++]);
  p++;
  const m = /-Y (\d+) \+X (\d+)/.exec(line);
  const h = +m[1], w = +m[2];
  const data = new Float32Array(w * h * 3);
  const scan = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (buf[p] === 2 && buf[p + 1] === 2 && ((buf[p + 2] << 8) | buf[p + 3]) === w) {
      p += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < w) {
          const n = buf[p++];
          if (n > 128) {
            const v = buf[p++];
            for (let k = 0; k < n - 128; k++) scan[(x++) * 4 + c] = v;
          } else {
            for (let k = 0; k < n; k++) scan[(x++) * 4 + c] = buf[p++];
          }
        }
      }
    } else {
      throw new Error("HDR sin RLE: no soportado en el preview");
    }
    for (let x = 0; x < w; x++) {
      const e = scan[x * 4 + 3];
      const f = e ? Math.pow(2, e - 136) : 0;
      const o = (y * w + x) * 3;
      data[o] = scan[x * 4] * f;
      data[o + 1] = scan[x * 4 + 1] * f;
      data[o + 2] = scan[x * 4 + 2] * f;
    }
  }
  return { w, h, data };
}

export function sampleSky(sky, th, ph, rot = 0.28) {
  let u = 0.5 - ph / (2 * Math.PI) + rot;
  u = u - Math.floor(u);
  let v = th / Math.PI;
  v = Math.min(0.999999, Math.max(0, v));
  const x = u * sky.w - 0.5;
  const y = v * sky.h - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const g = (xx, yy, c) => sky.data[((yy % sky.h + sky.h) % sky.h * sky.w + (xx % sky.w + sky.w) % sky.w) * 3 + c];
  let r = 0, gg = 0, b = 0;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const wgt = (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
      r += g(x0 + i, y0 + j, 0) * wgt;
      gg += g(x0 + i, y0 + j, 1) * wgt;
      b += g(x0 + i, y0 + j, 2) * wgt;
    }
  return [r, gg, b];
}

/* ---------- tonemap ---------- */

export function aces(x) {
  const a = 0.0245786, b = 0.000090537, c = 0.983729, d = 0.432951, e = 0.238081;
  return (x * (x + a) - b) / (x * (c * x + d) + e);
}

export function tonemap(c) {
  // ACES fitted (Stephen Hill) sobre el vector
  const m1 = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777];
  const m2 = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
  const ap = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
  let v = ap(m1, c).map(aces);
  v = ap(m2, v).map((x) => Math.min(1, Math.max(0, x)));
  return v;
}

export function linearToSrgb(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/* ---------- render ---------- */

export function renderFrame(opts) {
  const {
    preset = "film", w = 640, h = 360, sky = null, rot = 0.28,
    steps = 400, camR = 74.1, camTheta = 86.56 * DEG, camPhi = 0, fov = 22,
    skyGain = 0.15, bloom = false, t = 0, maxCross = 6, gain = 1.5, flat = false, noDisk = false,
  } = opts;
  const P = PRESETS[preset];
  const a = P.a;
  const rIn = P.rin ?? isco(a);
  const basis = cameraBasis(a, camR, camTheta, camPhi, fov, w / h);
  const hdr = new Float32Array(w * h * 3);
  const dbg = { shadow: 0, disc: 0, sky: 0, maxSteps: 0 };

  for (let y = 0; y < h; y++) {
    const sy = 1 - (2 * (y + 0.5)) / h;
    for (let x = 0; x < w; x++) {
      const sx = (2 * (x + 0.5)) / w - 1;
      const d = pixelDir(basis, sx, sy);
      const n = localComponents(basis, d);
      const res = traceKerr(a, camR, camTheta, n, { steps, c: opts.c });
      dbg.maxSteps = Math.max(dbg.maxSteps, res.used);
      let col = [0, 0, 0];
      let trans = 1;
      if (res.captured) dbg.shadow++;
      if (!res.captured) {
        const [dx, dy, dz] = res.dir;
        const th = Math.acos(Math.min(1, Math.max(-1, dz)));
        const ph = Math.atan2(dy, dx);
        const s = sky ? sampleSky(sky, th, ph, rot) : [0, 0, 0];
        col = [s[0] * skyGain, s[1] * skyGain, s[2] * skyGain];
        dbg.sky++;
      }
      for (const c of res.crossings) {
        if (noDisk) break;
        if (c.r < rIn || c.r > P.rout) continue;
        dbg.disc++;
        let T = P.tMode === "uniform" ? P.tPeak : diskTemp(c.r, rIn, P.tPeak);
        if (T < 300) continue;
        let g = 1;
        if (P.doppler) g = Math.max(0.02, redshift(c.r, a, res.xi));
        const Tobs = T * g;
        const bb = blackbodyLinear(Tobs);
        const inten = Math.pow(Tobs / T_REF, 4) * gain * P.exposure;
        const tex = flat ? 1 : diskTexture(c.r, c.phi, t, a, rIn);
        const x = (c.r - rIn) / (P.rout - rIn);
        const rim = 1 + 0.35 * Math.exp(-x * 7.0);
        const edge = Math.min(1, (P.rout - c.r) / 1.2) * Math.min(1, (c.r - rIn) / 0.25 + 0.2);
        const rad = Math.max(0, edge) * rim * (1.0 - 0.35 * x);
        const k = trans * inten * tex * rad * 0.9;
        col[0] += bb[0] * k; col[1] += bb[1] * k; col[2] += bb[2] * k;
        trans *= 0.1;
        if (c.order >= maxCross) break;
      }
      const o = (y * w + x) * 3;
      hdr[o] = col[0]; hdr[o + 1] = col[1]; hdr[o + 2] = col[2];
    }
  }

  // bloom simple (blur gaussiano de la parte brillante, media resolucion)
  if (bloom) {
    const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
    const bright = new Float32Array(bw * bh * 3);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        let acc = [0, 0, 0];
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 4; i++) {
            const o = ((y * 4 + j) * w + x * 4 + i) * 3;
            acc[0] += hdr[o]; acc[1] += hdr[o + 1]; acc[2] += hdr[o + 2];
          }
        const o = (y * bw + x) * 3;
        for (let c = 0; c < 3; c++) bright[o + c] = Math.max(0, acc[c] / 16 - 0.9) * 0.55;
      }
    const blur = new Float32Array(bw * bh * 3);
    for (let pass = 0; pass < 3; pass++) {
      const src = pass === 0 ? bright : blur;
      const R = 3 + pass * 3;
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          let acc = [0, 0, 0];
          for (let k = -R; k <= R; k++) {
            const xx = Math.min(bw - 1, Math.max(0, x + k));
            const o = (y * bw + xx) * 3;
            for (let c = 0; c < 3; c++) acc[c] += src[o + c];
          }
          const o = (y * bw + x) * 3;
          for (let c = 0; c < 3; c++) blur[o + c] = acc[c] / (2 * R + 1);
        }
      // vertical
      const tmp = new Float32Array(blur.length);
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          let acc = [0, 0, 0];
          for (let k = -R; k <= R; k++) {
            const yy = Math.min(bh - 1, Math.max(0, y + k));
            const o = (yy * bw + x) * 3;
            for (let c = 0; c < 3; c++) acc[c] += blur[o + c];
          }
          const o = (y * bw + x) * 3;
          for (let c = 0; c < 3; c++) tmp[o + c] = acc[c] / (2 * R + 1);
        }
      blur.set(tmp);
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const bx = Math.min(bw - 1, Math.floor((x * bw) / w));
        const by = Math.min(bh - 1, Math.floor((y * bh) / h));
        const o = (y * w + x) * 3, bo = (by * bw + bx) * 3;
        for (let c = 0; c < 3; c++) hdr[o + c] += blur[bo + c];
      }
  }

  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      const c = tonemap([hdr[o], hdr[o + 1], hdr[o + 2]]);
      const px = (y * w + x) * 4;
      rgba[px] = Math.round(linearToSrgb(c[0]) * 255);
      rgba[px + 1] = Math.round(linearToSrgb(c[1]) * 255);
      rgba[px + 2] = Math.round(linearToSrgb(c[2]) * 255);
      rgba[px + 3] = 255;
    }
  return { rgba, hdr, dbg };
}

/* ---------- CLI ---------- */

if (process.argv[1] && process.argv[1].endsWith("render-cpu.mjs")) {
  const arg = (k, d) => {
    const i = process.argv.indexOf("--" + k);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const w = +arg("w", 640), h = +arg("h", 360);
  const preset = arg("preset", "film");
  const out = arg("out", `out/cpu-${preset}.png`);
  const skyPath = arg("sky", "public/sky/starmap_2020_2k.hdr");
  const useSky = !process.argv.includes("--nosky");
  const t0 = Date.now();
  const sky = useSky && fs.existsSync(skyPath) ? loadHDR(skyPath) : null;
  const { rgba, dbg } = renderFrame({
    preset, w, h, sky, steps: +arg("steps", 400), t: +arg("t", 0),
    rot: +arg("rot", 0.28), gain: +arg("gain", 1.5),
    bloom: process.argv.includes("--bloom"),
    flat: process.argv.includes("--flat"),
    noDisk: process.argv.includes("--nodisk"),
    c: arg("c", 0.22) ? +arg("c", 0.22) : undefined,
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  writePNG(out, w, h, rgba);
  console.log(JSON.stringify({ out, preset, ms: Date.now() - t0, ...dbg }));
}
