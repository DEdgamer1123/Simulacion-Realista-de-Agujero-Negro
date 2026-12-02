/**
 * GARGANTUA — geodesicas nulas de Kerr en Boyer–Lindquist + tiempo de Mino.
 * Implementacion de referencia en float64 (CPU) usada por scripts/validate-cpu
 * y por el preview de scripts/render-cpu. El shader es un port linea a linea.
 *
 * Unidades G = c = M = 1. El signo de `xi` sigue la convencion fisica
 * (xi = L_z/E del foton que viaja hacia el observador).
 */

export const T_REF = 4500;
export const DEG = Math.PI / 180;

/* ---------- cantidades basicas ---------- */

export function horizon(a) {
  return 1 + Math.sqrt(Math.max(0, 1 - a * a));
}

export function isco(a) {
  const c1 = Math.cbrt(1 - a * a);
  const z1 = 1 + c1 * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  return 3 + z2 - Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
}

export function omegaK(r, a) {
  return 1 / (Math.pow(r, 1.5) + a);
}

/** factor de corrimiento exacto (Cunningham 1975) */
export function redshift(r, a, xi) {
  const num = Math.sqrt(Math.max(0, 1 - 3 / r + 2 * a / Math.pow(r, 1.5)));
  const den = 1 + (a - xi) / Math.pow(r, 1.5);
  return num / den;
}

/** perfil Shakura–Sunyaev con borde de torque nulo, normalizado a T_peak */
export function diskTemp(r, rIn, tPeak) {
  const x = r / rIn;
  if (x <= 1) return 0;
  return (tPeak * Math.pow(x, -0.75) * Math.pow(1 - Math.pow(x, -0.5), 0.25)) / 0.488;
}

/* ---------- cuerpo negro (Planckian locus, Tanner Helland) ---------- */

export function blackbodySRGB(T) {
  const t = Math.min(40000, Math.max(1000, T)) / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const cl = (v) => Math.min(1, Math.max(0, v / 255));
  return [cl(r), cl(g), cl(b)];
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const _bbCache = new Map();
/** color lineal con luminancia Y = 1 */
export function blackbodyLinear(T) {
  const key = Math.round(T);
  const hit = _bbCache.get(key);
  if (hit) return hit;
  const s = blackbodySRGB(key).map(srgbToLinear);
  const y = 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
  const out = s.map((v) => v / Math.max(y, 1e-6));
  if (_bbCache.size < 8192) _bbCache.set(key, out);
  return out;
}

/* ---------- ruido procedural del disco ---------- */

function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const n00 = hash2(xi, yi), n10 = hash2(xi + 1, yi);
  const n01 = hash2(xi, yi + 1), n11 = hash2(xi + 1, yi + 1);
  return (n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v;
}

/**
 * Textura del disco: filamentos radiales (alta frecuencia en log r) con
 * modulacion azimutal lenta. La baja frecuencia en phi es deliberada: cerca del
 * "sombrero" el mapeo (r,phi)->pantalla se comprime ~7 rad por pixel, asi que
 * una textura con detalle azimutal fino aliasea sin remedio.
 */
export function diskTexture(r, phi, t, a, rIn = 9.26) {
  const lr = Math.log(r / rIn);
  const ang = phi - omegaK(r, a) * t;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const n1 = vnoise(lr * 7.0 + 0.42 * ca, 0.42 * sa);
  const n2 = vnoise(lr * 2.6 + 1.55 * ca + 5.1, 1.55 * sa - 3.3);
  const n3 = vnoise(lr * 15.0 + 0.18 * ca + 21.0, 0.18 * sa + 9.0);
  const n = 0.5 * n1 + 0.32 * n2 + 0.18 * n3;
  return Math.max(0.12, 0.8 + 0.58 * (n - 0.5));
}

/* ---------- condiciones iniciales de la camara ---------- */

/**
 * Construye (xi, eta, velocidades) desde la direccion local unitaria `n`
 * medida por un observador estatico en (r0, theta0). Tetrada exacta.
 */
export function initialState(a, r0, th0, n) {
  const s0 = Math.max(1e-6, Math.sin(th0));
  const c0 = Math.cos(th0);
  const S = r0 * r0 + a * a * c0 * c0;
  const Dth = S - 2 * r0; // = Sigma - 2r
  const D = r0 * r0 - 2 * r0 + a * a;
  const A = (r0 * r0 + a * a) * (r0 * r0 + a * a) - a * a * D * s0 * s0;

  // xi = L_z/E del foton que llega al observador
  const k1 = (s0 * Math.sqrt(Math.max(0, A * Dth + 4 * a * a * r0 * r0 * s0 * s0))) / Dth;
  const xi = -n.nphi * k1 - (2 * a * r0 * s0 * s0) / Dth;

  // eta desde la direccion theta
  const eta = (n.nth * n.nth * S * S) / Dth - a * a * c0 * c0 + (xi * xi * c0 * c0) / (s0 * s0);
  const K = eta + (xi - a) * (xi - a);

  // velocidades en tiempo de Mino, en el sentido de trazado (hacia el agujero)
  const E = 1;
  const vr = n.nr * S * Math.sqrt(Math.max(D / Dth, 0)) * E;
  const vth = n.nth * S / Math.sqrt(Dth) * E;
  const vmu = -s0 * vth;

  return { xi, eta, K, vr, vmu, mu0: c0, D, Dth, S, R0: (r0 * r0 + a * a - a * xi) ** 2 - D * K };
}

/* ---------- integracion ---------- */

function stepSize(r, rH) {
  const base = Math.min(0.85, Math.max(0.018, 0.15 * Math.max(r - rH, 0.025)));
  // lejos del agujero el rayo es casi recto: el paso crece con r (ds ~ 5.7% r),
  // lo justo para que el presupuesto de 160 pasos cubra la ida y la vuelta.
  const grow = Math.max(1, r / 15);
  return base * grow;
}

/**
 * Traza un rayo. Devuelve capturas y los cruces con el plano ecuatorial.
 * `opts.steps` limita el presupuesto (agotado -> capturado).
 */
export function traceRay(a, r0, th0, n, opts = {}) {
  const steps = opts.steps ?? 400;
  const rH = horizon(a);
  const rEsc = Math.max(100, 1.25 * r0);
  const st = initialState(a, r0, th0, n);

  const { xi, eta, K } = st;
  const a2 = a * a;
  let r = r0;
  let mu = st.mu0;
  let phi = 0;
  let vr = st.vr;
  let vmu = st.vmu;

  const crossings = [];
  let captured = false;
  let escaped = false;
  let dirX = 0, dirY = 0, dirZ = 0;
  let used = 0;
  let bad = false;

  for (let i = 0; i < steps; i++) {
    used = i + 1;
    const ds = stepSize(r, rH);
    const dtau = ds / (r * r + a2);
    const h = 0.5 * dtau;

    // aceleraciones (midpoint)
    const ar0 = 2 * r * (r * r + a2 - a * xi) - (r - 1) * K;
    const am0 = -(eta + xi * xi - a2) * mu - 2 * a2 * mu * mu * mu;
    const rh = r + h * vr;
    const mh = mu + h * vmu;
    const ar1 = 2 * rh * (rh * rh + a2 - a * xi) - (rh - 1) * K;
    const am1 = -(eta + xi * xi - a2) * mh - 2 * a2 * mh * mh * mh;

    const vrN = vr + dtau * ar1;
    const vmuN = vmu + dtau * am1;
    const rN = rh + h * vrN;
    const muN = mh + h * vmuN;

    const rm = 0.5 * (r + rN);
    const mum = 0.5 * (mu + muN);
    const Dm = Math.max(rm * rm - 2 * rm + a2, 1e-4);
    const om = 1 - mum * mum;
    const phiRate = -a * (2 * rm - a * xi) / Dm - xi / Math.max(om, 1e-3);
    const phiN = phi + dtau * phiRate;

    if (!Number.isFinite(rN) || !Number.isFinite(muN) || !Number.isFinite(phiN)) { bad = true; break; }

    // cruce del plano ecuatorial
    if (mu * muN <= 0 && mu !== muN) {
      const t = mu / (mu - muN);
      const rc = r + (rN - r) * t;
      const phic = phi + (phiN - phi) * t;
      crossings.push({ r: rc, phi: phic, t: (i + t) / steps, order: crossings.length });
    }

    r = rN; mu = muN; phi = phiN; vr = vrN; vmu = vmuN;

    if (r <= rH * 1.015 || r < 0 || !Number.isFinite(r)) { captured = r <= rH * 1.015 || r < 0; bad = !Number.isFinite(r); break; }
    if (r >= rEsc && vr > 0) {
      escaped = true;
      // direccion asintotica desde la velocidad coordenada
      const s = Math.sqrt(Math.max(1 - mu * mu, 1e-6));
      const erx = s * Math.cos(phi), ery = s * Math.sin(phi), erz = mu;
      const etx = mu * Math.cos(phi), ety = mu * Math.sin(phi), etz = -s;
      const epx = -Math.sin(phi), epy = Math.cos(phi);
      const vth = -vmu / s;
      const rvth = r * vth;
      const rsvphi = r * s * (-a * (2 * r - a * xi) / Math.max(r * r - 2 * r + a2, 1e-4) - xi / Math.max(1 - mu * mu, 1e-3));
      let dx = vr * erx + rvth * etx + rsvphi * epx;
      let dy = vr * ery + rvth * ety + rsvphi * epy;
      let dz = vr * erz + rvth * etz;
      const len = Math.hypot(dx, dy, dz) || 1;
      dirX = dx / len; dirY = dy / len; dirZ = dz / len;
      break;
    }
    if (!Number.isFinite(r)) { bad = true; break; }
  }
  if (!captured && !escaped && !bad) captured = true;

  return { captured, escaped, crossings, dir: [dirX, dirY, dirZ], steps: used, bad, xi, eta, K };
}

/* ---------- camara ---------- */

export function cameraBasis(a, r0, th0, ph0, fovYdeg, aspect, roll = 0) {
  const s = Math.sin(th0), c = Math.cos(th0);
  const er = [s * Math.cos(ph0), s * Math.sin(ph0), c];
  const eth = [c * Math.cos(ph0), c * Math.sin(ph0), -s];
  const eph = [-Math.sin(ph0), Math.cos(ph0), 0];
  const F = [-er[0], -er[1], -er[2]];
  const U = [-eth[0], -eth[1], -eth[2]];
  // R = +e_phi: la imagen queda con el lado que se acerca a la izquierda
  // (convencion de las cartas del cielo: el este a la izquierda).
  const R = [eph[0], eph[1], eph[2]];
  if (roll) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const R2 = [R[0] * cr + U[0] * sr, R[1] * cr + U[1] * sr, R[2] * cr + U[2] * sr];
    const U2 = [-R[0] * sr + U[0] * cr, -R[1] * sr + U[1] * cr, -R[2] * sr + U[2] * cr];
    R[0] = R2[0]; R[1] = R2[1]; R[2] = R2[2];
    U[0] = U2[0]; U[1] = U2[1]; U[2] = U2[2];
  }
  const tanHalf = Math.tan((fovYdeg * Math.PI) / 360);
  return { er, eth, eph, F, U, R, tanHalf, aspect };
}

/** direccion local unitaria para el pixel (px, py) con py hacia arriba en [-1,1] */
export function pixelDir(basis, sx, sy) {
  const { F, U, R, tanHalf, aspect } = basis;
  const x = sx * aspect * tanHalf;
  const y = sy * tanHalf;
  let dx = F[0] + x * R[0] + y * U[0];
  let dy = F[1] + x * R[1] + y * U[1];
  let dz = F[2] + x * R[2] + y * U[2];
  const l = Math.hypot(dx, dy, dz);
  return { x: dx / l, y: dy / l, z: dz / l };
}

export function localComponents(basis, d) {
  const { er, eth, eph } = basis;
  return {
    nr: d.x * er[0] + d.y * er[1] + d.z * er[2],
    nth: d.x * eth[0] + d.y * eth[1] + d.z * eth[2],
    nphi: d.x * eph[0] + d.y * eph[1] + d.z * eph[2],
  };
}

/* ---------- sombra analitica de Kerr (Bardeen) ---------- */

/**
 * Contorno de la sombra de Kerr (Bardeen 1973): orbitas fotonicas esfericas
 * (R = R' = 0) proyectadas al cielo del observador lejano.
 * alpha = -xi/sin i,  beta^2 = eta + a^2 cos^2 i - xi^2 cot^2 i
 * Devuelve la mitad superior de la curva (beta >= 0) en unidades de M.
 */
export function shadowBoundary(a, inc, n = 3000) {
  const sinI = Math.sin(inc), cosI = Math.cos(inc);
  const out = [];
  if (Math.abs(a) < 1e-6) {
    for (let i = 0; i <= n; i++) {
      const t = (Math.PI * i) / n;
      out.push({ alpha: Math.sqrt(27) * Math.cos(t), beta: Math.sqrt(27) * Math.sin(t), r: 3 });
    }
    return out;
  }
  const rPro = 2 * (1 + Math.cos((2 / 3) * Math.acos(-a)));
  const rRet = 2 * (1 + Math.cos((2 / 3) * Math.acos(a)));
  for (let i = 0; i <= n; i++) {
    const r = rPro + ((rRet - rPro) * i) / n;
    if (Math.abs(r - 1) < 1e-9) continue;
    const xi = -(r * r * r - 3 * r * r + a * a * r + a * a) / (a * (r - 1));
    const K = (2 * r * (r * r + a * a - a * xi)) / (r - 1);
    const eta = K - (xi - a) * (xi - a);
    const alpha = -xi / sinI;
    const b2 = eta + a * a * cosI * cosI - xi * xi * ((cosI * cosI) / (sinI * sinI));
    out.push({ alpha, beta: Math.sqrt(Math.max(0, b2)), r });
  }
  return out;
}

export { srgbToLinear };
