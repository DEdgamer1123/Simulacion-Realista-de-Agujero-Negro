/** Loader con progreso real y estados de error. */

export class Loader {
  private el: HTMLElement;
  private progress: HTMLElement;
  private slow: HTMLElement;
  private timer: number;
  private started = performance.now();
  private lastFrac = 0;

  constructor() {
    this.el = document.getElementById("loader")!;
    this.progress = document.getElementById("loaderProgress")!;
    this.slow = document.getElementById("loaderSlow")!;
    this.timer = window.setInterval(() => {
      if (performance.now() - this.started > 12000) this.slow.hidden = false;
    }, 1000);
  }

  /** frac: 0..1 acumulado; se mapea a la fase indicada */
  set(fraction: number, label: string): void {
    this.lastFrac = Math.max(this.lastFrac, Math.min(1, fraction));
    const pct = Math.round(this.lastFrac * 100);
    this.progress.textContent = `${label} · ${pct}%`;
    this.el.setAttribute("aria-valuenow", String(pct));
  }

  setLabel(label: string): void {
    this.progress.textContent = label;
  }

  done(): void {
    window.clearInterval(this.timer);
    this.el.dataset.done = "true";
    this.el.setAttribute("aria-busy", "false");
    setTimeout(() => {
      this.el.hidden = true;
    }, 320);
  }

  fail(): void {
    window.clearInterval(this.timer);
    this.el.hidden = true;
  }
}

export function showFallback(): void {
  const fb = document.getElementById("fallback");
  if (!fb) return;
  fb.hidden = false;
  const loader = document.getElementById("loader");
  if (loader) loader.hidden = true;
  const chrome = document.getElementById("chrome");
  if (chrome) chrome.hidden = true;
  const canvas = document.getElementById("scene");
  if (canvas) (canvas as HTMLElement).hidden = true;
  const poster = document.getElementById("fallbackPoster");
  if (poster) {
    const img = poster.querySelector("img");
    if (img) img.addEventListener("error", () => (poster.hidden = true), { once: true });
    fetch(img?.src ?? "", { method: "HEAD" })
      .then((r) => {
        if (r.ok) poster.hidden = false;
      })
      .catch(() => {
        poster.hidden = true;
      });
  }
  const retry = document.getElementById("retryBtn");
  retry?.addEventListener("click", () => location.reload());
}

export function showContextLost(): void {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.hidden = false;
}
