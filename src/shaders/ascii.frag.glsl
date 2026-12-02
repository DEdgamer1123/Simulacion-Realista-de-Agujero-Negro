#version 300 es
/* ASCII denso: cada celda de pantalla toma la luminancia de la escena (target
   chico, misma fisica) y dibuja un glifo del atlas, tintado con el color de la
   escena. Sin glow ni scanlines: es un render texturado. */
precision highp float;
precision highp sampler2D;

uniform sampler2D uScene;
uniform sampler2D uAtlas;
uniform vec2 uGrid;    // celdas
uniform vec2 uCell;    // px del framebuffer por celda
uniform float uLevels; // glifos en el atlas (rampa)
uniform float uBold;   // 1 en desktop: mas cobertura

out vec4 outColor;

void main() {
  vec2 cell = floor(gl_FragCoord.xy / uCell);
  vec2 inside = fract(gl_FragCoord.xy / uCell);
  vec2 uv = (cell + 0.5) / uGrid;
  vec3 c = texture(uScene, uv).rgb;
  /* la escena ya viene tonemapeada (mismo ACES/exposure que la vista luz):
     se conserva su cromaticidad y se usa la luminancia para elegir el glifo */
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float t = pow(clamp(l, 0.0, 1.0), mix(0.48, 0.40, uBold));
  float idx = floor(t * (uLevels - 1.0) + 0.5);
  if (l > 0.02) idx = max(idx, 1.0);
  vec2 auv = vec2((idx + inside.x) / uLevels, 1.0 - inside.y);
  float a = texture(uAtlas, auv).a;
  /* color = cromaticidad de la celda * luminancia: el disco queda ambar y el
     nucleo blanco; nada de relleno ni de blanquear todo */
  vec3 chroma = c / max(l, 0.03);
  vec3 col = chroma * pow(clamp(l, 0.0, 1.0), 0.92);
  float mid = smoothstep(0.02, 0.35, l) * (1.0 - smoothstep(0.55, 0.95, l));
  float fill = mid * mix(0.08, 0.17, uBold);
  outColor = vec4(min(col, vec3(1.0)) * (a + fill), 1.0);
}
