// Half resolution passes: view depth, ambient occlusion, the volumetric fog march, and the
// full resolution composite that puts them over the scene.
import { fragment } from './common.js';
import { CLOUD_SHADOW } from './lighting.js';

export const HALFZ_FS = fragment(`
uniform sampler2D uTex0;
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2, m = textureSize(uTex0, 0) - 1;
  float d = max(max(texelFetch(uTex0, min(p, m), 0).r, texelFetch(uTex0, min(p + ivec2(1, 0), m), 0).r),
    max(texelFetch(uTex0, min(p + ivec2(0, 1), m), 0).r, texelFetch(uTex0, min(p + 1, m), 0).r));
  outColor = vec4(viewZ(d), 0.0, 0.0, 1.0);
}
`);

export const SSAO_FS = fragment(`
uniform sampler2D uTex0;
in vec2 vUv;
out vec4 outColor;
vec3 viewPos(vec2 uv, float z) { return vec3((uv.x * 2.0 - 1.0) * uCamRight.w * z, (uv.y * 2.0 - 1.0) * uCamUp.w * z, -z); }
float zAt(vec2 uv) { return textureLod(uTex0, uv, 0.0).r; }
void main() {
  vec2 size = vec2(textureSize(uTex0, 0)), px = 1.0 / size;
  float z = zAt(vUv);
  if (z > 220.0) { outColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv, z);
  vec3 r = viewPos(vUv + vec2(px.x, 0.0), zAt(vUv + vec2(px.x, 0.0))) - P, l = P - viewPos(vUv - vec2(px.x, 0.0), zAt(vUv - vec2(px.x, 0.0)));
  vec3 u = viewPos(vUv + vec2(0.0, px.y), zAt(vUv + vec2(0.0, px.y))) - P, b = P - viewPos(vUv - vec2(0.0, px.y), zAt(vUv - vec2(0.0, px.y)));
  vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
  const float R = 1.2;
  float radPx = clamp(R / (2.0 * z * uCamUp.w) * size.y, 3.0, 64.0);
  float spin = ignFrame(gl_FragCoord.xy) * TAU, occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.399963 + spin;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * radPx * sqrt((float(i) + 0.5) / 12.0) * px;
    vec3 v = viewPos(uv, zAt(uv)) - P;
    float len = length(v) + 1e-4;
    occ += max(0.0, dot(N, v) / len - 0.12) * (1.0 - smoothstep(R, R * 2.0, len));
  }
  float ao = sat(1.0 - occ / 12.0 * 2.2);
  outColor = vec4(mix(ao, 1.0, smoothstep(120.0, 220.0, z)));
}
`);

export const AOBLUR_FS = fragment(`
uniform sampler2D uTex0; // ao
uniform sampler2D uTex1; // half depth
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uTex0, 0) - 1;
  float z = texelFetch(uTex1, p, 0).r, sum = 0.0, w = 0.0;
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), m);
    float k = 1.0 / (0.02 + abs(texelFetch(uTex1, q, 0).r - z) / z * 12.0);
    sum += texelFetch(uTex0, q, 0).r * k;
    w += k;
  }
  outColor = vec4(sum / w);
}
`);

export const FOG_FS = fragment(CLOUD_SHADOW + `
uniform sampler2D uTex0; // half depth
uniform highp sampler3D uNoise3D;
uniform sampler2D uHeightNear;
uniform ivec2 uSteps; // count, unused
uniform float uReach;
in vec2 vUv;
out vec4 outColor;

float fogShadow(vec3 p) {
  int c = cascadeAt(dot(p - uCamPos.xyz, uCamFwd.xyz));
  if (c == 3) return 1.0;
  vec4 s = uShadowMat[c] * vec4(p, 1.0);
  return texture(uShadowMap, vec4(s.xy, float(c), min(s.z, 0.9999)));
}

float erfFast(float x) {
  float x2 = x * x;
  return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732 + 0.147 * x2) / (1.0 + 0.147 * x2)));
}

// Four level sheets of mist lying one under another in the valleys, each with its own slow ragged
// shape. Their depth along the ray is exact, so thin sheets cost nothing in march steps, and a crest
// that stands above them stays clear of them. Returns the optical depth; lit: how much of it is in sun.
float mistSheets(vec3 o, vec3 d, float far, out float lit) {
  lit = 1.0;
  float t0 = min(uSheets.w, far), span = far - t0;
  if (uMist.x <= 0.0 || span <= 0.0) return 0.0;
  float total = 0.0, sun = 0.0;
  for (int k = 0; k < 4; k++) {
    float fk = float(k), h = uMist.y - fk * uSheets.y;
    // where the ray meets this sheet: that is where its shape is read
    float t = abs(d.y) > 1e-4 ? clamp((h - o.y) / d.y, t0, far) : min(far, 600.0);
    vec3 p = o + d * t;
    vec2 q = p.xz + vec2(1.0, 0.4) * (uDrift.y * (1.0 + 0.3 * fk));
    float wide = textureLod(uNoise3D, vec3(q / (uMist.z * 4.0), 0.21 * fk + 0.05).xzy, 0.0).g;
    float fine = textureLod(uNoise3D, vec3(q / uMist.z, 0.37 * fk + uCamPos.w * 0.004).xzy, 0.0).g;
    float centre = h + ((wide - 0.5) * 2.4 + (fine - 0.5)) * uSheets.z;
    float dens = uMist.x * smoothstep(0.3, 0.72, wide * 0.6 + fine * 0.4) * 2.0;
    // over open water the sheets thin out, so the lake shows as a pale mirror between them
    if (t < 1400.0) dens *= mix(0.15, 1.0, smoothstep(0.0, 16.0, textureLod(uHeightNear, p.xz / 3072.0, 0.0).r));
    float u0 = (o.y + d.y * t0 - centre) / uSheets.x, u1 = (o.y + d.y * far - centre) / uSheets.x;
    float mean = abs(u1 - u0) < 0.02 ? exp(-u0 * u0) : 0.886227 * (erfFast(u1) - erfFast(u0)) / (u1 - u0);
    float od = dens * mean * span;
    total += od;
    sun += od * mix(0.12, 1.0, cloudLit(p));
  }
  if (total > 0.0) lit = sun / total;
  return total;
}

// fog that hugs the ground, patchy, from a little way out
float groundFog(vec3 p, float t) {
  if (uGroundFog.x <= 0.0 || t > 420.0) return 0.0;
  float ground = max(textureLod(uHeightNear, p.xz / 3072.0, 0.0).r, 0.0);
  float n = textureLod(uNoise3D, vec3(p.x / 48.0 + uCamPos.w * 0.02, p.z / 48.0, p.y / 24.0).xzy, 0.0).g;
  return uGroundFog.x * exp(-max(p.y - ground, 0.0) / uGroundFog.y) * smoothstep(0.5, 1.5, t / uGroundFog.z)
    * smoothstep(0.25, 0.75, n) * 2.0 * (1.0 - smoothstep(300.0, 420.0, t));
}

// optical depth of the exponential height fog along a segment
float heightDepth(float y, float dy, float len) {
  float a = uFog.x * exp(-max(y - uFog.z, -30.0) * uFog.y);
  float k = uFog.y * dy;
  return a * (abs(k * len) < 1e-3 ? len : (1.0 - exp(-clamp(k * len, -8.0, 60.0))) / k);
}

vec3 lampGlow(vec4 lamp, vec3 p) {
  vec3 to = p - lamp.xyz;
  float d2 = dot(to, to);
  float spot = smoothstep(0.86, 0.99, dot(to * inversesqrt(d2), uCarFwd.xyz));
  return vec3(1.0, 0.86, 0.62) * (lamp.w * spot * 5.0 / (d2 + 6.0));
}

void main() {
  float z = textureLod(uTex0, vUv, 0.0).r;
  vec2 n = vUv * 2.0 - 1.0;
  vec3 ray = uCamFwd.xyz + uCamRight.xyz * (n.x * uCamRight.w) + uCamUp.xyz * (n.y * uCamUp.w);
  float len = length(ray);
  vec3 dir = ray / len;
  bool sky = z > uDepth.w * 0.97;
  float maxT = sky ? 2600.0 : z * len;
  float reach = min(maxT, uReach);
  vec3 amb = hazeAmbient(dir), sun = hazeSun(dir);
  const float K = 4.2;
  float scale = reach / (exp(K) - 1.0), count = float(uSteps.x);
  float jitter = ignFrame(gl_FragCoord.xy);
  // under the light shaft the air is full of rain and glows: the fog thickens there, down to the road
  float beam = sky ? 1.0 : 1.0 + 8.0 * shaftAt(vec3(dir.x, 0.0, dir.z));
  float T = 1.0, prev = 0.0;
  vec3 scat = vec3(0.0);
  for (int i = 1; i <= uSteps.x; i++) {
    float t = scale * (exp(K * float(i) / count) - 1.0);
    float tm = mix(prev, t, jitter);
    vec3 p = uCamPos.xyz + dir * tm;
    float dens = uFog.x * mix(1.0, beam, smoothstep(30.0, 110.0, tm)) * exp(-max(p.y - uFog.z, -30.0) * uFog.y) + groundFog(p, tm);
    // keep the foreground clear and crisp
    dens *= smoothstep(4.0, 45.0, tm);
    float a = 1.0 - exp(-dens * (t - prev));
    vec3 light = amb + sun * (fogShadow(p) * mix(0.12, 1.0, cloudLit(p)));
    if (uHeadL.w > 0.0 && tm < 60.0) light += lampGlow(uHeadL, p) + lampGlow(uHeadR, p);
    scat += T * a * light;
    T *= 1.0 - a;
    prev = t;
  }
  float rest = maxT - reach;
  if (rest > 0.0) {
    float y = uCamPos.y + dir.y * reach;
    float od = heightDepth(y, dir.y, rest) * beam;
    float a = 1.0 - exp(-od);
    scat += T * a * hazeColor(dir);
    T *= 1.0 - a;
  }
  float lit;
  float clear = exp(-mistSheets(uCamPos.xyz, dir, min(maxT, 2600.0), lit));
  scat += T * (1.0 - clear) * (amb + sun * lit);
  T *= clear;
  outColor = vec4(scat, T);
}
`);

export const COMPOSITE_FS = fragment(`
uniform sampler2D uTex0; // scene colour
uniform sampler2D uTex1; // full depth
uniform sampler2D uTex2; // half ambient occlusion
uniform sampler2D uTex3; // half fog
uniform sampler2D uTex4; // half view depth
uniform sampler2D uSkyEnv;
uniform sampler2D uNoise2D;
out vec4 outColor;

// Where a point shows on screen; z of the result is how far behind the picture there it lies.
vec3 onScreen(vec3 Q) {
  vec4 c = uViewProj * vec4(Q, 1.0);
  if (c.w < 0.5) return vec3(-1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  return vec3(uv, c.w - viewZ(textureLod(uTex1, uv, 0.0).r));
}

// The wet road mirrors what stands on it and beside it. The road has already mirrored the sky; where
// a ray through the depth buffer meets something, that takes the sky's place.
vec3 wetReflection(vec3 col, float mirror, vec3 P, vec3 gN) {
  vec3 V = normalize(uCamPos.xyz - P);
  vec3 fwd = normalize(vec3(-V.x, 0.0, -V.z));
  vec3 side = vec3(-fwd.z, 0.0, fwd.x);
  // the water is never quite flat: broken, upright smears, shivering in the rain
  float shiver = step(0.02, uDrift2.z);
  vec2 n = texture(uNoise2D, P.xz / 1.7).rg + texture(uNoise2D, P.zx / 0.45 + uCamPos.w * 1.3 * shiver).rg - 1.0;
  vec3 N = normalize(gN + fwd * n.x * (0.07 + 0.05 * shiver) + side * n.y * 0.018);
  vec3 R = reflect(-V, N);
  R = normalize(vec3(R.x, max(R.y, 0.02), R.z));
  float stride = 0.16 * (0.7 + 0.6 * ignFrame(gl_FragCoord.xy)), t = 0.05, last = 0.0;
  for (int i = 0; i < 16; i++) {
    t += stride;
    vec3 h = onScreen(P + R * t);
    if (h.x < 0.0 || h.x > 1.0 || h.y < 0.0 || h.y > 1.0) break;
    if (h.z > 0.03 && h.z < 0.7 + stride * 1.4) {
      float lo = last, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = (lo + hi) * 0.5;
        if (onScreen(P + R * m).z > 0.03) hi = m;
        else lo = m;
      }
      vec3 at = onScreen(P + R * hi);
      float edge = sat((0.5 - abs(at.x - 0.5)) * 14.0) * sat((1.0 - at.y) * 10.0);
      vec3 hit = min(textureLod(uTex0, at.xy, 0.0).rgb, vec3(24.0));
      // a red lamp is far brighter than the picture holds it, so in the rain it stands in the water
      // as a column; by daylight the video hardly shows one
      float wetDark = sat(uWeather.x * 2.0);
      hit.r += max(hit.r - (hit.g + hit.b), 0.0) * mix(-0.65, 2.5, wetDark);
      return max(col + (hit - textureLod(uSkyEnv, equirectUV(R), 1.0).rgb) * mirror * edge, vec3(0.0));
    }
    last = t;
    stride *= 1.3;
  }
  return col;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uTex3, 0) - 1;
  vec4 scene = texelFetch(uTex0, p, 0);
  float d = texelFetch(uTex1, p, 0).r;
  float z = viewZ(d);
  vec2 h = gl_FragCoord.xy * 0.5 - 0.5, f = fract(h);
  ivec2 base = ivec2(floor(h));
  vec4 fog = vec4(0.0);
  float ao = 0.0, w = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1), q = clamp(base + o, ivec2(0), m);
    float k = mix(1.0 - f.x, f.x, float(o.x)) * mix(1.0 - f.y, f.y, float(o.y));
    k /= 0.002 + abs(texelFetch(uTex4, q, 0).r - z) / z;
    fog += texelFetch(uTex3, q, 0) * k;
    ao += texelFetch(uTex2, q, 0).r * k;
    w += k;
  }
  fog /= w;
  ao = d > 0.0 && scene.a > 0.5 ? ao / w : 1.0;
  vec3 P = worldFromDepth(gl_FragCoord.xy * uScreen.zw, d);
  vec3 gN = cross(dFdx(P), dFdy(P));
  // alpha between a half and one marks wet road, and says how much it mirrors
  float mirror = d > 0.0 && scene.a > 0.5 && scene.a < 0.99 ? (1.0 - scene.a) * 2.0 : 0.0;
  vec3 col = scene.rgb;
  if (mirror > 0.02 && z < 120.0) col = wetReflection(col, mirror, P, normalize(gN.y < 0.0 ? -gN : gN));
  col *= mix(1.0, ao, 0.85);
  if (d > 0.0) {
    vec2 n = gl_FragCoord.xy * uScreen.zw * 2.0 - 1.0;
    vec3 ray = uCamFwd.xyz + uCamRight.xyz * (n.x * uCamRight.w) + uCamUp.xyz * (n.y * uCamUp.w);
    float len = length(ray);
    col = mix(airColor(ray / len), col, airClear(ray / len, z * len));
  }
  outColor = vec4(col * fog.a + fog.rgb, mirror > 0.0 ? 1.0 : scene.a);
}
`);
