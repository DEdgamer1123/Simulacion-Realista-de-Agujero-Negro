"""
Convierte el mapa de cielo NASA/Goddard SVS 4851 (Deep Star Maps 2020)
de EXR half-float a Radiance .hdr RGBE con compresion RLE.

Uso:
  1) descargar starmap_2020_4k.exr desde https://svs.gsfc.nasa.gov/4851
  2) ffmpeg -i starmap_2020_4k.exr -f rawvideo -pix_fmt gbrpf32le sky.f32
  3) python scripts/make-sky.py sky.f32 public/sky

El mapa original es lineal, 4096x2048, maximo 1.0, cuantizado a half-float.
No se aplica tone mapping: los valores se conservan tal cual (RGBE comparte
la misma mantisa de 8 bits; el error es < 1/256 relativo).
"""
import sys, os, numpy as np

W, H = 4096, 2048


def radiance_rle(rgb_u8: np.ndarray) -> bytes:
    """Compresion RLE de Radiance (new-style) por scanline."""
    h, w, _ = rgb_u8.shape
    out = bytearray()
    out += b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n"
    out += f"-Y {h} +X {w}\n".encode("ascii")
    for y in range(h):
        row = rgb_u8[y]  # (w,4)
        # cabecera de scanline RLE
        out += bytes((2, 2, (w >> 8) & 0xFF, w & 0xFF))
        for c in range(4):
            ch = row[:, c]
            i = 0
            buf = bytearray()
            while i < w:
                # buscar run de bytes iguales
                j = i
                while j < w and ch[j] == ch[i] and j - i < 127:
                    j += 1
                run = j - i
                if run >= 4:
                    buf += bytes((128 + run, int(ch[i])))
                    i = j
                else:
                    # run literal hasta el proximo run >= 4 o 128 bytes
                    k = i
                    while k < w and k - i < 128:
                        if k + 3 < w and ch[k] == ch[k + 1] == ch[k + 2] == ch[k + 3]:
                            break
                        k += 1
                    buf += bytes((k - i,)) + ch[i:k].tobytes()
                    i = k
            out += buf
    return bytes(out)


def to_rgbe(rgb: np.ndarray) -> np.ndarray:
    """rgb float32 lineal (h,w,3) -> uint8 (h,w,4) RGBE."""
    v = rgb.max(axis=2)
    m, e = np.frexp(v)
    scale = np.where(v > 1e-32, m * 256.0 / np.maximum(v, 1e-32), 0.0)
    out = np.zeros(rgb.shape[:2] + (4,), dtype=np.uint8)
    for c in range(3):
        q = np.clip(rgb[..., c] * scale, 0, 255).astype(np.uint8)
        out[..., c] = np.where(v > 1e-32, q, 0)
    out[..., 3] = np.where(v > 1e-32, np.clip(e + 128, 0, 255), 0).astype(np.uint8)
    return out


def box2(img: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    return img.reshape(h // 2, 2, w // 2, 2, -1).mean(axis=(1, 3))


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("TEMP", "."), "sky.f32")
    dst = sys.argv[2] if len(sys.argv) > 2 else "public/sky"
    os.makedirs(dst, exist_ok=True)
    raw = np.fromfile(src, dtype=np.float32)
    n = W * H * 3
    if raw.size != n:
        raise SystemExit(f"tamano inesperado: {raw.size} != {n}")
    # gbrpf32le: plano G, plano B, plano R
    planes = raw.reshape(3, H, W)
    rgb = np.stack([planes[2], planes[1], planes[0]], axis=-1)  # R,G,B
    print("rango:", rgb.min(), rgb.max(), "media:", rgb.mean())

    for name, img in (("starmap_2020_4k.hdr", rgb), ("starmap_2020_2k.hdr", box2(rgb))):
        data = radiance_rle(to_rgbe(np.ascontiguousarray(img)))
        path = os.path.join(dst, name)
        open(path, "wb").write(data)
        print(f"{path}: {img.shape[1]}x{img.shape[0]}  {len(data)/1e6:.2f} MB")

    # preview PNG (para documentacion / QA)
    from PIL import Image
    prev = np.clip((box2(box2(rgb)) ** (1 / 2.2)) * 6.0, 0, 1)
    Image.fromarray((prev * 255).astype(np.uint8)).save(os.path.join(dst, "..", "sky-preview.png"))


if __name__ == "__main__":
    main()
