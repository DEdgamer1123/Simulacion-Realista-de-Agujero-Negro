#version 300 es
/* GARGANTUA — geodesicas nulas de Kerr en Boyer-Lindquist.
 *
 * Todo por pixel:
 *   1. rayo de camara -> base local ortonormal (tetrada de observador estatico)
 *   2. constantes de impacto exactas (xi, eta, K)
 *   3. integracion RK4 en u = 1/r con tiempo de Mino
 *   4. cruces con el plano ecuatorial -> emision de disco con g de Cunningham
 *   5. escape -> mapa de cielo equirectangular (NASA/Goddard SVS 4851)
 *
 * Por que u = 1/r: lejos del agujero du/dtau -> +-1 (movimiento lineal en el
 * tiempo de Mino), asi que el paso se mantiene util sin cientos de iteraciones.
 * Con r y un paso fijo el error se acumulaba en la ida y en la vuelta.
 */
precision highp float;

out vec4 outColor;

uniform vec2 uRes;
uniform vec2 uJitter;
uniform vec3 uER;   // e_r en el punto de la camara
uniform vec3 uEth;  // e_theta
uniform vec3 uEph;  // e_phi
uniform vec3 uF;    // forward de la camara
uniform vec3 uU;    // up
uniform vec3 uR;    // right
uniform float uTanHalf;
uniform float uAspect;
uniform float uPhiCam;   // azimut de la camara: world = phi + uPhiCam
uniform float uTdeTime;
uniform int uBundle;   // tiempo del TDE (plasma/turbulencia)
uniform float uOffsetY;

uniform int uSteps;
uniform float uC;

uniform float uA;
uniform float uRin;
uniform float uRout;
uniform float uTpeak;
uniform float uTmodel;   // 0 uniforme, 1 perfil Shakura-Sunyaev
uniform float uDoppler;  // 0 / 1
uniform float uGain;
uniform float uExposure;
uniform float uTime;
uniform float uEdgeSoft;
uniform float uIPow;
uniform float uGclamp;
uniform float uRimGain;
uniform float uAlpha;
uniform float uStepTight;
uniform float uFlare;

#ifdef TDE_SOURCES
#define NSRC 48
uniform int uSrcCount;
uniform vec4 uSrcA[NSRC];   // xyz, radio visual
uniform vec4 uSrcB[NSRC];   // xyz, w>0.5 => capsula desde A
uniform vec4 uSrcC[NSRC];   // rgb, brillo superficial
uniform vec4 uSrcM[NSRC];   // centro medio xyz, radio de cota (rechazo barato)
uniform float uSrcR[NSRC];  // 1 / radio de la esfera (solo esferas)
uniform int uSrcNSphere;    // las esferas van primero
#endif
uniform float uSkyDesat;
uniform vec3 uSkyTint;

uniform sampler2D uSky;
uniform float uSkyGain;
uniform float uSkyRot;

/* Etapa 3: parche de cielo real, lentado por la misma geodesica */
uniform sampler2D uGal;
uniform vec3 uGalDir;
uniform vec3 uGalRight;
uniform vec3 uGalUp;
uniform vec2 uGalSize;
uniform float uGalGain;
uniform int uGalOn;

/* constantes precalculadas en CPU (tetrada exacta en r0, theta0) */
uniform float uMu0;
uniform float uXiK1;
uniform float uXiK2;
uniform float uEtaA;
uniform float uEtaB;
uniform float uEtaC;
uniform float uVrK;
uniform float uVmuK;
uniform float uRcam;
uniform float uUCap;   // 1 / (r+ * 1.015)
uniform float uUEsc;   // 1 / max(100, 1.25 r_cam)

const float PI = 3.141592653589793;

/* ---------- ruido del disco ---------- */

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 w = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

/* Filamentos del disco: FBM 2D periodico en azimut (cs = circulo unitario)
   con estructura mayormente radial. lodR/lodA son el pie del pixel en
   unidades de log r y de radian; las octavas que el pixel no puede resolver se
   desvanecen (cerca del sombrero el mapeo comprime varios radianes por pixel:
   sin esto el disco se ve como motion blur). */
float diskTexture(float r, float phi, float lodR, float lodA) {
  float lr = log(max(r / uRin, 1.0));
  float om = 1.0 / (pow(r, 1.5) + uA);
  /* El lado lejano se pliega sobre el eje: la textura se muestrea espejada
     respecto de phi = pi para que el pliegue caiga sobre un eje de simetria. */
  float dPhi = phi - PI;
  dPhi -= 2.0 * PI * floor((dPhi + PI) / (2.0 * PI));
  float ang = (PI - abs(dPhi)) - om * uTime;
  vec2 cs = vec2(cos(ang), sin(ang));

  float n = 0.0, wsum = 0.0;

  /* capa A — filamentos radiales: alta frecuencia azimutal (R grande), baja en
     log r. Es la que da las agujas que siguen la direccion del radio. */
  float a = 0.62, f = 2.6, R = 15.0;
  for (int k = 0; k < 3; k++) {
    float fade = (1.0 - smoothstep(0.8, 2.2, lodR * f)) * (1.0 - smoothstep(0.8, 2.2, lodA * R));
    float w = a * fade;
    n += w * vnoise(vec2(lr * f + float(k) * 7.31, float(k) * -3.77) + cs * R);
    wsum += w;
    a *= 0.72;
    f *= 2.1;
    R *= 1.45;
  }

  /* capa B — turbulencia 2D: rompe las agujas para que no queden como púas. */
  a = 0.52;
  f = 7.0;
  R = 3.2;
  for (int k = 0; k < 3; k++) {
    float fade = (1.0 - smoothstep(0.8, 2.2, lodR * f)) * (1.0 - smoothstep(0.8, 2.2, lodA * R));
    float w = a * fade;
    n += w * vnoise(vec2(lr * f + float(k) * 3.17, 2.3 * float(k) - 5.0) + cs * R);
    wsum += w;
    a *= 0.7;
    f *= 2.2;
    R *= 1.8;
  }

  /* media ponderada de las octavas resueltas; si no queda ninguna, la media */
  float nn = wsum > 1e-4 ? n / wsum : 0.5;
  float fil = smoothstep(0.28, 0.72, nn);
  return mix(0.15, 1.45, fil);
}

/* ---------- cuerpo negro (Planckian locus, Tanner Helland) ---------- */

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

vec3 blackbody(float T) {
  float t = clamp(T, 1000.0, 40000.0) / 100.0;
  float r, g, b;
  if (t <= 66.0) {
    r = 255.0;
    g = 99.4708025861 * log(t) - 161.1195681661;
  } else {
    r = 329.698727446 * pow(t - 60.0, -0.1332047592);
    g = 288.1221695283 * pow(t - 60.0, -0.0755148492);
  }
  if (t >= 66.0) b = 255.0;
  else if (t <= 19.0) b = 0.0;
  else b = 138.5177312231 * log(t - 10.0) - 305.0447927307;
  vec3 s = clamp(vec3(r, g, b) / 255.0, 0.0, 1.0);
  vec3 lin = srgbToLinear(s);
  float Y = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  return lin / max(Y, 1e-4);
}


/* ---------- ruido 3D para el plasma de la estrella/corriente ---------- */
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash31(i), hash31(i + vec3(1, 0, 0)), f.x);
  float b = mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), f.x);
  float c = mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), f.x);
  float d = mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}


#ifdef TDE_SOURCES
/* Emision de las fuentes del TDE en un punto del espacio: esferas y capsulas.
   Se integra a lo largo del rayo (el integrador ya trae la lente exacta, las
   imagenes multiples y la transmitancia del disco). */

/* distancia minima entre dos segmentos (Ericson) */
float segSeg(vec3 p1, vec3 q1, vec3 p2, vec3 q2) {
  vec3 d1 = q1 - p1;
  vec3 d2 = q2 - p2;
  vec3 r = p1 - p2;
  float a = dot(d1, d1);
  float e = dot(d2, d2);
  float f = dot(d2, r);
  float s, t;
  if (a <= 1e-8 && e <= 1e-8) return length(r);
  if (a <= 1e-8) {
    s = 0.0;
    t = clamp(f / e, 0.0, 1.0);
  } else {
    float c = dot(d1, r);
    if (e <= 1e-8) {
      t = 0.0;
      s = clamp(-c / a, 0.0, 1.0);
    } else {
      float b = dot(d1, d2);
      float den = a * e - b * b;
      s = den > 1e-8 ? clamp((b * f - c * e) / den, 0.0, 1.0) : 0.0;
      t = (b * s + f) / e;
      if (t < 0.0) {
        t = 0.0;
        s = clamp(-c / a, 0.0, 1.0);
      } else if (t > 1.0) {
        t = 1.0;
        s = clamp((b - c) / a, 0.0, 1.0);
      }
    }
  }
  vec3 c1 = p1 + d1 * s;
  vec3 c2 = p2 + d2 * t;
  return length(c1 - c2);
}

vec3 srcEmission(vec3 p0, vec3 p1) {
  /* Corriente = UNA polilinea. Se mide la distancia del TRAMO del rayo a cada
     tramo de la cinta y se aplica un solo perfil con la distancia minima: sin
     bandas por muestreo ni por suma de capsulas. */
  vec3 pm = 0.5 * (p0 + p1);
  float stepLen = length(p1 - p0);
  float dmin = 1e9;
  vec3 cBest = vec3(1.0);
  float iBest = 0.0;
  float rBest = 0.6;
  for (int i = uSrcNSphere; i < NSRC; i++) {
    if (i >= uSrcCount) break;
    vec4 B = uSrcB[i];
    if (!(B.w > 0.5)) continue;
    vec4 M = uSrcM[i];
    if (!(M.w > 0.0)) continue;
    vec3 dm = pm - M.xyz;
    float bound = M.w + 0.5 * stepLen;
    if (!(dot(dm, dm) < bound * bound)) continue;
    vec4 A = uSrcA[i];
    if (!(A.w > 0.0)) continue;
    vec3 ab = B.xyz - A.xyz;
    if (!(dot(ab, ab) > 1e-8)) continue;
    float d = segSeg(p0, p1, A.xyz, B.xyz);
    if (!(d >= 0.0)) continue;
    if (d < dmin) {
      dmin = d;
      cBest = uSrcC[i].rgb;
      iBest = uSrcC[i].w;
      rBest = A.w;
    }
  }
  vec3 acc = vec3(0.0);
  float qc = 1.0 - dmin / max(rBest, 1e-3);
  float qh = 1.0 - dmin / (rBest * 2.8);
  if (qh > 0.0) {
    float f = max(qc, 0.0);
    float h = max(qh, 0.0);
    float turb = 0.85 + 0.3 * vnoise3(pm * 0.45 + vec3(0.0, uTdeTime * 0.3, 0.0));
    acc = cBest * (iBest * turb * (f * f + 0.18 * h * h));
  }
  return acc;
}
#endif


/* ---------- helpers de integracion ---------- */

/* dphi/dtau como polinomio en u (una sola division). Delta/r^2 = 1-2u+a^2u^2,
   asi que -a(2r-a xi)/Delta = -a(2u - a xi u^2)/(1-2u+a^2u^2), y los dos terminos
   van sobre el mismo denominador. */
float phiRate(float uu, float mm, float xi, float a2) {
  float om = max(1.0 - mm * mm, 1e-4);
  float Dp = 1.0 - 2.0 * uu + a2 * uu * uu;
  float num = -uA * (2.0 * uu - uA * xi * uu * uu) * om - xi * Dp;
  return num / max(Dp * om, 1e-6);
}

/* interpolacion cubica de Hermite de una componente */
float herm(float y0, float v0, float y1, float v1, float dt, float s) {
  float s2 = s * s;
  float s3 = s2 * s;
  return (2.0 * s3 - 3.0 * s2 + 1.0) * y0 + (s3 - 2.0 * s2 + s) * dt * v0 +
         (-2.0 * s3 + 3.0 * s2) * y1 + (s3 - s2) * dt * v1;
}

/* ---------- disco ---------- */

vec3 diskEmission(float r, float phi, float xi, float lodR, float lodA, out float alpha) {
  alpha = 0.0;
  if (r < uRin || r > uRout) return vec3(0.0);

  float Temit = uTpeak;
  if (uTmodel > 0.5) {
    float xx = r / uRin;
    Temit = uTpeak * pow(xx, -0.75) * pow(max(1.0 - pow(xx, -0.5), 0.0), 0.25) / 0.488;
  }
  if (Temit < 300.0) return vec3(0.0);

  /* g de Cunningham. Para display se limita a uGclamp: el beaming real llega a
     g^4 ~ 80x y sin techo el lado que se acerca se quema en blanco y se pierde
     toda la textura. El limite es de display; la validacion de asimetria mide
     la emision fisica en el script CPU, no este valor. */
  float g = 1.0;
  if (uDoppler > 0.5) {
    float num = sqrt(max(1.0 - 3.0 / r + 2.0 * uA / pow(r, 1.5), 1e-4));
    float den = 1.0 + (uA - xi) / pow(r, 1.5);
    g = clamp(num / max(den, 0.05), 0.02, uGclamp);
  }

  float Tobs = Temit * g;
  float I = pow(max(Tobs / 4500.0, 1e-3), uIPow) * uGain * uExposure * uFlare;

  /* borde interior nitido + rim interior brillante + cuerpo fino + borde
     exterior definido (antes era un perfil ancho de 0.45+0.9*exp(-2.6x)). */
  float x = clamp((r - uRin) / max(uRout - uRin, 1e-3), 0.0, 1.0);
  float edgeIn = smoothstep(0.0, uEdgeSoft, x);
  float rim = 1.0 + uRimGain * exp(-16.0 * x);
  float body = 0.3 + 0.85 * exp(-5.0 * x);
  float outer = 1.0 - smoothstep(0.88, 1.0, x);
  float radial = edgeIn * rim * body * outer;

  /* Grado de color de display: el cuerpo negro a 4500 K es un blanco calido
     (su chromaticidad real), no un ambar. Se satura la chromaticidad alrededor
     de la luminancia para acercarse a la imagen de la pelicula. Declarado en el
     panel: el color es una aproximacion de cromaticidad + grade. */
  vec3 bb = blackbody(Tobs);
  float Yb = dot(bb, vec3(0.2126, 0.7152, 0.0722));
  bb = max(vec3(0.0), Yb + (bb - Yb) * 2.2);

  alpha = uAlpha;
  /* Cerca del eje de giro el acimut es singular en Boyer–Lindquist: el rayo
     pasa a menos de ~0.1 M del eje, el mapeo (r,phi)->pantalla se comprime
     varios radianes por pixel y la textura no esta resuelta. Se usa su media,
     que es el resultado filtrado correcto. */
  float seam = smoothstep(0.12, 2.2, abs(xi));
  float tex = mix(0.79, diskTexture(r, phi, lodR, lodA), seam);
  return bb * (I * tex * radial);
}

/* ---------- shader principal ---------- */

vec3 shadeRay(vec2 pt) {
  vec3 dirCam = normalize(uF + pt.x * uTanHalf * uR + pt.y * uTanHalf * uU);

  float nr = dot(dirCam, uER);
  float nth = dot(dirCam, uEth);
  float nphi = dot(dirCam, uEph);

  /* constantes de impacto exactas (tetrada de observador estatico) */
  float xi = -nphi * uXiK1 - uXiK2;
  float eta = nth * nth * uEtaA + uEtaB + xi * xi * uEtaC;
  float K = eta + (xi - uA) * (xi - uA);
  float Qc = eta + xi * xi - uA * uA;

  float u = 1.0 / uRcam;
  float mu = uMu0;
  float phi = 0.0;
  float vr = nr * uVrK;
  float vu = -vr * u * u;
  float vmu = nth * uVmuK;

  float a2 = uA * uA;
  float accA = 3.0 * K;
  float accB = -2.0 * a2 * eta;

  vec3 col = vec3(0.0);
  float trans = 1.0;
  bool captured = false;
  bool escaped = false;
  vec3 skyDir = vec3(0.0, 0.0, 1.0);

  float prevMu = mu;
  float prevU = u;
  float prevPhi = phi;

  /* Paso base en tiempo de Mino. Cerca del campo fuerte (u > ~0.2, r < 5 M) se
     achica: ahi el rayo se enrosca en la esfera de fotones y la fase acumulada
     decide en que radio cruza el disco, o sea cuantiza el anillo. El disco
     (r >= 9.26 M, u <= 0.11) no paga nada. */
  float dtBase = uC / sqrt(abs(Qc) + K + 1.0);

  for (int i = 0; i < uSteps; i++) {
    /* Paso fino SOLO para los rayos que se enroscan: cerca del campo fuerte
       (r < ~5.5) y con velocidad radial casi nula (vu ~ 0, el punto de retorno
       de la esfera de fotones). Es ahi donde la fase acumulada decide el radio
       de cruce con el disco y cuantiza el anillo. El resto de la escena, y el
       disco a 9.26 M, no paga nada. */
    float dt = dtBase * (1.0 - uStepTight * smoothstep(0.16, 0.42, u));
    /* ---- RK4 sobre (u, mu) ---- */
    float k1u = vu, k1m = vmu;
    float a1u = u * (-Qc + u * (accA + accB * u));
    float a1m = mu * (-Qc - 2.0 * a2 * mu * mu);

    float uh = u + 0.5 * dt * k1u;
    float mh = mu + 0.5 * dt * k1m;
    float k2u = vu + 0.5 * dt * a1u;
    float k2m = vmu + 0.5 * dt * a1m;
    float a2u = uh * (-Qc + uh * (accA + accB * uh));
    float a2m = mh * (-Qc - 2.0 * a2 * mh * mh);

    float uh2 = u + 0.5 * dt * k2u;
    float mh2 = mu + 0.5 * dt * k2m;
    float k3u = vu + 0.5 * dt * a2u;
    float k3m = vmu + 0.5 * dt * a2m;
    float a3u = uh2 * (-Qc + uh2 * (accA + accB * uh2));
    float a3m = mh2 * (-Qc - 2.0 * a2 * mh2 * mh2);

    float ue = u + dt * k3u;
    float me = mu + dt * k3m;
    float k4u = vu + dt * a3u;
    float k4m = vmu + dt * a3m;
    float a4u = ue * (-Qc + ue * (accA + accB * ue));
    float a4m = me * (-Qc - 2.0 * a2 * me * me);

    float s6 = dt / 6.0;
    float uN = u + s6 * (k1u + 2.0 * k2u + 2.0 * k3u + k4u);
    float muN = mu + s6 * (k1m + 2.0 * k2m + 2.0 * k3m + k4m);
    float vuN = vu + s6 * (a1u + 2.0 * a2u + 2.0 * a3u + a4u);
    float vmuN = vmu + s6 * (a1m + 2.0 * a2m + 2.0 * a3m + a4m);

    /* ---- phi: RK4 sobre las mismas etapas (sin ramas: la subdividision del
       polo encarecia el shader por presion de registros) ---- */
    float phi0 = phiRate(u, mu, xi, a2);
    float phi1 = phiRate(uh, mh, xi, a2);
    float phi2 = phiRate(uh2, mh2, xi, a2);
    float phi3 = phiRate(ue, me, xi, a2);
    float phiN = phi + s6 * (phi0 + 2.0 * phi1 + 2.0 * phi2 + phi3);

    /* ---- cruce del plano ecuatorial ---- */
    if (prevMu * muN <= 0.0 && prevMu != muN) {
      float tt = prevMu / (prevMu - muN);
      float uc = mix(prevU, uN, tt);
      float rc = 1.0 / max(uc, 1e-4);
      float phic = mix(prevPhi, phiN, tt);
      /* pie del pixel en el plano del disco (para el LOD de la textura) */
      float lrC = log(max(rc / uRin, 1.0));
      float lodR = fwidth(lrC);
      float lodA = fwidth(phic);
      float alpha;
      vec3 emis = diskEmission(rc, phic + uPhiCam, xi, lodR, lodA, alpha);
      col += trans * emis;
      trans *= (1.0 - alpha);
    }

#ifdef TDE_SOURCES
    /* Integral de camino: en cada paso se evalua la emision de las fuentes en
       el punto del rayo y se multiplica por el largo del paso. Un paso de cada
       dos (ds x2) alcanza para que un tubo de 0.5 M quede continuo. */
    if (uN < 0.16 && trans > 0.015) {
      float rN = 1.0 / max(uN, 1e-6);
      float sn = sqrt(max(1.0 - muN * muN, 1e-6));
      vec3 pw = vec3(rN * sn * cos(phiN + uPhiCam), rN * sn * sin(phiN + uPhiCam), rN * muN);
      float dmu = muN - mu;
      float dph = phiN - phi;
      float dr = (u - uN) / max(u * uN, 1e-6);
      float ds = sqrt(dr * dr + rN * rN * (dmu * dmu / max(1.0 - muN * muN, 1e-4) + (1.0 - muN * muN) * dph * dph));
      /* La imagen secundaria (rayo que ya paso el pericentro y sale) es un
         rasgo de ~1 px: se atenua para que no aliasa en puntos. La primaria,
         que tambien viene lentada, queda entera. */
      float wsec = abs(phiN) > 4.5 ? 0.45 : 1.0;
      float rO = 1.0 / max(u, 1e-6);
      float snO = sqrt(max(1.0 - mu * mu, 1e-6));
      vec3 p0w = vec3(rO * snO * cos(phi + uPhiCam), rO * snO * sin(phi + uPhiCam), rO * mu);
      col += trans * srcEmission(p0w, pw) * (ds * wsec);

      /* Esferas (estrella y cumulo) por CRUCE de radio: el paso del rayo a 60 M
         es de ~4 M y un muestreo volumetrico se las salta; el cruce interpolado
         da el disco exacto a cualquier distancia. */
      for (int j = 0; j < NSRC; j++) {
        if (j >= uSrcNSphere) break;
        vec4 Bj = uSrcB[j];
        if (Bj.w > 0.5) continue;
        float us = uSrcR[j];
        if ((u - us) * (uN - us) < 0.0) {
          float tt = (u - us) / (u - uN);
          float uc = mix(u, uN, tt);
          float muc = mix(mu, muN, tt);
          float phic = mix(phi, phiN, tt);
          float rS = 1.0 / max(uc, 1e-4);
          float sn = sqrt(max(1.0 - muc * muc, 1e-6));
          vec3 pc = vec3(rS * sn * cos(phic + uPhiCam), rS * sn * sin(phic + uPhiCam), rS * muc);
          vec4 Aj = uSrcA[j];
          if (!(Aj.w > 0.0)) continue;
          float d = length(pc - Aj.xyz);
          float boil = vnoise3(pc * 1.1 + vec3(0.0, uTdeTime * 0.45, 0.0));
          float surf = Aj.w * (1.0 + 0.16 * (boil - 0.5));
          float q = sqrt(max(1.0 - pow(d / max(surf, 1e-3), 2.0), 0.0));
          if (q > 0.0) {
            float plasma = 0.68 + 0.64 * vnoise3(pc * 2.6 + vec3(uTdeTime * 0.7, 0.0, uTdeTime * 0.4));
            col += trans * mix(uSrcC[j].rgb, vec3(1.0), 0.15 * q) * (uSrcC[j].w * plasma * pow(q, 2.4) * (0.45 + 0.55 * q));
          }
        }
      }
    }
#endif

    u = uN;
    mu = muN;
    phi = phiN;
    vu = vuN;
    vmu = vmuN;
    prevMu = mu;
    prevU = u;
    prevPhi = phi;

    if (u != u || mu != mu) break;

    if (u >= uUCap) {
      captured = true;
      break;
    }
    if (u <= uUEsc && vu < 0.0) {
      escaped = true;
      float r = 1.0 / u;
      float s = sqrt(max(1.0 - mu * mu, 1e-6));
      vec3 er = vec3(s * cos(phi + uPhiCam), s * sin(phi + uPhiCam), mu);
      vec3 eth = vec3(mu * cos(phi + uPhiCam), mu * sin(phi + uPhiCam), -s);
      vec3 eph = vec3(-sin(phi + uPhiCam), cos(phi + uPhiCam), 0.0);
      float vth = -vmu / s;
      float vph = phiRate(u, mu, xi, a2);
      vec3 vv = (-vu / (u * u)) * er + (r * vth) * eth + (r * s * vph) * eph;
      skyDir = normalize(vv);
      break;
    }
  }

  /* El cielo se muestrea SIEMPRE (fuera del branch) para que dFdx/dFdy de la
     direccion sean validos y textureGrad elija el mip correcto: sin eso las
     estrellas se estiran en rayas verticales cerca de los polos del mapa. */
  float th = acos(clamp(skyDir.z, -1.0, 1.0));
  float ph = atan(skyDir.y, skyDir.x);
  vec2 uvSky = vec2(0.5 - ph / (2.0 * PI) + uSkyRot, th / PI);
  vec3 sky = textureGrad(uSky, uvSky, dFdx(uvSky), dFdy(uvSky)).rgb;
  sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))), sky, uSkyDesat) * uSkyTint;
  /* parche de galaxia/nebulosa: se muestrea en la direccion de escape, asi la
     lente (arcos, imagenes multiples) sale de la misma geodesica */
  vec3 gal = vec3(0.0);
  float gm = 0.0;
  if (uGalOn == 1) {
    float df = dot(skyDir, uGalDir);
    if (df > 0.02) {
      vec2 p = vec2(dot(skyDir, uGalRight), dot(skyDir, uGalUp)) / (df * uGalSize);
      vec2 ap = abs(p);
      if (ap.x < 1.0 && ap.y < 1.0) {
        vec2 guv = p * 0.5 + 0.5;
        gal = textureGrad(uGal, guv, dFdx(guv), dFdy(guv)).rgb;
        /* feather eliptico: el recorte no debe mostrar el borde rectangular */
        float edge = smoothstep(1.0, 0.86, max(ap.x, ap.y));
        float radial = smoothstep(1.0, 0.55, length(p));
        gm = edge * radial;
      }
    }
  }
  if (escaped) {
    col += sky * uSkyGain;
    col += gal * (gm * uGalGain);
  }

  if (col != col) col = vec3(0.0);
  return max(col, vec3(0.0));
}

void main() {
  vec2 pt = (2.0 * gl_FragCoord.xy - uRes) / uRes.y;
  pt.x *= uAspect;
  pt.y += uOffsetY;
  /* Ray bundle adaptativo (DNGR): 4 rayos en un cono sub-pixel solo en la
     banda de la curva critica; el resto, 1 rayo. */
  float bApp = uRcam * length(pt) * uTanHalf;
  float bcrit = 5.2 - 0.5 * uA;
  float near = 1.0 - smoothstep(0.35, 1.0, abs(bApp - bcrit));
  vec2 px = vec2(2.0 / uRes.y);
  vec3 c;
#ifdef RAY_BUNDLE
  if (near > 0.5) {
    c = 0.25 * (
      shadeRay(pt + vec2(-0.25, -0.25) * px) +
      shadeRay(pt + vec2(0.25, -0.25) * px) +
      shadeRay(pt + vec2(-0.25, 0.25) * px) +
      shadeRay(pt + vec2(0.25, 0.25) * px)
    );
  } else {
    c = shadeRay(pt + uJitter * px * 1.35);
  }
#else
  c = shadeRay(pt + uJitter * px * 1.35);
#endif
  outColor = vec4(c, 1.0);
}
