/** Catálogo Etapa 2: 10 agujeros negros famosos (datos aproximados de literatura). */

export interface BhSpec {
  id: string;
  name: string;
  /** masa en Msol */
  mass: number;
  /** spin adimensional estimado (0..0.998) */
  a: number;
  /** distancia (texto) */
  dist: string;
  /** tipo */
  type: string;
  /** masa fisica si es ficticio */
  note?: string;
}

export const BLACKHOLES: BhSpec[] = [
  { id: "gargantua", name: "Gargantua", mass: 1e8, a: 0.6, dist: "—", type: "ficticio (film)", note: "El BH de Interstellar; no es un objeto real." },
  { id: "sgra", name: "Sagittarius A*", mass: 4.3e6, a: 0.9, dist: "8.15 kpc", type: "supermasivo (Vía Láctea)" },
  { id: "m87", name: "M87*", mass: 6.5e9, a: 0.9, dist: "16.8 Mpc", type: "supermasivo (galaxia M87)" },
  { id: "cygx1", name: "Cygnus X-1", mass: 21.2, a: 0.95, dist: "2.22 kpc", type: "estelar (binaria)" },
  { id: "v404", name: "V404 Cygni", mass: 9.0, a: 0.9, dist: "2.39 kpc", type: "estelar (binaria)" },
  { id: "gro", name: "GRO J1655-40", mass: 6.3, a: 0.7, dist: "5.5 kpc", type: "estelar (microcuásar)" },
  { id: "cenA", name: "Centaurus A", mass: 5.5e7, a: 0.9, dist: "3.8 Mpc", type: "supermasivo (AGN)" },
  { id: "3c273", name: "3C 273", mass: 8.9e8, a: 0.9, dist: "749 Mpc", type: "supermasivo (cuásar)" },
  { id: "ton618", name: "TON 618", mass: 4.07e10, a: 0.9, dist: "10.4 Gpc", type: "ultramasivo (cuásar)" },
  { id: "s50014", name: "S5 0014+81", mass: 4.0e10, a: 0.9, dist: "12.1 Gpc", type: "ultramasivo (cuásar)" },
];

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export function supDigits(n: number): string {
  return String(n)
    .split("")
    .map((c) => (c === "-" ? "⁻" : SUP[Number(c)] ?? c))
    .join("");
}

/** texto de masa legible: 21.2 M☉, 4.3×10⁶ M☉ */
export function massLabel(m: number): string {
  if (m < 1e4) return `${Number(m.toPrecision(3))} M☉`;
  const e = Math.floor(Math.log10(m));
  const d = m / Math.pow(10, e);
  return `${d.toFixed(1)}×10${supDigits(e)} M☉`;
}

/** temperatura de display del disco modelo (no la fisica: el tonemap la comprime) */
export function displayTemp(bh: BhSpec): number {
  return bh.mass < 1e3 ? 1.1e4 : 2.6e4;
}
