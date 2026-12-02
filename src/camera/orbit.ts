import { CAM_DEFAULT_R, CAM_DEFAULT_THETA } from "../physics/presets";

const ELEV_MIN = -89.5 * (Math.PI / 180);
const ELEV_MAX = 89.5 * (Math.PI / 180);
const R_MIN = 2.5;
const R_MAX = 10000;
const SENS = 0.005;

export interface OrbitCallbacks {
  onInteraction?: () => void;
}

interface Tween {
  fromR: number;
  toR: number;
  fromT: number;
  toT: number;
  fromP: number;
  toP: number;
  t0: number;
  dur: number;
}

export class Orbit {
  r = CAM_DEFAULT_R;
  theta = CAM_DEFAULT_THETA;
  phi = 0;
  fov = 22;
  /** roll alrededor del eje de vision (rad) */
  roll = 0;

  private velPhi = 0;
  private velTheta = 0;
  rTarget = CAM_DEFAULT_R;
  /** encuadre del preset activo (lo fija main al cambiar de preset) */
  homeR = CAM_DEFAULT_R;
  homeTheta = CAM_DEFAULT_THETA;
  private tween: Tween | null = null;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchStart = 0;
  private pinchR = 0;
  private lastInteraction = 0;
  driftEnabled = true;
  reducedMotion = false;
  /** orbita automatica: 0.018 rad/s ≈ 1°/s (vuelta en ~6 min) */
  autoOrbitSpeed = 0.018;

  constructor(private canvas: HTMLCanvasElement, private cb: OrbitCallbacks = {}) {
    this.bind();
  }

  private touch(): void {
    this.lastInteraction = performance.now();
    this.cb.onInteraction?.();
  }

  private bind(): void {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.tween = null;
        this.velPhi = 0;
        this.velTheta = 0;
      } else if (this.pointers.size === 2) {
        const [p1, p2] = [...this.pointers.values()];
        this.pinchStart = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        this.pinchR = this.rTarget;
      }
      this.touch();
    });

    c.addEventListener("pointermove", (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [p1, p2] = [...this.pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (this.pinchStart > 0) {
          this.rTarget = this.clampR((this.pinchR * this.pinchStart) / Math.max(d, 1));
          this.r = this.rTarget;
        }
        return;
      }
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (e.shiftKey) {
        /* Shift + arrastre: roll alrededor del eje de vision */
        this.roll -= dx * SENS * 0.6;
        this.touch();
        return;
      }
      this.velPhi = -dx * SENS;
      this.velTheta = -dy * SENS;
      this.phi += this.velPhi;
      this.theta = this.clampTheta(this.theta + this.velTheta);
      this.touch();
    });

    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) this.dragging = false;
      if (this.pointers.size < 2) this.pinchStart = 0;
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);

    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.rTarget = this.clampR(this.rTarget * Math.exp(e.deltaY * 0.001));
        this.velPhi = 0;
        this.velTheta = 0;
        this.touch();
      },
      { passive: false },
    );

    c.addEventListener("dblclick", (e) => {
      e.preventDefault();
      this.reset();
    });

    c.addEventListener("keydown", (e) => {
      const step = 2 * (Math.PI / 180);
      let used = true;
      switch (e.key) {
        case "ArrowLeft":
          this.phi -= step;
          break;
        case "ArrowRight":
          this.phi += step;
          break;
        case "ArrowUp":
          this.theta = this.clampTheta(this.theta + step);
          break;
        case "ArrowDown":
          this.theta = this.clampTheta(this.theta - step);
          break;
        case "q":
        case "Q":
          this.roll += 0.04;
          break;
        case "e":
        case "E":
          this.roll -= 0.04;
          break;
        case "+":
        case "=":
          this.rTarget = this.clampR(this.rTarget * 0.95);
          break;
        case "-":
        case "_":
          this.rTarget = this.clampR(this.rTarget * 1.05);
          break;
        default:
          used = false;
      }
      if (used) {
        this.tween = null;
        this.touch();
        e.preventDefault();
      }
    });
  }

  private clampTheta(t: number): number {
    const elev = Math.PI / 2 - t;
    const clamped = Math.max(ELEV_MIN, Math.min(ELEV_MAX, elev));
    return Math.PI / 2 - clamped;
  }

  private clampR(r: number): number {
    return Math.max(R_MIN, Math.min(R_MAX, r));
  }

  /** encuadre propio del preset (TDE: camara ancha) */
  setHome(r: number, theta: number, dur = 700): void {
    this.homeR = r;
    this.homeTheta = theta;
    this.tween = {
      fromR: this.r,
      toR: r,
      fromT: this.theta,
      toT: theta,
      fromP: this.phi,
      toP: this.phi,
      t0: performance.now(),
      dur,
    };
    this.rTarget = r;
    this.velPhi = 0;
    this.velTheta = 0;
  }

  /** vuelve al encuadre del preset en 600 ms */
  reset(dur = 600): void {
    this.tween = {
      fromR: this.r,
      toR: this.homeR,
      fromT: this.theta,
      toT: this.homeTheta,
      fromP: this.phi,
      toP: 0,
      t0: performance.now(),
      dur,
    };
    this.rTarget = this.homeR;
    this.velPhi = 0;
    this.velTheta = 0;
    this.roll = 0;
  }

  /** dolly de entrada: r=90 / elevacion 8 grados -> encuadre por defecto */
  intro(): void {
    this.r = 90;
    this.theta = (90 - 8) * (Math.PI / 180);
    this.phi = 0;
    this.rTarget = CAM_DEFAULT_R;
    this.tween = {
      fromR: 90,
      toR: CAM_DEFAULT_R,
      fromT: this.theta,
      toT: CAM_DEFAULT_THETA,
      fromP: 0,
      toP: 0,
      t0: performance.now(),
      dur: 2400,
    };
  }

  get isIdle(): boolean {
    return performance.now() - this.lastInteraction > 5000;
  }

  update(dt: number, paused: boolean): void {
    if (this.tween) {
      const t = Math.min(1, (performance.now() - this.tween.t0) / this.tween.dur);
      const e = 1 - Math.pow(1 - t, 3);
      this.r = this.tween.fromR + (this.tween.toR - this.tween.fromR) * e;
      this.theta = this.tween.fromT + (this.tween.toT - this.tween.fromT) * e;
      this.phi = this.tween.fromP + (this.tween.toP - this.tween.fromP) * e;
      this.rTarget = this.r;
      if (t >= 1) this.tween = null;
      return;
    }
    if (!this.dragging) {
      this.phi += this.velPhi;
      this.theta = this.clampTheta(this.theta + this.velTheta);
      const damp = Math.pow(0.92, dt * 60);
      this.velPhi *= damp;
      this.velTheta *= damp;
      if (Math.abs(this.velPhi) < 1e-4) this.velPhi = 0;
      if (Math.abs(this.velTheta) < 1e-4) this.velTheta = 0;
    }
    const k = 1 - Math.pow(this.reducedMotion ? 1 : 0.15, Math.max(dt, 1 / 240) * 60);
    this.r += (this.rTarget - this.r) * Math.min(1, k);
    /* La camara orbita sola desde el arranque (2 s de gracia), no recien a los
       5 s: la escena tiene que estar viva al primer vistazo. Se detiene mientras
       se arrastra y vuelve 2 s despues del ultimo input. */
    const quiet = performance.now() - this.lastInteraction > 2000;
    if (this.driftEnabled && !paused && !this.reducedMotion && !this.dragging && quiet) {
      this.phi += this.autoOrbitSpeed * dt;
    }
  }
}
