import type { PresetId, Readout } from "../physics/presets";

export interface ChromeOptions {
  onPreset: (id: PresetId) => void;
  onPause: (paused: boolean) => void;
  onResetView: () => void;
}

const HINT_DESKTOP = "Arrastra para orbitar · Rueda para acercarte";
const HINT_TOUCH = "Arrastra para orbitar · Pellizca para acercarte";

export class Chrome {
  private presets: HTMLButtonElement[];
  private caption: HTMLElement;
  private hint: HTMLElement;
  private readoutEls: Record<string, HTMLElement>;
  pauseBtn: HTMLButtonElement;
  private iconPause: SVGElement;
  private iconPlay: SVGElement;
  private fsBtn: HTMLButtonElement;
  private idleTimer = 0;
  private hintTimer = 0;
  private hideHintTimer = 0;
  paused = false;
  private opts: ChromeOptions;

  constructor(opts: ChromeOptions) {
    this.opts = opts;
    this.presets = Array.from(document.querySelectorAll<HTMLButtonElement>(".preset"));
    this.caption = document.getElementById("caption")!;
    this.hint = document.getElementById("hint")!;
    this.pauseBtn = document.getElementById("pauseBtn") as HTMLButtonElement;
    this.iconPause = document.getElementById("iconPause") as unknown as SVGElement;
    this.iconPlay = document.getElementById("iconPlay") as unknown as SVGElement;
    this.fsBtn = document.getElementById("fsBtn") as HTMLButtonElement;
    this.readoutEls = {};
    document.querySelectorAll<HTMLElement>("[data-readout]").forEach((el) => {
      this.readoutEls[el.dataset.readout!] = el;
    });

    this.presets.forEach((b) => {
      b.addEventListener("click", () => this.opts.onPreset(b.dataset.preset as PresetId));
    });

    document.getElementById("resetView")?.addEventListener("click", () => this.opts.onResetView());

    this.pauseBtn.addEventListener("click", () => this.setPaused(!this.paused));

    this.fsBtn.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        void document.exitFullscreen?.().catch(() => {});
      }
    });
    document.addEventListener("fullscreenchange", () => this.syncFullscreen());
    if (!document.fullscreenEnabled) this.fsBtn.hidden = true;

    const touch = window.matchMedia("(pointer: coarse)").matches;
    this.hint.textContent = touch ? HINT_TOUCH : HINT_DESKTOP;

    this.setupIdle();
  }

  syncFullscreen(): void {
    const on = !!document.fullscreenElement;
    this.fsBtn.setAttribute("aria-label", on ? "Salir de pantalla completa" : "Entrar en pantalla completa");
  }

  setPaused(p: boolean): void {
    this.paused = p;
    this.pauseBtn.setAttribute("aria-pressed", String(p));
    this.pauseBtn.setAttribute("aria-label", p ? "Reanudar la animación" : "Pausar la animación");
    this.iconPause.toggleAttribute("hidden", p);
    this.iconPlay.toggleAttribute("hidden", !p);
    this.opts.onPause(p);
  }

  setPreset(id: PresetId): void {
    this.presets.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.preset === id)));
  }

  /** actualizacion por frame (sin crossfade) */
  setCaptionSoft(text: string): void {
    if (this.caption.textContent !== text) this.caption.textContent = text;
  }

  setCaption(text: string): void {
    this.caption.style.opacity = "0";
    window.setTimeout(() => {
      this.caption.textContent = text;
      this.caption.style.opacity = "1";
    }, 180);
  }

  setReadouts(r: Readout, animate = true): void {
    const apply = () => {
      if (this.readoutEls.a) this.readoutEls.a.textContent = r.a;
      if (this.readoutEls.horizon) this.readoutEls.horizon.textContent = r.horizon;
      if (this.readoutEls.isco) this.readoutEls.isco.textContent = r.isco;
      if (this.readoutEls.disk) this.readoutEls.disk.textContent = r.disk;
      if (this.readoutEls.mass) this.readoutEls.mass.textContent = r.mass;
    };
    if (!animate) {
      apply();
      return;
    }
    const parent = this.readoutEls.a?.closest(".chrome-bl") as HTMLElement | null;
    if (parent) {
      parent.style.transition = "opacity 120ms var(--ease-out)";
      parent.style.opacity = "0.35";
    }
    window.setTimeout(() => {
      apply();
      if (parent) parent.style.opacity = "";
    }, 120);
  }

  /** muestra el hint y lo retira a los 6 s o al primer input */
  startHint(): void {
    this.hint.dataset.hidden = "false";
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => this.hideHint(), 6000);
  }

  hideHint(): void {
    this.hint.dataset.hidden = "true";
    window.clearTimeout(this.hintTimer);
  }

  private setupIdle(): void {
    const wake = () => {
      document.body.dataset.idle = "false";
      window.clearTimeout(this.idleTimer);
      this.idleTimer = window.setTimeout(() => {
        if (!document.body.dataset.panelOpen || document.body.dataset.panelOpen === "false") {
          document.body.dataset.idle = "true";
        }
      }, 5000);
    };
    document.body.dataset.idle = "false";
    wake();
    const passive = { passive: true } as AddEventListenerOptions;
    window.addEventListener("pointermove", wake, passive);
    window.addEventListener("pointerdown", wake, passive);
    window.addEventListener("keydown", wake);
    window.addEventListener("wheel", wake, passive);
    // el foco devuelve el chrome: si no, con idle el contraste cae por debajo de 4.5:1
    document.addEventListener("focusin", wake);
    this.wake = wake;
  }

  wake: () => void = () => {};

  disableIdleDimming(): void {
    window.clearTimeout(this.idleTimer);
    document.body.dataset.idle = "false";
  }

  /** escucha el primer input para retirar el hint */
  bindHintDismiss(): void {
    window.clearTimeout(this.hideHintTimer);
    const off = () => {
      this.hideHint();
      window.removeEventListener("pointerdown", off);
      window.removeEventListener("keydown", off);
    };
    this.hideHintTimer = window.setTimeout(() => {
      window.removeEventListener("pointerdown", off);
      window.removeEventListener("keydown", off);
    }, 8000);
    window.addEventListener("pointerdown", off, { passive: true });
    window.addEventListener("keydown", off);
  }
}
