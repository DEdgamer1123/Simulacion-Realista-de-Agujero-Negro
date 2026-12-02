#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform float uBlend;
void main() {
  outColor = vec4(texture(uTex, vUv).rgb, uBlend);
}
