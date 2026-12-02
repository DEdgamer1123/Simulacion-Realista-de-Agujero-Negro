#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uWeight;

void main() {
  // tent 3x3; el peso por mip se aplica aca para que el halo ancho pese poco
  vec2 t = uTexel;
  vec3 col = texture(uTex, vUv).rgb * 4.0;
  col += texture(uTex, vUv + t * vec2(-1.0, 0.0)).rgb * 2.0;
  col += texture(uTex, vUv + t * vec2(1.0, 0.0)).rgb * 2.0;
  col += texture(uTex, vUv + t * vec2(0.0, -1.0)).rgb * 2.0;
  col += texture(uTex, vUv + t * vec2(0.0, 1.0)).rgb * 2.0;
  col += texture(uTex, vUv + t * vec2(-1.0, -1.0)).rgb;
  col += texture(uTex, vUv + t * vec2(1.0, -1.0)).rgb;
  col += texture(uTex, vUv + t * vec2(-1.0, 1.0)).rgb;
  col += texture(uTex, vUv + t * vec2(1.0, 1.0)).rgb;
  outColor = vec4(col * (uWeight / 16.0), 1.0);
}
