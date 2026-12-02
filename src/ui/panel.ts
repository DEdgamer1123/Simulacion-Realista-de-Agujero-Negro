/** Panel "La física": dialogo, foco atrapado, KaTeX con prefetch. */

type KatexModule = { renderToString: (tex: string, opts: Record<string, unknown>) => string };

let katexPromise: Promise<KatexModule> | null = null;
let typesetDone = false;

export function prefetchKatex(): void {
  if (katexPromise) return;
  katexPromise = import("katex").then((mod) => (mod as unknown as { default: KatexModule }).default);
}

export async function typesetEquations(root: HTMLElement): Promise<void> {
  if (typesetDone) return;
  prefetchKatex();
  try {
    const katex = await katexPromise!;
    const nodes = root.querySelectorAll<HTMLElement>(".eq[data-tex]");
    nodes.forEach((el) => {
      const tex = el.dataset.tex;
      if (!tex) return;
      try {
        el.innerHTML = katex.renderToString(tex, {
          displayMode: true,
          output: "htmlAndMathml",
          throwOnError: false,
          strict: false,
          trust: false,
        });
      } catch {
        /* se conserva el fallback Unicode */
      }
    });
    typesetDone = true;
  } catch {
    /* sin KaTeX: queda el fallback Unicode escrito a mano */
  }
}

export interface PanelOptions {
  onOpen?: () => void;
  onClose?: () => void;
  onResetView?: () => void;
}

export class Panel {
  private panel: HTMLElement;
  private scrim: HTMLElement;
  private openBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private lastFocus: HTMLElement | null = null;
  isOpen = false;

  constructor(opts: PanelOptions = {}) {
    this.panel = document.getElementById("panel")!;
    this.scrim = document.getElementById("panelScrim")!;
    this.openBtn = document.getElementById("openPanel") as HTMLButtonElement;
    this.closeBtn = document.getElementById("closePanel") as HTMLButtonElement;
    this.opts = opts;

    this.openBtn.addEventListener("click", () => this.open());
    this.closeBtn.addEventListener("click", () => this.close());
    document.getElementById("resetViewPanel")?.addEventListener("click", () => {
      this.opts.onResetView?.();
      this.close();
    });
    this.scrim.addEventListener("click", () => this.close());
    this.panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      } else if (e.key === "Tab") {
        this.trap(e);
      }
    });
    // prefetch en idle para que la primera apertura no espere
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => void })
      .requestIdleCallback;
    if (idle) idle(() => prefetchKatex());
    else setTimeout(() => prefetchKatex(), 3500);
  }

  private opts: PanelOptions;

  private focusables(): HTMLElement[] {
    const sel =
      'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
    return Array.from(this.panel.querySelectorAll<HTMLElement>(sel)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
  }

  private trap(e: KeyboardEvent): void {
    const f = this.focusables();
    if (f.length === 0) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.lastFocus = document.activeElement as HTMLElement;
    this.panel.dataset.open = "true";
    this.scrim.hidden = false;
    requestAnimationFrame(() => {
      this.scrim.dataset.open = "true";
    });
    document.body.dataset.panelOpen = "true";
    this.panel.scrollTop = 0;
    void typesetEquations(document.getElementById("panelBody")!);
    this.closeBtn.focus({ preventScroll: true });
    this.opts.onOpen?.();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.panel.dataset.open = "false";
    this.scrim.dataset.open = "false";
    setTimeout(() => {
      if (!this.isOpen) this.scrim.hidden = true;
    }, 220);
    document.body.dataset.panelOpen = "false";
    this.opts.onClose?.();
    this.lastFocus?.focus({ preventScroll: true });
  }
}
