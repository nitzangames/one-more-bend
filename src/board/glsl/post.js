// Temporal antialiasing, camera motion blur, bloom and the grade.
import { fragment } from './common.js';

// screen motion of the surface seen at uv with this depth; the car (mask 0) moves with itself
const VELOCITY = `
vec2 velocity(vec2 uv, float depth, float mask) {
  vec3 world = worldFromDepth(uv, depth);
  vec4 before = mask < 0.5 ? uCarDelta * vec4(world, 1.0) : vec4(world, 1.0);
  vec4 prev = uPrevViewProj * before, curr = uViewProjNJ * vec4(world, 1.0);
  return (curr.xy / curr.w - prev.xy / prev.w) * 0.5;
}
`;

export const TAA_FS = fragment(VELOCITY + `
uniform sampler2D uTex0; // current
uniform sampler2D uTex1; // history
uniform sampler2D uTex2; // depth
uniform vec3 uTaa; // blend, gamma, reset
in vec2 vUv;
out vec4 outColor;

vec3 squash(vec3 c) { return c / (1.0 + luma(c)); }
vec3 expand(vec3 c) { return c / max(1.0 - luma(c), 1e-3); }
vec3 ycocg(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * c.r - 0.5 * c.b, dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 rgb(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }

// five bilinear taps of a Catmull-Rom filter, so history stays sharp
vec4 history(vec2 uv) {
  vec2 size = uScreen.xy, pos = uv * size, c = floor(pos - 0.5) + 0.5, f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / size, t3 = (c + 2.0) / size, t12 = (c + w2 / w12) / size;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec4 s = texture(uTex1, vec2(t12.x, t0.y)) * a + texture(uTex1, vec2(t0.x, t12.y)) * b + texture(uTex1, t12) * m
    + texture(uTex1, vec2(t3.x, t12.y)) * d + texture(uTex1, vec2(t12.x, t3.y)) * e;
  return max(s / (a + b + m + d + e), vec4(0.0));
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = ivec2(uScreen.xy) - 1;
  vec4 cur = texelFetch(uTex0, p, 0);
  if (uTaa.z > 0.5) { outColor = cur; return; }
  float depth = 0.0;
  ivec2 nearest = p;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), hi);
    float d = texelFetch(uTex2, q, 0).r;
    if (d > depth) { depth = d; nearest = q; }
    vec3 c = ycocg(squash(texelFetch(uTex0, q, 0).rgb));
    m1 += c;
    m2 += c * c;
  }
  float mask = texelFetch(uTex0, nearest, 0).a;
  vec2 vel = velocity((vec2(nearest) + 0.5) * uScreen.zw, depth, mask);
  vec2 from = vUv - vel;
  if (from.x < 0.0 || from.x > 1.0 || from.y < 0.0 || from.y > 1.0) { outColor = cur; return; }
  vec4 old = history(from);
  m1 /= 9.0;
  vec3 sigma = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) * uTaa.y;
  vec3 o = ycocg(squash(old.rgb)), offs = o - m1;
  vec3 units = abs(offs / max(sigma, vec3(1e-4)));
  float k = max(units.x, max(units.y, units.z));
  if (k > 1.0) o = m1 + offs / k;
  float blend = uTaa.x;
  // something else was here before: trust the new sample more
  if (abs(old.a - mask) > 0.5) blend = 0.45;
  blend = max(blend, sat(length(vel * uScreen.xy) / 120.0) * 0.25);
  vec3 col = expand(mix(rgb(o), squash(cur.rgb), blend));
  outColor = vec4(col, mask);
}
`);

export const MOTION_FS = fragment(VELOCITY + `
uniform sampler2D uTex0;
uniform sampler2D uTex1; // depth
uniform vec2 uBlur; // velocity scale, longest streak in pixels
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 c = texelFetch(uTex0, ivec2(gl_FragCoord.xy), 0);
  outColor = c;
  if (c.a < 0.5 || uBlur.x <= 0.0) return;
  vec2 vel = velocity(vUv, texelFetch(uTex1, ivec2(gl_FragCoord.xy), 0).r, 1.0) * uBlur.x;
  float len = length(vel * uScreen.xy);
  if (len < 0.7) return;
  vel *= min(1.0, uBlur.y / len);
  float j = ignFrame(gl_FragCoord.xy);
  vec3 sum = vec3(0.0);
  float w = 0.0;
  for (int i = 0; i < 11; i++) {
    vec2 uv = vUv + vel * ((float(i) + j) / 11.0 - 0.5);
    vec4 s = textureLod(uTex0, uv, 0.0);
    float k = s.a > 0.98 ? 1.0 : 0.0;
    sum += s.rgb * k;
    w += k;
  }
  if (w > 0.0) outColor = vec4(sum / w, c.a);
}
`);

export const DOWN_FS = fragment(`
uniform sampler2D uTex0;
uniform vec3 uTexel; // of the source, z = first level
in vec2 vUv;
out vec4 outColor;
vec3 s(float x, float y) {
  vec3 c = textureLod(uTex0, vUv + vec2(x, y) * uTexel.xy, 0.0).rgb;
  // the first level tames single bright pixels so they do not sparkle
  return uTexel.z > 0.5 ? c / (1.0 + luma(c) * 0.25) : c;
}
void main() {
  vec3 c = s(0.0, 0.0) * 0.125;
  c += (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125;
  c += (s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, -2.0) + s(0.0, 2.0)) * 0.0625;
  c += (s(-2.0, -2.0) + s(2.0, -2.0) + s(-2.0, 2.0) + s(2.0, 2.0)) * 0.03125;
  outColor = vec4(c, 1.0);
}
`);

export const UP_FS = fragment(`
uniform sampler2D uTex0;
uniform vec3 uTexel;
in vec2 vUv;
out vec4 outColor;
vec3 s(float x, float y) { return textureLod(uTex0, vUv + vec2(x, y) * uTexel.xy, 0.0).rgb; }
void main() {
  vec3 c = s(0.0, 0.0) * 4.0;
  c += (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0;
  c += s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0);
  outColor = vec4(c / 16.0, 1.0);
}
`);

export const FINAL_FS = fragment(`
uniform sampler2D uTex0; // scene
uniform sampler2D uTex1; // bloom (sum of the levels)
uniform float uBloomNorm;
in vec2 vUv;
out vec4 outColor;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main() {
  vec2 px = uScreen.zw;
  vec3 c = texture(uTex0, vUv).rgb;
  vec3 n = texture(uTex0, vUv + vec2(px.x, 0.0)).rgb + texture(uTex0, vUv - vec2(px.x, 0.0)).rgb
    + texture(uTex0, vUv + vec2(0.0, px.y)).rgb + texture(uTex0, vUv - vec2(0.0, px.y)).rgb;
  // light sharpening of what the temporal filter softened
  c = max(c + (c - n * 0.25) * 0.32, c * 0.6);
  c = mix(c, texture(uTex1, vUv).rgb * uBloomNorm, uGrade2.w);
  c *= uGrade.x;
  c *= vec3(1.0 + uGrade.w * 0.5, 1.0 + uGrade.w * 0.06, 1.0 - uGrade.w * 0.5);
  c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(uGrade.y));
  // identity up to the knee, then a soft shoulder: authored colours arrive as authored
  const float knee = 0.55;
  c = mix(c, knee + (1.0 - knee) * (1.0 - exp(-(c - knee) / (1.0 - knee))), step(vec3(knee), c));
  // lamp reds keep their colour however washed out the mood is
  float pure = smoothstep(0.72, 0.9, (c.r - max(c.g, c.b)) / max(c.r, 1e-3)) * smoothstep(0.1, 0.3, c.r);
  c = max(mix(vec3(luma(c)), c, mix(uGrade.z, 1.15, pure)), 0.0);
  c = c * (1.0 - uGrade2.x) + uGrade2.x * vec3(0.9, 1.0, 1.08);
  vec2 q = (vUv - 0.5) * vec2(uScreen.x / uScreen.y, 1.0);
  c *= 1.0 - uGrade2.y * smoothstep(0.35, 1.1, length(q));
  c = toSrgb(c);
  float t = mod(uFrameInfo.x, 32.0);
  c += (hash12(gl_FragCoord.xy + t * 17.0) - 0.5) * uGrade2.z * (1.2 - luma(c));
  c += (ign(gl_FragCoord.xy + t * 3.0) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}
`);
