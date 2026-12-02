# Créditos y assets

## Cielo

- **NASA/Goddard Space Flight Center Scientific Visualization Studio.**
  *Deep Star Maps 2020.* https://svs.gsfc.nasa.gov/4851 · Dominio público.
  Basado en Gaia DR2 + Hipparcos-2 + Tycho-2 (~1.7 mil millones de estrellas).
  Crédito visible en el panel «La física» y acá.

  Conversión: `starmap_2020_4k.exr` (4096×2048, half-float lineal, 34.3 MB) se
  decodificó con ffmpeg a `gbrpf32le`, se codificó en sRGB de 8 bits y se guardó
  como **WebP sin pérdida** (`public/sky/starmap_2020_4k.webp`, 9.85 MB) y su
  versión 2k (`starmap_2020_2k.webp`, 2.6 MB, móvil).

  Por qué WebP sin pérdida y no `.hdr` RGBE: se verificó que el EXR original está
  acotado a [0, 1] y cuantizado a half-float, así que no hay rango HDR que
  conservar; lo que importa es la precisión en los negros, y la codificación sRGB
  de 8 bits la preserva (diferencia máxima medida contra el EXR: 0 en niveles de
  8 bits). El RGBE convertido (31.8 MB, compresión RLE inefectiva por el ruido de
  fondo del mapa) se descartó por peso. Los scripts están en
  `scripts/make-sky.py`.

## Física

- James, O., von Tunzelmann, E., Franklin, P., & Thorne, K. S. (2015).
  *Gravitational lensing by spinning black holes in astrophysics, and in the movie
  Interstellar.* Classical and Quantum Gravity 32, 065001.
  https://arxiv.org/abs/1502.03808
  De acá: `a = 0.6`, `T = 4500 K`, disco `9.26–18.70 M`, cámara
  `74.1 M / 86.56°`, la decisión de apagar el Doppler, el «veiling flare».
- Bardeen, J. M., Press, W. H., & Teukolsky, S. A. (1972).
  *Rotating Black Holes: Locally Nonrotating Frames, Energy Extraction, and Scalar
  Synchrotron Radiation.* ApJ 178, 347. ISCO, ergósfera, órbitas circulares.
- Carter, B. (1968). *Global structure of the Kerr family of gravitational fields.*
  Phys. Rev. 174, 1559. La constante de Carter.
- Cunningham, C. T. (1975). *The effects of redshifts and focusing on the spectrum
  of an accretion disk around a Kerr black hole.* ApJ 202, 788. El factor g.
- Luminet, J.-P. (1979). *Image of a spherical black hole with thin accretion disk.*
  A&A 75, 228. La imagen clásica del disco lensado.
- Chan, C.-k., Psaltis, D., & Özel, F. (2013). *GRay: A Massively Parallel GPU-Based
  Code for Ray Tracing in Relativistic Spacetimes.* ApJ 777, 13.
- Shakura, N. I., & Sunyaev, R. A. (1973). *Black holes in binary systems.
  Observational appearance.* A&A 24, 337. El perfil T(r).
- Planckian locus: Tanner Helland, *How to Convert Temperature (K) to RGB*
  (aproximación de cromaticidad).

### Disrupción de marea (preset Estrella)

- Carter, B., & Luminet, J.-P. (1982/1983). *Pancake detonation of stars by black holes.* Nature 296, 211; MNRAS 204, 449. Modelo afín de la deformación de marea (acá cualitativo).
- Rees, M. J. (1988). *Tidal disruption of stars by black holes of 10⁶–10⁸
  solar masses.* Nature 333, 523. La tasa de caída `t^(-5/3)`.
- Phinney, E. S. (1989). *Manifestations of a massive black hole in the Galactic
  Center.* IAU Symposium 136. La corriente y el retorno del material.
- Lodato, G., & Rossi, E. M. (2011). *Multiband light curves of tidal
  disruptions.* MNRAS 410, 359. La curva de luz cualitativa.
- Guillochon, J., & Ramirez-Ruiz, E. (2013). *Hydrodynamic simulations of tidal
  disruptions.* ApJ 767, 25. El rango de energías y la circularización.
- Luminet, J.-P. (1979). *Image of a spherical black hole with thin accretion
  disk.* A&A 75, 228. El anillo de fotones y las imágenes múltiples.
- Cunningham, C. T. (1975). *The effects of redshifts and focusing on the
  spectrum of an accretion disk around a Kerr black hole.* ApJ 202, 788.
  El factor g (acá aplicado como g estático por fuente).
- EHT Collaboration (2019). *First M87 Event Horizon Telescope results.* ApJL 875, L1. M87*.
- EHT Collaboration (2022). *First Sagittarius A* Event Horizon Telescope results.* ApJL 930, L12.
- Miller-Jones, J. C. A., et al. (2021). *Cygnus X-1 contains a 21-solar mass black hole.* Science 371, 1046.
- Casares, J., & Jonker, P. G. (2014). *Mass measurements of stellar-mass black holes.* Space Sci. Rev. 183, 223.
- Datos de los 10 agujeros negros: masas/spins/distancias aproximados de la literatura citada; los
  spins de los cuásares son estimaciones, no mediciones directas.
- Datos de las 10 estrellas: NASA/IAU (masas, radios y T_eff aproximados; UY
  Scuti tiene radio incierto ±10–20 %).
- El modelo implementado es de partículas de prueba (Kepler + decaimiento
  viscoso), no MHD ni geodésicas timelike exactas; ver el panel y el README.

## Galaxias y nebulosas (Etapa 3)

Imágenes de Wikimedia Commons, artículos de Wikipedia y créditos de NASA/ESA/Hubble/ESO. Cada archivo
conserva su licencia original en su página de Commons; acá se listan los objetos y la fuente:

- Andrómeda (M31) · Sombrero (M104) · Remolino (M51) · Triángulo (M33) · Cangrejo (M1) · Orión (M42) ·
  Águila (M16) · Carina (NGC 3372) · Gran Nube de Magallanes · Centaurus A (NGC 5128).
- Recortes a 1024 px para el parche de cielo; el tamaño angular es aproximado y el de pantalla está
  agrandado para los objetos pequeños. No se usan como reconstrucción 3D.

## Software

- **Vite** — MIT. **TypeScript** — Apache 2.0.
- **KaTeX** — Khan Academy / KaTeX contributors, MIT. Solo para las ecuaciones
  del panel; se carga en un chunk aparte al abrirlo.
- **Archivo** — Omnibus-Type, SIL Open Font License 1.1 (Google Fonts).
- **Playwright** (solo dev/QA) — Apache 2.0.

## Notas de licencia

- La imagen de *Interstellar* / Gargantua es © Warner Bros. y **no se usa** en la
  página. Las referencias al film son descriptivas; no se copian fotogramas.
  Durante el build se usaron dos figuras del paper de DNGR (CC BY 3.0, vía
  Wikimedia Commons) únicamente como referencia visual de comparación; no se
  distribuyen.
- El paper de DNGR es CC BY-NC-ND para las figuras; acá se citan las ecuaciones y
  los parámetros, no las imágenes.
- El mapa de estrellas de NASA es de dominio público; el crédito es cortesía y
  trazabilidad.
