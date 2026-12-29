// Meadow plants drawn round the camera: individual blades, clump cards, flowers and fern rosettes.
// Positions come from a hashed grid inside each visible tile, so nothing is stored per plant. All
// lighting is per vertex: the dense layers cost almost nothing per pixel.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';
import { GROWTH } from './vegetation.js';

export const VEGMAP_VS = `#version 300 es
layout(location = 0) in vec3 aPos; // world x, z, value
uniform vec3 uWin;
out float vValue;
void main() {
  vValue = aPos.z;
  gl_Position = vec4((aPos.xy - uWin.xy) * uWin.z * 2.0 - 1.0, 0.0, 1.0);
}
`;
export const VEGMAP_FS = `#version 300 es
precision highp float;
in float vValue;
out vec4 outColor;
void main() { outColor = vec4(vValue); }
`;

// Light on leaves, shared with the trees: soft wrapped sun, light coming through, sky and lamps.
export const LEAF_LIGHT = `
// irradiance over pi per unit albedo
vec3 leafLight(vec3 P, vec3 N, float ao, float trans, float shadow) {
  vec3 L = uSunDir.xyz, V = normalize(uCamPos.xyz - P);
  vec3 sun = uSunColor.rgb * (uSunDir.w * shadow * cloudShadow(P));
  float wrap = sat((dot(N, L) + 0.3) / 1.3);
  float back = pow(sat(dot(-L, V)), 4.0);
  vec3 e = sun * (wrap / PI);
  // through a leaf the light turns yellow, and it is strongest looking towards the sun
  // wet blades glisten against a low sun, paler than dry ones
  float pour = sat((uWeather.x - 0.6) * 4.0);
  e += sun * mix(vec3(1.3, 1.12, 0.5), vec3(1.05, 1.32, 1.45), pour) * (trans * (back * (1.0 + 2.0 * pour) + 0.1) / PI);
  float contact = carAO(P);
  e *= mix(1.0, contact, 0.55);
  e += skyAmbient(N) * (ao * contact);
  vec3 d = vec3(1.0 / PI), f0 = vec3(0.02);
  if (uHeadL.w > 0.0) e += (headLamp(uHeadL, P, N, V, d, 0.8, f0) + headLamp(uHeadR, P, N, V, d, 0.8, f0)) * ao;
  if (uTailL.w > 0.0) e += tailLamp(uTailL, P, N, V, d, 0.8, f0) + tailLamp(uTailR, P, N, V, d, 0.8, f0);
  if (uWeather.w > 0.0) e += uWeather.w * ao * (vec3(0.45, 0.55, 0.85) * (0.5 + 0.5 * N.y) + vec3(0.6, 0.68, 0.9) * max(dot(N, vec3(0.3, 0.75, -0.59)), 0.0));
  return e;
}

// one shadow tap, for surfaces too fine to need a soft edge
float shadowTap(vec3 p) {
  float z = dot(p - uCamPos.xyz, uCamFwd.xyz);
  int c = cascadeAt(z);
  if (c == 3) return 1.0;
  vec4 s = uShadowMat[c] * vec4(p + uSunDir.xyz * (uShadowTexel[c] * 2.0 + 0.06), 1.0);
  return texture(uShadowMap, vec4(s.xy, float(c), min(s.z, 0.9999)));
}
`;

export const WIND = `
// lean of a plant at xz: a steady breeze, gusts that travel with it, and the car's wake
vec2 windAt(vec2 xz, float phase) {
  vec2 dir = vec2(0.86, 0.5);
  float t = uCamPos.w;
  float gust = textureLod(uNoise2D, (xz - dir * uDrift.z) / 48.0, 0.0).g;
  float wave = sin(uDrift.w + phase * TAU + dot(xz, dir) * 0.9);
  vec2 w = dir * uWeather.z * (0.12 + 1.1 * smoothstep(0.42, 0.72, gust) + 0.14 * wave);
  vec2 away = xz - uCarPos.xz;
  float d = length(away);
  float wake = (1.0 - smoothstep(1.2, 6.0, d)) * sat(uCarPos.w / 22.0);
  w += away / max(d, 0.1) * wake * (0.8 + 0.35 * sin(t * 23.0 + phase * 40.0));
  return w;
}
`;

const GROUND = `
uniform sampler2D uHeightNear;
uniform sampler2D uMaskNear;
uniform sampler2D uTex0;   // veg map
uniform vec4 uVegWin;      // window origin x, z, 1 / size

float gridH(vec2 xz) { return heightAt(uHeightNear, xz / 3072.0); }

// the triangle of a mesh with cells of size c under xz: its height and normal
float cellHeight(vec2 xz, float c, out vec3 n) {
  vec2 p = xz / c, f = fract(p), o = floor(p) * c;
  float h10 = gridH(o + vec2(c, 0.0)), h01 = gridH(o + vec2(0.0, c));
  if (f.x + f.y < 1.0) {
    float h00 = gridH(o);
    n = normalize(vec3(h00 - h10, c, h00 - h01));
    return h00 + (h10 - h00) * f.x + (h01 - h00) * f.y;
  }
  float h11 = gridH(o + c);
  n = normalize(vec3(h01 - h11, c, h10 - h11));
  return h11 + (h01 - h11) * (1.0 - f.x) + (h10 - h11) * (1.0 - f.y);
}

// the ground the terrain clipmap actually draws there, so roots neither float nor sink
float meshHeight(vec2 xz, float road, out vec3 n) {
  float D = max(abs(xz.x - uCamPos.x), abs(xz.y - uCamPos.z));
  float c = D < 62.0 ? 1.0 : D < 126.0 ? 2.0 : D < 254.0 ? 4.0 : 8.0;
  float h = cellHeight(xz, c, n);
  float k = clamp((D / c - 48.0) / 13.0, 0.0, 1.0);
  if (k > 0.0) {
    vec3 n2;
    h = mix(h, cellHeight(xz, c * 2.0, n2), k);
  }
  // the terrain dips under the road ribbon
  return h - (1.0 - smoothstep(3.2, 3.8 + c * 1.4, road)) * min(0.07 * c + 0.03, 0.7);
}

// x = metres beyond the road edge, y = blocked by stonework
vec2 vegMapAt(vec2 xz, float road) {
  vec2 uv = (xz - uVegWin.xy) * uVegWin.z;
  if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
    vec2 v = textureLod(uTex0, uv, 0.0).rg;
    return vec2(v.r * 6.0 - 2.0, v.g);
  }
  return vec2(road - 3.0, 0.0);
}

// 0 where the car body is
float carClear(vec3 p) {
  vec3 d = p - uCarPos.xyz;
  if (abs(d.y) > 1.6 || dot(d.xz, d.xz) > 16.0) return 1.0;
  vec2 f = uCarFwd.xz / max(length(uCarFwd.xz), 1e-3);
  vec2 q = abs(vec2(dot(d.xz, vec2(-f.y, f.x)), dot(d.xz, f)));
  return smoothstep(0.0, 0.35, max(q.x - 0.9, q.y - 2.1));
}

vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

#define DEAD { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
`;

const COMMON_VS = LIGHTING + LEAF_LIGHT + WIND + GROWTH + GROUND;

// --- individual blades, 0 to about 27 m ---------------------------------------------------------

export function bladeVS(b) {
  return vertex(COMMON_VS + `
#define SIDE ${b.tuftSide}
#define TUFTS ${b.tuftSide * b.tuftSide}
const float BLADES = ${(b.tuftSide * b.tuftSide * b.perTuft).toFixed(1)};
const float TILE = ${b.tile.toFixed(1)};
// the ranks that seed heads and tall stems are picked from, and those of them that show as far as TALL_END
const float TALL = ${b.tall.toFixed(3)}, TALL_FAR = ${b.tallFar.toFixed(3)}, TALL_END = ${b.tallEnd.toFixed(1)};
const vec4 DENS = vec4(${b.fullDist.toFixed(1)}, ${b.thinDist.toFixed(1)}, ${b.thin.toFixed(3)}, ${b.end.toFixed(1)});

layout(location = 0) in vec2 iTile; // world origin of the tile
out vec3 vColor;

float density(float d) {
  return mix(1.0, DENS.z, smoothstep(DENS.x, DENS.y, d)) * (1.0 - smoothstep(DENS.y - 2.0, DENS.w, d));
}

const float ROWS[5] = float[5](0.0, 0.3, 0.57, 0.81, 1.0);
const float ROWS_SEED[5] = float[5](0.0, 0.42, 0.7, 0.86, 1.0);
const float WIDTHS[5] = float[5](0.8, 1.0, 0.82, 0.55, 0.0);
const float WIDTHS_SEED[5] = float[5](0.6, 0.45, 0.4, 2.3, 0.0);

void main() {
  int blade = gl_VertexID / 9, vid = gl_VertexID - blade * 9;
  int tuft = blade % TUFTS, k = blade / TUFTS;
  float rank = (float(blade) + 0.5) / BLADES;
  vec2 cell = vec2(tuft % SIDE, tuft / SIDE);
  vec2 key = mod(iTile / TILE, 12288.0 / TILE) * float(SIDE) + cell;
  vec3 ht = hash32(key);
  vec2 centre = iTile + (cell + ht.xy) * (TILE / float(SIDE));
  vec3 r = hash32(key * 1.37 + float(k) * vec2(7.31, 3.17) + 11.0);
  float a = r.x * TAU;
  vec2 outward = vec2(cos(a), sin(a));
  vec2 root = centre + outward * (sqrt(r.y) * 0.14);

  // thinned blades are dropped before anything is read
  float near = distance(root, uCamPos.xz);
  if (rank > (near > DENS.w ? TALL_FAR : max(density(near), TALL))) DEAD
  if (near > DENS.w && fract(r.z * 17.13) >= 0.3 / TALL && fract(r.x * 53.1 + ht.z) >= 0.22 / TALL_FAR) DEAD
  vec4 mk = textureLod(uMaskNear, root / 3072.0, 0.0);
  float road = mk.r * 40.0;
  vec3 ground;
  float y = meshHeight(root, road, ground);
  if (y < 0.25) DEAD
  float d = distance(vec3(root.x, y, root.y), uCamPos.xyz);
  float dens = density(d);
  float alive = sat((dens - rank) * 10.0);
  // What stands above the sward is not thinned out, or it would shoot up right in front of the car: it
  // grows in over the last part of its reach, each stem at its own moment.
  float tallAlive = 1.0 - smoothstep(0.0, 0.7, (d / (rank < TALL_FAR ? TALL_END : DENS.w) - 0.6) / 0.4 - 0.3 * fract(r.x * 91.7));
  if (rank < TALL ? tallAlive <= 0.0 : alive <= 0.0) DEAD
  vec2 vm = vegMapAt(root, road);
  // the verge creeps a little way onto the road, in ragged tongues
  float edge = vm.x + (ht.z - 0.5) * 0.45 + (r.z - 0.5) * 0.15;
  if (edge < -0.08 || vm.y > 0.5) DEAD

  Growth g = growthAt(root, mk, bankAt(ground.y, road));
  paintGrowth(g, root);
  float verge = smoothstep(0.0, 1.1, edge);
  // now and then a tuft stands well above its neighbours
  float tuftH = 0.62 + 0.6 * ht.z + 0.9 * pow(hash12(key + 5.1), 6.0);
  float h = mix(0.055 + 0.07 * r.y, g.height * tuftH, verge) * (0.6 + 0.8 * r.z);
  bool seed = rank < TALL && fract(r.z * 17.13) < g.seed * (0.3 / TALL) && h > 0.2;
  // and here and there one stem stands clear of the sward, its head against the sky
  if (seed) h *= rank < TALL_FAR && fract(r.x * 29.7) < 0.09 * TALL / TALL_FAR * g.gold ? 2.3 : 1.4;
  // tall straw along the foot of a wall, where the sward is dry
  float foot = smoothstep(0.03, 0.4, vm.y) * smoothstep(0.42, 0.68, mk.g + uVeg.y);
  // in clumps: some tufts hold several such stems, most hold none
  bool stem = rank < TALL_FAR && fract(r.x * 53.1 + ht.z) < (0.22 / TALL_FAR) * foot * smoothstep(0.55, 0.95, fract(ht.y * 7.7 + ht.z));
  if (stem) {
    seed = true;
    float tall = fract(r.y * 31.7);
    h = max(h, 0.4 + 0.45 * ht.z + 0.55 * tall * tall);
  }
  h *= (seed ? tallAlive : near > DENS.w ? 0.0 : alive) * carClear(vec3(root.x, y, root.y));
  if (h < 0.015) DEAD

  int row = vid / 2;
  float side = vid == 8 ? 0.0 : float(vid & 1) * 2.0 - 1.0;
  float t = seed ? ROWS_SEED[row] : ROWS[row];
  float bend = 0.2 + 0.9 * fract(r.y * 9.7) * (seed ? 0.5 : 1.0);
  vec2 wind = windAt(root, fract(r.x * 3.7 + ht.x)) * min(h * 2.2, 1.0);
  vec2 lean = outward * bend * 0.6 + wind * 0.62;
  float droop = 0.34 * dot(lean, lean);
  vec2 flat2 = lean * (h * t * t);
  float up = h * t * (1.0 - min(droop, 0.55) * t * t);

  vec3 across = vec3(-outward.y, 0.0, outward.x);
  // turn part of the way to the camera, so no blade is drawn edge on
  across = normalize(across + uCamRight.xyz * (dot(across, uCamRight.xyz) >= 0.0 ? 0.9 : -0.9));
  float width = (0.0032 + 0.0042 * fract(r.x * 5.3)) * (1.0 + 0.045 * d) / (seed ? 1.0 : sqrt(max(dens, 0.25))) * ${b.wide.toFixed(2)};
  width *= seed ? WIDTHS_SEED[row] : WIDTHS[row];
  vec3 P = vec3(root.x, y - 0.025, root.y) + vec3(flat2.x, up, flat2.y) + across * (side * width);

  vec3 tangent = normalize(vec3(2.0 * lean.x * t, 1.0 - 3.0 * min(droop, 0.55) * t * t, 2.0 * lean.y * t));
  vec3 face = normalize(cross(across, tangent));
  if (dot(face, uCamPos.xyz - P) < 0.0) face = -face;
  // lit mostly like the slope it grows on, so a sward stays soft
  vec3 N = normalize(mix(ground, face, 0.3) + across * (side * 0.22) + vec3(0.0, 0.25, 0.0));

  // whole tufts lean to straw, and every green one holds a few dead blades
  bool straw = fract(r.x * 13.7) < 0.06 + g.gold * (0.3 + 0.9 * step(ht.y, g.gold));
  vec3 tip = (straw ? g.straw : g.tip) * (0.64 + 0.55 * ht.y) * mix(vec3(1.0), vec3(1.18, 1.0, 0.7), ht.x * 0.6);
  vec3 albedo = mix(g.base, tip, smoothstep(straw ? 0.1 : 0.02, straw ? 0.95 : 0.8, t));
  if (seed && row >= 3) albedo = g.head * (0.75 + 0.5 * r.y);
  if (stem) albedo = mix(g.base, vec3(0.42, 0.27, 0.07) * (0.65 + 0.7 * r.y), smoothstep(0.1, 0.75, t));
  // deep between the stems hardly any light arrives
  float ao = mix(0.17, 1.0, sat(t * 1.1));
  float shadow = shadowTap(P) * mix(0.35, 1.0, sat(t * 1.5));
  // a tall stem's top stands clear of the wall's shade and glows with the sun behind it
  if (stem) shadow = max(shadow, 0.8 * t * t);
  vColor = albedo * leafLight(P, N, ao, 0.25 + 0.75 * t, shadow);
  gl_Position = uPassViewProj * vec4(P, 1.0);
}
`);
}

export const BLADE_FS = fragment(`
in vec3 vColor;
out vec4 outColor;
void main() { outColor = vec4(vColor, 1.0); }
`);

// --- clump cards (mid and far) and flowers --------------------------------------------------------

export const CARD_VS = vertex(COMMON_VS + `
uniform vec4 uCard;   // tile size, cards per side, width, kind (0 grass, 1 far grass, 2 flowers)
uniform vec4 uRange;  // fade in from, to, fade out from, to
layout(location = 0) in vec2 iTile;
out vec3 vLit;
out vec3 vBase;
out vec3 vTip;
out vec3 vHead;
out vec3 vUv; // atlas u, v, height up the card

void main() {
  int card = gl_VertexID / 6, vid = gl_VertexID - card * 6;
  int n = int(uCard.y);
  int kind = int(uCard.w);
  vec2 cell = vec2(card % n, card / n);
  vec2 key = mod(iTile / uCard.x, 12288.0 / uCard.x) * uCard.y + cell + float(kind) * 37.0;
  vec3 ha = hash32(key), hb = hash32(key + 17.3);
  vec2 root = iTile + (cell + ha.xy) * (uCard.x / uCard.y);

  float flat_d = distance(root, uCamPos.xz);
  if (flat_d > uRange.w) DEAD
  float white = 0.0, yellow = 0.0, pink = 0.0, pick = fract(hb.z * 7.31);
  if (kind == 2) {
    // flowers grow in drifts of their own; most places have none, which is settled before anything else
    vec4 p0 = textureLod(uNoise2D, root / 16.0 + 0.13, 0.0), p1 = textureLod(uNoise2D, root.yx / 32.0 + 0.57, 0.0);
    white = uFlowers.x * smoothstep(0.56, 0.74, p0.r) * 0.22;
    yellow = uFlowers.y * smoothstep(0.52, 0.7, p1.g) * 0.5;
    pink = uFlowers.z * smoothstep(0.6, 0.72, p0.g) * 0.2;
    if (pick >= white + yellow + pink) DEAD
  }
  vec4 mk = textureLod(uMaskNear, root / 3072.0, 0.0);
  float road = mk.r * 40.0;
  vec3 ground;
  float y = meshHeight(root, road, ground);
  if (y < 0.25) DEAD
  float d = distance(vec3(root.x, y, root.y), uCamPos.xyz);
  float fade = smoothstep(uRange.x, uRange.y, d) * (1.0 - smoothstep(uRange.z, uRange.w, d + (ha.z - 0.5) * 8.0));
  if (fade <= 0.0) DEAD
  // thin out with distance, the survivors growing wider. None comes or goes at once: each grows up over
  // a good stretch of road
  float keep = mix(1.18, 0.45, smoothstep(uRange.y, uRange.w, d));
  fade *= smoothstep(-0.18, 0.18, keep - ha.z);
  if (fade <= 0.0) DEAD
  vec2 vm = vegMapAt(root, road);
  float edge = vm.x + (hb.x - 0.5) * 0.4;
  // the tall straw along the foot of a wall, as clumps, before the stems themselves are near enough
  float foot = smoothstep(0.03, 0.4, vm.y) * smoothstep(0.42, 0.68, mk.g + uVeg.y);
  bool straw = kind == 0 && edge > 0.0 && fract(hb.y * 23.7) < 0.35 * foot;
  if ((edge < 0.3 && !straw) || vm.y > 0.5) DEAD

  Growth g = growthAt(root, mk, bankAt(ground.y, road));
  paintGrowth(g, root);
  float h, width, mirror = hb.y < 0.5 ? -1.0 : 1.0;
  float atlas;
  vec3 tint = (0.75 + 0.5 * hb.z) * mix(vec3(1.0), vec3(1.16, 1.0, 0.72), ha.x * 0.55);
  if (kind == 2) {
    pink *= smoothstep(7.0, 3.0, edge);
    if (pick < white) { atlas = 12.0; vHead = vec3(0.6, 0.6, 0.52); h = 0.32 + 0.4 * ha.x; width = h * 0.55; }
    else if (pick < white + yellow) { atlas = 14.0; vHead = vec3(0.7, 0.42, 0.02); h = 0.18 + 0.24 * ha.x; width = h * 1.4; }
    else if (pick < white + yellow + pink) { atlas = 13.0; vHead = vec3(0.36, 0.06, 0.15); h = 0.5 + 0.45 * ha.x; width = h * 0.55; }
    else DEAD
    h *= mix(1.0, 0.65, g.turf);
    vBase = g.base * 1.6;
    vTip = vec3(0.09, 0.15, 0.03);
  } else {
    bool head = hb.x < g.seed * 0.75;
    atlas = head ? (hb.z < 0.4 + 0.4 * g.gold ? 11.0 : 10.0) : 9.0;
    h = g.height * (0.75 + 0.6 * ha.x + 0.6 * pow(hb.z, 5.0)) * (head ? 1.45 : 1.15);
    h *= smoothstep(0.3, 1.2, edge);
    width = uCard.z * (0.65 + 0.7 * ha.y) * mix(0.55, 1.0, sat(g.height * 2.5));
    vBase = g.base * tint;
    vTip = (fract(ha.x * 11.3) < g.gold * 0.85 ? g.straw : g.tip) * tint;
    vHead = g.head * (0.8 + 0.4 * ha.x);
    if (straw) {
      atlas = 11.0;
      h = 0.5 + 0.6 * ha.x;
      width = h * 0.5;
      vTip = vec3(0.42, 0.27, 0.07) * (0.65 + 0.7 * hb.z);
      vHead = vTip * 1.1;
    }
  }
  width /= sqrt(min(keep, 1.0));
  h *= fade * carClear(vec3(root.x, y, root.y));
  if (h < 0.03) DEAD

  float t = float(vid / 2) * 0.5, side = float(vid & 1) * 2.0 - 1.0;
  vec2 toCam = (uCamPos.xz - root) / max(flat_d, 0.1);
  float turn = (hb.y - 0.5) * 1.3;
  vec2 across = vec2(-toCam.y, toCam.x);
  across = across * cos(turn) + toCam * sin(turn);
  // seen from above the card leans back, so it still covers ground
  float above = sat((uCamPos.y - y) / max(d, 0.1));
  vec3 up = normalize(vec3(-toCam.x * above * 1.1, 1.0, -toCam.y * above * 1.1));
  vec2 wind = windAt(root, ha.x) * min(h * 2.0, 1.0);
  vec3 P = vec3(root.x, y - 0.05, root.y) + vec3(across.x, 0.0, across.y) * (side * width * 0.5) + up * (h * t)
    + vec3(wind.x, -0.22 * dot(wind, wind), wind.y) * (h * t * t * 0.55);
  // the card's foot follows the slope across it
  P.y -= dot(ground.xz, across) * side * width * 0.5 / max(ground.y, 0.4) * (1.0 - t);

  vec3 N = normalize(ground + vec3(toCam.x, 0.0, toCam.y) * 0.22 + vec3(across.x, 0.0, across.y) * (side * 0.2) + vec3(0.0, 0.2, 0.0));
  float ao = mix(0.34, 1.0, t);
  float shadow = shadowTap(P + vec3(0.0, 0.05, 0.0)) * mix(0.4, 1.0, t);
  vLit = leafLight(P, N, ao, 0.25 + 0.7 * t, shadow);
  float ai = mod(atlas, 4.0), aj = floor(atlas / 4.0);
  vUv = vec3((vec2(ai, aj) + vec2(0.5 + side * mirror * 0.495, 0.005 + t * 0.99)) * 0.25, t);
  gl_Position = uPassViewProj * vec4(P, 1.0);
}
`);

export const CARD_FS = fragment(`
uniform sampler2D uFoliageAlbedo; // grass and flower cells: r shade, g head mask
in vec3 vLit;
in vec3 vBase;
in vec3 vTip;
in vec3 vHead;
in vec3 vUv;
out vec4 outColor;
void main() {
  vec4 t = texture(uFoliageAlbedo, vUv.xy);
  if (t.a < 0.42 + (ignFrame(gl_FragCoord.xy) - 0.5) * 0.3) discard;
  vec3 col = mix(vBase, vTip, smoothstep(0.05, 0.75, vUv.z));
  col = mix(col, vHead, t.g);
  outColor = vec4(col * vLit * (t.r * 1.7), 1.0);
}
`);

// --- ferns, brambles and weeds ---------------------------------------------------------------------

export const FERN_VS = vertex(COMMON_VS + `
uniform vec4 uCard; // tile size, plants per side, range end, unused
layout(location = 0) in vec2 iTile;
out vec3 vLit;
out vec3 vBase;
out vec3 vTip;
out vec3 vHead;
out vec3 vUv;

void main() {
  int plant = gl_VertexID / 48, vid = gl_VertexID - plant * 48;
  int frond = vid / 8, q = vid - frond * 8;
  int n = int(uCard.y);
  vec2 cell = vec2(plant % n, plant / n);
  vec2 key = mod(iTile / uCard.x, 12288.0 / uCard.x) * uCard.y + cell + 101.0;
  vec3 ha = hash32(key), hb = hash32(key + 29.7);
  vec2 root = iTile + (cell + ha.xy) * (uCard.x / uCard.y);
  float flat_d = distance(root, uCamPos.xz);
  if (flat_d > uCard.z) DEAD
  vec4 mk = textureLod(uMaskNear, root / 3072.0, 0.0);
  float road = mk.r * 40.0;
  vec3 ground;
  float y = meshHeight(root, road, ground);
  if (y < 0.3) DEAD
  float d = distance(vec3(root.x, y, root.y), uCamPos.xyz);
  float fade = 1.0 - smoothstep(uCard.z * 0.65, uCard.z, d);
  if (fade <= 0.0) DEAD
  vec2 vm = vegMapAt(root, road);
  if (vm.x < 0.9 || vm.y > 0.5) DEAD
  Growth g = growthAt(root, mk, bankAt(ground.y, road));
  paintGrowth(g, root);
  // bracken likes banks, ditches and the shade of trees
  vec4 patchy = textureLod(uNoise2D, root / 24.0 + 0.71, 0.0);
  float bank = smoothstep(0.025, 0.2, 1.0 - ground.y);
  float like = smoothstep(0.52, 0.66, patchy.r) * (0.35 + 0.65 * max(bank, smoothstep(9.0, 3.0, vm.x))) + g.wood * 0.7 + bank * 0.22 + g.rough * 0.7;
  // nor among standing straw
  if (hb.x > like * (1.0 - smoothstep(14.0, 30.0, vm.x) * 0.6) * (1.0 - 0.7 * g.gold) * (1.0 - paintAt(root).z)) DEAD

  bool bramble = hb.y < 0.3;
  float len = (bramble ? 0.45 + 0.4 * ha.z : 0.55 + 0.6 * ha.z) * smoothstep(0.7, 2.5, vm.x);
  len *= fade * carClear(vec3(root.x, y, root.y)) * min(uVeg.x, 1.0);
  if (len < 0.08) DEAD

  float t = float(q / 2) / 3.0, side = float(q & 1) * 2.0 - 1.0;
  float a = (float(frond) + hash12(key + float(frond))) / 6.0 * TAU;
  vec2 dir = vec2(cos(a), sin(a));
  float lift = 0.9 + 0.7 * hash12(key + float(frond) * 3.1);
  vec2 wind = windAt(root, ha.x) * 0.3;
  vec2 flat2 = (dir * (t * 0.85) + wind * t * t) * len;
  float up = len * (lift * t - (bramble ? 0.55 : 0.9) * t * t);
  vec3 across = vec3(-dir.y, 0.0, dir.x);
  float width = len * (bramble ? 0.3 : 0.24);
  vec3 P = vec3(root.x, y + 0.02, root.y) + vec3(flat2.x, up, flat2.y) + across * (side * width);
  P.y -= dot(ground.xz, flat2) / max(ground.y, 0.4) * 0.6;

  vec3 N = normalize(ground * 0.7 + vec3(dir.x, 0.0, dir.y) * (t * 0.55 - 0.15) + vec3(0.0, 0.5, 0.0) + across * (side * 0.3));
  float ao = mix(0.35, 1.0, t);
  float shadow = shadowTap(P) * mix(0.45, 1.0, t);
  vLit = leafLight(P, N, ao, 0.45, shadow);
  // here and there a frond has turned rusty
  vec3 green = mix(vec3(0.045, 0.1, 0.017), vec3(0.13, 0.19, 0.035), ha.y);
  float rust = step(0.97 - 0.2 * g.gold - 0.2 * uVeg.w, hash12(key + float(frond) * 7.7));
  vTip = mix(green, vec3(0.16, 0.085, 0.022), rust);
  vBase = vTip * 0.55;
  vHead = vTip;
  float atlas = bramble ? 7.0 : 6.0;
  float ai = mod(atlas, 4.0), aj = floor(atlas / 4.0);
  vUv = vec3((vec2(ai, aj) + vec2(0.5 + side * 0.495, 0.005 + t * 0.99)) * 0.25, t);
  gl_Position = uPassViewProj * vec4(P, 1.0);
}
`);

// fern and bramble cells carry their own colour; only its brightness is used
export const FERN_FS = fragment(`
uniform sampler2D uFoliageAlbedo;
in vec3 vLit;
in vec3 vBase;
in vec3 vTip;
in vec3 vHead;
in vec3 vUv;
out vec4 outColor;
void main() {
  vec4 t = texture(uFoliageAlbedo, vUv.xy);
  if (t.a < 0.42 + (ignFrame(gl_FragCoord.xy) - 0.5) * 0.25) discard;
  float shade = sat(luma(t.rgb) * 9.0);
  outColor = vec4(mix(vBase, vTip, vUv.z) * vLit * (0.45 + shade), 1.0);
}
`);
