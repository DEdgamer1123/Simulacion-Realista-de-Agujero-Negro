import { createProgram, type Program } from "../gl/program";
import { createTarget, resizeTarget, disposeTarget, createQuad, type Target } from "../gl/targets";
import { dprCap, isMobileViewport, type GLCtx } from "../gl/context";
import { loadSky, type SkyTexture } from "../gl/texture";
import type { LiveParams } from "../physics/presets";
import vsSource from "../shaders/fullscreen.vert.glsl?raw";
import bhSource from "../shaders/blackhole.frag.glsl?raw";
import downSource from "../shaders/bloom-down.frag.glsl?raw";
import upSource from "../shaders/bloom-up.frag.glsl?raw";
import compSource from "../shaders/composite.frag.glsl?raw";
import resolveSource from "../shaders/resolve.frag.glsl?raw";
import asciiSource from "../shaders/ascii.frag.glsl?raw";

export interface CameraState {
  r: number;
  theta: number;
  phi: number;
  fov: number;
  /** roll alrededor del eje de vision (rad) */
  roll?: number;
}

export interface DrawInfo {
  fps: number;
  steps: number;
  scale: number;
  medianMs: number;
  frames: number;
  times: number[];
}

const BLOOM_MIPS = 4;

/** precalcula la tetrada exacta de observador estatico en (r, theta) */
export function tetradConstants(a: number, r: number, theta: number) {
  const s = Math.max(1e-6, Math.sin(theta));
  const c = Math.cos(theta);
  const S = r * r + a * a * c * c;
  const Dth = S - 2 * r;
  const D = r * r - 2 * r + a * a;
  const A = (r * r + a * a) * (r * r + a * a) - a * a * D * s * s;
  const xiK1 = (s * Math.sqrt(Math.max(0, A * Dth + 4 * a * a * r * r * s * s))) / Dth;
  const xiK2 = (2 * a * r * s * s) / Dth;
  return {
    er: [s * Math.cos(0), s * Math.sin(0), c] as const,
    mu0: c,
    xiK1,
    xiK2,
    etaA: (S * S) / Dth,
    etaB: -a * a * c * c,
    etaC: (c * c) / (s * s),
    vrK: S * Math.sqrt(Math.max(D / Dth, 0)),
    vmuK: (-s * S) / Math.sqrt(Dth),
  };
}

function jitterTable(n = 16): [number, number][] {
  const halton = (i: number, b: number) => {
    let f = 1, r = 0, k = i;
    while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); }
    return r;
  };
  const out: [number, number][] = [];
  for (let i = 1; i <= n; i++) out.push([halton(i, 2) - 0.5, halton(i, 3) - 0.5]);
  return out;
}

export class Renderer {
  private gl: WebGL2RenderingContext;
  private ctx: GLCtx;
  private quad: WebGLVertexArrayObject;
  private progBH: Program;
  private progTDE: Program;
  private progBundleBH: Program;
  private progBundleTDE: Program;
  private progDown: Program;
  private progUp: Program;
  private progComp: Program;
  private progAscii: Program;
  private atlas: WebGLTexture | null = null;
  private galTex: WebGLTexture | null = null;
  private galaxy: { dir: number[]; right: number[]; up: number[]; half: number; aspect: number; anchor?: boolean } | null = null;
  galaxyGain = 1.35;
  /** tiempo del TDE para el ruido del plasma */
  tdeTime = 0;
  /** ray bundle en la curva critica: solo en pausa/captura (cuesta ~4x) */
  bundle = false;
  private progResolve: Program;
  private scene: Target;
  private history: Target;
  private mips: Target[] = [];
  private bloom: Target;
  private asciiA: Target | null = null;
  private asciiB: Target | null = null;
  private sky: SkyTexture | null = null;
  private float: boolean;

  renderScale = 1;
  steps: number;
  mobile: boolean;
  private frameIdx = 0;
  private lastGood = 0;
  private fpsValue = 60;
  private dtAvg = 0;
  private adaptedOnce = false;
  private lockQuality = false;
  minScale = 0.72;
  /** TAA-lite: jitter sub-pixel + historia acumulada */
  private taaReset = true;
  private jitterIdx = 0;
  private prevCam = { r: -1, theta: -1, phi: -1 };
  taaBlend = 0.22;
  /** multiplicador de emision del disco (flare del TDE) */
  flare = 1;
  /** fuentes del TDE: A(x,y,z,r), B(x,y,z,flag), C(rgb,intensidad), D(1/r) */
  tdeSources: { a: Float32Array; b: Float32Array; c: Float32Array; d: Float32Array; m: Float32Array; n: number; ns: number } | null = null;
  /** piso de calidad propio del preset TDE */
  qualityCap = 0;
  /** topes de pasos (el preset TDE los baja) */
  stepMin = 140;
  stepMax = 200;
  private lastChange = 0;
  private medianMs = 0;
  private tPrev = 0;

  constructor(ctx: GLCtx) {
    this.ctx = ctx;
    this.gl = ctx.gl;
    this.float = ctx.floatTargets;
    this.mobile = isMobileViewport();
    this.steps = this.mobile ? 160 : 240;
    this.stepMin = this.mobile ? 130 : 140;
    this.stepMax = this.mobile ? 140 : 200;
    this.minScale = this.mobile ? 0.8 : 0.72;
    const qs = new URLSearchParams(location.search);
    const qsSteps = Number(qs.get("steps"));
    if (qsSteps >= 40 && qsSteps <= 400) this.steps = qsSteps;
    const qsScale = Number(qs.get("scale"));
    if (qsScale > 0.3 && qsScale <= 1) this.renderScale = qsScale;
    this.lockQuality = qs.get("lock") === "1";
    const quality = qs.get("quality");
    if (quality === "high") {
      this.renderScale = 1;
      this.steps = 200;
      this.lockQuality = true;
    } else if (quality === "perf") {
      this.renderScale = 0.7;
      this.minScale = 0.7;
      this.steps = 100;
    }
    this.quad = createQuad(this.gl);
    this.progBH = createProgram(this.gl, vsSource, bhSource, "blackhole");
    this.progTDE = createProgram(
      this.gl,
      vsSource,
      bhSource.replace("#version 300 es", "#version 300 es\n#define TDE_SOURCES 1"),
      "blackhole-tde",
    );
    this.progBundleBH = createProgram(
      this.gl,
      vsSource,
      bhSource.replace("#version 300 es", "#version 300 es\n#define RAY_BUNDLE 1"),
      "blackhole-bundle",
    );
    this.progBundleTDE = createProgram(
      this.gl,
      vsSource,
      bhSource.replace("#version 300 es", "#version 300 es\n#define TDE_SOURCES 1\n#define RAY_BUNDLE 1"),
      "blackhole-tde-bundle",
    );
    this.progDown = createProgram(this.gl, vsSource, downSource, "bloom-down");
    this.progUp = createProgram(this.gl, vsSource, upSource, "bloom-up");
    this.progComp = createProgram(this.gl, vsSource, compSource, "composite");
    this.progAscii = createProgram(this.gl, vsSource, asciiSource, "ascii");
    this.atlas = this.buildAtlas();
    this.progResolve = createProgram(this.gl, vsSource, resolveSource, "resolve");
    const w = 2;
    const h = 2;
    this.scene = createTarget(this.gl, w, h, this.float);
    this.history = createTarget(this.gl, w, h, this.float);
    this.bloom = createTarget(this.gl, w, h, this.float);
    for (let i = 0; i < BLOOM_MIPS; i++) this.mips.push(createTarget(this.gl, w, h, this.float));
  }

  dispose(): void {
    const gl = this.gl;
    disposeTarget(gl, this.scene);
    disposeTarget(gl, this.history);
    disposeTarget(gl, this.bloom);
    this.mips.forEach((m) => disposeTarget(gl, m));
  }

  async loadSky(url: string, onProgress: (f: number) => void): Promise<void> {
    this.sky = await loadSky(this.gl, url, onProgress, this.ctx.aniso);
  }

  get hasSky(): boolean {
    return this.sky !== null;
  }

  resize(): void {
    const gl = this.gl;
    const canvas = this.ctx.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap(this.mobile));
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    const w = Math.max(2, Math.round(cssW * dpr));
    const h = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const rw = Math.max(2, Math.round(w * this.renderScale));
    const rh = Math.max(2, Math.round(h * this.renderScale));
    resizeTarget(gl, this.scene, rw, rh, this.float);
    if (this.history.w !== rw || this.history.h !== rh) this.taaReset = true;
    resizeTarget(gl, this.history, rw, rh, this.float);
    let bw = Math.max(2, rw >> 1);
    let bh = Math.max(2, rh >> 1);
    resizeTarget(gl, this.bloom, bw, bh, this.float);
    for (let i = 0; i < BLOOM_MIPS; i++) {
      resizeTarget(gl, this.mips[i], Math.max(2, bw), Math.max(2, bh), this.float);
      bw = Math.max(2, bw >> 1);
      bh = Math.max(2, bh >> 1);
    }
  }

  private bind(target: Target | null): void {
    const gl = this.gl;
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.w, target.h);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);
    }
  }

  private drawQuad(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  /** ajusta escala/pasos segun el frame time mediano (histéresis) */
  /** ajusta escala/pasos segun el frame time mediano cada 45 frames (histéresis) */
  /**
   * Calidad adaptativa. Usa un promedio exponencial del frame time (la
   * distribucion real es bimodal, la mediana sola oscila) y ajusta la escala de
   * render, despues los pasos. La primera decision estima la escala con el
   * costo medido: el costo escala con los pixeles, asi que scale ~ sqrt(t_obj/t).
   */
  private adapt(dt: number): void {
    this.frameIdx++;
    this.dtAvg = this.dtAvg ? this.dtAvg * 0.9 + dt * 0.1 : dt;
    this.medianMs = this.dtAvg * 1000;
    if (this.lockQuality) return;
    if (this.frameIdx < 24) return;

    if (!this.adaptedOnce) {
      this.adaptedOnce = true;
      const ms = this.dtAvg * 1000;
      if (ms > 24) {
        this.renderScale = Math.min(1, Math.max(this.minScale, Math.sqrt(17 / ms)));
        this.resize();
      }
      return;
    }

    const ms = this.dtAvg * 1000;
    const canChange = this.frameIdx - this.lastChange > 90;
    if (ms > 22 && this.renderScale > Math.max(this.minScale, this.qualityCap) + 0.01) {
      this.renderScale = Math.max(this.minScale, this.qualityCap, this.renderScale * 0.94);
      this.lastChange = this.frameIdx;
      this.resize();
    } else if (ms > 22 && this.steps > this.stepMin - 10) {
      this.steps = Math.max(this.stepMin, Math.round(this.steps * 0.95));
      this.lastChange = this.frameIdx;
    } else if (canChange && ms < 17.4 && this.steps < (this.mobile ? Math.min(140, this.stepMax) : this.stepMax)) {
      this.steps = Math.min(this.mobile ? Math.min(140, this.stepMax) : this.stepMax, this.steps + 4);
      this.lastChange = this.frameIdx;
    } else if (canChange && ms < 17 && this.renderScale < Math.min(1, this.qualityCap > 0 ? this.qualityCap : 1)) {
      this.renderScale = Math.min(this.qualityCap > 0 ? this.qualityCap : 1, this.renderScale * 1.05);
      this.lastChange = this.frameIdx;
      this.resize();
    }
  }

  draw(
    cam: CameraState,
    params: LiveParams,
    time: number,
    opts: { bloom?: boolean; skyGain?: number; skyRot?: number; grain?: boolean; skyDesat?: number } = {},
  ): DrawInfo {
    const gl = this.gl;
    const now = performance.now();
    const dt = this.tPrev ? (now - this.tPrev) / 1000 : 1 / 60;
    this.tPrev = now;
    if (dt > 0 && dt < 0.5) {
      this.adapt(dt);
      this.fpsValue = 1 / Math.max(this.dtAvg, 1e-4);
    }

    this.resize();

    const { r, theta, phi, fov } = cam;
    const a = params.a;

    /* ---- TAA-lite: jitter sub-pixel + historial ---- */
    /* Secuencia de Halton (2,3) de 16 muestras sub-pixel: cubre el pixel parejo
       y el anillo de fotones (caustica sub-pixel) queda continuo. */
    const HALTON = jitterTable();
    const moved =
      Math.abs(r - this.prevCam.r) > 1e-4 ||
      Math.abs(theta - this.prevCam.theta) > 1.5e-3 ||
      Math.abs(phi - this.prevCam.phi) > 1.5e-3;
    this.prevCam = { r, theta, phi };
    if (moved) this.taaReset = true;
    if (this.taaReset) this.jitterIdx = 0;
    const jit = HALTON[this.jitterIdx % HALTON.length];
    this.jitterIdx++;
    /* blend: reset = frame nuevo; quieto = 0.2 por frame; en pausa converge */
    const wNew = this.taaReset ? 1.0 : this.taaBlend;
    this.taaReset = false;

    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const er = [s * Math.cos(phi), s * Math.sin(phi), c];
    const eth = [c * Math.cos(phi), c * Math.sin(phi), -s];
    const eph = [-Math.sin(phi), Math.cos(phi), 0];
    const F = [-er[0], -er[1], -er[2]];
    let U = [-eth[0], -eth[1], -eth[2]];
    let R = [eph[0], eph[1], eph[2]];
    const roll = cam.roll ?? 0;
    if (roll !== 0) {
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const R2 = [R[0] * cr + U[0] * sr, R[1] * cr + U[1] * sr, R[2] * cr + U[2] * sr];
      const U2 = [U[0] * cr - R[0] * sr, U[1] * cr - R[1] * sr, U[2] * cr - R[2] * sr];
      R = R2;
      U = U2;
    }

    const tc = tetradConstants(a, r, theta);
    const rhor = 1 + Math.sqrt(Math.max(0, 1 - a * a));
    const uCap = 1 / (rhor * 1.015);
    const uEsc = 1 / (r < 20 ? Math.max(24, params.rout * 1.3) : Math.max(100, 1.25 * r));
    /* ---- escena ---- */
    this.bind(this.scene);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const tdeOn = this.tdeSources !== null && this.tdeSources.n > 0;
    const p = this.bundle
      ? tdeOn ? this.progBundleTDE : this.progBundleBH
      : tdeOn ? this.progTDE : this.progBH;
    p.use();
    const u = p.uniforms;
    gl.uniform2f(u.uRes, this.scene.w, this.scene.h);
    gl.uniform2f(u.uJitter, jit[0], jit[1]);
    gl.uniform3f(u.uER, er[0], er[1], er[2]);
    gl.uniform3f(u.uEth, eth[0], eth[1], eth[2]);
    gl.uniform3f(u.uEph, eph[0], eph[1], eph[2]);
    gl.uniform3f(u.uF, F[0], F[1], F[2]);
    gl.uniform3f(u.uU, U[0], U[1], U[2]);
    gl.uniform3f(u.uR, R[0], R[1], R[2]);
    gl.uniform1f(u.uTanHalf, Math.tan(((fov + (this.mobile ? 2 : 0)) * Math.PI) / 360));
    gl.uniform1f(u.uAspect, 1);
    gl.uniform1f(u.uPhiCam, cam.phi);
    gl.uniform1f(u.uTdeTime, this.tdeTime);
    gl.uniform1i(u.uBundle, this.bundle ? 1 : 0);
    gl.uniform1f(u.uOffsetY, this.mobile ? -0.16 : 0.04);
    gl.uniform1i(u.uSteps, this.steps);
    gl.uniform1f(u.uC, 24 / this.steps);
    gl.uniform1f(u.uA, a);
    gl.uniform1f(u.uRin, params.rin);
    gl.uniform1f(u.uRout, params.rout);
    gl.uniform1f(u.uTpeak, params.tpeak);
    gl.uniform1f(u.uTmodel, params.tmodel);
    gl.uniform1f(u.uDoppler, params.doppler);
    gl.uniform1f(u.uGain, params.gain);
    gl.uniform1f(u.uExposure, params.exposure);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uEdgeSoft, Math.min(0.06, 0.032 / Math.max(this.renderScale, 0.6)));
    gl.uniform1f(u.uIPow, params.ipow);
    gl.uniform1f(u.uGclamp, params.gclamp);
    gl.uniform1f(u.uRimGain, params.rim);
    gl.uniform1f(u.uAlpha, params.alpha);
    gl.uniform1f(u.uStepTight, 0.72);
    gl.uniform1f(u.uFlare, this.flare);
    gl.uniform1f(u.uSkyGain, opts.skyGain ?? 0.075);
    gl.uniform1f(u.uSkyDesat, this.tdeSources ? 0.8 : 0.45);
    gl.uniform3f(u.uSkyTint, 0.85, 0.92, 1.0);
    gl.uniform1f(u.uSkyRot, opts.skyRot ?? 0.70);
    gl.uniform1f(u.uMu0, tc.mu0);
    gl.uniform1f(u.uXiK1, tc.xiK1);
    gl.uniform1f(u.uXiK2, tc.xiK2);
    gl.uniform1f(u.uEtaA, tc.etaA);
    gl.uniform1f(u.uEtaB, tc.etaB);
    gl.uniform1f(u.uEtaC, tc.etaC);
    gl.uniform1f(u.uVrK, tc.vrK);
    gl.uniform1f(u.uVmuK, tc.vmuK);
    gl.uniform1f(u.uRcam, r);
    gl.uniform1f(u.uUCap, uCap);
    gl.uniform1f(u.uUEsc, uEsc);
    if (this.sky) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sky.tex);
      gl.uniform1i(u.uSky, 0);
    }
    if (tdeOn && this.tdeSources) {
      const S = this.tdeSources;
      gl.uniform1i(u.uSrcCount, S.n);
      gl.uniform4fv(u.uSrcA, S.a);
      gl.uniform4fv(u.uSrcB, S.b);
      gl.uniform4fv(u.uSrcC, S.c);
      gl.uniform4fv(u.uSrcM, S.m);
      gl.uniform1fv(u.uSrcR, S.d);
      gl.uniform1i(u.uSrcNSphere, S.ns);
    }
    this.bindGalaxy(p, cam);
    this.drawQuad();

    /* ---- resolve TAA: escena -> historial (blend) ---- */
    this.bind(this.history);
    if (wNew >= 1) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.progResolve.use();
    gl.uniform1i(this.progResolve.uniforms.uTex, 0);
    gl.uniform1f(this.progResolve.uniforms.uBlend, wNew);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
    this.drawQuad();
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    /* ---- bloom ---- */
    const bloomOn = opts.bloom !== false;
    // half-res downsample chain
    this.bind(this.mips[0]);
    this.progDown.use();
    gl.uniform1i(this.progDown.uniforms.uTex, 0);
    gl.uniform2f(this.progDown.uniforms.uTexel, 1 / this.history.w, 1 / this.history.h);
    gl.uniform1f(this.progDown.uniforms.uThreshold, 1.0);
    gl.uniform1f(this.progDown.uniforms.uPrefilter, bloomOn ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.history.tex);
    this.drawQuad();

    if (bloomOn) {
      for (let i = 1; i < BLOOM_MIPS; i++) {
        const src = this.mips[i - 1];
        this.bind(this.mips[i]);
        gl.uniform2f(this.progDown.uniforms.uTexel, 1 / src.w, 1 / src.h);
        gl.uniform1f(this.progDown.uniforms.uPrefilter, 0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        this.drawQuad();
      }
      this.bind(this.bloom);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.progUp.use();
      gl.uniform1i(this.progUp.uniforms.uTex, 0);
      /* peso por mip: el halo ancho (mips grandes) pesa poco. Antes se sumaban
         todos con el mismo peso y el bloom lavaba la escena. */
      const weights = [1.0, 0.45, 0.2, 0.08];
      for (let i = 0; i < BLOOM_MIPS; i++) {
        const src = this.mips[i];
        this.bind(this.bloom);
        gl.uniform2f(this.progUp.uniforms.uTexel, 1 / src.w, 1 / src.h);
        gl.uniform1f(this.progUp.uniforms.uWeight, weights[i] ?? 0.1);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        this.drawQuad();
      }
      gl.disable(gl.BLEND);
    }

    /* ---- composite ---- */
    this.bind(null);
    this.progComp.use();
    const cu = this.progComp.uniforms;
    gl.uniform1i(cu.uScene, 0);
    gl.uniform1i(cu.uBloom, 1);
    gl.uniform2f(cu.uRes, this.scene.w, this.scene.h);
    gl.uniform1f(cu.uBloomStrength, bloomOn ? 0.26 : 0);
    gl.uniform1f(cu.uExposure, 1.0);
    gl.uniform1f(cu.uGrain, opts.grain === false ? 0 : 0.016);
    gl.uniform1f(cu.uVignette, 0.12);
    gl.uniform1f(cu.uTime, time);
    gl.uniform1f(cu.uFrame, Math.floor(now / 41.666) % 1024);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.history.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomOn ? this.bloom.tex : this.mips[0].tex);
    this.drawQuad();

    this.lastGood = now;
    return { fps: this.fpsValue, steps: this.steps, scale: this.renderScale, medianMs: this.medianMs, frames: this.frameIdx, times: [Math.round(this.dtAvg * 1000)] };
  }


  /**
   * Render ASCII: la MISMA escena (misma fisica) a cols x rows, compuesta con
   * el mismo tonemap y leida como RGBA8. Sin TAA ni bloom: la grilla ya es
   * gruesa y el bloom solo emborrona las celdas.
   */
  /** atlas de glifos (blanco sobre transparente) generado en runtime */
  private buildAtlas(): WebGLTexture {
    const levels = 10;
    /* el glifo tiene el aspect de la celda: 3x4 desktop, 2x3 movil */
    const gw = 20;
    const gh = 30;
    const c = document.createElement("canvas");
    c.width = levels * gw;
    c.height = gh;
    const ctx = c.getContext("2d");
    const gl = this.gl;
    const tex = gl.createTexture()!;
    if (!ctx) return tex;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#fff";
    ctx.font = `${Math.round(gh * 0.82)}px ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ramp = " .:-=+*#%@";
    for (let i = 0; i < levels; i++) ctx.fillText(ramp[i], i * gw + gw / 2, gh / 2 + 1);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** carga una imagen real como parche de cielo (galaxia/nebulosa) */
  async loadGalaxy(
    url: string,
    spec: { dir: number[]; right: number[]; up: number[]; half: number },
  ): Promise<boolean> {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url;
      await img.decode();
      const gl = this.gl;
      if (this.galTex) gl.deleteTexture(this.galTex);
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.galTex = tex;
      this.galaxy = { ...spec, anchor: false, aspect: img.height / Math.max(1, img.width) };
      return true;
    } catch {
      return false;
    }
  }

  /** sube el parche al programa activo */
  private bindGalaxy(p: Program, cam: CameraState): void {
    const u = p.uniforms;
    const g = this.galaxy;
    const gl = this.gl;
    if (!g || !this.galTex) {
      gl.uniform1i(u.uGalOn, 0);
      return;
    }
    let dir = g.dir;
    let right = g.right;
    let up = g.up;
    if (g.anchor) {
      /* anclado a la camara: 9 grados a la derecha del centro del encuadre.
         Se mantiene pegado a la sombra y no se va con el auto-orbit. */
      const s = Math.sin(cam.theta);
      const c = Math.cos(cam.theta);
      const F = [-s * Math.cos(cam.phi), -s * Math.sin(cam.phi), -c];
      const R = [-Math.sin(cam.phi), Math.cos(cam.phi), 0];
      const U = [c * Math.cos(cam.phi), c * Math.sin(cam.phi), -s];
      const A = 0.16;
      const d = [F[0] * Math.cos(A) + R[0] * Math.sin(A), F[1] * Math.cos(A) + R[1] * Math.sin(A), F[2] * Math.cos(A) + R[2] * Math.sin(A)];
      dir = d;
      right = R;
      up = U;
    }
    gl.uniform1i(u.uGalOn, 1);
    gl.uniform3f(u.uGalDir, dir[0], dir[1], dir[2]);
    gl.uniform3f(u.uGalRight, right[0], right[1], right[2]);
    gl.uniform3f(u.uGalUp, up[0], up[1], up[2]);
    gl.uniform2f(u.uGalSize, g.half, g.half * g.aspect);
    gl.uniform1f(u.uGalGain, this.galaxyGain);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.galTex);
    gl.uniform1i(u.uGal, 2);
  }

  /** ASCII denso: escena a grilla de celdas + pase de glifos a pantalla */
  renderAscii(cam: CameraState, params: LiveParams, time: number): void {
    const gl = this.gl;
    const canvas = this.ctx.canvas;
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    /* en desktop el buffer se duplica: el glifo pasa de 2x3 a 4x6 px de device
       y la cobertura queda como en el telefono (el pase ASCII es barato) */
    const wantDpr = this.mobile ? Math.min(window.devicePixelRatio || 1, 2) : 2;
    const bw = Math.max(2, Math.round(cssW * wantDpr));
    const bh = Math.max(2, Math.round(cssH * wantDpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const cellW = 2;
    const cellH = 3;
    const cols = Math.max(16, Math.round(cssW / cellW));
    const rows = Math.max(16, Math.round(cssH / cellH));
    const aspect = cellW / cellH;
    if (!this.asciiA) this.asciiA = createTarget(gl, cols, rows, this.float);
    if (!this.asciiB) this.asciiB = createTarget(gl, cols, rows, false);
    resizeTarget(gl, this.asciiA, cols, rows, this.float);
    resizeTarget(gl, this.asciiB, cols, rows, false);

    const { r, theta, phi, fov } = cam;
    const a = params.a;
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const er = [s * Math.cos(phi), s * Math.sin(phi), c];
    const eth = [c * Math.cos(phi), c * Math.sin(phi), -s];
    const eph = [-Math.sin(phi), Math.cos(phi), 0];
    const F = [-er[0], -er[1], -er[2]];
    let U = [-eth[0], -eth[1], -eth[2]];
    let R = [eph[0], eph[1], eph[2]];
    const roll = cam.roll ?? 0;
    if (roll !== 0) {
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const R2 = [R[0] * cr + U[0] * sr, R[1] * cr + U[1] * sr, R[2] * cr + U[2] * sr];
      const U2 = [U[0] * cr - R[0] * sr, U[1] * cr - R[1] * sr, U[2] * cr - R[2] * sr];
      R = R2;
      U = U2;
    }
    const tc = tetradConstants(a, r, theta);
    const rhor = 1 + Math.sqrt(Math.max(0, 1 - a * a));

    this.bind(this.asciiA);
    gl.disable(gl.BLEND);
    const tdeOn = this.tdeSources !== null && this.tdeSources.n > 0;
    const p = this.bundle
      ? tdeOn ? this.progBundleTDE : this.progBundleBH
      : tdeOn ? this.progTDE : this.progBH;
    p.use();
    const u = p.uniforms;
    gl.uniform2f(u.uRes, cols, rows);
    gl.uniform2f(u.uJitter, 0, 0);
    gl.uniform3f(u.uER, er[0], er[1], er[2]);
    gl.uniform3f(u.uEth, eth[0], eth[1], eth[2]);
    gl.uniform3f(u.uEph, eph[0], eph[1], eph[2]);
    gl.uniform3f(u.uF, F[0], F[1], F[2]);
    gl.uniform3f(u.uU, U[0], U[1], U[2]);
    gl.uniform3f(u.uR, R[0], R[1], R[2]);
    gl.uniform1f(u.uTanHalf, Math.tan(((fov + (this.mobile ? 2 : 0)) * Math.PI) / 360));
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform1f(u.uPhiCam, cam.phi);
    gl.uniform1f(u.uTdeTime, this.tdeTime);
    gl.uniform1i(u.uBundle, this.bundle ? 1 : 0);
    gl.uniform1f(u.uOffsetY, this.mobile ? -0.16 : 0.04);
    gl.uniform1i(u.uSteps, Math.min(200, this.steps));
    gl.uniform1f(u.uC, 24 / Math.min(200, this.steps));
    gl.uniform1f(u.uA, a);
    gl.uniform1f(u.uRin, params.rin);
    gl.uniform1f(u.uRout, params.rout);
    gl.uniform1f(u.uTpeak, params.tpeak);
    gl.uniform1f(u.uTmodel, params.tmodel);
    gl.uniform1f(u.uDoppler, params.doppler);
    gl.uniform1f(u.uGain, params.gain);
    gl.uniform1f(u.uExposure, params.exposure);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uSkyGain, 0.075);
    gl.uniform1f(u.uSkyRot, 0.70);
    gl.uniform1f(u.uMu0, tc.mu0);
    gl.uniform1f(u.uXiK1, tc.xiK1);
    gl.uniform1f(u.uXiK2, tc.xiK2);
    gl.uniform1f(u.uEtaA, tc.etaA);
    gl.uniform1f(u.uEtaB, tc.etaB);
    gl.uniform1f(u.uEtaC, tc.etaC);
    gl.uniform1f(u.uVrK, tc.vrK);
    gl.uniform1f(u.uVmuK, tc.vmuK);
    gl.uniform1f(u.uRcam, r);
    gl.uniform1f(u.uUCap, 1 / (rhor * 1.015));
    gl.uniform1f(u.uUEsc, 1 / Math.max(100, 1.25 * r));
    gl.uniform1f(u.uEdgeSoft, 0.032);
    gl.uniform1f(u.uIPow, params.ipow);
    gl.uniform1f(u.uGclamp, params.gclamp);
    gl.uniform1f(u.uRimGain, params.rim);
    gl.uniform1f(u.uAlpha, params.alpha);
    gl.uniform1f(u.uStepTight, 0.72);
    gl.uniform1f(u.uFlare, this.flare);
    gl.uniform1f(u.uSkyDesat, this.tdeSources ? 0.8 : 0.45);
    gl.uniform3f(u.uSkyTint, 0.85, 0.92, 1.0);
    if (this.sky) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sky.tex);
      gl.uniform1i(u.uSky, 0);
    }
    if (tdeOn && this.tdeSources) {
      const S = this.tdeSources;
      gl.uniform1i(u.uSrcCount, S.n);
      gl.uniform4fv(u.uSrcA, S.a);
      gl.uniform4fv(u.uSrcB, S.b);
      gl.uniform4fv(u.uSrcC, S.c);
      gl.uniform4fv(u.uSrcM, S.m);
      gl.uniform1fv(u.uSrcR, S.d);
      gl.uniform1i(u.uSrcNSphere, S.ns);
    }
    this.bindGalaxy(p, cam);
    this.drawQuad();

    this.bind(this.asciiB);
    this.progComp.use();
    const cu = this.progComp.uniforms;
    gl.uniform1i(cu.uScene, 0);
    gl.uniform1i(cu.uBloom, 1);
    gl.uniform2f(cu.uRes, cols, rows);
    gl.uniform1f(cu.uBloomStrength, 0);
    gl.uniform1f(cu.uExposure, 1.0);
    gl.uniform1f(cu.uGrain, 0);
    gl.uniform1f(cu.uVignette, 0);
    gl.uniform1f(cu.uTime, time);
    gl.uniform1f(cu.uFrame, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.asciiA.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.asciiA.tex);
    this.drawQuad();

    /* ---- pase ASCII a pantalla completa ---- */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    this.progAscii.use();
    const au = this.progAscii.uniforms;
    gl.uniform2f(au.uGrid, cols, rows);
    gl.uniform2f(au.uCell, canvas.width / cols, canvas.height / rows);
    gl.uniform1f(au.uLevels, 10);
    gl.uniform1f(au.uBold, this.mobile ? 0 : 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.asciiB.tex);
    gl.uniform1i(au.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(au.uAtlas, 1);
    this.drawQuad();
  }

  /** captura sincronica del frame actual en PNG (data URL) */
  capture(w: number, h: number, cam: CameraState, params: LiveParams, time: number, frames = 32): string {
    const gl = this.gl;
    const canvas = this.ctx.canvas;
    canvas.width = w;
    canvas.height = h;
    this.lockQuality = true;
    this.renderScale = 1;
    this.steps = 240;
    this.resize();
    /* acumula frames jittereados (TAA) para que el anillo de fotones, que es
       una caustica sub-pixel, salga continuo */
    this.taaReset = true;
    for (let i = 0; i < frames; i++) {
      this.taaBlend = 1 / (i + 1);
      this.draw(cam, params, time, { grain: false });
    }
    const px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx2d = out.getContext("2d");
    if (!ctx2d) return "";
    const img = ctx2d.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * w * 4;
      img.data.set(px.subarray(src, src + w * 4), y * w * 4);
    }
    ctx2d.putImageData(img, 0, 0);
    return out.toDataURL("image/png");
  }

  get lastFrameTime(): number {
    return this.lastGood;
  }
}
