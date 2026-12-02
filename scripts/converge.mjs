/** Convergencia del integrador: paso adaptativo vs referencia uniforme fina. */
import { cameraBasis, pixelDir, localComponents, DEG } from "./geodesic.mjs";
import { traceKerr } from "./trace-kerk.mjs";

const r0 = 74.1, th0 = 86.56 * DEG;
const angErr = (d1, d2) => {
  const d = Math.min(1, Math.max(-1, d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2]));
  return Math.acos(d) / DEG;
};

for (const a of [0.6, 0.998]) {
  const basis = cameraBasis(a, r0, th0, 0, 22, 16 / 9);
  const ref = [];
  for (let i = 0; i < 60; i++) {
    const sx = -1 + (2 * i) / 59, sy = 0.35;
    const d = pixelDir(basis, sx, sy);
    const n = localComponents(basis, d);
    ref.push({ n, fine: traceKerr(a, r0, th0, n, { c: 0.01, grow: 0, steps: 40000, phiSub: 0.02, phiCap: 4000 }) });
  }
  for (const [c, grow, label] of [
    [0.15, 0, "uniforme c=0.15 (actual)"],
    [0.24, 0, "uniforme c=0.24 (steps=100)"],
    [0.24, 5, "adaptativo grow=5 c=0.24"],
    [0.24, 8, "adaptativo grow=8 c=0.24"],
    [0.24, 12, "adaptativo grow=12 c=0.24"],
    [0.18, 8, "adaptativo grow=8 c=0.18"],
  ]) {
    let worst = 0, mean = 0, n = 0, steps = 0, maxSteps = 0;
    for (const { n: nn, fine } of ref) {
      const t = traceKerr(a, r0, th0, nn, { c, grow, steps: 900, phiSub: 0.3, phiCap: 20 });
      steps += t.used; maxSteps = Math.max(maxSteps, t.used);
      if (fine.escaped && t.escaped) {
        const e = angErr(fine.dir, t.dir);
        worst = Math.max(worst, e); mean += e; n++;
      }
    }
    console.log(
      `a=${a} ${label.padEnd(28)} error peor ${worst.toFixed(4)}° medio ${(mean / n).toFixed(4)}° · pasos medio ${(steps / ref.length).toFixed(1)} máx ${maxSteps}`,
    );
  }
}
