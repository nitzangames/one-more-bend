// GPU generators for the tiling noise textures and the twelve surface materials. Run once at load.
// Every generator is periodic over uv 0..1, so the textures tile without seams.
import { fragment } from './common.js';

const PERIODIC = `
vec2 grad2(vec2 i, vec2 per, float seed) {
  float a = hash12(mod(i, per) + seed) * TAU;
  return vec2(cos(a), sin(a));
}
// gradient noise with f.x by f.y lattice cells per tile, about -1..1
float gn(vec2 uv, vec2 f, float seed) {
  vec2 p = uv * f, i = floor(p), q = p - i;
  vec2 u = q * q * q * (q * (q * 6.0 - 15.0) + 10.0);
  float a = dot(grad2(i, f, seed), q), b = dot(grad2(i + vec2(1.0, 0.0), f, seed), q - vec2(1.0, 0.0));
  float c = dot(grad2(i + vec2(0.0, 1.0), f, seed), q - vec2(0.0, 1.0)), d = dot(grad2(i + 1.0, f, seed), q - 1.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.41;
}
float fbm(vec2 uv, vec2 f, int oct, float seed) {
  float s = 0.0, a = 1.0, n = 0.0;
  for (int o = 0; o < oct; o++) {
    s += a * gn(uv, f, seed + float(o) * 13.7);
    n += a;
    a *= 0.55;
    f *= 2.0;
  }
  return s / n;
}
// nearest and second nearest distance (in cells) and the nearest cell's random number
vec3 worley(vec2 uv, float f, float seed) {
  vec2 p = uv * f, i = floor(p), q = p - i;
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), c = mod(i + g, f);
    vec2 o = vec2(hash12(c + seed), hash12(c + seed + 5.37));
    float d = length(g + o - q);
    if (d < d1) { d2 = d1; d1 = d; id = hash12(c + seed + 9.91); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2, id);
}
// thin tapered bent strokes scattered on a periodic grid: height, random id, position along
vec3 blades(vec2 uv, float cells, float len, float width, float spread, float angle, float seed) {
  vec2 p = uv * cells, i = floor(p);
  vec3 best = vec3(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 c = i + vec2(x, y), cw = mod(c, cells);
    for (int k = 0; k < 2; k++) {
      float s = seed + float(k) * 31.7;
      vec2 base = c + vec2(hash12(cw + s), hash12(cw + s + 7.13));
      float a = angle + (hash12(cw + s + 19.7) - 0.5) * spread;
      vec2 dir = vec2(cos(a), sin(a)), side = vec2(-dir.y, dir.x);
      float L = len * (0.55 + 0.9 * hash12(cw + s + 43.1));
      vec2 pa = p - base;
      float t = clamp(dot(pa, dir) / L, 0.0, 1.0);
      float bend = (hash12(cw + s + 3.3) - 0.5) * 0.6 * L;
      float d = length(pa - dir * (L * t) - side * (bend * t * t));
      float w = width * (1.0 - 0.8 * t);
      float cov = 1.0 - smoothstep(w * 0.55, w, d);
      if (cov > 0.0) {
        float h = (0.3 + 0.7 * t) * (0.35 + 0.65 * hash12(cw + s + 5.9)) * cov;
        if (h > best.x) best = vec3(h, hash12(cw + s + 11.1), t);
      }
    }
  }
  return best;
}
`;

// albedo (linear) in rgb, height in a
export const MATERIAL_FS = fragment(PERIODIC + `
uniform int uMat;
in vec2 vUv;
out vec4 outColor;

vec4 turf(vec2 uv, bool dry) {
  float clump = fbm(uv, vec2(6.0), 4, 1.0), tone = fbm(uv, vec2(3.0), 3, 8.0);
  float spread = dry ? 3.4 : 6.283, angle = dry ? 0.7 : 0.0;
  vec3 a = blades(uv, 30.0, dry ? 2.0 : 1.5, 0.095, spread, angle + clump * 3.0, 1.0);
  vec3 b = blades(uv, 54.0, 1.7, 0.11, 6.283, 0.0, 2.0);
  vec3 c = blades(uv, 92.0, 1.5, 0.15, 6.283, 0.0, 3.0);
  vec3 w = a;
  float h = a.x;
  if (b.x * 0.85 > h) { h = b.x * 0.85; w = b; }
  if (c.x * 0.6 > h) { h = c.x * 0.6; w = c; }
  vec3 soil, blade;
  if (dry) {
    soil = vec3(0.06, 0.047, 0.02);
    blade = mix(vec3(0.2, 0.13, 0.042), vec3(0.42, 0.3, 0.11), w.y);
    if (w.y < 0.22) blade = vec3(0.1, 0.13, 0.035);
  } else {
    soil = vec3(0.022, 0.028, 0.009);
    blade = mix(vec3(0.045, 0.095, 0.017), vec3(0.13, 0.19, 0.035), w.y);
    if (w.y > 0.86) blade = vec3(0.23, 0.2, 0.07);
  }
  vec3 col = blade * (0.55 + 0.8 * w.z);
  col = mix(soil, col, sat(h * 3.0));
  col *= 1.0 + tone * 0.35 + clump * 0.25;
  return vec4(col, sat(h * 0.85 + clump * 0.25 + 0.1));
}

vec4 soil(vec2 uv) {
  float n = fbm(uv, vec2(4.0), 6, 5.0), m = fbm(uv, vec2(11.0), 4, 2.0);
  vec3 col = mix(vec3(0.042, 0.028, 0.016), vec3(0.115, 0.082, 0.05), sat(n + 0.5));
  float h = 0.35 + n * 0.3 + m * 0.12;
  vec3 w = worley(uv + m * 0.008, 19.0, 3.0);
  float r = 0.12 + 0.34 * w.z * w.z;
  float peb = sqrt(max(0.0, 1.0 - pow(w.x / r, 2.0))) * step(0.35, fract(w.z * 7.3));
  col = mix(col, vec3(0.1, 0.085, 0.065) * (0.5 + 1.3 * fract(w.z * 13.0)), sat(peb * 3.0));
  h += peb * 0.35;
  vec3 g = worley(uv, 85.0, 11.0);
  float grit = sat(1.0 - g.x * 2.4);
  col = mix(col, vec3(0.14, 0.12, 0.09) * (0.4 + g.z), grit * 0.55);
  h += grit * 0.08;
  return vec4(col, sat(h));
}

vec4 tarmac(vec2 uv) {
  float broad = fbm(uv, vec2(3.0), 5, 4.0), fine = fbm(uv, vec2(24.0), 3, 9.0);
  vec3 w = worley(uv, 92.0, 2.0), g = worley(uv, 230.0, 6.0);
  float stone = sat(1.0 - w.x * 1.35);
  vec3 col = vec3(0.038, 0.037, 0.036);
  col = mix(col, mix(vec3(0.028), vec3(0.135, 0.125, 0.11), w.z * w.z), sat(stone * 2.6));
  col = mix(col, vec3(0.13, 0.12, 0.105) * (0.4 + g.z), sat(1.0 - g.x * 2.2) * 0.5);
  float h = 0.45 + stone * 0.22 + fine * 0.08;
  vec2 warp = vec2(fbm(uv, vec2(6.0), 4, 21.0), fbm(uv, vec2(6.0), 4, 22.0));
  vec3 c = worley(uv + warp * 0.09, 5.0, 17.0);
  float crack = (1.0 - smoothstep(0.004, 0.028, c.y - c.x)) * smoothstep(-0.12, 0.22, fbm(uv, vec2(4.0), 3, 33.0));
  col *= 1.0 + broad * 0.3;
  col *= 1.0 - crack * 0.62;
  h -= crack * 0.35;
  return vec4(col, sat(h));
}

vec4 gravel(vec2 uv) {
  float n = fbm(uv, vec2(5.0), 4, 1.0);
  vec3 col = vec3(0.05, 0.038, 0.025) * (1.0 + n);
  float h = 0.15 + n * 0.1;
  for (int i = 0; i < 2; i++) {
    float f = i == 0 ? 26.0 : 58.0;
    vec3 w = worley(uv + fbm(uv, vec2(30.0), 2, 4.0) * 0.006, f, 3.0 + float(i) * 8.0);
    float s = sat((0.62 - w.x) * 3.4);
    float top = sqrt(max(0.0, 1.0 - w.x * w.x * 2.4));
    float hs = top * (i == 0 ? 0.75 : 0.5) * (0.6 + 0.4 * w.z);
    if (hs * s > h) {
      h = hs;
      col = mix(vec3(0.07, 0.058, 0.043), vec3(0.22, 0.2, 0.165), fract(w.z * 5.1));
      col *= 0.8 + 0.4 * fbm(uv, vec2(64.0), 2, 7.0) + 0.2;
    }
  }
  return vec4(col, sat(h));
}

vec4 rock(vec2 uv) {
  vec2 warp = vec2(fbm(uv, vec2(3.0), 4, 1.0), fbm(uv, vec2(3.0), 4, 2.0));
  float ridge = 1.0 - abs(fbm(uv + warp * 0.16, vec2(4.0, 6.0), 6, 3.0)) * 1.6;
  float strata = gn(uv + warp * 0.11, vec2(2.0, 22.0), 5.0);
  float grain = fbm(uv, vec2(48.0), 3, 6.0);
  float h = sat(ridge * ridge * 0.75 + strata * 0.14 + grain * 0.08);
  vec3 col = mix(vec3(0.05, 0.047, 0.042), vec3(0.22, 0.205, 0.175), h);
  col *= 1.0 + grain * 0.4;
  float lichen = smoothstep(0.12, 0.3, fbm(uv + warp * 0.3, vec2(7.0), 5, 8.0));
  col = mix(col, vec3(0.27, 0.28, 0.21) * (0.8 + grain), lichen * 0.55);
  float moss = smoothstep(0.1, 0.35, fbm(uv, vec2(5.0), 5, 12.0)) * (1.0 - h);
  col = mix(col, vec3(0.045, 0.065, 0.016), moss);
  return vec4(col, h);
}

vec4 sandstone(vec2 uv) {
  float n = fbm(uv, vec2(5.0), 6, 1.0), m = fbm(uv, vec2(2.0), 4, 3.0), grain = fbm(uv, vec2(90.0), 2, 6.0);
  vec3 col = mix(vec3(0.16, 0.125, 0.078), vec3(0.33, 0.27, 0.175), sat(n * 1.3 + 0.5));
  col = mix(col, vec3(0.2, 0.19, 0.16), sat(m * 1.6));
  col *= 1.0 + grain * 0.45;
  float h = 0.5 + n * 0.4 + grain * 0.1;
  vec3 p = worley(uv, 38.0, 4.0);
  float pit = sat(1.0 - p.x * 3.0) * step(0.55, p.z);
  col *= 1.0 - pit * 0.5;
  h -= pit * 0.2;
  vec2 warp = vec2(fbm(uv, vec2(11.0), 4, 31.0), fbm(uv, vec2(11.0), 4, 32.0)) * 0.05;
  vec3 l = worley(uv + warp, 9.0, 7.0);
  float pale = 1.0 - smoothstep(0.12 + 0.3 * l.z, 0.2 + 0.35 * l.z, l.x);
  float crust = smoothstep(-0.12, 0.2, fbm(uv, vec2(34.0), 4, 51.0));
  col = mix(col, vec3(0.31, 0.32, 0.26) * (0.85 + grain), pale * crust * step(0.55, fract(l.z * 3.7)) * 0.7);
  vec3 o = worley(uv + warp * 1.6, 17.0, 13.0);
  float orange = (1.0 - smoothstep(0.1, 0.24, o.x)) * step(0.82, o.z);
  col = mix(col, vec3(0.34, 0.2, 0.035), orange * 0.8);
  col = mix(col, vec3(0.05, 0.06, 0.02), smoothstep(0.14, 0.34, fbm(uv, vec2(4.0), 5, 41.0)) * 0.6);
  return vec4(col, sat(h));
}

vec4 plaster(vec2 uv) {
  float n = fbm(uv, vec2(4.0), 6, 2.0), fine = fbm(uv, vec2(60.0), 3, 5.0);
  float streak = fbm(uv, vec2(18.0, 2.0), 4, 9.0);
  vec3 col = vec3(0.47, 0.45, 0.39) * (1.0 + n * 0.22 + fine * 0.14);
  col = mix(col, vec3(0.17, 0.16, 0.12), smoothstep(0.08, 0.45, streak) * 0.55);
  return vec4(col, sat(0.5 + fine * 0.3 + n * 0.15));
}

vec4 slate(vec2 uv) {
  vec2 p = uv * vec2(6.0, 9.0);
  p.y += fbm(uv, vec2(9.0), 3, 2.0) * 0.1;
  float row = floor(p.y), fy = fract(p.y);
  float u = p.x + hash12(vec2(mod(row, 9.0), 3.0));
  float id = hash12(vec2(mod(floor(u), 6.0), mod(row, 9.0))), fx = fract(u);
  float n = fbm(uv, vec2(20.0), 4, 4.0);
  vec3 col = vec3(0.042, 0.046, 0.055) * (0.65 + 0.75 * id + n * 0.4);
  col = mix(col, vec3(0.09, 0.1, 0.06), smoothstep(0.15, 0.4, fbm(uv, vec2(5.0), 5, 7.0)) * 0.7);
  float gap = 1.0 - smoothstep(0.015, 0.05, min(fx, 1.0 - fx));
  float h = 0.82 - 0.55 * fy + n * 0.08 - gap * 0.3;
  col *= (1.0 - gap * 0.55) * (1.0 - smoothstep(0.86, 1.0, fy) * 0.55) * (1.0 + (1.0 - smoothstep(0.0, 0.1, fy)) * 0.45);
  return vec4(col, sat(h));
}

vec4 bark(vec2 uv) {
  float warp = fbm(uv, vec2(4.0, 3.0), 4, 1.0);
  float ridge = 1.0 - abs(fbm(uv + vec2(warp * 0.07, 0.0), vec2(14.0, 3.0), 5, 2.0)) * 1.9;
  float fine = fbm(uv, vec2(60.0, 24.0), 3, 3.0);
  float h = sat(ridge * 0.8 + fine * 0.2);
  vec3 col = mix(vec3(0.016, 0.012, 0.008), vec3(0.11, 0.082, 0.052), h * h) * (1.0 + fine * 0.5);
  col = mix(col, vec3(0.08, 0.1, 0.045), smoothstep(0.15, 0.4, fbm(uv, vec2(3.0), 4, 9.0)) * 0.5);
  return vec4(col, h);
}

vec4 wood(vec2 uv) {
  float warp = fbm(uv, vec2(3.0, 2.0), 4, 1.0);
  float grain = gn(uv + vec2(warp * 0.05, 0.0), vec2(48.0, 2.0), 3.0);
  float rings = 0.5 + 0.5 * sin((uv.x * 22.0 + warp * 5.0 + grain) * TAU);
  float fine = fbm(uv, vec2(120.0, 8.0), 3, 5.0);
  vec3 col = mix(vec3(0.07, 0.046, 0.027), vec3(0.17, 0.125, 0.075), rings * 0.6 + 0.4 * sat(grain + 0.5));
  col = mix(col, vec3(0.13, 0.125, 0.11), sat(fbm(uv, vec2(4.0), 4, 8.0) * 1.5 + 0.3) * 0.6);
  col *= 1.0 + fine * 0.35;
  float check = 1.0 - smoothstep(0.0, 0.06, abs(gn(uv + vec2(warp * 0.03, 0.0), vec2(20.0, 1.0), 11.0)));
  col *= 1.0 - check * 0.45;
  return vec4(col, sat(0.55 + grain * 0.2 + fine * 0.15 - check * 0.3));
}

vec4 forestFloor(vec2 uv) {
  float n = fbm(uv, vec2(5.0), 5, 1.0);
  vec3 col = mix(vec3(0.018, 0.012, 0.007), vec3(0.055, 0.038, 0.018), sat(n + 0.5));
  float h = 0.2 + n * 0.15;
  vec3 leaf = blades(uv, 38.0, 0.85, 0.36, 6.283, 0.0, 4.0);
  if (leaf.x > 0.0) {
    vec3 lc = mix(vec3(0.05, 0.028, 0.01), vec3(0.16, 0.095, 0.028), leaf.y * leaf.y);
    col = mix(col, lc, sat(leaf.x * 4.0));
    h = max(h, leaf.x * 0.7);
  }
  vec3 moss = blades(uv, 60.0, 1.2, 0.2, 6.283, 0.0, 9.0);
  float patchy = smoothstep(-0.05, 0.25, fbm(uv, vec2(4.0), 4, 14.0));
  col = mix(col, vec3(0.035, 0.07, 0.014) * (0.6 + moss.y), sat(moss.x * 3.0) * patchy);
  vec3 twig = blades(uv, 9.0, 1.9, 0.035, 6.283, 0.0, 17.0);
  col = mix(col, vec3(0.09, 0.066, 0.04), sat(twig.x * 4.0));
  h = max(h, sat(twig.x * 3.0) * 0.9);
  return vec4(col, sat(h));
}

void main() {
  vec4 c;
  if (uMat == 0) c = turf(vUv, false);
  else if (uMat == 1) c = turf(vUv, true);
  else if (uMat == 2) c = soil(vUv);
  else if (uMat == 3) c = tarmac(vUv);
  else if (uMat == 4) c = gravel(vUv);
  else if (uMat == 5) c = rock(vUv);
  else if (uMat == 6) c = sandstone(vUv);
  else if (uMat == 7) c = plaster(vUv);
  else if (uMat == 8) c = slate(vUv);
  else if (uMat == 9) c = bark(vUv);
  else if (uMat == 10) c = wood(vUv);
  else c = forestFloor(vUv);
  outColor = vec4(max(c.rgb, 0.0), c.a);
}
`);

// tangent normal xy, roughness, ambient occlusion, all derived from the height in the albedo's alpha
export const NORMAL_FS = fragment(`
uniform sampler2DArray uMatAlbedo;
uniform int uMat;
uniform vec2 uShape; // height strength, base roughness
out vec4 outColor;
float h(ivec2 o) { return texelFetch(uMatAlbedo, ivec3((ivec2(gl_FragCoord.xy) + o) & (textureSize(uMatAlbedo, 0).x - 1), uMat), 0).a; }
void main() {
  float h0 = h(ivec2(0));
  float dx = h(ivec2(2, 0)) - h(ivec2(-2, 0)) + 0.5 * (h(ivec2(1, 0)) - h(ivec2(-1, 0)));
  float dy = h(ivec2(0, 2)) - h(ivec2(0, -2)) + 0.5 * (h(ivec2(0, 1)) - h(ivec2(0, -1)));
  vec3 n = normalize(vec3(-dx * uShape.x, -dy * uShape.x, 1.0));
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854 + 0.3;
    vec2 d = vec2(cos(a), sin(a));
    sum += h(ivec2(d * 5.0)) + h(ivec2(d * 15.0));
  }
  float ao = clamp(1.0 - max(sum / 16.0 - h0, 0.0) * 2.0, 0.3, 1.0);
  float rough = clamp(uShape.y + (0.5 - h0) * 0.2, 0.05, 1.0);
  outColor = vec4(n.xy * 0.5 + 0.5, rough, ao);
}
`);

// R: broad fbm, G: finer fbm, B: worley F1, A: high-passed white noise
export const NOISE2D_FS = fragment(PERIODIC + `
in vec2 vUv;
out vec4 outColor;
float white(vec2 p) { return hash12(mod(p, 512.0) + 71.0); }
void main() {
  float r = 0.5 + fbm(vUv, vec2(6.0), 6, 1.0) * 0.85;
  float g = 0.5 + fbm(vUv, vec2(16.0), 5, 2.0) * 0.85;
  float b = sat(worley(vUv, 14.0, 3.0).x);
  vec2 p = floor(gl_FragCoord.xy);
  float near = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) near += white(p + vec2(x, y));
  outColor = vec4(r, g, b, sat(0.5 + (white(p) - near / 9.0) * 0.9));
}
`);

// R: perlin-worley, G: perlin fbm, B: worley, A: white
export const NOISE3D_FS = fragment(`
uniform float uSlice;
in vec2 vUv;
out vec4 outColor;
float h3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 g3(vec3 i, float f) {
  i = mod(i, f);
  float a = h3(i) * TAU, z = h3(i + 17.1) * 2.0 - 1.0;
  float r = sqrt(1.0 - z * z);
  return vec3(r * cos(a), r * sin(a), z);
}
float gn3(vec3 uv, float f) {
  vec3 p = uv * f, i = floor(p), q = p - i;
  vec3 u = q * q * (3.0 - 2.0 * q);
  float v[8];
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    v[k] = dot(g3(i + o, f), q - o);
  }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z) * 1.5;
}
float wor3(vec3 uv, float f) {
  vec3 p = uv * f, i = floor(p), q = p - i;
  float d = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z), c = mod(i + g, f);
    vec3 o = vec3(h3(c), h3(c + 3.7), h3(c + 9.2));
    d = min(d, length(g + o - q));
  }
  return sat(d);
}
void main() {
  vec3 p = vec3(vUv, uSlice);
  float per = gn3(p, 4.0) * 0.55 + gn3(p, 8.0) * 0.28 + gn3(p, 16.0) * 0.17;
  float w = wor3(p, 5.0) * 0.65 + wor3(p, 10.0) * 0.35;
  float pn = sat(0.5 + per * 0.8);
  outColor = vec4(sat(pn * 0.65 + (1.0 - w) * 0.35), pn, w, h3(floor(p * 64.0)));
}
`);

// debug view of one layer: albedo left, normal/rough/ao right
export const VIEW_FS = fragment(`
uniform sampler2DArray uMatAlbedo;
uniform sampler2DArray uMatNormal;
uniform sampler2D uNoise2D;
uniform int uMat;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 p = vec2(gl_FragCoord.x, gl_FragCoord.y) / 640.0;
  vec3 c;
  if (uMat >= 12) {
    vec4 n = texture(uNoise2D, p);
    c = gl_FragCoord.x < 640.0 ? vec3(gl_FragCoord.y < 360.0 ? n.r : n.g) : vec3(gl_FragCoord.y < 360.0 ? n.b : n.a);
  } else if (gl_FragCoord.x < 640.0) {
    c = texture(uMatAlbedo, vec3(p, uMat)).rgb * 2.2;
  } else {
    vec4 n = texture(uMatNormal, vec3(p, uMat));
    vec3 nn = vec3(n.rg * 2.0 - 1.0, 0.0);
    nn.z = sqrt(max(0.0, 1.0 - dot(nn.xy, nn.xy)));
    c = texture(uMatAlbedo, vec3(p, uMat)).rgb * (sat(dot(nn, normalize(vec3(-0.6, 0.5, 0.6)))) * 3.0 + 0.6) * n.a;
  }
  outColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}
`);
