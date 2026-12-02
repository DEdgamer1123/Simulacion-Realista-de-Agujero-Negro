#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uPrefilter;

vec3 prefilter(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float knee = uThreshold * 0.5;
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  return c * contrib;
}

void main() {
  // 13 taps: downsample estable (Jimenez 2014)
  vec2 t = uTexel;
  vec3 a = texture(uTex, vUv + t * vec2(-2.0, 2.0)).rgb;
  vec3 b = texture(uTex, vUv + t * vec2(0.0, 2.0)).rgb;
  vec3 c = texture(uTex, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 d = texture(uTex, vUv + t * vec2(-2.0, 0.0)).rgb;
  vec3 e = texture(uTex, vUv).rgb;
  vec3 f = texture(uTex, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture(uTex, vUv + t * vec2(-2.0, -2.0)).rgb;
  vec3 h = texture(uTex, vUv + t * vec2(0.0, -2.0)).rgb;
  vec3 i = texture(uTex, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 j = texture(uTex, vUv + t * vec2(-1.0, 1.0)).rgb;
  vec3 k = texture(uTex, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 l = texture(uTex, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 m = texture(uTex, vUv + t * vec2(1.0, -1.0)).rgb;

  vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 +
             (j + k + l + m) * 0.125;

  if (uPrefilter > 0.5) col = prefilter(col);
  outColor = vec4(max(col, vec3(0.0)), 1.0);
}
