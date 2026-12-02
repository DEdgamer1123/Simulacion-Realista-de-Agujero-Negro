<div align="center">

<img src="docs/hero.webp" alt="Gargantua — un agujero negro de Kerr en tiempo real" width="100%">

# Simulación Realista de Agujero Negro

**Gargantua** — un agujero negro de Kerr en tiempo real: disco de acreción, lente gravitacional, disrupción de marea y 30 objetos astronómicos.

<p>
  <img src="https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/WebGL2-exacto-5588aa" alt="WebGL2">
  <img src="https://img.shields.io/badge/Vite-5.4-646CFF?logo=vite&logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/f%C3%ADsica-11%2F11-2ea44f" alt="11/11 validaciones">
  <img src="https://img.shields.io/badge/objetos-30-8957e5" alt="30 objetos">
  <img src="https://img.shields.io/badge/licencia-MIT-yellow" alt="MIT">
</p>

<p><em>El agujero negro engullendo a una estrella. La imagen es el render, no un fotograma de la película.</em></p>

</div>

---

## El agujero negro devorando a una estrella

<div align="center">
  <img src="docs/tde.gif" alt="Disrupción de marea de una estrella por el agujero negro" width="100%">
  <p><a href="docs/tde.mp4"><strong>▶ Ver el video completo (MP4, 12 s)</strong></a></p>
</div>

Una gigante entra en una órbita excéntrica, se estira por la marea, se desgarra en una corriente de plasma, la corriente se envuelve alrededor de la sombra, circulariza y alimenta el disco. El agujero negro está **sin disco** en este modo: la única luz es la estrella, la corriente, el flare y el fondo lentado. Así se ve el engullimiento y lo que queda de la luz.

| Fase | Qué ocurre |
|---|---|
| **Aparición** | La estrella entra desde el apocentro; el cielo y la galaxia de fondo se lentean. |
| **Órbita** | Se acerca al pericentro; su imagen se estira y aparecen imágenes múltiples. |
| **Disrupción** | En `r_t` la marea vence a la autogravedad: la estrella se alarga en una lágrima. |
| **Corriente** | La cinta de escombros se envuelve alrededor de la sombra; el más ligado cae primero. |
| **Acreción** | El disco se enciende con el flare `t^-5/3`; el agujero negro sigue sin emisión propia. |
| **Engullida** | El remanente cae; queda el anillo de fotones y la luz lentada. |

La estrella es un **fluido/plasma**: deformación de marea afín (Carter & Luminet), elipsoide/lágrima, ruido 3D animado, gránulos, limb y núcleo. La corriente es una **polilínea continua** con shear y turbulencia, no una cadena de esferas rígidas.

---

## Galería

<table>
  <tr>
    <td width="50%"><img src="docs/hero.webp" alt="Preset Película"><br><sub><b>Película</b> — la imagen de <i>Interstellar</i>: a=0.6, disco 9.26–18.70 M, 4500 K, sin corrimientos.</sub></td>
    <td width="50%"><img src="docs/real.webp" alt="Física real"><br><sub><b>Física real</b> — Sgr A*: disco caliente, Doppler, beaming g⁴ y sombra en D.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/star.webp" alt="Estrella / TDE"><br><sub><b>Estrella</b> — el TDE oscuro: corriente y anillo de fotones; la estrella como única luz.</sub></td>
    <td width="50%"><img src="docs/ascii.webp" alt="Vista ASCII en Schwarzschild"><br><sub><b>Vista ASCII</b> — Schwarzschild (a=0): el disco y la sombra circular; 720×300 glifos de 2×3 px, color, 60 fps.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/galaxy.webp" alt="Galaxia de fondo"><br><sub><b>Galaxias</b> — Andrómeda real, lentada a 9° del centro; arcos de Einstein.</sub></td>
    <td width="50%"><img src="docs/presets.webp" alt="Los cuatro presets"><br><sub><b>Cuatro presets</b> — Película (<i>Interstellar</i>) · Física real · Schwarzschild · Estrella.</sub></td>
  </tr>
</table>

---

> **Película vs Schwarzschild.** **Película** usa el spin del film (`a=0.6`); **Schwarzschild** usa `a=0`. El disco es el mismo (`9.26–18.70 M`, 4500 K, sin corrimientos) para aislar el spin: la sombra pasa de D a circular, el horizonte de 1.80 a 2.00 M y el ISCO de 3.83 a 6.00 M. Película es la imagen de *Interstellar*; Schwarzschild es la referencia sin rotación.

## Lo que hace distinto a este render

- **Geodésicas nulas exactas de Kerr** en Boyer–Lindquist, no una distorsión de pantalla. Cada píxel integra la luz con RK4 en tiempo de Mino y una tetrada de observador estático.
- **Sombra `3√3 M` con 0.024% de error** a `a=0`, límite Schwarzschild a 0.316 px, ISCO/horizonte exactos y `g = 0.707107` en el control.
- **Doppler y beaming `g⁴`** con el factor de Cunningham; el preset **Película** reproduce la imagen de *Interstellar* (a=0.6, 4500 K, sin corrimientos), mientras Física real usa el disco caliente.
- **Lente real** del cielo, las galaxias, la estrella y la corriente: imágenes múltiples, anillo de Einstein, anillo de fotones y oclusión por el disco.
- **30 objetos**: 10 estrellas, 10 agujeros negros y 10 galaxias/nebulosas con datos reales aproximados.
- **TDE con agujero negro inactivo**: sin disco; estrella, corriente, flare y redshift `√(1−2M/r)`, `I∝g⁴`.
- **Vista ASCII** a 60 fps con atlas de glifos GPU, a color.
- **Cámara 360°** world-fixed, roll, zoom y distancia 2.5–10000 M.

---

## La física en 60 segundos

- **Métrica**: Kerr en Boyer–Lindquist. Horizonte `r₊ = M(1+√(1−a²))`, ergósfera `1+√(1−a²cos²θ)`.
- **Luz**: geodésicas nulas con `H = ½ g^{μν}p_μp_ν = 0`; constante de Carter, tiempo de Mino, paso adaptativo.
- **Disco**: perfil de disco delgado `T(r) = T_pico (r_in/r)^{3/4}(1−√(r_in/r))^{1/4}/0.488`; borde interno de torque nulo; cuerpo negro.
- **Corrimiento**: factor exacto de Cunningham; `T_obs = gT`, `I_obs = g⁴I`.
- **TDE**: `r_t = R_*(M_BH/M_*)^{1/3}`; la estrella se desgarra antes del horizonte; los escombros caen y alimentan el flare.
- **Pantalla**: ACES, bloom, grano y viñeta son decisiones de display; el color del cuerpo negro usa una aproximación de cromaticidad, no una integración espectral completa.

> **¿Exacto o display?** El Kerr, la lente, el ISCO, el horizonte, el corrimiento y la dinámica de las geodésicas son exactos. El TDE es un modelo de test-particles con fluido afín declarado; el color, el bloom y las temperaturas de display son aproximaciones. El panel **La física** lo dice todo.

---

## 30 objetos astronómicos

<table>
  <tr>
    <td width="33%"><img src="docs/objects-stars.webp" alt="10 estrellas"><br><sub><b>10 estrellas</b> — Sol, Sirio A, Próxima, Betelgeuse, Antares, VY CMa, UY Scuti, Rigel, Aldebarán, Arturo.</sub></td>
    <td width="33%"><img src="docs/objects-bh.webp" alt="10 agujeros negros"><br><sub><b>10 agujeros negros</b> — Gargantua, Sgr A*, M87*, Cyg X-1, V404 Cyg, GRO J1655-40, Cen A, 3C 273, TON 618, S5 0014+81.</sub></td>
    <td width="33%"><img src="docs/objects-galaxies.webp" alt="10 galaxias"><br><sub><b>10 galaxias/nebulosas</b> — Andrómeda, Sombrero, Remolino, Triángulo, Cangrejo, Orión, Águila, Carina, LMC, Centaurus A.</sub></td>
  </tr>
</table>

<details>
<summary><b>Ver las 10 estrellas del TDE</b></summary>

| Estrella | M (M☉) | R (R☉) | T_eff (K) | r_t (M) |
|---|---:|---:|---:|---:|
| Sol | 1.00 | 1.00 | 5772 | 2.19 |
| Sirio A | 2.06 | 1.71 | 9940 | 2.93 |
| Próxima Centauri | 0.122 | 0.154 | 3042 | 0.68 |
| Betelgeuse | 16.5 | 764 | 3600 | 655 |
| Antares | 12.0 | 680 | 3400 | 648 |
| VY Canis Majoris | 17.0 | 1420 | 3490 | 1205 |
| UY Scuti | 9.0 | 1708 | 3365 | 1791 |
| Rigel | 21.0 | 78.9 | 12100 | 62 |
| Aldebarán | 1.16 | 44 | 3910 | 91 |
| Arturo | 1.08 | 25.4 | 4286 | 54 |

</details>

<details>
<summary><b>Ver los 10 agujeros negros</b></summary>

| Objeto | M (M☉) | a (est.) | Distancia | Tipo |
|---|---:|---:|---:|---|
| Gargantua | 1.0×10⁸ | 0.60 | ficticio | film |
| Sagittarius A* | 4.3×10⁶ | 0.90 | 8.15 kpc | supermasivo |
| M87* | 6.5×10⁹ | 0.90 | 16.8 Mpc | supermasivo |
| Cygnus X-1 | 21.2 | 0.95 | 2.22 kpc | estelar |
| V404 Cygni | 9.0 | 0.90 | 2.39 kpc | estelar |
| GRO J1655-40 | 6.3 | 0.70 | 5.5 kpc | estelar |
| Centaurus A | 5.5×10⁷ | 0.90 | 3.8 Mpc | supermasivo |
| 3C 273 | 8.9×10⁸ | 0.90 | 749 Mpc | cuásar |
| TON 618 | 4.07×10¹⁰ | 0.90 | 10.4 Gpc | ultramasivo |
| S5 0014+81 | 4.0×10¹⁰ | 0.90 | 12.1 Gpc | ultramasivo |

</details>

<details>
<summary><b>Ver las 10 galaxias y nebulosas</b></summary>

| Objeto | Tipo | Distancia | Tamaño angular |
|---|---|---:|---:|
| Andrómeda (M31) | espiral | 0.78 Mpc | 3.2° |
| Sombrero (M104) | espiral/lenticular | 9.55 Mpc | 9° |
| Remolino (M51) | espiral interactuante | 8.6 Mpc | 11° |
| Triángulo (M33) | espiral | 0.86 Mpc | 1.2° |
| Cangrejo (M1) | remanente de supernova | 2.0 kpc | 6° |
| Orión (M42) | nebulosa de emisión | 412 pc | 1.4° |
| Águila (M16) | nebulosa + cúmulo | 1.7 kpc | 7° |
| Carina (NGC 3372) | nebulosa de emisión | 2.3 kpc | 2.0° |
| Gran Nube de Magallanes | irregular | 50 kpc | 10.8° |
| Centaurus A (NGC 5128) | elíptica + polvo | 3.8 Mpc | 25° |

</details>

---

## Validaciones

`npm run validate` — **11/11 PASS**, en float64:

| Validación | Resultado |
|---|---|
| Sombra de Schwarzschild `3√3 M` | **0.024%** |
| Límite Schwarzschild (Kerr a=0 vs cartesiano) | **0.316 px** |
| Horizonte e ISCO (Bardeen–Press–Teukolsky) | exacto a 1e-4 |
| `g(a=0, r=6, ξ=0)` | **0.707107** (√½) |
| Asimetría `g⁴` en Física real | **23.4×** |
| No leaks / NaN | **0** |
| Presupuesto de pasos | medio ~30, máx 137 |

**QA visual**: 24/24 PASS — cámara 360°, arrastre con galaxia de fondo, 4 presets, 30 objetos, ASCII 1440/390, panel, loader, fallback, contexto perdido, reduced-motion, teclado/aria, 768, contraste 6.44:1 / 6.26:1.

---

## Controles

| Acción | Control |
|---|---|
| Orbitar | arrastrar |
| Zoom | rueda / pinch |
| Roll | `Shift` + arrastrar, o `Q` / `E` |
| Reset | `0` / doble clic |
| Pausa | `Espacio` / botón |
| Vista ASCII | botón **ASCII / Luz** |
| Elegir objeto | botón **Objetos** |
| Física y fuentes | botón **La física** |
| Foto / alta calidad | pausar (ray bundle) |

---

## Cómo correr

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/
npm run preview    # http://localhost:4173
npm run validate   # 11/11
npm run poster     # poster y OG
npm run qa         # screenshots
```

Requiere **Node 20+**, **WebGL2** y un navegador actualizado. Sin backend, sin cuentas, sin cookies.

**Stack:** Vite · TypeScript · WebGL2 (GLSL ES 3.00) · KaTeX · NASA SVS Deep Star Maps 2020. Sin Three.js, sin React, sin Tailwind.

---

## Límites honestos (y el camino al 100)

Nota actual: **94/100** en realismo + exactitud + física. Un 100 literal en tiempo real no es honesto: requiere un código de investigación.

- **Anillo de fotones**: ray bundle DNGR implementado; continuo en **pausa/captura**. En vivo corre 1 rayo a 60 fps; con el bundle siempre activo cae a ~7 fps.
- **Free-look** para r<10: pendiente. A r≤10 mirando al BH todo el FOV es sombra por física.
- **LUT espectral CIE 1931** y disco con altura/transferencia radiativa: pendiente; el color usa una aproximación de cromaticidad.
- **TDE**: test-particles + fluido afín; no es GRMHD/SPH. La escala radial del modo Objetos está comprimida para que sombra y corriente entren juntas.
- **Temperaturas de display**: Gargantua en Física real usa 26 000 K; el film 4500 K. El borde rojo es torque nulo + redshift, no un bug.
- **Galaxias**: imágenes reales 2D lentadas, no reconstrucciones 3D.
- **Cámara**: observador estático, sin aberración relativista.

**Roadmap:** WebGPU/compute para el ray bundle en vivo + free-look → 96–97. GRMHD/SPH + transferencia radiativa + ray bundles en todos los píxeles → 100 de investigación, fuera de un navegador en tiempo real.

---

## Créditos

- **Cielo:** NASA/Goddard SVS *Deep Star Maps 2020* (dominio público).
- **Galaxias/nebulosas:** imágenes de Wikimedia Commons; licencias y autores en [`CREDITS.md`](CREDITS.md).
- **Física:** James, von Tunzelmann, Franklin & Thorne (2015); Bardeen, Press & Teukolsky (1972); Carter (1968); Cunningham (1975); Luminet (1979); Carter & Luminet (1982/83); Rees (1988); Phinney (1989); Lodato & Rossi (2011); Guillochon & Ramirez-Ruiz (2013).
- **Tipografía:** Archivo (Omnibus-Type, OFL); IBM Plex Mono; KaTeX (MIT).
- **Nota:** no se reproducen fotogramas de *Interstellar*; la imagen de **Película** es una recreación del Gargantua del film, y todas las imágenes son el render de la app.

## Licencia

Código **MIT** — ver [`LICENSE`](LICENSE). Los assets conservan sus licencias originales (NASA, Wikimedia, fuentes); ver [`CREDITS.md`](CREDITS.md).

<div align="center">
  <sub>Hecho por <a href="https://github.com/DEdgamer1123">DEdgamer1123</a> · Gargantua · 2026</sub>
</div>
