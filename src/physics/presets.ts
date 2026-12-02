import { horizon, isco } from "./constants";

export type PresetId = "film" | "real" | "schwarz" | "star";

export interface Preset {
  id: PresetId;
  label: string;
  a: number;
  /** radio interno en M; null = ISCO(a) */
  rin: number | null;
  rout: number;
  tpeak: number;
  /** 0 = temperatura uniforme (la decision de DNGR), 1 = perfil T(r) */
  tmodel: number;
  doppler: number;
  exposure: number;
  gain: number;
  /** exponente de display de la intensidad (4 = bolometrica, 1.15 = comprimida) */
  ipow: number;
  /** techo de g para display (el beaming real llega a g^4 ~ 80x) */
  gclamp: number;
  /** ganancia del rim interior */
  rim: number;
  /** opacidad por cruce (disco marginalmente optico grueso) */
  alpha: number;
  /** velocidad de reproduccion del disco (no es fisica: es time-lapse) */
  timeScale: number;
  /** ganancia del cielo de fondo (mas alta en el modo BH inactivo) */
  skyGain: number;
  caption: string;
  /** encuadre por defecto */
  camR: number;
  camTheta: number;
  fov: number;
  /** encuadre propio en pantallas angostas (solo el preset Estrella) */
  mCamR?: number;
  mFov?: number;
}

export const CAM_DEFAULT_R = 74.1;
export const CAM_DEFAULT_THETA = 86.56 * (Math.PI / 180);
export const FOV_DEFAULT = 22;

export const PRESETS: Record<PresetId, Preset> = {
  film: {
    id: "film",
    label: "Película",
    a: 0.6,
    rin: 9.26,
    rout: 18.7,
    tpeak: 4500,
    tmodel: 0,
    doppler: 0,
    exposure: 1.0,
    gain: 2.2,
    ipow: 4.0,
    gclamp: 6.0,
    rim: 6.0,
    alpha: 0.78,
    timeScale: 20,
    skyGain: 0.075,
    caption: "a = 0.6 · disco de 4500 K · sin corrimientos. La imagen de la película.",
    camR: CAM_DEFAULT_R,
    camTheta: CAM_DEFAULT_THETA,
    fov: FOV_DEFAULT,
  },
  real: {
    id: "real",
    label: "Física real",
    a: 0.998,
    rin: null,
    rout: 12,
    tpeak: 8000,
    tmodel: 1,
    doppler: 1,
    exposure: 0.4,
    gain: 2.2,
    ipow: 1.15,
    gclamp: 4.5,
    rim: 1.5,
    alpha: 0.72,
    timeScale: 4.5,
    skyGain: 0.075,
    caption: "a = 0.998 · disco desde el ISCO · Doppler y beaming g⁴. Lo que vería una cámara.",
    camR: CAM_DEFAULT_R,
    camTheta: CAM_DEFAULT_THETA,
    fov: FOV_DEFAULT,
  },
  schwarz: {
    id: "schwarz",
    label: "Schwarzschild",
    a: 0,
    rin: 9.26,
    rout: 18.7,
    tpeak: 4500,
    tmodel: 0,
    doppler: 0,
    exposure: 1.0,
    gain: 2.2,
    ipow: 4.0,
    gclamp: 6.0,
    rim: 6.0,
    alpha: 0.78,
    timeScale: 20,
    skyGain: 0.075,
    caption: "a = 0 · la misma escena sin rotación. Sombra circular, ISCO en 6 M.",
    camR: CAM_DEFAULT_R,
    camTheta: CAM_DEFAULT_THETA,
    fov: FOV_DEFAULT,
  },
  star: {
    id: "star",
    label: "Estrella",
    a: 0.6,
    rin: 9.26,
    rout: 18.7,
    tpeak: 4500,
    tmodel: 0,
    doppler: 0,
    exposure: 1.0,
    gain: 0,
    ipow: 4.0,
    gclamp: 6.0,
    rim: 0,
    alpha: 0,
    timeScale: 20,
    skyGain: 0.20,
    caption: "Agujero negro inactivo · Betelgeuse · r_t ≈ 1673 M.",
    camR: 110,
    camTheta: CAM_DEFAULT_THETA,
    fov: 32,
    mCamR: 140,
    mFov: 52,
  },
};


export interface LiveParams {
  a: number;
  rin: number;
  rout: number;
  tpeak: number;
  tmodel: number;
  doppler: number;
  exposure: number;
  gain: number;
  ipow: number;
  gclamp: number;
  rim: number;
  alpha: number;
  timeScale: number;
  skyGain: number;
  fov: number;
}

export function resolve(p: Preset): LiveParams {
  return {
    a: p.a,
    rin: p.rin ?? isco(p.a),
    rout: p.rout,
    tpeak: p.tpeak,
    tmodel: p.tmodel,
    doppler: p.doppler,
    exposure: p.exposure,
    gain: p.gain,
    ipow: p.ipow,
    gclamp: p.gclamp,
    rim: p.rim,
    alpha: p.alpha,
    timeScale: p.timeScale,
    skyGain: p.skyGain,
    fov: p.fov,
  };
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function mixParams(a: LiveParams, b: LiveParams, t: number): LiveParams {
  return {
    a: lerp(a.a, b.a, t),
    rin: lerp(a.rin, b.rin, t),
    rout: lerp(a.rout, b.rout, t),
    tpeak: lerp(a.tpeak, b.tpeak, t),
    tmodel: lerp(a.tmodel, b.tmodel, t),
    doppler: lerp(a.doppler, b.doppler, t),
    exposure: lerp(a.exposure, b.exposure, t),
    gain: lerp(a.gain, b.gain, t),
    ipow: lerp(a.ipow, b.ipow, t),
    gclamp: lerp(a.gclamp, b.gclamp, t),
    rim: lerp(a.rim, b.rim, t),
    alpha: lerp(a.alpha, b.alpha, t),
    timeScale: lerp(a.timeScale, b.timeScale, t),
    skyGain: lerp(a.skyGain, b.skyGain, t),
    fov: lerp(a.fov, b.fov, t),
  };
}

export interface Readout {
  a: string;
  horizon: string;
  isco: string;
  disk: string;
  mass: string;
}

export function readouts(p: LiveParams, mass?: string): Readout {
  return {
    a: p.a < 0.0005 ? "0" : p.a.toFixed(p.a >= 0.995 ? 3 : 2),
    horizon: `${horizon(p.a).toFixed(2)} M`,
    isco: `${isco(p.a).toFixed(2)} M`,
    disk: `${Math.round(p.tpeak / 50) * 50} K`,
    mass: mass ?? "1.0×10⁸ M☉",
  };
}
