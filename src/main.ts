import "./style.css";
import "katex/dist/katex.min.css";
import { createContext, isMobileViewport } from "./gl/context";
import { Renderer, type CameraState } from "./render/renderer";
import { Orbit } from "./camera/orbit";
import { Chrome } from "./ui/chrome";
import { Panel } from "./ui/panel";
import { Loader, showContextLost, showFallback } from "./ui/loader";
import { TdeModel, buildSources, MAX_SRC, STARS, tidalRadius, type StarSpec } from "./tde/model";
import { BLACKHOLES, massLabel, displayTemp, type BhSpec } from "./tde/blackholes";
import { GALAXIES, displayHalfRad, type GalSpec } from "./tde/galaxies";
import {
  PRESETS,
  resolve,
  mixParams,
  readouts,
  CAM_DEFAULT_R,
  CAM_DEFAULT_THETA,
  type LiveParams,
  type PresetId,
} from "./physics/presets";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = document.getElementById("scene") as HTMLCanvasElement;

/* ---------- arranque ---------- */

async function boot(): Promise<void> {
  const w = window as unknown as Record<string, number>;
  w.__boots = (w.__boots || 0) + 1;
  const loader = new Loader();
  loader.set(0, "Cielo profundo");

  const ctx = createContext(canvas);
  if (!ctx) {
    loader.fail();
    showFallback();
    return;
  }

  let renderer: Renderer;
  try {
    renderer = new Renderer(ctx);
  } catch (err) {
    console.error(err);
    loader.fail();
    showFallback();
    return;
  }

  const mobile = isMobileViewport();
  const skyUrl = mobile ? "./sky/starmap_2020_2k.webp" : "./sky/starmap_2020_4k.webp";

  let params: LiveParams = resolve(PRESETS.film);
  let presetId: PresetId = "film";
  let morph: { from: LiveParams; to: LiveParams; t0: number; dur: number } | null = null;
  let time = 0;
  let paused = reducedMotion;
  let running = true;
  let lastFrame = performance.now();
  let drawInfo = { fps: 60, steps: 160, scale: 1 };
  let asciiMode = false;
  const tde = new TdeModel(0.6, renderer.mobile);
  const repeatBtn = document.getElementById("tdeRepeat") as HTMLButtonElement | null;
  repeatBtn?.addEventListener("click", () => {
    tde.reset();
    if (tdeActive) buildSources(tde, srcBuf);
  });
  const srcBuf = {
    a: new Float32Array(MAX_SRC * 4),
    b: new Float32Array(MAX_SRC * 4),
    c: new Float32Array(MAX_SRC * 4),
    d: new Float32Array(MAX_SRC),
    m: new Float32Array(MAX_SRC * 4),
    n: 0,
    ns: 0,
  };
  let tdeActive = false;
  const asciiBtn = document.getElementById("asciiBtn") as HTMLButtonElement;

  const orbit = new Orbit(canvas, {
    onInteraction: () => {
      chrome.hideHint();
    },
  });
  orbit.reducedMotion = reducedMotion;
  if (reducedMotion) {
    orbit.r = CAM_DEFAULT_R;
    orbit.theta = CAM_DEFAULT_THETA;
  }

  const chrome = new Chrome({
    onPreset: (id) => selectPreset(id),
    onPause: (p) => {
      paused = p;
    },
    onResetView: () => orbit.reset(),
  });

  const panel = new Panel({
    onOpen: () => {
      document.body.dataset.idle = "false";
    },
    onResetView: () => orbit.reset(),
  });

  if (reducedMotion) chrome.setPaused(true);

  const setAscii = (on: boolean) => {
    asciiMode = on;
    asciiBtn.setAttribute("aria-pressed", String(on));
    asciiBtn.textContent = on ? "Luz" : "ASCII";
    asciiBtn.setAttribute("aria-label", on ? "Volver al render" : "Ver el render como ASCII");
    /* el canvas sigue visible: el post-proceso de glifos se dibuja ahi */
    canvas.dataset.visible = "true";
    canvas.setAttribute("aria-hidden", String(on));
  };
  asciiBtn.addEventListener("click", () => setAscii(!asciiMode));

  if (reducedMotion) {
    const resume = document.getElementById("resumeMotion") as HTMLButtonElement | null;
    if (resume) {
      resume.hidden = false;
      resume.addEventListener("click", () => {
        chrome.setPaused(false);
        paused = false;
        orbit.reducedMotion = false;
        orbit.driftEnabled = true;
        resume.hidden = true;
      });
    }
    chrome.disableIdleDimming();
  }

  function selectPreset(id: PresetId, instant = false): void {
    const next = resolve(PRESETS[id]);
    const mTde = id === "star";
    if (mTde) next.fov = renderer.mobile ? 52 : 32;
    if (id === "real") {
      next.a = Math.min(0.998, Math.max(0, selectedBh.a));
      next.tpeak = displayTemp(selectedBh);
    }
    if (id !== presetId) {
      morph = { from: params, to: next, t0: performance.now(), dur: reducedMotion || instant ? 1 : 700 };
      presetId = id;
      tdeActive = id === "star";
      renderer.qualityCap = tdeActive ? 0.55 : 0;
      renderer.minScale = tdeActive ? 0.55 : renderer.mobile ? 0.8 : 0.72;
      renderer.stepMin = tdeActive ? 98 : renderer.mobile ? 130 : 140;
      renderer.stepMax = tdeActive ? 102 : renderer.mobile ? 140 : 200;
      if (tdeActive) renderer.steps = Math.min(renderer.steps, 100);
      if (tdeActive) {
        tde.setBhMass(selectedBh.mass);
        tde.setStar(selectedStar);
        buildSources(tde, srcBuf);
        renderer.tdeSources = srcBuf;
      }
      orbit.setHome(mTde ? tde.camR * (renderer.mobile ? 1.35 : 1) : PRESETS[id].camR, PRESETS[id].camTheta);
      chrome.setPreset(id);
      chrome.setCaption(
        id === "real"
          ? `${selectedBh.name} · ${massLabel(selectedBh.mass)} · a ${next.a.toFixed(2)}`
          : PRESETS[id].caption,
      );
      chrome.setReadouts(readouts(next, massLabel(selectedBh.mass)));
    } else if (instant) {
      params = next;
      chrome.setCaption(
        id === "real"
          ? `${selectedBh.name} · ${massLabel(selectedBh.mass)} · a ${next.a.toFixed(2)}`
          : PRESETS[id].caption,
      );
      chrome.setReadouts(readouts(next, massLabel(selectedBh.mass)));
    }
    tdeActive = id === "star";
    renderer.qualityCap = tdeActive ? 0.55 : 0;
    renderer.minScale = tdeActive ? 0.55 : renderer.mobile ? 0.8 : 0.72;
    renderer.stepMin = tdeActive ? 98 : renderer.mobile ? 130 : 140;
    renderer.stepMax = tdeActive ? 102 : renderer.mobile ? 140 : 200;
    if (tdeActive) renderer.steps = Math.min(renderer.steps, 100);
  }

  /* ---------- catálogo de objetos (Etapa 1: estrellas) ---------- */
  const objectsBtn = document.getElementById("objectsBtn") as HTMLButtonElement | null;
  const objectsEl = document.getElementById("objects") as HTMLElement | null;
  const objectsScrim = document.getElementById("objectsScrim") as HTMLElement | null;
  const objectsList = document.getElementById("objectsList") as HTMLElement | null;
  const objectsClose = document.getElementById("objectsClose") as HTMLButtonElement | null;
  let selectedStar: StarSpec = STARS[3];
  let selectedBh: BhSpec = BLACKHOLES[0];
  let selectedGal: GalSpec | null = null;

  const openObjects = (open: boolean): void => {
    if (!objectsEl || !objectsScrim) return;
    objectsEl.hidden = !open;
    objectsScrim.hidden = !open;
    objectsBtn?.setAttribute("aria-expanded", String(open));
  };

  const vnorm = (v: number[]): number[] => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const vcross = (a: number[], b: number[]): number[] => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  const setGalaxy = (g: GalSpec): void => {
    selectedGal = g;
    /* direccion fija en el cielo, a ~9 grados del centro del encuadre inicial:
       al orbitar pasa por la lente y el anillo de Einstein */
    const th0 = (86.56 * Math.PI) / 180;
    const ph0 = 0.28;
    const base = [-Math.sin(th0) * Math.cos(ph0), -Math.sin(th0) * Math.sin(ph0), -Math.cos(th0)];
    const right = vnorm(vcross(base, [0, 0, 1]));
    const dir = vnorm([
      base[0] * Math.cos(0.16) + right[0] * Math.sin(0.16),
      base[1] * Math.cos(0.16) + right[1] * Math.sin(0.16),
      base[2] * Math.cos(0.16) + right[2] * Math.sin(0.16),
    ]);
    const up = vnorm(vcross(right, dir));
    const half = displayHalfRad(g);
    void renderer.loadGalaxy(`/sky/objects/${g.id}.jpg`, { dir, right, up, half }).then((ok) => {
      if (ok) chrome.setCaption(`${g.name} · ${g.dist} · fondo real lentado`);
    });
  };

  const renderObjects = (tab: string): void => {
    if (!objectsList) return;
    document.querySelectorAll<HTMLButtonElement>(".objects-tabs .tab").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.tab === tab));
    });
    objectsList.innerHTML = "";
    const note = document.querySelector<HTMLElement>(".objects-note");
    if (note) {
      note.textContent =
        tab === "bh"
          ? "El agujero negro elegido define el spin/el disco de Física real y la masa del TDE. Película queda como Gargantua."
          : tab === "gal"
            ? "La galaxia/nebulosa se coloca como fondo real y la lente la deforma. No es una reconstrucción 3D del objeto."
            : "La estrella elegida es la que el agujero devora en el preset Estrella (BH inactivo).";
    }
    if (tab === "gal") {
      for (const g of GALAXIES) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "objects-item";
        b.setAttribute("aria-pressed", String(g.id === selectedGal?.id));
        const arcmin = g.size < 1 ? `${(g.size * 60).toFixed(0)}′` : `${g.size.toFixed(1)}°`;
        b.innerHTML = `<b>${g.name}</b><span>${g.type} · ${g.dist} · ${arcmin} · ${g.desc}</span>`;
        b.addEventListener("click", () => {
          setGalaxy(g);
          renderObjects(tab);
          openObjects(false);
        });
        objectsList.appendChild(b);
      }
      return;
    }
    if (tab === "bh") {
      for (const bh of BLACKHOLES) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "objects-item";
        b.setAttribute("aria-pressed", String(bh.id === selectedBh.id));
        b.innerHTML = `<b>${bh.name}</b><span>${massLabel(bh.mass)} · a≈${bh.a.toFixed(2)} · ${bh.dist} · ${bh.type}</span>`;
        b.addEventListener("click", () => {
          selectedBh = bh;
          tde.setBhMass(bh.mass);
          /* re-aplicar el preset si es Fisica real o Estrella para actualizar spin/disco/r_t */
          if (presetId === "real") selectPreset("real", true);
          if (presetId === "star") {
            buildSources(tde, srcBuf);
            renderer.tdeSources = srcBuf;
            chrome.setCaptionSoft(`${tde.spec.name} · r_t ${tde.rt < 10 ? tde.rt.toFixed(2) : Math.round(tde.rt)} M · ${tde.phase}` + (selectedGal ? ` · ${selectedGal.name}` : ""));
          }
          renderObjects(tab);
          openObjects(false);
        });
        objectsList.appendChild(b);
      }
      return;
    }

    for (const st of STARS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "objects-item";
      b.setAttribute("aria-pressed", String(st.id === selectedStar.id));
      const rt = tidalRadius(st);
      const special = rt < 1.9 ? " · sin TDE (cae entera)" : st.note ? ` · ${st.note}` : "";
      b.innerHTML = `<b>${st.name}</b><span>${st.m} M☉ · ${st.r} R☉ · ${st.temp} K · r_t ${rt.toFixed(rt < 10 ? 2 : 0)} M${special}</span>`;
      b.addEventListener("click", () => {
        selectedStar = st;
        tde.setStar(st);
        if (presetId === "star") {
          buildSources(tde, srcBuf);
          renderer.tdeSources = srcBuf;
          orbit.setHome(tde.camR * (renderer.mobile ? 1.35 : 1), PRESETS.star.camTheta);
          chrome.setCaptionSoft(`${tde.spec.name} · r_t ${tde.rt < 10 ? tde.rt.toFixed(2) : Math.round(tde.rt)} M · ${tde.phase}` + (selectedGal ? ` · ${selectedGal.name}` : ""));
        }
        renderObjects(tab);
        openObjects(false);
      });
      objectsList.appendChild(b);
    }
  };
  objectsBtn?.addEventListener("click", () => {
    renderObjects("stars");
    openObjects(objectsEl?.hidden ?? true);
  });
  objectsClose?.addEventListener("click", () => openObjects(false));
  objectsScrim?.addEventListener("click", () => openObjects(false));
  document.querySelectorAll<HTMLButtonElement>(".objects-tabs .tab").forEach((b) => {
    b.addEventListener("click", () => renderObjects(b.dataset.tab ?? "stars"));
  });

  /* ---------- cielo ---------- */
  let firstFrame = false;
  try {
    await renderer.loadSky(skyUrl, (f) => {
      loader.set(f * 0.7, "Cielo profundo");
    });
  } catch (err) {
    console.warn("cielo no disponible", err);
    loader.set(0.7, "Cielo profundo");
  }
  loader.set(0.78, "Compilando geodésicas");

  /* ---------- loop ---------- */
  const cam: CameraState = { r: orbit.r, theta: orbit.theta, phi: orbit.phi, fov: 22, roll: 0 };

  function frame(now: number): void {
    if (!running) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;

    if (morph) {
      const t = Math.min(1, (now - morph.t0) / morph.dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      params = mixParams(morph.from, morph.to, e);
      if (t >= 1) {
        params = morph.to;
        morph = null;
      }
    }

    orbit.update(dt, paused);
    if (!paused) time += dt * params.timeScale;

    cam.r = orbit.r;
    cam.theta = orbit.theta;
    cam.phi = orbit.phi;
    cam.fov = params.fov;
    cam.roll = orbit.roll;

    /* ---- TDE: avanza el modelo y empaqueta las fuentes para el shader ---- */
    if (tdeActive) {
      if (!paused) tde.step(dt);
      renderer.tdeTime = tde.t;
      buildSources(tde, srcBuf);
      renderer.tdeSources = srcBuf;
      renderer.flare = 1;
      chrome.setCaptionSoft(`${tde.spec.name} · r_t ${tde.rt < 10 ? tde.rt.toFixed(2) : Math.round(tde.rt)} M · ${tde.phase}` + (selectedGal ? ` · ${selectedGal.name}` : ""));
      if (repeatBtn) repeatBtn.hidden = tde.phase !== "Engullida";
    } else if (renderer.tdeSources) {
      renderer.tdeSources = null;
      renderer.flare = 1;
      if (repeatBtn) repeatBtn.hidden = true;
    }

    if (asciiMode) {
      renderer.renderAscii(cam, params, time);
    } else {
      renderer.bundle = paused;
    renderer.taaBlend = paused ? 0.07 : 0.18;
      drawInfo = renderer.draw(cam, params, time, { skyGain: params.skyGain, skyDesat: tdeActive ? 0.8 : 0.45 });
    }

    if (!firstFrame) {
      firstFrame = true;
      canvas.dataset.visible = "true";
      loader.set(1, "Cielo profundo");
      loader.done();
      document.body.dataset.ready = "true";
      chrome.startHint();
      chrome.bindHintDismiss();
      if (!reducedMotion) orbit.intro();
    }

    requestAnimationFrame(frame);
  }

  /* ---------- eventos globales ---------- */
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      running = false;
    } else if (!running) {
      running = true;
      lastFrame = performance.now();
      requestAnimationFrame(frame);
    }
  });

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    running = false;
    showContextLost();
  });

  canvas.addEventListener("webglcontextrestored", () => {
    location.reload();
  });

  // Espacio sobre el canvas = pausa
  canvas.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      chrome.setPaused(!chrome.paused);
    }
    if (e.key === "0") {
      orbit.reset();
    }
  });

  // pausa el RAF mientras el sheet movil esta abierto
  let panelPaused = false;
  const mq = window.matchMedia("(max-width: 759px)");
  const syncPanelPause = () => {
    const shouldPause = mq.matches && panel.isOpen;
    if (shouldPause === panelPaused) return;
    panelPaused = shouldPause;
    if (shouldPause) {
      running = false;
    } else {
      running = true;
      lastFrame = performance.now();
      requestAnimationFrame(frame);
    }
  };
  const origOpen = panel.open.bind(panel);
  const origClose = panel.close.bind(panel);
  panel.open = () => {
    origOpen();
    syncPanelPause();
  };
  panel.close = () => {
    origClose();
    syncPanelPause();
  };

  chrome.setReadouts(readouts(params, massLabel(selectedBh.mass)), false);
  chrome.setPreset("film");

  /* API de captura para QA/poster (solo en dev o con ?capture) */
  (window as unknown as Record<string, unknown>).__gargantua = {
    capture: (w = 1600, h = 900, t = 0, id: PresetId = "film") => {
      const p = resolve(PRESETS[id]);
      params = p;
      morph = null;
      const c: CameraState = { r: CAM_DEFAULT_R, theta: CAM_DEFAULT_THETA, phi: 0, fov: p.fov };
      return renderer.capture(w, h, c, p, t);
    },
    setPreset: (id: PresetId) => selectPreset(id, true),
    setCam: (r: number, theta: number, phi: number, roll = 0) => {
      orbit.r = r; orbit.theta = theta; orbit.phi = phi; orbit.rTarget = r; orbit.homeR = r; orbit.roll = roll;
    },
    selectGalaxy: (id: string) => {
      const g = GALAXIES.find((x) => x.id === id);
      if (g) setGalaxy(g);
    },
    selectBh: (id: string) => {
      const bh = BLACKHOLES.find((x) => x.id === id);
      if (bh) { selectedBh = bh; tde.setBhMass(bh.mass); if (presetId === 'real') selectPreset('real', true); }
    },
    selectStar: (id: string) => {
      const st = STARS.find((x) => x.id === id);
      if (st) { selectedStar = st; tde.setStar(st); }
    },
    pause: () => chrome.setPaused(true),
    stats: () => drawInfo,
    camState: () => ({ r: orbit.r, theta: orbit.theta, phi: orbit.phi, roll: orbit.roll }),
    ready: () => firstFrame,
    setTime: (t: number) => {
      time = t;
    },
  };

  requestAnimationFrame(frame);
}

void boot();
