/**
 * Integrador: RK4 en u = 1/r con tiempo de Mino.
 *
 *   u''  = -Q u + 3K u^2 - 2 a^2 eta u^3
 *   mu'' = -Q mu - 2 a^2 mu^3 ,   Q = eta + xi^2 - a^2
 *   phi' = -a(2r - a xi)/Delta - xi/(1-mu^2)   (sentido de trazado, r = 1/u)
 *
 * Por que u y no r: lejos del agujero u'(tau) -> +-1, el movimiento es lineal
 * en tau y el paso se mantiene util; en r el paso relativo explotaba o exigia
 * cientos de pasos.
 *
 * Paso: dt = c/omega * (1 + max(r-6,0)/R) — en el campo lejano la ecuacion es
 * casi lineal (u' = const) y no necesita la misma resolucion que cerca del
 * horizonte. `opts.grow = 0` recupera el paso uniforme (modo referencia).
 */
import { initialState, horizon } from "./geodesic.mjs";

export function traceKerr(a, r0, th0, n, opts = {}) {
  const st = initialState(a, r0, th0, n);
  const { xi, eta, K } = st;
  const a2 = a * a;
  const Q = eta + xi * xi - a2;
  const rH = horizon(a);
  const uH = 1 / (rH * 1.015);
  const rEsc = opts.rEsc ?? Math.max(100, 1.25 * r0);
  const uEsc = 1 / rEsc;
  const maxSteps = opts.steps ?? 220;
  const c = opts.c ?? 0.22;
  const grow = opts.grow ?? 0;
  const omega = Math.sqrt(Math.abs(Q) + K + 1);

  let u = 1 / r0;
  let mu = st.mu0;
  let phi = 0;
  let vu = -st.vr * u * u;
  let vmu = st.vmu;

  const crossings = [];
  let captured = false, escaped = false, used = 0, dir = [0, 0, 0];

  const accU = (uu) => uu * (-Q + uu * (3 * K - 2 * a2 * eta * uu));
  const accM = (mm) => mm * (-Q - 2 * a2 * mm * mm);

  /* dphi/dtau reescrito como polinomio en u (una sola division):
       -a(2r - a xi)/Delta  =  -a(2u - a xi u^2)/(1 - 2u + a^2 u^2)
     porque Delta/r^2 = 1 - 2u + a^2 u^2. Los dos terminos van sobre el mismo
     denominador. */
  const phiRate = (uu, mm) => {
    const om = Math.max(1 - mm * mm, 1e-4);
    const Dp = 1 - 2 * uu + a2 * uu * uu;
    const num = -a * (2 * uu - a * xi * uu * uu) * om - xi * Dp;
    return num / Math.max(Dp * om, 1e-6);
  };

  for (let i = 0; i < maxSteps; i++) {
    used = i + 1;
    const rr = 1 / Math.max(u, 1e-6);
    const growth = grow > 0 ? 1 + Math.max(rr - 6, 0) / grow : 1;
    const dt = (c / omega) * growth;
    const h = 0.5 * dt;

    // RK4
    const k1u = vu, k1m = vmu, k1p = phiRate(u, mu);
    const k1vu = accU(u), k1vm = accM(mu);
    const u2 = u + h * k1u, m2 = mu + h * k1m;
    const k2u = vu + h * k1vu, k2m = vmu + h * k1vm, k2p = phiRate(u2, m2);
    const k2vu = accU(u2), k2vm = accM(m2);
    const u3 = u + h * k2u, m3 = mu + h * k2m;
    const k3u = vu + h * k2vu, k3m = vmu + h * k2vm, k3p = phiRate(u3, m3);
    const k3vu = accU(u3), k3vm = accM(m3);
    const u4 = u + dt * k3u, m4 = mu + dt * k3m;
    const k4u = vu + dt * k3vu, k4m = vmu + dt * k3vm, k4p = phiRate(u4, m4);
    const k4vu = accU(u4), k4vm = accM(m4);

    const six = dt / 6;
    const uN = u + six * (k1u + 2 * k2u + 2 * k3u + k4u);
    const muN = mu + six * (k1m + 2 * k2m + 2 * k3m + k4m);
    const vuN = vu + six * (k1vu + 2 * k2vu + 2 * k3vu + k4vu);
    const vmuN = vmu + six * (k1vm + 2 * k2vm + 2 * k3vm + k4vm);

    // phi: cerca del eje polar dphi/dtau = xi/(1-mu^2) se dispara. Se subdivide
    // el paso con interpolacion cubica de Hermite (posicion y velocidad) para
    // resolver el giro sin gastar pasos en el resto de la escena. El maximo se
    // estima con las etapas de RK4 que ya estan calculadas (sin evaluaciones
    // extra).
    const maxRate = Math.max(Math.abs(k1p), Math.abs(k2p), Math.abs(k3p), Math.abs(k4p));
    const subTarget = opts.phiSub ?? 0.3;
    const subCap = opts.phiCap ?? 20;
    const nSub = Math.min(subCap, Math.max(1, Math.ceil((maxRate * dt) / subTarget)));
    let phiN;
    if (nSub === 1) {
      phiN = phi + six * (k1p + 2 * k2p + 2 * k3p + k4p);
    } else {
      const hermU = (s) => {
        const s2 = s * s, s3 = s2 * s;
        return (2 * s3 - 3 * s2 + 1) * u + (s3 - 2 * s2 + s) * dt * vu + (-2 * s3 + 3 * s2) * uN + (s3 - s2) * dt * vuN;
      };
      const hermM = (s) => {
        const s2 = s * s, s3 = s2 * s;
        return (2 * s3 - 3 * s2 + 1) * mu + (s3 - 2 * s2 + s) * dt * vmu + (-2 * s3 + 3 * s2) * muN + (s3 - s2) * dt * vmuN;
      };
      const sub = dt / nSub;
      phiN = phi;
      for (let j = 0; j < nSub; j++) {
        const s0 = j / nSub, s1 = (j + 1) / nSub, sm = (s0 + s1) * 0.5;
        phiN += (sub / 6) * (phiRate(hermU(s0), hermM(s0)) + 4 * phiRate(hermU(sm), hermM(sm)) + phiRate(hermU(s1), hermM(s1)));
      }
    }

    if (mu * muN <= 0 && mu !== muN) {
      const t = mu / (mu - muN);
      const uc = u + (uN - u) * t;
      crossings.push({ r: 1 / Math.max(uc, 1e-6), phi: phi + (phiN - phi) * t });
    }

    u = uN; mu = muN; phi = phiN; vu = vuN; vmu = vmuN;

    if (!Number.isFinite(u) || !Number.isFinite(mu)) { captured = true; break; }
    if (u >= uH) { captured = true; break; }
    if (u <= uEsc && vu < 0) {
      escaped = true;
      const r = 1 / u;
      const s = Math.sqrt(Math.max(1 - mu * mu, 1e-6));
      const erx = s * Math.cos(phi), ery = s * Math.sin(phi), erz = mu;
      const etx = mu * Math.cos(phi), ety = mu * Math.sin(phi), etz = -s;
      const epx = -Math.sin(phi), epy = Math.cos(phi);
      const vr = -vu / (u * u);
      const vth = -vmu / s;
      const vph = phiRate(u, mu);
      const dx = vr * erx + r * vth * etx + r * s * vph * epx;
      const dy = vr * ery + r * vth * ety + r * s * vph * epy;
      const dz = vr * erz + r * vth * etz;
      const L = Math.hypot(dx, dy, dz) || 1;
      dir = [dx / L, dy / L, dz / L];
      break;
    }
  }
  if (!escaped && !captured) captured = true;
  return { captured, escaped, crossings, dir, used, xi, eta, K };
}
