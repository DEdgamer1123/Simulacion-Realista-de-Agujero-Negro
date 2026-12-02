/**
 * Modelo de disrupcion de marea (TDE) con test-particles.
 *
 * NO es una simulacion MHD: la estrella y la corriente son particulas de prueba
 * sobre orbitas keplerianas alrededor del agujero negro (que si es Kerr exacto
 * en el shader). El decaimiento orbital es viscoso y cualitativo.
 */
import { isco } from "../physics/constants";

export const GM = 1; // G = M = 1
export const R_SUN_M = 4.7e-6; // R_sol en unidades de M para 1e8 masas solares (0.00465 AU / 0.99 AU)
export const STAR_RADIUS_M = 10 * 2.32e-3; // 10 R_sol en M: R_sol = 0.00465 AU, M = 0.99 AU
export const R_TIDAL = 21.9; // valor de referencia (Betelgeuse)
/** Rsol en unidades de M para un BH de 1e8 Msol: 0.00465 AU / 0.99 AU */
export const RSOL_M = 0.0047;

export interface StarSpec {
  id: string;
  name: string;
  /** masa en Msol */
  m: number;
  /** radio en Rsol */
  r: number;
  /** temperatura efectiva K */
  temp: number;
  note?: string;
}

/** catalogo Etapa 1 (datos reales aproximados, NASA/IAU) */
export const STARS: StarSpec[] = [
  { id: "sol", name: "Sol", m: 1, r: 1, temp: 5772, note: "r_t ≈ 2.19 M: disrupción parcial junto al horizonte" },
  { id: "sirio", name: "Sirio A", m: 2.06, r: 1.71, temp: 9940 },
  { id: "proxima", name: "Próxima Centauri", m: 0.122, r: 0.154, temp: 3042, note: "r_t < r_+: cae entera, no hay TDE" },
  { id: "betelgeuse", name: "Betelgeuse", m: 16.5, r: 764, temp: 3600 },
  { id: "antares", name: "Antares", m: 12, r: 680, temp: 3400 },
  { id: "vycma", name: "VY Canis Majoris", m: 17, r: 1420, temp: 3490 },
  { id: "uyscuti", name: "UY Scuti", m: 9, r: 1708, temp: 3365, note: "radio incierto (±10–20 %)" },
  { id: "rigel", name: "Rigel", m: 21, r: 78.9, temp: 12100 },
  { id: "aldebaran", name: "Aldebarán", m: 1.16, r: 44, temp: 3910 },
  { id: "arturo", name: "Arturo", m: 1.08, r: 25.4, temp: 4286 },
];

/** r_t = R_* (M_BH/M_*)^(1/3) en unidades de M (M_BH en Msol) */
export function tidalRadius(st: StarSpec, mbh = 1e8): number {
  return RSOL_M * st.r * Math.cbrt(mbh / Math.max(st.m, 0.01));
}

/** color aproximado de cuerpo negro (Tanner Helland) para el sprite */
export function tempToRGB(t: number): [number, number, number] {
  const T = Math.max(1000, Math.min(40000, t)) / 100;
  let r: number, g: number, b: number;
  if (T <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(T) - 161.1195681661;
    b = T <= 19 ? 0 : 138.5177312231 * Math.log(T - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(T - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(T - 60, -0.0755148492);
    b = 255;
  }
  const c = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return [c(r), c(g), c(b)];
}

export interface Elements {
  a: number; // semieje mayor (M)
  e: number; // excentricidad
  inc: number; // inclinacion
  node: number; // Ω
  argp: number; // ω
  M0: number; // anomalia media inicial
  retro?: boolean;
}

export function solveKepler(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 8; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / fp;
  }
  return E;
}

/** posicion y velocidad en el plano orbital (perifocal) */
function perifocal(a: number, e: number, E: number): { x: number; y: number; vx: number; vy: number } {
  const b = a * Math.sqrt(Math.max(0, 1 - e * e));
  const x = a * (Math.cos(E) - e);
  const y = b * Math.sin(E);
  const n = Math.sqrt(GM / Math.max(a * a * a, 1e-9));
  const r = a * (1 - e * Math.cos(E));
  const vx = (-a * n * Math.sin(E)) / Math.max(1 - e * Math.cos(E), 1e-6);
  const vy = (b * n * Math.cos(E)) / Math.max(1 - e * Math.cos(E), 1e-6);
  void r;
  return { x, y, vx, vy };
}

/** estado cartesiano de la orbita en el tiempo t (anomalia media M) */
export function stateAt(el: Elements, M: number): { p: number[]; v: number[] } {
  const E = solveKepler(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), el.e);
  const { x, y, vx, vy } = perifocal(el.a, el.e, E);
  const cw = Math.cos(el.argp), sw = Math.sin(el.argp);
  const ci = Math.cos(el.inc), si = Math.sin(el.inc);
  const cO = Math.cos(el.node), sO = Math.sin(el.node);
  // perifocal -> referencia: Rz(Ω) Rx(i) Rz(ω)
  const m = [
    cO * cw - sO * sw * ci, -cO * sw - sO * cw * ci, sO * si,
    sO * cw + cO * sw * ci, -sO * sw + cO * cw * ci, -cO * si,
    sw * si, cw * si, ci,
  ];
  const tr = (u: number, v: number) => [
    m[0] * u + m[1] * v,
    m[3] * u + m[4] * v,
    m[6] * u + m[7] * v,
  ];
  return { p: tr(x, y), v: tr(vx, vy) };
}

/** elementos orbitales a partir de (r, v) — GM = 1 */
export function elementsFromRV(r: number[], v: number[]): Elements {
  const rn = Math.hypot(r[0], r[1], r[2]);
  const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const a = 1 / (2 / rn - v2);
  const h = [
    r[1] * v[2] - r[2] * v[1],
    r[2] * v[0] - r[0] * v[2],
    r[0] * v[1] - r[1] * v[0],
  ];
  const hn = Math.hypot(h[0], h[1], h[2]);
  const rv = r[0] * v[0] + r[1] * v[1] + r[2] * v[2];
  const ex = (v2 - 1 / rn) * r[0] - rv * v[0];
  const ey = (v2 - 1 / rn) * r[1] - rv * v[1];
  const ez = (v2 - 1 / rn) * r[2] - rv * v[2];
  const e = Math.hypot(ex, ey, ez);
  const inc = Math.acos(Math.max(-1, Math.min(1, h[2] / Math.max(hn, 1e-9))));
  const node = Math.atan2(h[0], -h[1]);
  // argumento del periapsis
  const nvec = [Math.cos(node), Math.sin(node), 0];
  const cosw = (nvec[0] * ex + nvec[1] * ey + nvec[2] * ez) / Math.max(e * Math.hypot(...nvec), 1e-9);
  let argp = Math.acos(Math.max(-1, Math.min(1, cosw)));
  if (ez < 0) argp = 2 * Math.PI - argp;
  // anomalia verdadera -> media
  const cosnu = (ex * r[0] + ey * r[1] + ez * r[2]) / Math.max(e * rn, 1e-9);
  let nu = Math.acos(Math.max(-1, Math.min(1, cosnu)));
  if (rv < 0) nu = 2 * Math.PI - nu;
  const E = 2 * Math.atan2(Math.sqrt(Math.max(0, 1 - e)) * Math.sin(nu / 2), Math.sqrt(Math.max(0, 1 + e)) * Math.cos(nu / 2));
  const M0 = E - e * Math.sin(E);
  return { a, e, inc, node, argp, M0 };
}

/* ---------------- escenario ---------------- */

export const PHASES = ["Aparición", "Órbita", "Disrupción", "Corriente", "Acreción", "Engullida"] as const;
export type Phase = (typeof PHASES)[number];

export const T_DISRUPT = 12; // s visuales
/* El time-lapse del TDE: la media vuelta de la orbita de la estrella (a=41 M,
   P/2 = 825 s) se comprime en 12 s visuales. Es el mismo factor para la
   corriente, si no las particulas se quedaban clavadas en el pericentro. */
export const T_COMPRESS = 825 / 12;
export const T_END = 58;

export interface Debris {
  el: Elements;
  a0: number;
  e0: number;
  rp0: number;
  born: number;
  dead: boolean;
  deadAt: number;
  /** factor de decaimiento viscoso propio (0.85..1.15) */
  decay: number;
}

export interface Star {
  el: Elements;
  alive: boolean;
}

export class TdeModel {
  a = 0.6;
  star!: Star;
  debris: Debris[] = [];
  cluster: { p: number[]; mag: number }[] = [];
  t = 0;
  /** tasa de acrecion normalizada 0..1 */
  accretion = 0;
  flare = 0;
  phase: Phase = "Aparición";

  /** factor de tamaño visual de las fuentes (1 escritorio, 1.5 movil) */
  vscale = 1;

  /** estrella activa del catalogo */
  spec: StarSpec = STARS[3];
  /** r_t fisico en M (solo labels/panel) */
  rt = R_TIDAL;
  /** r_t de la simulacion: escala radial comprimida para que la sombra (5 M)
      y la corriente se vean; declarado en el panel */
  rtSim = R_TIDAL;
  /** masa del BH central en Msol (la fija el catalogo) */
  mbh = 1e8;
  /** radio visual de la estrella */
  visR = 1.3;
  /** radio de camara recomendado (3-5 r_t, con topes) */
  camR = 110;
  /** true si r_t < r_+ (cae entera, sin corriente) */
  whole = false;
  private compact = false;

  constructor(a = 0.6, compact = false, spec: StarSpec = STARS[3]) {
    this.a = a;
    this.compact = compact;
    this.vscale = compact ? 1.5 : 1;
    this.setStar(spec);
    /* Cumulo de fondo: 6 estrellas fijas detras del agujero (la camara por
       defecto las ve cerca de la sombra, donde la lente las convierte en
       arcos). Radios 52-66 M, offsets 3-22 grados respecto de la direccion
       anti-camara. */
    const camDir = [Math.cos(0.28) * 0.996, Math.sin(0.28) * 0.996, Math.cos(86.56 * Math.PI / 180)];
    const u = [-camDir[0], -camDir[1], -camDir[2]];
    const p1 = [u[1] * 1, -u[0] * 1, 0];
    const l1 = Math.hypot(p1[0], p1[1], p1[2]) || 1;
    p1[0] /= l1; p1[1] /= l1;
    const p2 = [u[1] * p1[2] - u[2] * p1[1], u[2] * p1[0] - u[0] * p1[2], u[0] * p1[1] - u[1] * p1[0]];
    const deltas = [0.27, 0.34, 0.41, 0.48, 0.55, 0.62];
    for (let i = 0; i < 6; i++) {
      const d = deltas[i];
      const ps = (i * 2.1) % (2 * Math.PI);
      const dir = [
        u[0] * Math.cos(d) + p1[0] * Math.sin(d) * Math.cos(ps) + p2[0] * Math.sin(d) * Math.sin(ps),
        u[1] * Math.cos(d) + p1[1] * Math.sin(d) * Math.cos(ps) + p2[1] * Math.sin(d) * Math.sin(ps),
        u[2] * Math.cos(d) + p1[2] * Math.sin(d) * Math.cos(ps) + p2[2] * Math.sin(d) * Math.sin(ps),
      ];
      const R = 52 + ((i * 7) % 15);
      this.cluster.push({ p: [dir[0] * R, dir[1] * R, dir[2] * R], mag: 0.55 + 0.45 * ((i * 29) % 100) / 100 });
    }
  }

  /** estado de la estrella en el tiempo visual actual */
  starState(): { p: number[]; v: number[] } {
    return stateAt(this.star.el, this.starM(this.t));
  }

  /** cambia la masa del BH central: recalcula r_t de la estrella activa */
  setBhMass(m: number): void {
    this.mbh = m;
    this.setStar(this.spec);
  }

  /** cambia la estrella devorada: reescala r_t, la orbita y la camara */
  setStar(spec: StarSpec): void {
    this.spec = spec;
    this.rt = Math.max(0.01, tidalRadius(spec, this.mbh));
    /* la escala de dibujo se normaliza (r_t ~ 21.9 M): a r_t fisico de una
       gigante la sombra mide 2 px y no se ve nada. El fisico queda en labels. */
    this.rtSim = R_TIDAL;
    const rel = Math.log10(1 + spec.r);
    this.visR = Math.max(0.75, Math.min(1.05, 0.8 + 0.08 * rel));
    this.whole = this.rt < 1.9;
    const cam = this.compact ? 148 : 114;
    this.camR = cam;
    const rp = R_TIDAL;
    const ra = this.compact ? 36 : 60;
    const as = (rp + ra) / 2;
    const es = 1 - rp / ra;
    const inc = 14 * (Math.PI / 180);
    this.star = { el: { a: as, e: es, inc, node: 0.35, argp: 0, M0: 0 }, alive: true };
    this.debris = [];
    this.t = 0;
    this.phase = "Aparición";
    this.accretion = 0;
    this.flare = 0;
  }

  /** anomalia media de la estrella en funcion del tiempo visual */
  private starM(t: number): number {
    // apocentro (M=pi) en t=0, periapsis (M=2pi) en t=T_DISRUPT
    // apocentro (M=pi) en t=0, periapsis (M=2pi) en t=T_DISRUPT
    return Math.PI + (Math.PI * t) / T_DISRUPT;
  }

  reset(): void {
    this.t = 0;
    this.debris = [];
    this.star.alive = true;
    this.accretion = 0;
    this.flare = 0;
  }

  private disrupt(): void {
    if (this.whole) {
      this.star.alive = false;
      return;
    }
    const st = stateAt(this.star.el, this.starM(T_DISRUPT));
    const p = st.p;
    const v = st.v;
    const vmag = Math.hypot(v[0], v[1], v[2]);
    const n = 320;
    for (let i = 0; i < n; i++) {
      // spread de velocidad: +- la velocidad de escape de la estrella
      /* Spread de velocidad exagerado para el time-lapse: el fisico es
         v_esc(R*) ~ 9e-4 (0.3% de la velocidad orbital) y en UNA orbita no se
         separa nada. Aca se usa 1.8% para que la corriente se lea. Declarado. */
      const dv = 0.07;
      const u = (i / (n - 1)) * 2 - 1; // -1..1
      const s = u * dv;
      // direccion: a lo largo de la orbita (energia) + un poco transversal
      const rhat = [p[0] / Math.hypot(...p), p[1] / Math.hypot(...p), p[2] / Math.hypot(...p)];
      const vhat = [v[0] / vmag, v[1] / vmag, v[2] / vmag];
      const jitter = ((i * 97) % 100) / 100 - 0.5;
      const vv = [
        v[0] + vhat[0] * s * vmag + rhat[0] * s * vmag * 0.35 + jitter * s * 0.4,
        v[1] + vhat[1] * s * vmag + rhat[1] * s * vmag * 0.35 + jitter * s * 0.4,
        v[2] + vhat[2] * s * vmag + rhat[2] * s * vmag * 0.35 + jitter * s * 0.4,
      ];
      /* la estrella llega estirada (~3 M): las particulas nacen repartidas a lo
         largo de la velocidad, no todas en un punto (eso hacia el blob) */
      const spread = Math.max(0.06, 0.08 * this.rtSim);
      const off = (i / (n - 1) - 0.5) * 2 * spread;
      const p0 = [p[0] + vhat[0] * off, p[1] + vhat[1] * off, p[2] + vhat[2] * off];
      const el = elementsFromRV(p0, vv);
      if (!Number.isFinite(el.a) || !Number.isFinite(el.e)) continue;
      // si quedo no ligada o casi parabolica, la orbita no existe (NaN en b)
      if (!(el.a > 2.5) || !(el.e >= 0) || !(el.e < 0.99)) continue;
      const rp = el.a * (1 - el.e);
      this.debris.push({
        el,
        a0: el.a,
        e0: el.e,
        rp0: rp,
        born: T_DISRUPT,
        dead: false,
        deadAt: 0,
        decay: 0.86 + 0.28 * (((i * 41) % 100) / 100),
      });
    }
    this.star.alive = false;
  }

  /** avanza el modelo; dt en segundos visuales */
  step(dt: number): void {
    this.t += dt;
    if (this.star.alive && this.t >= T_DISRUPT) this.disrupt();
    if (this.t > T_END) {
      this.reset();
      return;
    }

    // decaimiento viscoso: a cae mas rapido que r_p -> la orbita circulariza y
    // la corriente se asienta en el disco. Escala visual (no MHD).
    let falling = 0;
    for (const d of this.debris) {
      if (d.dead) continue;
      const age = this.t - d.born;
      /* La corriente cae rapido a ~8.6 M (el hueco entre la sombra y el borde
         interno del disco) y ahi se redondea y se envuelve. Despues se hunde
         lento hasta el horizonte. Escala visual, no MHD. */
      const aEnd = Math.max(2.4, 0.4 * this.rtSim);
      const aNow = (aEnd + (d.a0 - aEnd) * Math.exp(-age / 4)) * Math.exp(-age / 55);
      const eNow = d.e0 * Math.exp(-age / 8);
      d.el.a = aNow;
      d.el.e = Math.min(0.97, Math.max(0, eNow));
      if (aNow < Math.max(2.2, 0.12 * this.rtSim)) {
        d.dead = true;
        d.deadAt = this.t;
        continue;
      }
      falling++;
    }
    const frac = falling / Math.max(1, this.debris.length);
    // curva cualitativa: sube con la corriente y decae como t^(-5/3)
    const x = Math.max(0, (this.t - T_DISRUPT) / 16);
    const rise = Math.min(1, x * 1.4);
    const decay = x < 1 ? 1 : Math.pow(x, -5 / 3);
    this.flare = this.t > T_DISRUPT ? rise * decay * (0.55 + 0.45 * frac) * 1.25 : 0;
    this.accretion = this.t > T_DISRUPT ? rise * (1 - Math.pow(Math.max(0, 1 - (this.t - T_DISRUPT) / 34), 2)) : 0;

    this.phase =
      this.t < 4 ? "Aparición"
        : this.t < T_DISRUPT ? "Órbita"
          : this.t < T_DISRUPT + 2.5 ? "Disrupción"
            : this.t < 26 ? "Corriente"
              : this.t < 42 ? "Acreción"
                : "Engullida";
  }

  /** posiciones actuales de la estrella, la corriente y el cumulo */
  positions(): {
    star: number[] | null;
    debris: { p: number[]; dead: boolean }[];
    cluster: { p: number[]; mag: number }[];
  } {
    let star: number[] | null = null;
    if (this.star.alive) {
      const sp = this.starState().p;
      if (sp.every((v) => Number.isFinite(v))) star = sp;
    }
    const debris: { p: number[]; dead: boolean }[] = [];
    for (const d of this.debris) {
      const age = this.t - d.born;
      const M = d.el.M0 + age * T_COMPRESS * Math.sqrt(GM / Math.max(d.a0 ** 3, 1e-6));
      const st = stateAt(d.el, M);
      if (!st.p.every((v) => Number.isFinite(v))) continue;
      debris.push({ p: st.p, dead: d.dead });
    }
    return { star, debris, cluster: this.cluster };
  }
}

export { isco };

export const MAX_SRC = 48;

export interface SourceBuffers {
  a: Float32Array;
  b: Float32Array;
  c: Float32Array;
  d: Float32Array;
  m: Float32Array;
  n: number;
  ns: number;
}

/**
 * Empaqueta el estado del TDE para el ray marcher. Cada fuente es una esfera
 * (A.xyz, radio) o una capsula (A -> B); el shader mide la distancia 3D en el
 * cruce del rayo con el radio de la fuente, asi que la lente, las imagenes
 * multiples y la oclusion por el disco son las del integrador exacto.
 * El radio es visual (la estrella fisica mide 0.023 M).
 */
export function buildSources(m: TdeModel, out: SourceBuffers): SourceBuffers {
  const { a, b, c, d, m: mb } = out;
  let n = 0;
  const push = (
    ax: number, ay: number, az: number, ar: number,
    bx: number, by: number, bz: number, br: number,
    cr: number, cg: number, cb: number, ci: number,
  ) => {
    if (n >= MAX_SRC) return;
    const vals = [ax, ay, az, ar, bx, by, bz, br, cr, cg, cb, ci];
    for (let k = 0; k < vals.length; k++) if (!Number.isFinite(vals[k])) return;
    if (!(ar > 0)) return;
    if (br > 0.5) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      if (!(dx * dx + dy * dy + dz * dz > 1e-6)) return;
    }
    /* redshift gravitatorio estatico por fuente: g = sqrt(1-2M/r),
       I ~ g^4 y la luz se enrojece al acercarse al horizonte */
    {
      const mx0 = br > 0.5 ? (ax + bx) * 0.5 : ax;
      const my0 = br > 0.5 ? (ay + by) * 0.5 : ay;
      const mz0 = br > 0.5 ? (az + bz) * 0.5 : az;
      const rr = Math.hypot(mx0, my0, mz0);
      const gg = Math.sqrt(Math.max(0, 1 - 2 / Math.max(rr, 2.02)));
      const dim = gg * gg * gg * gg;
      cr *= 0.6 + 0.4 * gg;
      cg *= 0.5 + 0.5 * gg;
      cb *= 0.35 + 0.65 * gg;
      ci *= dim;
    }
    const i4 = n * 4;
    a[i4] = ax; a[i4 + 1] = ay; a[i4 + 2] = az; a[i4 + 3] = ar;
    b[i4] = bx; b[i4 + 1] = by; b[i4 + 2] = bz; b[i4 + 3] = br;
    c[i4] = cr; c[i4 + 1] = cg; c[i4 + 2] = cb; c[i4 + 3] = ci;
    const mx = br > 0.5 ? (ax + bx) * 0.5 : ax;
    const my = br > 0.5 ? (ay + by) * 0.5 : ay;
    const mz = br > 0.5 ? (az + bz) * 0.5 : az;
    d[n] = 1 / Math.max(Math.hypot(mx, my, mz), 3.2);
    const i4m = n * 4;
    mb[i4m] = mx; mb[i4m + 1] = my; mb[i4m + 2] = mz;
    mb[i4m + 3] = br > 0.5
      ? 0.5 * Math.hypot(bx - ax, by - ay, bz - az) + ar
      : ar;
    n++;
  };

  const pos = m.positions();
  const sphereCount = 8; // 6 del cumulo + estrella + halo

  // cumulo de fondo: esferas tenues, blanco calido
  for (const cl of pos.cluster) {
    const p = cl.p;
    push(p[0], p[1], p[2], 0.34, 0, 0, 0, 0, 1.0, 0.92, 0.8, 0.85 * cl.mag);
  }

  // estrella: plasma tidal (cadena de lobulos a lo largo del eje radial)
  if (pos.star) {
    const st = m.starState();
    const p = st.p;
    const rr = Math.hypot(p[0], p[1], p[2]) || 1;
    /* eje radial (hacia el BH): la marea estira la estrella en esa direccion */
    const ax = [-p[0] / rr, -p[1] / rr, -p[2] / rr];
    const vr = m.visR;
    const tide = Math.min(1, Math.max(0, 2.0 - rr / m.rtSim));
    const [cr0, cg0, cb0] = tempToRGB(m.spec.temp);
    /* volumen ~constante: se estira en el eje y se comprime en el transversal */
    const half = vr * (0.5 + 2.4 * tide);
    const radT = vr * (1 - 0.3 * tide);
    const offs = [-0.88, -0.28, 0.34, 0.9];
    const rads = [0.56, 0.98, 0.92, 0.52];
    const brs = [0.5, 1.0, 0.9, 0.45];
    for (let i = 0; i < 4; i++) {
      push(
        p[0] + ax[0] * offs[i] * half,
        p[1] + ax[1] * offs[i] * half,
        p[2] + ax[2] * offs[i] * half,
        radT * rads[i],
        0, 0, 0, 0,
        cr0, cg0, cb0, 24 * brs[i],
      );
    }
    // halo tenue de plasma
    push(p[0], p[1], p[2], vr * 2.0, 0, 0, 0, 0, cr0, cg0, cb0, 0.10 / (m.vscale * (1 + m.rt / 80)));
  }

  /* corriente: capsulas entre particulas cercanas. Si una esta muerta o salto
     demasiado (hueco en la corriente), se corta el segmento. */
  const deb = pos.debris;
  const alive: number[][] = [];
  for (const q of deb) if (!q.dead) alive.push(q.p);
  if (alive.length > 3) {
    const NCAP = 30;
    const stride = Math.max(2, Math.floor(alive.length / NCAP));
    for (let i = 0; i + stride < alive.length; i += stride) {
      const p0 = alive[i];
      const p1 = alive[i + stride];
      const sep = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      if (sep > 9) continue;
      const mx = (p0[0] + p1[0]) * 0.5;
      const my = (p0[1] + p1[1]) * 0.5;
      const mz = (p0[2] + p1[2]) * 0.5;
      const rr = Math.hypot(mx, my, mz);
      // cerca del agujero: azul-blanco caliente; lejos: ambar
      const hot = Math.min(1, Math.max(0, (26 - rr) / 16));
      const cr = 1.0 - 0.34 * hot;
      const cg = 0.66 + 0.24 * hot;
      const cb = 0.3 + 0.66 * hot;
      push(p0[0], p0[1], p0[2], 0.62 * m.vscale * Math.max(0.5, Math.min(6, m.rtSim / 21.9)), p1[0], p1[1], p1[2], 1, cr, cg, cb, ((1.0 + 0.45 * hot) / m.vscale) * (1 + m.flare * 1.6));
    }
  }

  out.n = n;
  out.ns = sphereCount;
  return out;
}
