"""Contraste real: mide el peor pixel del fondo detras de cada bloque de texto."""
import json
import sys
import numpy as np
from PIL import Image


def lin(c):
    s = c / 255.0
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)


def rel_lum(rgb):
    return 0.2126 * lin(rgb[..., 0]) + 0.7152 * lin(rgb[..., 1]) + 0.0722 * lin(rgb[..., 2])


def parse_color(c):
    nums = [int(x) for x in c.replace("rgb(", "").replace("rgba(", "").replace(")", "").split(",")[:3]]
    return nums


def main(width):
    data = json.load(open(f"shots/_boxes-{width}.json", encoding="utf-8"))
    img = np.array(Image.open(f"shots/contrast-{width}.png").convert("RGB")).astype(float)
    dpr = data["dpr"]
    rows = []
    for b in data["boxes"]:
        x0 = max(0, int(b["x"] * dpr))
        y0 = max(0, int(b["y"] * dpr))
        x1 = min(img.shape[1], int((b["x"] + b["w"]) * dpr))
        y1 = min(img.shape[0], int((b["y"] + b["h"]) * dpr))
        if x1 <= x0 or y1 <= y0:
            continue
        patch = img[y0:y1, x0:x1]
        Y = rel_lum(patch)
        worst = float(Y.max())
        tc = parse_color(b["color"])
        tY = float(rel_lum(np.array(tc, dtype=float)))
        ratio = (max(Y.max(), tY) + 0.05) / (min(Y.max(), tY) + 0.05)
        rows.append((b["sel"], b["color"], round(worst, 4), round(ratio, 2)))

    worst_ratio = min(r[3] for r in rows)
    seen = {}
    for sel, color, w, ratio in rows:
        if sel not in seen or ratio < seen[sel][1]:
            seen[sel] = (color, ratio, w)
    print(f"--- viewport {width}px · contraste sobre el render real ---")
    for sel, (color, ratio, w) in seen.items():
        flag = "OK " if ratio >= 4.5 else ("OK*" if ratio >= 3.0 else "FAIL")
        print(f"  {flag} {sel:22s} {color:20s} peor contraste {ratio:5.2f}:1  (Ymax fondo {w})")
    print(f"  minimo global: {worst_ratio:.2f}:1")


for w in (1440, 390):
    try:
        main(w)
    except FileNotFoundError:
        print("faltan capturas de contraste", w)
