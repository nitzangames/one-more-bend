// Geometry clipmap ground: heights from the streamed windows, surface from the block masks and noise.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';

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
  // until water has its own pass, lakes are the terrain flattened at level zero
  vWorld = vec3(xz.x, max(h, 0.0), xz.y);
  gl_Position = uPassViewProj * vec4(vWorld, 1.0);
}
`);

export const TERRAIN_SHADOW_FS = fragment(`
void main() {}
`);

export const TERRAIN_FS = fragment(LIGHTING + HEIGHT + `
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

  // turf and dry grass, each at two scales so the tiling never shows
  vec2 uv = P.xz / 3.0;
  vec4 turf = texture(uMatAlbedo, vec3(uv, 0.0));
  vec3 turfFar = mat(P.zx / 24.0 + 0.31, 0.0);
  vec3 straw = mat(P.xz / 4.0 + 0.57, 1.0);
  vec3 strawFar = mat(P.zx / 32.0 + 0.13, 1.0);
  float dryness = dry + uGround.x + (n2.r - 0.5) * 0.75 + (n1.g - 0.5) * 0.55 + (n0.g - 0.5) * 0.3;
  if (uSunPatch.w > 0.0) dryness += 0.4 * uSunPatch.w * (1.0 - smoothstep(uSunPatch.z * 0.4, uSunPatch.z * 1.1, length(P.xz - uSunPatch.xy)));
  float golden = smoothstep(0.6, 1.02, dryness);
  vec3 alb = mix(turf.rgb * (turfFar * 9.0 + 0.45) * vec3(0.54, 0.64, 0.62), straw * (strawFar * 4.5 + 0.45) * vec3(0.38, 0.41, 0.42), golden);
  alb *= 0.6 + 0.8 * n1.r;
  alb *= 0.8 + 0.4 * n0.r;
  alb *= mix(vec3(0.76, 0.9, 0.85), vec3(1.26, 1.12, 0.86), n2.g);
  // rush clumps and heather
  float rush = smoothstep(0.58, 0.72, n0.r * 0.45 + n1.g * 0.55);
  alb = mix(alb, alb * vec3(0.52, 0.64, 0.55), rush);
  // tussocks: pale crowns, dark gaps between them
  float tuft = sat(1.0 - texture(uNoise2D, P.xz / 14.0 + (n0.rg - 0.5) * 0.04).b * 1.3);
  float tuftK = 1.0 - smoothstep(60.0, 260.0, dist);
  alb *= mix(1.0, 0.66 + 0.75 * tuft, tuftK * (1.0 - wood));
  float heather = smoothstep(0.56, 0.82, n3.g * 0.45 + n2.r * 0.35 + n1.r * 0.2);
  alb = mix(alb, vec3(0.085, 0.062, 0.042) * (0.6 + 0.8 * n0.r), heather * 0.3);

  // the patchwork of enclosed fields that far hillsides read as
  vec2 wp = P.xz + (texture(uNoise2D, P.xz / 768.0).rg - 0.5) * 300.0 + (n1.rg - 0.5) * 34.0;
  vec2 cell = floor(wp / 128.0);
  float h = hash12(mod(cell, 96.0) + 3.1);
  vec3 field = h < 0.3 ? vec3(0.2, 0.17, 0.064) : h < 0.6 ? vec3(0.07, 0.11, 0.028) : h < 0.85 ? vec3(0.125, 0.14, 0.042) : vec3(0.096, 0.082, 0.038);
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
  float trans = grassy * (0.35 + 0.65 * golden) * 0.75 * (0.5 + n0.r);
  float rough = mix(0.95, 0.6, wet * max(verge, shore));

  // water (flat, rippled, mirroring the sky)
  // ragged banks: the noise only matters where the land is already at the water line
  float water = 1.0 - smoothstep(-0.12, 0.02, vDepth + (n2.r - 0.5) * 1.1 + (n1.g - 0.5) * 0.35);
  vec4 w0 = texture(uNoise2D, P.xz / 24.0 + uCamPos.w * vec2(0.012, 0.005));
  vec4 w1 = texture(uNoise2D, P.zx / 6.0 - uCamPos.w * vec2(0.02, 0.035));
  if (water > 0.0) {
    float amp = (0.02 + 0.05 * uWeather.z) / (1.0 + dist * 0.004);
    vec3 Nw = normalize(vec3((w0.g - 0.5) * amp + (w1.g - 0.5) * amp, 1.0, (w0.r - 0.5) * amp + (w1.r - 0.5) * amp * 0.7));
    N = normalize(mix(N, Nw, water));
    alb = mix(alb, vec3(0.006, 0.01, 0.009), water);
    rough = mix(rough, 0.07, water);
    ao = mix(ao, 1.0, water);
    trans *= 1.0 - water;
  }
  outColor = vec4(shadeSurface(alb, N, rough, 0.0, ao, trans, P), 1.0);
}
`);
