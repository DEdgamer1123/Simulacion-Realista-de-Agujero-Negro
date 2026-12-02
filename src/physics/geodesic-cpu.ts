/** Constantes y condiciones iniciales de la tetrada (espejo float64 del shader). */

export function horizon(a: number): number {
  return 1 + Math.sqrt(Math.max(0, 1 - a * a));
}

export interface LocalDir {
  nr: number;
  nth: number;
  nphi: number;
}

export interface InitState {
  xi: number;
  eta: number;
  K: number;
  vr: number;
  vmu: number;
  mu0: number;
}

export function initialState(a: number, r: number, theta: number, n: LocalDir): InitState {
  const s0 = Math.max(1e-6, Math.sin(theta));
  const c0 = Math.cos(theta);
  const S = r * r + a * a * c0 * c0;
  const Dth = S - 2 * r;
  const D = r * r - 2 * r + a * a;
  const A = (r * r + a * a) * (r * r + a * a) - a * a * D * s0 * s0;
  const k1 = (s0 * Math.sqrt(Math.max(0, A * Dth + 4 * a * a * r * r * s0 * s0))) / Dth;
  const xi = -n.nphi * k1 - (2 * a * r * s0 * s0) / Dth;
  const eta = (n.nth * n.nth * S * S) / Dth - a * a * c0 * c0 + (xi * xi * c0 * c0) / (s0 * s0);
  const K = eta + (xi - a) * (xi - a);
  return {
    xi,
    eta,
    K,
    vr: n.nr * S * Math.sqrt(Math.max(D / Dth, 0)),
    vmu: (-s0 * n.nth * S) / Math.sqrt(Dth),
    mu0: c0,
  };
}
