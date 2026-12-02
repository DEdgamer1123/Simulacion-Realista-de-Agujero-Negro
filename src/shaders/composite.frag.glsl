#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uGrain;
uniform float uVignette;
uniform float uTime;
uniform float uFrame;

/* ACES fitted (Stephen Hill) */
const mat3 ACESIn = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
const mat3 ACESOut = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);

vec3 rrtOdtFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}

vec3 aces(vec3 c) {
  c = ACESIn * c;
  c = rrtOdtFit(c);
  c = ACESOut * c;
  return clamp(c, 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 c = (scene + bloom * uBloomStrength) * uExposure;
  c = aces(c);

  vec2 q = vUv - 0.5;
  float vig = 1.0 - uVignette * dot(q, q) * 2.2;
  c *= clamp(vig, 0.0, 1.0);

  vec3 srgb = linearToSrgb(c);
  float g = hash(gl_FragCoord.xy + vec2(uFrame * 13.37, uFrame * 7.17)) - 0.5;
  srgb += g * uGrain;
  outColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
}
