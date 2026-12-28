// Header and helpers shared by every program. Colours are linear radiance until the final pass.
import { FRAME_GLSL, PASS_GLSL } from '../frame.js';

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
precision highp sampler2DArrayShadow;
`;

export const COMMON = `
#define PI 3.14159265359
#define TAU 6.28318530718

// A height window (textures that wrap) at uv. Without float filtering the four texels round the
// point are blended here.
#ifdef SOFT_HEIGHT
float heightAt(highp sampler2D s, vec2 uv) {
  ivec2 size = textureSize(s, 0), wrap = size - 1;
  vec2 p = uv * vec2(size) - 0.5, f = fract(p);
  ivec2 i = ivec2(floor(p));
  float a = texelFetch(s, i & wrap, 0).r, b = texelFetch(s, (i + ivec2(1, 0)) & wrap, 0).r;
  float c = texelFetch(s, (i + ivec2(0, 1)) & wrap, 0).r, d = texelFetch(s, (i + 1) & wrap, 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
#else
#define heightAt(s, uv) textureLod(s, uv, 0.0).r
#endif

float sat(float x) { return clamp(x, 0.0, 1.0); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// a new value every frame, for TAA to average out
float ignFrame(vec2 p) { return ign(p + 5.588238 * mod(uFrameInfo.x, 64.0)); }
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 equirectUV(vec3 d) { return vec2(atan(d.x, -d.z) / TAU + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5); }
vec3 equirectDir(vec2 uv) {
  float lon = (uv.x - 0.5) * TAU, lat = (uv.y - 0.5) * PI;
  return vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
}

vec3 worldFromDepth(vec2 uv, float depth) {
  vec4 p = uInvViewProj * vec4(uv * 2.0 - 1.0, depth * uDepth.x + uDepth.y, 1.0);
  return p.xyz / p.w;
}
// distance along the view axis
float viewZ(float depth) {
  float n = uDepth.z, f = uDepth.w;
  return f * n / (depth * (f - n) + n);
}

float hg(float mu, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
}

// soft bright column of light standing in the haze (scene D)
float shaftAt(vec3 d) {
  if (uShaft.z <= 0.0) return 0.0;
  float a = atan(d.x, -d.z) - uShaft.x;
  a = mod(a + PI, TAU) - PI;
  return uShaft.z * exp(-a * a / (uShaft.y * uShaft.y)) * (1.0 - smoothstep(0.08, 0.75, d.y));
}
// What a thick haze glows with looking along d: cool everywhere, warm forward scatter round the sun.
vec3 hazeAmbient(vec3 d) {
  float s = shaftAt(d);
  return uFogColor.rgb * (1.0 + s * 0.9) + uSunColor.rgb * (s * 0.14) + vec3(0.55, 0.65, 0.9) * uWeather.w * 0.25;
}
vec3 hazeSun(vec3 d) {
  float mu = dot(d, uSunDir.xyz);
  return uSunColor.rgb * (uSunDir.w * uFogColor.w) * (0.6 * hg(mu, uFog.w) + 0.4 * hg(mu, 0.35));
}
vec3 hazeColor(vec3 d) { return hazeAmbient(d) + hazeSun(d) * (1.0 - 0.45 * uSunColor.w); }
// Aerial perspective: every distant thing fades towards this, so each ridge is a flatter and bluer
// tone than the one in front of it.
vec3 airColor(vec3 d) {
  float s = shaftAt(d), mu = dot(d, uSunDir.xyz);
  vec3 sun = uSunColor.rgb * (uSunDir.w * uAir.w) * (0.6 * hg(mu, uFog.w) + 0.4 * hg(mu, 0.35));
  // only a little of the light shaft: what stands far off must not outshine the sky behind it
  return uAirColor.rgb * (1.0 + s * 0.35) + uSunColor.rgb * (s * 0.04) + sun + vec3(0.55, 0.65, 0.9) * uWeather.w * 0.25;
}
// what is left of the light of something dist metres along d
float airClear(vec3 d, float dist) {
  float len = max(dist - uAir.y, 0.0), k = uAir.z * d.y;
  float od = uAir.x * exp(-uAir.z * d.y * uAir.y) * (abs(k * len) < 1e-3 ? len : (1.0 - exp(-clamp(k * len, -8.0, 60.0))) / k);
  // far ranges stand back in layers: nothing nearer than the far valley side is touched
  return exp(-od - min(max(dist - 400.0, 0.0) * uAirColor.w, 2.5));
}
`;

export function vertex(body) {
  return HEADER + '#define VERTEX_STAGE\n' + FRAME_GLSL + PASS_GLSL + COMMON + body;
}

export function fragment(body) {
  return HEADER + FRAME_GLSL + PASS_GLSL + COMMON + body;
}

export const FULLSCREEN_VS = vertex(`
out vec2 vUv;
uniform float uClipZ;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, uClipZ, 1.0);
}
`);
