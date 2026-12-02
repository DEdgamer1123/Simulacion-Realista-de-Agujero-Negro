/** Contexto WebGL2, resize y DPR. */

export interface GLCtx {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  floatTargets: boolean;
  aniso: number;
}

export function createContext(canvas: HTMLCanvasElement): GLCtx | null {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
    desynchronized: true,
  }) as WebGL2RenderingContext | null;
  if (!gl) return null;
  const floatTargets = !!gl.getExtension("EXT_color_buffer_float");
  const anisoExt = gl.getExtension("EXT_texture_filter_anisotropic") as
    | { MAX_TEXTURE_MAX_ANISOTROPY_EXT: number }
    | null;
  const aniso = anisoExt
    ? Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number)
    : 1;
  return { gl, canvas, floatTargets, aniso };
}

export function dprCap(isMobile: boolean): number {
  return isMobile ? 1.25 : 1.5;
}

export function isMobileViewport(): boolean {
  // el encuadre "movil" (sombra al 42%, FOV +2, DPR 1.25) es por ancho, no por
  // tipo de puntero: una tablet a 768px usa el encuadre de tablet.
  return window.innerWidth < 760;
}
