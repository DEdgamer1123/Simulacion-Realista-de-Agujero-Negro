/** Constantes y cantidades derivadas. Unidades G = c = M = 1. */

export const DEG = Math.PI / 180;

/** Masa del agujero negro para los readouts (Gargantua: 10^8 masas solares). */
export const M_SUN = 1.98847e30;
export const MASS_SOLAR = 1e8;
/** M en km: GM/c² = 1.4766 km por masa solar. */
export const M_KM = 1.476625e8;
export const AU_KM = 1.495978707e8;

export function horizon(a: number): number {
  return 1 + Math.sqrt(Math.max(0, 1 - a * a));
}

/** ISCO progrados, Bardeen-Press-Teukolsky (1972). */
export function isco(a: number): number {
  const c1 = Math.cbrt(1 - a * a);
  const z1 = 1 + c1 * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  return 3 + z2 - Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
}

export function fmt(n: number, digits = 2): string {
  return n.toFixed(digits);
}

export function au(m: number): number {
  return (m * M_KM) / AU_KM;
}
