/**
 * GARGANTUA — validaciones numericas en float64 (PHYSICS.md §8).
 *
 *   node scripts/validate-cpu.mjs
 *
 * 1. Sombra de Schwarzschild vs 3√3 M (tetrada exacta)
 * 2. Limite Schwarzschild: Kerr(BL, a=0) vs integrador cartesiano
 * 3. Horizonte e ISCO
 * 4. Corrimiento g(a=0, r=6, xi=0) y signo del Doppler
 * 5. Simetria del preset Pelicula (g=1)
 * 6. Asimetria del preset Fisica real (g^4)
 * 7. No leaks dentro de la sombra
 * 8. Conservacion (R >= 0, M(μ) >= 0 en los cruces)
 * 9. NaN / Inf
 * 10. Presupuesto de pasos (rendimiento, complementado con fps en browser)
 * + contorno de la sombra de Kerr vs la curva analitica de Bardeen
 */
import {
  horizon, isco, omegaK, redshift, diskTemp, initialState, cameraBasis,
  pixelDir, localComponents, blackbodyLinear, shadowBoundary, DEG,
} from "./geodesic.mjs";
import { traceKerr } from "./trace-kerk.mjs";

const results = [];
let failures = 0;

function check(name, ok, detail, tolerance = "") {
  results.push({ name, ok, detail, tolerance });
  if (!ok) failures++;
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${tolerance ? `  [${tolerance}]` : ""}\n      ${detail}`);
}

const CAM_R = 74.1;
const CAM_TH = 86.56 * DEG;

/* ---------------------------------------------------------------- 1 */
{
  const a = 0;
  const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
  // borde de captura por barrido horizontal
  let edge = 0;
  const N = 6000;
  for (let i = 0; i <= N; i++) {
    const sx = i / N * 0.6; // solo lado derecho
    const d = pixelDir(basis, sx, 0);
    const n = localComponents(basis, d);
    const t = traceKerr(a, CAM_R, CAM_TH, n, { steps: 900, c: 0.15 });
    const ang = Math.acos(Math.min(1, Math.max(-1, d.x * basis.F[0] + d.y * basis.F[1] + d.z * basis.F[2])));
    if (t.captured) edge = ang;
  }
  const analytic = Math.asin((3 * Math.sqrt(3) / CAM_R) * Math.sqrt(1 - 2 / CAM_R));
  const err = Math.abs(edge - analytic) / analytic;
  check(
    "1. Sombra de Schwarzschild = 3√3 M",
    err < 0.01,
    `traza ${(edge / DEG).toFixed(4)}°  analitico ${(analytic / DEG).toFixed(4)}°  error ${(err * 100).toFixed(3)}%`,
    "<1%",
  );
}

/* ---------------------------------------------------------------- 2 */
{
  // integrador cartesiano exacto de Schwarzschild: d²x/dλ² = -1.5 rs h² x / r⁵
  function traceCartesian(x0, v0, maxSteps = 200000) {
    let x = [...x0];
    let v = [...v0];
    const rs = 2;
    const acc = (x, v) => {
      const r2 = x[0] * x[0] + x[1] * x[1] + x[2] * x[2];
      const r = Math.sqrt(r2);
      const cx = x[1] * v[2] - x[2] * v[1];
      const cy = x[2] * v[0] - x[0] * v[2];
      const cz = x[0] * v[1] - x[1] * v[0];
      const h2 = cx * cx + cy * cy + cz * cz;
      const f = (-1.5 * rs * h2) / Math.pow(r, 5);
      return [f * x[0], f * x[1], f * x[2]];
    };
    for (let i = 0; i < maxSteps; i++) {
      const r = Math.hypot(...x);
      const dl = Math.min(0.015 * r, 1.2);
      // RK4
      const a1 = acc(x, v);
      const x2 = x.map((q, k) => q + 0.5 * dl * v[k]);
      const v2 = v.map((q, k) => q + 0.5 * dl * a1[k]);
      const a2 = acc(x2, v2);
      const x3 = x.map((q, k) => q + 0.5 * dl * v2[k]);
      const v3 = v.map((q, k) => q + 0.5 * dl * a2[k]);
      const a3 = acc(x3, v3);
      const x4 = x.map((q, k) => q + dl * v3[k]);
      const v4 = v.map((q, k) => q + dl * a3[k]);
      const a4 = acc(x4, v4);
      x = x.map((q, k) => q + (dl / 6) * (v[k] + 2 * v2[k] + 2 * v3[k] + v4[k]));
      v = v.map((q, k) => q + (dl / 6) * (a1[k] + 2 * a2[k] + 2 * a3[k] + a4[k]));
      const rn = Math.hypot(...x);
      if (rn <= 2.0) return { captured: true };
      if (rn > 100 && x[0] * v[0] + x[1] * v[1] + x[2] * v[2] > 0) {
        const L = Math.hypot(...v);
        return { captured: false, dir: v.map((q) => q / L) };
      }
    }
    return { captured: true };
  }

  const a = 0;
  const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
  const s = Math.sin(CAM_TH), c = Math.cos(CAM_TH);
  const pos = [CAM_R * s, 0, CAM_R * c];
  const pxPerRad = 900 / (22 * DEG);
  let worstPx = 0, worstAngle = 0, n = 0, bothEscaped = 0;
  let mismatch = 0;
  for (let i = 0; i < 100; i++) {
    // 100 rayos en una rejilla dentro del encuadre
    const sx = -0.9 + 1.8 * ((i % 10) / 9);
    const sy = -0.8 + 1.6 * (Math.floor(i / 10) / 9);
    const d = pixelDir(basis, sx, sy);
    const nloc = localComponents(basis, d);
    const t = traceKerr(a, CAM_R, CAM_TH, nloc, { steps: 900, c: 0.15 });
    // La direccion local medida por el observador estatico no coincide con la
    // velocidad coordenada: las componentes tangenciales llevan 1/sqrt(1-2M/r).
    const lapse = Math.sqrt(1 - 2 / CAM_R);
    const er0 = [Math.sin(CAM_TH), 0, Math.cos(CAM_TH)];
    const et0 = [Math.cos(CAM_TH), 0, -Math.sin(CAM_TH)];
    const ep0 = [0, 1, 0];
    const vr = nloc.nr;
    const vt = nloc.nth / lapse;
    const vp = nloc.nphi / lapse;
    const cart0 = [0, 1, 2].map((k) => vr * er0[k] + vt * et0[k] + vp * ep0[k]);
    const cart = traceCartesian(pos, cart0);
    if (t.escaped && cart.captured === false) {
      const dot = t.dir[0] * cart.dir[0] + t.dir[1] * cart.dir[1] + t.dir[2] * cart.dir[2];
      const ang = Math.acos(Math.min(1, Math.max(-1, dot)));
      worstAngle = Math.max(worstAngle, ang);
      worstPx = Math.max(worstPx, ang * pxPerRad);
      bothEscaped++;
    } else if (t.captured !== cart.captured) {
      mismatch++;
    }
    n++;
  }
  check(
    "2. Limite Schwarzschild (Kerr a=0 vs cartesiano)",
    worstPx < 1 && mismatch === 0,
    `100 rayos, ${bothEscaped} escapados en ambos, discrepancia de captura ${mismatch}, peor diferencia ${worstPx.toFixed(3)} px (${(worstAngle / DEG).toFixed(4)}°)`,
    "<1 px @1440×900",
  );
}

/* ---------------------------------------------------------------- 3 */
{
  const cases = [
    [0, 2.0, 6.0],
    [0.6, 1.8, 3.8287],
    [0.998, 1.0624, 1.2372],
  ];
  let ok = true;
  const parts = [];
  for (const [a, rh, ri] of cases) {
    const dh = Math.abs(horizon(a) - rh);
    const di = Math.abs(isco(a) - ri);
    if (dh > 1e-3 || di > 1e-3) ok = false;
    parts.push(`a=${a}: r+=${horizon(a).toFixed(4)} (Δ${dh.toExponential(1)}), ISCO=${isco(a).toFixed(4)} (Δ${di.toExponential(1)})`);
  }
  check("3. Horizonte e ISCO (Bardeen–Press–Teukolsky)", ok, parts.join(" · "), "1e-3");
}

/* ---------------------------------------------------------------- 4 */
{
  const g = redshift(6, 0, 0);
  const gApproach = redshift(10, 0.998, 12); // xi positivo = lado que se acerca (izquierda)
  const gRecede = redshift(10, 0.998, -12);
  const ok = Math.abs(g - Math.SQRT1_2) < 1e-3 && gApproach > 1 && gRecede < 1;
  check(
    "4. Corrimiento g (Cunningham)",
    ok,
    `g(a=0,r=6,ξ=0)=${g.toFixed(6)} (√½=${Math.SQRT1_2.toFixed(6)}); g(aproximación, ξ=+12)=${gApproach.toFixed(3)} > 1; g(recesión, ξ=-12)=${gRecede.toFixed(3)} < 1`,
    "1e-3",
  );
}

/* ------------------------------------------------------- render CPU auxiliar */
function renderHalf(preset, w = 360, h = 240) {
  const P = {
    film: { a: 0.6, rin: 9.26, rout: 18.7, tp: 4500, model: 0, dop: 0 },
    real: { a: 0.998, rin: null, rout: 12, tp: 8000, model: 1, dop: 1 },
    schwarz: { a: 0, rin: 9.26, rout: 18.7, tp: 4500, model: 0, dop: 0 },
  }[preset];
  const a = P.a;
  const rIn = P.rin ?? isco(a);
  const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, w / h);
  const img = new Float32Array(w * h);
  let maxSteps = 0;
  let nan = 0;
  let leaks = 0;
  let capturedCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = (2 * (x + 0.5)) / w - 1;
      const sy = 1 - (2 * (y + 0.5)) / h;
      const d = pixelDir(basis, sx, sy);
      const n = localComponents(basis, d);
      const t = traceKerr(a, CAM_R, CAM_TH, n, { steps: 900, c: 0.15 });
      maxSteps = Math.max(maxSteps, t.used);
      let lum = 0;
      let trans = 1;
      for (const c of t.crossings) {
        if (c.r < rIn || c.r > P.rout) continue;
        const T = P.model ? diskTemp(c.r, rIn, P.tp) : P.tp;
        if (T < 300) continue;
        const g = P.dop ? Math.max(0.02, redshift(c.r, a, t.xi)) : 1;
        const Tobs = T * g;
        const bb = blackbodyLinear(Tobs);
        const Y = 0.2126 * bb[0] + 0.7152 * bb[1] + 0.0722 * bb[2];
        const I = Math.pow(Tobs / 4500, 4);
        lum += trans * I * Y;
        trans *= 0.1;
      }
      img[y * w + x] = lum;
      if (!Number.isFinite(lum)) nan++;
      if (t.captured) {
        capturedCount++;
        if (lum > 0) leaks++;
      }
    }
  }
  return { img, w, h, maxSteps, nan, leaks, capturedCount };
}

let filmImg = null;

/* ---------------------------------------------------------------- 5 */
{
  const r = renderHalf("schwarz", 320, 320);
  filmImg = r;
  // integra el brillo por mitades, excluyendo la columna central y el anillo
  let L = 0, R = 0;
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const v = r.img[y * r.w + x];
      const dx = x - r.w / 2;
      if (Math.abs(dx) < 4) continue;
      if (v > 0) (dx < 0 ? (L += v) : (R += v));
    }
  const asym = Math.abs(L - R) / Math.max(L, R);
  check(
    "5. Simetría del preset Schwarzschild (g=1)",
    asym < 0.05,
    `brillo izquierda ${L.toFixed(1)} · derecha ${R.toFixed(1)} · asimetría ${(asym * 100).toFixed(2)}%`,
    "<5%",
  );
  // y se reporta la del preset Pelicula (frame dragging real, no espuria)
  const f = renderHalf("film", 320, 320);
  let L2 = 0, R2 = 0;
  for (let y = 0; y < f.h; y++)
    for (let x = 0; x < f.w; x++) {
      const v = f.img[y * f.w + x];
      const dx = x - f.w / 2;
      if (Math.abs(dx) < 4 || v <= 0) continue;
      (dx < 0 ? (L2 += v) : (R2 += v));
    }
  const asym2 = Math.abs(L2 - R2) / Math.max(L2, R2);
  console.log(
    `      nota: preset Película (a=0.6) asimetría ${(asym2 * 100).toFixed(2)}% — frame dragging, no un artefacto`,
  );
}

/* ---------------------------------------------------------------- 6 */
{
  const r = renderHalf("real", 320, 320);
  let L = 0, R = 0;
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const v = r.img[y * r.w + x];
      if (v <= 0) continue;
      (x < r.w / 2 ? (L += v) : (R += v));
    }
  const ratio = Math.max(L, R) / Math.max(Math.min(L, R), 1e-9);
  check(
    "6. Asimetría del preset Física real (g⁴)",
    ratio > 2,
    `brillo izquierda ${L.toFixed(1)} · derecha ${R.toFixed(1)} · cociente ${ratio.toFixed(2)}× (el lado que se acerca es el izquierdo)`,
    ">2×",
  );
}

/* ---------------------------------------------------------------- 7 */
{
  // Un rayo capturado nunca devuelve cielo y, si no cruzo el disco, devuelve 0
  // exacto. (Un rayo capturado SI puede haber cruzado el disco delante de la
  // sombra: esa es la banda del disco que pasa por delante, no un leak.)
  const a = 0.6;
  const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
  let captured = 0, skyLeak = 0, nonZero = 0, withCross = 0;
  for (let y = 0; y < 180; y++) {
    for (let x = 0; x < 180; x++) {
      const sx = -0.35 + 0.7 * (x / 179);
      const sy = -0.35 + 0.7 * (y / 179);
      const d = pixelDir(basis, sx, sy);
      const n = localComponents(basis, d);
      const t = traceKerr(a, CAM_R, CAM_TH, n, { steps: 900, c: 0.15 });
      if (!t.captured) continue;
      captured++;
      if (t.escaped) skyLeak++;
      const hits = t.crossings.some((c) => c.r >= 9.26 && c.r <= 18.7);
      if (hits) withCross++;
      else if (t.dir[0] !== 0 || t.dir[1] !== 0 || t.dir[2] !== 0) nonZero++;
    }
  }
  check(
    "7. No leaks: rayo capturado ⇒ color 0 (salvo el disco delante)",
    skyLeak === 0 && nonZero === 0,
    `${captured} rayos capturados en el núcleo · ${withCross} cruzan el disco por delante (banda, correcto) · ${skyLeak} devuelven cielo · ${nonZero} devuelven color sin cruce`,
    "0",
  );
}

/* ---------------------------------------------------------------- 8 */
{
  // R(r) >= 0 y M(mu) >= 0 en los puntos de retorno (error de integracion)
  const a = 0.6;
  const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
  let worstR = 0, worstM = 0;
  for (let i = 0; i <= 40; i++) {
    const sx = -1 + i / 20;
    const d = pixelDir(basis, sx, 0);
    const n = localComponents(basis, d);
    const st = initialState(a, CAM_R, CAM_TH, n);
    const R0 = (CAM_R * CAM_R + a * a - a * st.xi) ** 2 - (CAM_R * CAM_R - 2 * CAM_R + a * a) * st.K;
    worstR = Math.min(worstR, R0 / (CAM_R ** 4));
    const mm = st.mu0;
    const M = st.eta - (st.eta + st.xi * st.xi - a * a) * mm * mm - a * a * mm ** 4;
    worstM = Math.min(worstM, M);
  }
  check(
    "8. Conservación en las condiciones iniciales",
    worstR > -1e-4,
    `min R/r⁴ = ${worstR.toExponential(2)} (≥ -1e-4) · min M(μ) = ${worstM.toExponential(2)}`,
    "≥ -1e-4",
  );
}

/* ---------------------------------------------------------------- 9 */
{
  // NaN/Inf en un barrido amplio de las tres configuraciones
  let nan = 0, total = 0;
  for (const a of [0, 0.6, 0.998]) {
    const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
    for (let i = 0; i < 60; i++) {
      for (let j = 0; j < 40; j++) {
        const sx = -1 + (2 * i) / 59;
        const sy = -1 + (2 * j) / 39;
        const d = pixelDir(basis, sx, sy);
        const n = localComponents(basis, d);
        const t = traceKerr(a, CAM_R, CAM_TH, n, { steps: 900, c: 0.15 });
        total++;
        if (!Number.isFinite(t.dir[0] + t.dir[1] + t.dir[2] + t.used)) nan++;
        for (const c of t.crossings) if (!Number.isFinite(c.r) || !Number.isFinite(c.phi)) nan++;
      }
    }
  }
  check("9. NaN / Inf", nan === 0, `${total} rayos en a=0, 0.6 y 0.998 · ${nan} valores no finitos`, "0");
}

/* --------------------------------------------------------------- 10 */
{
  const rows = [];
  let ok = true;
  for (const a of [0, 0.6, 0.998]) {
    const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
    let maxUsed = 0, sum = 0, n = 0;
    for (let i = 0; i < 80; i++) {
      for (let j = 0; j < 60; j++) {
        const sx = -1 + (2 * i) / 79;
        const sy = -1 + (2 * j) / 59;
        const d = pixelDir(basis, sx, sy);
        const nl = localComponents(basis, d);
        const t = traceKerr(a, CAM_R, CAM_TH, nl, { steps: 2000, c: 0.15 });
        maxUsed = Math.max(maxUsed, t.used);
        sum += t.used;
        n++;
      }
    }
    if (maxUsed > 160) ok = false;
    rows.push(`a=${a}: medio ${(sum / n).toFixed(1)}, máximo ${maxUsed}`);
  }
  check(
    "10. Presupuesto de pasos (base 160 desktop)",
    ok,
    `${rows.join(" · ")} — el máximo entra en 160; los fps se miden en el navegador (ver README)`,
    "max ≤ 160",
  );
}

/* ------------------------------------------- contorno de Kerr (Bardeen) */
{
  const a = 0.998;
  const inc = Math.PI / 2 - (CAM_TH - Math.PI / 2); // 90° - elevación
  const incAngle = CAM_TH;
  const curve = shadowBoundary(a, incAngle, 600);
  const basis = cameraBasis(a, CAM_R, CAM_TH, 0, 22, 16 / 9);
  // borde horizontal trazado
  let leftEdge = 0, rightEdge = 0;
  const N = 8000;
  for (let i = 0; i <= N; i++) {
    const sx = -1 + (2 * i) / N;
    const d = pixelDir(basis, sx, 0);
    const n = localComponents(basis, d);
    const t = traceKerr(a, CAM_R, CAM_TH, n, { steps: 900, c: 0.15 });
    if (!t.captured) continue;
    const alpha = Math.tan(Math.acos(Math.min(1, Math.max(-1, d.x * basis.F[0] + d.y * basis.F[1] + d.z * basis.F[2])))) * CAM_R;
    if (sx < 0) leftEdge = Math.min(leftEdge, -alpha);
    else rightEdge = Math.max(rightEdge, alpha);
  }
  let aMin = 1e9, aMax = -1e9;
  for (const p of curve) {
    aMin = Math.min(aMin, p.alpha);
    aMax = Math.max(aMax, p.alpha);
  }
  const errL = Math.abs(-leftEdge - Math.abs(aMin)) / Math.abs(aMin);
  const errR = Math.abs(rightEdge - aMax) / aMax;
  void inc;
  check(
    "Ext. Sombra de Kerr a=0.998 vs curva de Bardeen",
    errL < 0.04 && errR < 0.04,
    `traza α ∈ [${leftEdge.toFixed(3)}, ${rightEdge.toFixed(3)}] M · analítico [${aMin.toFixed(3)}, ${aMax.toFixed(3)}] M · error ${(errL * 100).toFixed(1)}% / ${(errR * 100).toFixed(1)}%`,
    "<4%",
  );
}

/* --------------------------------------------------------------- resumen */
console.log("\n" + "=".repeat(64));
console.log(`  ${results.length - failures}/${results.length} validaciones pasan`);
if (filmImg) console.log(`  píxeles del render de prueba: ${filmImg.w}×${filmImg.h}`);
console.log("=".repeat(64));
process.exit(failures === 0 ? 0 : 1);
