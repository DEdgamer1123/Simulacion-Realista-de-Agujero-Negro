/** Carga del mapa de cielo con progreso real (XHR -> ImageBitmap -> textura). */

export interface SkyTexture {
  tex: WebGLTexture;
  w: number;
  h: number;
}

export function loadSky(
  gl: WebGL2RenderingContext,
  url: string,
  onProgress: (frac: number) => void,
  aniso = 1,
): Promise<SkyTexture> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "arraybuffer";
    xhr.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new Error(`no se pudo cargar ${url}`));
    xhr.onload = async () => {
      if (xhr.status >= 400) {
        reject(new Error(`HTTP ${xhr.status} en ${url}`));
        return;
      }
      try {
        onProgress(1);
        const blob = new Blob([xhr.response], { type: "image/webp" });
        const bitmap = await createImageBitmap(blob, {
          premultiplyAlpha: "none",
          colorSpaceConversion: "none",
        });
        const tex = gl.createTexture();
        if (!tex) throw new Error("texture");
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso > 1) {
          const ext = gl.getExtension("EXT_texture_filter_anisotropic");
          if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, 8));
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        const w = bitmap.width;
        const h = bitmap.height;
        bitmap.close();
        resolve({ tex, w, h });
      } catch (err) {
        reject(err);
      }
    };
    xhr.send();
  });
}
