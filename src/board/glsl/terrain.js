// Geometry clipmap ground: heights from the streamed windows, surface from the block masks and noise.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';
import { GROWTH } from './vegetation.js';

const HEIGHT = `
uniform sampler2D uHeightNear;
uniform sampler2D uHeightFar;
uniform sampler2D uMaskNear;
uniform vec4 uWindow; // near window centre x, z, fade start, fade end
float farBlend(vec2 xz) {
  vec2 d = abs(xz - uWindow.xy);
  return smoothstep(uWindow.z, uWindow.w, max(d.x, d.y));
}
float terrainHeight(vec2 xz) {
  float k = farBlend(xz);
  float n = k < 1.0 ? textureLod(uHeightNear, xz / 3072.0, 0.0).r : 0.0;
  float f = k > 0.0 ? textureLod(uHeightFar, xz / 24576.0, 0.0).r : 0.0;
  return mix(n, f, k);
}
`;

export const TERRAIN_VS = vertex(HEIGHT + `
layout(location = 0) in vec2 aGrid;
uniform vec4 uLevel; // origin x, origin z, cell size, level
out vec3 vWorld;
out float vDepth;
void main() {
  float c = uLevel.z;
  vec2 xz = uLevel.xy + aGrid * c;
  // odd vertices slide onto the next level's grid towards the outer edge, so levels meet exactly
  float d = max(abs(xz.x - uCamPos.x), abs(xz.y - uCamPos.z)) / c;
  xz -= mod(aGrid, 2.0) * c * clamp((d - 48.0) / 13.0, 0.0, 1.0);
  float h = terrainHeight(xz);
  // the road ribbon lies on top: keep the coarse mesh from poking through it
  float road = textureLod(uMaskNear, xz / 3072.0, 0.0).r * 40.0;
  h -= (1.0 - smoothstep(3.2, 3.8 + c * 1.4, road)) * min(0.07 * c + 0.03, 0.7) * (1.0 - farBlend(xz));
  vDepth = h;
  // lakes are the terrain flattened at level zero; the mirror keeps the true banks, or the water
  // line would leave a gap under them
  vWorld = vec3(xz.x, uPassInfo.x > 1.5 ? h : max(h, 0.0), xz.y);
  gl_Position = uPassViewProj * vec4(vWorld, 1.0);
}
`);

// Lakes and streams: a dark body under a mirror of the far bank and the sky. Patches of wind ripple
// break the image up; between them it lies in calm streaks.
const WATER = `
uniform sampler2D uTex0; // planar reflection, a = something is mirrored here
uniform sampler2D uTex1; // its depth

vec3 waterColour(vec3 P, vec3 V, float dist, float viewDist) {
  vec2 move = vec2(0.86, 0.5) * (uDrift.z * 0.12);
  // wind patches stretched across the wind, with glassy streaks left between them
  float broad = texture(uNoise2D, vec2(P.x + P.z * 0.4, (P.z - P.x * 0.4) * 2.6) / 384.0 + move / 768.0).r;
  float fine = texture(uNoise2D, P.zx / 96.0 + 0.3).g;
  float rippled = smoothstep(0.4, 0.62, broad + (fine - 0.5) * 0.35);
  float amp = mix(0.02, 0.12, rippled) * (0.45 + uWeather.z);
  vec2 g = texture(uNoise2D, (P.xz + move * 4.0) / 12.0).rg - 0.5
    + (texture(uNoise2D, (P.zx - move * 6.0) / 3.0).rg - 0.5) * 0.7;
  // trains of small wind waves, crossing: what the eye picks out as ripple from a distance
  float t = uDrift.z * 0.9;
  vec2 warp = texture(uNoise2D, P.xz / 24.0).rg * 14.0;
  float w1 = sin(dot(P.xz, vec2(1.9, 0.9)) + g.x * 9.0 + warp.x - t), w2 = sin(dot(P.xz, vec2(1.1, 2.6)) + g.y * 9.0 + warp.y - t * 1.4);
  float wave = (w1 + w2 * 0.7) * (1.0 - smoothstep(120.0, 420.0, dist)) * (0.25 + 0.75 * rippled);
  g += vec2(0.09, 0.13) * wave;
  if (uDrift2.z > 0.05 && dist < 90.0) g += (texture(uNoise2D, P.xz / 1.5 + vec2(uCamPos.w * 0.7)).rg - 0.5) * uDrift2.z;
  vec3 N = normalize(vec3(g.x * amp * 3.0, 1.0, g.y * amp * 3.0));
  float nv = max(dot(N, V), 0.0);
  // the video's lakes mirror far more than still water seen from this height would, and under a
  // misty dawn they are nearly all pale mirror
  float pale = sat(uMist.x * 70.0);
  float F = mix(0.02 + 0.98 * pow(1.0 - nv, 5.0), 1.0, 0.22 + 0.32 * pale);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.004;
  R = normalize(R);
  // a tilted wave moves the image mostly up and down the screen
  float near = 1.0 / (1.0 + dist * 0.0025);
  vec2 uv = gl_FragCoord.xy * uScreen.zw + vec2(g.x * 0.14, g.y * 0.85) * amp * near
    + vec2(0.0, (ignFrame(gl_FragCoord.xy) - 0.5) * amp * 0.2 * near);
  vec3 refl = textureLod(uSkyEnv, equirectUV(R), rippled * 1.5).rgb;
  vec4 pl = textureLod(uTex0, uv, 0.0);
  // the ragged water line runs a little up the land, where the mirror looks from under the ground
  // and finds nothing: take the bank from just below
  if (pl.a < 0.5) {
    vec2 low = uv - vec2(0.0, 0.012);
    vec4 under = textureLod(uTex0, low, 0.0);
    if (under.a > 0.5) { pl = under; uv = low; }
  }
  if (pl.a > 0.01) {
    // what is mirrored stands further off than the water: the extra way adds its haze
    float beyond = max(viewZ(textureLod(uTex1, uv, 0.0).r) - viewDist, 0.0);
    refl = mix(refl, mix(airColor(R), pl.rgb / pl.a, airClear(R, beyond)), pl.a);
  }
  // waves lean towards the eye and catch sky from well above what a flat mirror would show
  refl = mix(refl, textureLod(uSkyEnv, equirectUV(normalize(vec3(R.x, 0.55, R.z))), 2.0).rgb, (0.02 + rippled * 0.11 + max(wave, 0.0) * 0.07) * (1.0 - pale * 0.8));
  // a broken surface under an overcast shows more of the bright low sky than of the dark far bank
  refl = mix(refl, textureLod(uSkyEnv, equirectUV(normalize(vec3(R.x, 0.16, R.z))), 3.0).rgb * vec3(1.45, 1.42, 1.25),
    uLeaf.w * (0.7 + 0.3 * rippled) * (1.0 - 0.4 * pl.a));
  // the mist that lies over the water is mirrored in it too
  refl = mix(refl, textureLod(uSkyEnv, equirectUV(normalize(vec3(R.x, 0.12, R.z))), 3.0).rgb, pale * 0.2);
  vec3 body = vec3(0.006, 0.011, 0.01) * skyAmbient(vec3(0.0, 1.0, 0.0)) * 6.0;
  // the near face of each wave turns away from the sky
  vec3 col = mix(body, refl, F) * mix(1.0, 0.9, rippled) * (1.0 + wave * 0.1);
  float sun = shadowFactor(P, N) * cloudShadow(P);
  col += ggx(N, V, uSunDir.xyz, 0.12 + rippled * 0.12, vec3(0.02)) * uSunColor.rgb * (uSunDir.w * sun * sat(uSunDir.y));
  return col;
}
`;

export const TERRAIN_SHADOW_FS = fragment(`
void main() {}
`);

// The land as the water mirrors it: half resolution and broken by ripples, so only its broad colour.
export const TERRAIN_REFLECT_FS = fragment(LIGHTING + HEIGHT + `
in vec3 vWorld;
in float vDepth;
out vec4 outColor;
void main() {
  if (vDepth < uPassInfo.z) discard;
  vec3 P = vWorld;
  float dist = distance(P, uCamPos.xyz), fk = farBlend(P.xz);
  float e = max(3.0, dist * 0.006);
  vec3 N = normalize(vec3(
    terrainHeight(P.xz - vec2(e, 0.0)) - terrainHeight(P.xz + vec2(e, 0.0)), 2.0 * e,
    terrainHeight(P.xz - vec2(0.0, e)) - terrainHeight(P.xz + vec2(0.0, e))));
  vec4 mk = textureLod(uMaskNear, P.xz / 3072.0, 0.0);
  vec4 n2 = texture(uNoise2D, P.xz / 384.0);
  vec4 n3 = texture(uNoise2D, P.zx / 1536.0 + 0.61);
  float farWood = smoothstep(0.48, 0.56, n3.r * 0.55 + n2.g * 0.45);
  float wood = smoothstep(0.08, 0.65, mix(mk.b, farWood, fk));
  float dry = sat(mix(mk.g, 0.5, fk) + uGround.x * 0.5);
  vec3 alb = mix(vec3(0.05, 0.078, 0.022), vec3(0.12, 0.095, 0.032), smoothstep(0.4, 0.95, dry)) * (0.7 + 0.6 * n2.r);
  alb = mix(alb, vec3(0.022, 0.036, 0.018), wood);
  // the shore darkens into the water
  alb *= mix(0.45, 1.0, smoothstep(0.05, 0.9, vDepth));
  outColor = vec4(shadeSurface(alb, N, 0.95, 0.0, 1.0, 0.0, P), 1.0);
}
`);

export const TERRAIN_FS = fragment(LIGHTING + HEIGHT + GROWTH + WATER + `
uniform sampler2DArray uMatAlbedo;
uniform sampler2DArray uMatNormal;
in vec3 vWorld;
in float vDepth;
out vec4 outColor;

vec3 mat(vec2 uv, float layer) { return texture(uMatAlbedo, vec3(uv, layer)).rgb; }

void main() {
  vec3 P = vWorld;
  float dist = distance(P, uCamPos.xyz);
  float fk = farBlend(P.xz);
  float e = mix(max(1.5, dist * 0.0025), max(40.0, dist * 0.004), fk);
  vec3 Ng = normalize(vec3(
    terrainHeight(P.xz - vec2(e, 0.0)) - terrainHeight(P.xz + vec2(e, 0.0)), 2.0 * e,
    terrainHeight(P.xz - vec2(0.0, e)) - terrainHeight(P.xz + vec2(0.0, e))));

  vec4 mk = textureLod(uMaskNear, P.xz / 3072.0, 0.0);
  vec4 n0 = texture(uNoise2D, P.xz / 12.0);
  vec4 n1 = texture(uNoise2D, P.zx / 48.0 + 0.21);
  vec4 n2 = texture(uNoise2D, P.xz / 384.0);
  vec4 n3 = texture(uNoise2D, P.zx / 1536.0 + 0.61);
  float farWood = smoothstep(0.48, 0.56, n3.r * 0.55 + n2.g * 0.45);
  float road = mix(mk.r * 40.0, 40.0, fk);
  float dry = mix(mk.g, 0.5, fk);
  float wood = smoothstep(0.08, 0.65, mix(mk.b, farWood, fk) + (n1.g - 0.5) * 0.4 + (n0.r - 0.5) * 0.35);
  // distant hillsides carry dark plantations even where no tree will ever be placed
  wood = max(wood, smoothstep(0.52, 0.58, n3.g * 0.5 + n2.r * 0.35 + n1.g * 0.15) * smoothstep(350.0, 750.0, dist) * 0.85);
  float meadow = mix(mk.a, 1.0, fk);

  // the meadow is painted from what grows on it (GROWTH), so the blades fade into their own colour
  Growth g = growthAt(P.xz, vec4(mk.r, dry + uGround.x * 0.5, mix(mk.b, farWood, fk), meadow), bankAt(Ng.y, road));
  vec2 uv = P.xz / 3.0;
  vec4 turf = texture(uMatAlbedo, vec3(uv, 0.0));
  vec3 turfFar = mat(P.zx / 24.0 + 0.31, 0.0);
  vec3 cover = mix(g.tip, g.straw, g.gold);
  cover = mix(cover, g.head, g.seed * g.gold * 0.35);
  // between the blades the eye sees the dark foot of the sward; far off only the tops
  float over = smoothstep(14.0, 130.0, dist);
  vec3 alb = mix(mix(g.base, cover, 0.4), cover * 0.58, over);
  float golden = g.gold;
  // grain of the material at two scales, fading to patches of richer and poorer growth
  alb *= mix(1.0, 0.45 + luma(turf.rgb) * 9.0, 0.6 * (1.0 - over * 0.6)) * (0.62 + luma(turfFar) * 6.0);
  alb *= 0.62 + 0.76 * n1.r;
  alb *= 0.82 + 0.36 * n0.r;
  alb *= mix(vec3(0.8, 0.92, 0.88), vec3(1.24, 1.12, 0.84), n2.g);
  float lit = uSunPatch.w * (1.0 - smoothstep(uSunPatch.z * 0.4, uSunPatch.z * 1.1, length(P.xz - uSunPatch.xy)));
  alb *= mix(vec3(1.0), vec3(1.42, 1.32, 1.0), lit * over * sat((uFlowers.w - 0.82) * 4.5));
  // painted pools of sun warm the growth, hollows darken it to bracken and scrub
  vec4 paint = paintAt(P.xz);
  alb = mix(alb, vec3(0.11, 0.17, 0.025) * (0.55 + 2.2 * luma(alb)), paint.w * over * 0.75);
  if (max(paint.x, paint.y) > 0.0) {
    vec2 gx = dFdx(P.xz), gy = dFdy(P.xz);
    alb *= mix(vec3(1.0), vec3(1.62, 1.3, 0.74), paint.x);
    alb *= mix(vec3(1.0), vec3(0.5, 0.64, 0.7), paint.y);
    // tussocks and pale flecks of seed, which a lit slope shows from far off
    float tuft = textureGrad(uNoise2D, P.xz / 23.0 + 0.3, gx / 23.0, gy / 23.0).r + 0.7 * textureGrad(uNoise2D, P.xz.yx / 7.0, gx.yx / 7.0, gy.yx / 7.0).g;
    alb *= 1.0 + (tuft - 0.85) * 0.85 * max(paint.x, paint.y);
    float rust = smoothstep(0.5, 0.68, textureGrad(uNoise2D, P.xz / 41.0 + 0.6, gx / 41.0, gy / 41.0).r);
    alb *= mix(vec3(1.0), vec3(1.32, 0.86, 0.66), rust * max(paint.x, 0.6 * paint.y) * 0.85);
    // seed heads against a low sun: a lit crest, seen edge on, rims gold
    float rim = smoothstep(0.62, 0.95, 1.0 - sat(dot(Ng, normalize(uCamPos.xyz - P))));
    alb *= 1.0 + vec3(1.1, 0.65, 0.15) * (rim * paint.x);
    // the pale heads of flowers and dead grass standing in it
    float fleck = 1.0 - smoothstep(0.08, 0.3, textureGrad(uNoise2D, P.xz / 9.0, gx / 9.0, gy / 9.0).b);
    alb += vec3(0.24, 0.2, 0.08) * (fleck * smoothstep(0.4, 0.62, textureGrad(uNoise2D, P.xz / 57.0 + 0.2, gx / 57.0, gy / 57.0).g) * max(paint.x, 0.4 * paint.y));
  }
  // rush clumps and heather
  float rush = smoothstep(0.58, 0.72, n0.r * 0.45 + n1.g * 0.55);
  alb = mix(alb, alb * vec3(0.55, 0.66, 0.58), rush);
  // tussocks: pale crowns, dark gaps between them
  float tuft = sat(1.0 - texture(uNoise2D, P.xz / 14.0 + (n0.rg - 0.5) * 0.04).b * 1.3);
  float tuftK = 1.0 - smoothstep(60.0, 260.0, dist);
  alb *= mix(1.0, 0.7 + 0.65 * tuft, tuftK * (1.0 - wood) * over);
  float heather = smoothstep(0.56, 0.82, n3.g * 0.45 + n2.r * 0.35 + n1.r * 0.2);
  alb = mix(alb, vec3(0.085, 0.062, 0.042) * (0.6 + 0.8 * n0.r), heather * 0.3);
  vec4 scrub = texture(uNoise2D, P.xz / 96.0 + 0.43);
  float bush = smoothstep(0.6, 0.78, 1.0 - texture(uNoise2D, P.zx / 24.0 + 0.19).b * 1.6) * smoothstep(0.45, 0.62, scrub.r + (n1.g - 0.5) * 0.5);
  alb = mix(alb, vec3(0.022, 0.036, 0.014), bush * smoothstep(90.0, 200.0, dist) * (1.0 - wood) * smoothstep(12.0, 30.0, road));
  // drifts of buttercup and hawkbit too far off to be drawn as plants
  float bloom = uFlowers.y * smoothstep(0.58, 0.76, texture(uNoise2D, P.zx / 48.0 + 0.77).g) * step(0.86, hash12(floor(P.xz * 3.0))) * (1.0 - g.rough);
  alb = mix(alb, vec3(0.28, 0.18, 0.018), bloom * smoothstep(50.0, 90.0, dist) * (1.0 - smoothstep(220.0, 420.0, dist)) * (1.0 - wood));

  // the patchwork of enclosed fields that far hillsides read as
  vec2 wp = P.xz + (texture(uNoise2D, P.xz / 768.0).rg - 0.5) * 300.0 + (n1.rg - 0.5) * 34.0;
  vec2 cell = floor(wp / 128.0);
  float h = hash12(mod(cell, 96.0) + 3.1);
  vec3 field = h < 0.3 ? vec3(0.13, 0.125, 0.038) : h < 0.6 ? vec3(0.044, 0.078, 0.018) : h < 0.85 ? vec3(0.085, 0.108, 0.026) : vec3(0.074, 0.064, 0.026);
  field *= mix(1.0, uFlowers.w, 0.6);
  field *= (0.62 + 0.76 * n1.r) * (0.8 + 0.4 * n0.g);
  vec2 f = fract(wp / 128.0);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 128.0;
  float farK = smoothstep(60.0, 420.0, dist);
  float fieldK = mix(0.12, 0.66, farK) * smoothstep(9.0, 34.0, road) * (1.0 - wood);
  alb = mix(alb, field, fieldK);
  alb *= 1.0 - (1.0 - smoothstep(1.2, 4.0 + dist * 0.002, edge)) * 0.55 * fieldK * farK;

  float slope = 1.0 - Ng.y;
  float rk = smoothstep(0.24, 0.44, slope + (n1.r - 0.5) * 0.3 + (n2.g - 0.5) * 0.14) * (0.55 + 0.45 * smoothstep(0.4, 0.6, n0.g));
  vec3 rock = mat(vec2((P.x + P.z) / 6.0, P.y / 4.0), 5.0) * 0.6;
  alb = mix(vec3(luma(alb)), alb, 0.8);
  alb = mix(alb, rock, rk);

  // painted earth: worn soil and pale tracks showing through the turf
  alb = mix(alb, mix(vec3(0.085, 0.055, 0.036), vec3(0.105, 0.1, 0.088), smoothstep(0.35, 0.65, n1.g)) * (0.6 + 0.8 * n0.r), paint.z * 0.8);

  // woodland canopy seen as ground: crowns as worley cells with their own shading
  float crown = texture(uNoise2D, P.xz / 40.0).b * 0.7 + texture(uNoise2D, P.zx / 17.0).b * 0.3;
  vec2 crownD = vec2(texture(uNoise2D, (P.xz + vec2(1.0, 0.0)) / 40.0).b, texture(uNoise2D, (P.xz + vec2(0.0, 1.0)) / 40.0).b) - texture(uNoise2D, P.xz / 40.0).b;
  float dome = sat(1.0 - crown * 1.25);
  vec3 woodC = mix(vec3(0.028, 0.048, 0.022), vec3(0.06, 0.085, 0.028), smoothstep(0.4, 0.66, n2.r * 0.6 + n1.g * 0.4));
  woodC *= 0.8 + dome * 0.45;
  vec3 litter = mat(P.xz / 3.0 + 0.5, 11.0);
  woodC = mix(litter * 0.8, woodC, smoothstep(20.0, 90.0, dist));
  alb = mix(alb, woodC, wood);

  // trampled gravel and mud along the road
  float verge = 1.0 - smoothstep(3.0, 4.6, road + (n0.g - 0.5) * 2.2);
  vec3 soil = mat(P.xz / 3.0 + 0.19, 2.0);
  float wet = uWeather.y;
  alb = mix(alb, mix(soil * 0.7, alb * 0.6, 0.35), verge * 0.9);
  alb *= 1.0 - 0.28 * wet * (1.0 - smoothstep(3.0, 8.0, road));

  // pebbly shore
  float shore = 1.0 - smoothstep(0.12, 0.6, vDepth + (n0.r - 0.5) * 0.5);
  vec3 pebble = mat(P.xz / 2.0 + 0.5, 4.0);
  alb = mix(alb, pebble * vec3(0.48, 0.43, 0.36), shore);
  // the stones just above the water line are dark and wet
  float lapped = 1.0 - smoothstep(0.02, 0.28, vDepth + (n1.g - 0.5) * 0.2);
  alb *= 1.0 - lapped * 0.55;

  float detail = 1.0 - smoothstep(30.0, 160.0, dist);
  vec4 nm = texture(uMatNormal, vec3(golden > 0.5 ? P.xz / 4.0 + 0.57 : uv, golden > 0.5 ? 1.0 : 0.0));
  vec2 tn = nm.rg * 2.0 - 1.0;
  vec3 N = Ng + vec3(tn.x, 0.0, tn.y) * (1.1 * detail) + vec3(crownD.x, 0.0, crownD.y) * (1.2 * wood);
  float grassy = meadow * (1.0 - verge) * (1.0 - wood) * (1.0 - rk) * (1.0 - shore);
  // standing blades catch a low sun far better than the flat ground under them
  vec2 lean = (n0.ba - 0.5) * 1.3;
  vec2 away = P.xz - uCamPos.xz;
  float facing = dot(away, uSunDir.xz) / max(length(away) * length(uSunDir.xz), 1e-4);
  float toSun = 0.65 * sat(0.55 - 0.55 * facing);
  N += vec3(uSunDir.x * toSun + lean.x * detail, 0.0, uSunDir.z * toSun + lean.y * detail) * grassy;
  N = normalize(N);
  float ao = mix(1.0, nm.a * (0.55 + 0.45 * sat(turf.a * 1.6)), detail * 0.85) * mix(1.0, 0.8 + 0.2 * dome, wood);
  ao *= 1.0 - 0.25 * rush;
  float trans = grassy * (0.35 + 0.65 * golden) * 0.45 * (0.5 + n0.r);
  float rough = mix(mix(0.95, 0.6, wet * max(verge, shore)), 0.3, lapped);

  // ragged banks: the noise only matters where the land is already at the water line
  float water = 1.0 - smoothstep(-0.12, 0.02, vDepth + (n2.r - 0.5) * 1.1 + (n1.g - 0.5) * 0.35);
  vec3 col = water < 1.0 ? shadeSurface(alb, normalize(N), rough, 0.0, ao, trans, P) : vec3(0.0);
  if (water > 0.0) col = mix(col, waterColour(P, normalize(uCamPos.xyz - P), dist, dot(P - uCamPos.xyz, uCamFwd.xyz)), water);
  outColor = vec4(col, 1.0);
}
`);
