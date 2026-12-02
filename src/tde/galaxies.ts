/** Etapa 3: 10 galaxias/nebulosas reales como parche de cielo. */

export interface GalSpec {
  id: string;
  name: string;
  type: string;
  dist: string;
  /** tamaño angular mayor, grados (aprox.) */
  size: number;
  desc: string;
  credit: string;
}

export const GALAXIES: GalSpec[] = [
  { id: "andromeda", name: "Andrómeda (M31)", type: "espiral", dist: "0.78 Mpc", size: 3.2, desc: "La gran espiral vecina, visible a simple vista.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "sombrero", name: "Sombrero (M104)", type: "espiral/lenticular", dist: "9.55 Mpc", size: 0.145, desc: "Disco casi de perfil con un gran bulbo.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "whirlpool", name: "Remolino (M51)", type: "espiral interactuante", dist: "8.6 Mpc", size: 0.19, desc: "Espiral con su compañera NGC 5195.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "triangulum", name: "Triángulo (M33)", type: "espiral", dist: "0.86 Mpc", size: 1.16, desc: "Tercera espiral del Grupo Local.", credit: "ESO (Wikimedia)" },
  { id: "crab", name: "Cangrejo (M1)", type: "remanente de supernova", dist: "2.0 kpc", size: 0.1, desc: "Resto de la SN 1054, con púlsar central.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "orion", name: "Orión (M42)", type: "nebulosa de emisión", dist: "412 pc", size: 1.4, desc: "La guardería estelar más cercana y brillante.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "eagle", name: "Águila (M16)", type: "nebulosa + cúmulo", dist: "1.7 kpc", size: 0.12, desc: "Los Pilares de la Creación.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "carina", name: "Carina (NGC 3372)", type: "nebulosa de emisión", dist: "2.3 kpc", size: 2.0, desc: "Nebulosa gigante con Eta Carinae.", credit: "NASA/ESA/Hubble (Wikimedia)" },
  { id: "lmc", name: "Gran Nube de Magallanes", type: "irregular", dist: "50 kpc", size: 10.75, desc: "Satélite irregular de la Vía Láctea.", credit: "ESO (Wikimedia)" },
  { id: "centaurusA", name: "Centaurus A (NGC 5128)", type: "elíptica + polvo", dist: "3.8 Mpc", size: 0.42, desc: "Galaxia activa con una banda de polvo.", credit: "ESO (Wikimedia)" },
];

/** media extensión angular de display: se agranda lo pequeño (declarado) */
export function displayHalfRad(g: GalSpec): number {
  const real = (g.size * Math.PI) / 360;
  return Math.max((0.7 * Math.PI) / 180, Math.min((5 * Math.PI) / 180, real * 1.5));
}
