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

float mistAt(vec3 p) {
  float h = 1.0 - smoothstep(uMist.y - 14.0, uMist.y, p.y);
  if (h <= 0.0 || uMist.x <= 0.0) return 0.0;
  vec3 q = vec3(p.x, p.y * 3.0, p.z) / uMist.z + vec3(1.0, 0.13, 0.4) * (uCamPos.w * uMist.w / uMist.z);
  float n = textureLod(uNoise3D, q * 0.5, 0.0).g * 0.62 + textureLod(uNoise3D, q * 2.0, 0.0).r * 0.38;
  return uMist.x * h * sat((n - 0.36) * 3.4) * 1.6;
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
  float T = 1.0, prev = 0.0;
  vec3 scat = vec3(0.0);
  for (int i = 1; i <= uSteps.x; i++) {
    float t = scale * (exp(K * float(i) / count) - 1.0);
    float tm = mix(prev, t, jitter);
    vec3 p = uCamPos.xyz + dir * tm;
    float dens = uFog.x * exp(-max(p.y - uFog.z, -30.0) * uFog.y) + mistAt(p);
    // keep the foreground clear and crisp
    dens *= smoothstep(4.0, 45.0, tm);
    float a = 1.0 - exp(-dens * (t - prev));
    vec3 light = amb + sun * (fogShadow(p) * cloudShadow(p));
    if (uHeadL.w > 0.0 && tm < 60.0) light += lampGlow(uHeadL, p) + lampGlow(uHeadR, p);
    scat += T * a * light;
    T *= 1.0 - a;
    prev = t;
  }
  float rest = maxT - reach;
  if (rest > 0.0) {
    float y = uCamPos.y + dir.y * reach;
    float od = heightDepth(y, dir.y, rest);
    float mistLen = min(rest, 1800.0);
    od += uMist.x * 0.35 * mistLen * (1.0 - smoothstep(uMist.y - 14.0, uMist.y, y + dir.y * mistLen * 0.5));
    float a = 1.0 - exp(-od);
    scat += T * a * hazeColor(dir);
    T *= 1.0 - a;
  }
  outColor = vec4(scat, T);
}
`);

export const COMPOSITE_FS = fragment(`
uniform sampler2D uTex0; // scene colour
uniform sampler2D uTex1; // full depth
uniform sampler2D uTex2; // half ambient occlusion
uniform sampler2D uTex3; // half fog
uniform sampler2D uTex4; // half view depth
out vec4 outColor;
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
  vec3 col = scene.rgb * mix(1.0, ao, 0.85);
  outColor = vec4(col * fog.a + fog.rgb, scene.a);
}
`);
