// Props, buildings and the bridge: one instanced shader, the surface chosen by the vertex's material.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';
import { MAT_ROCK, MAT_WOOD } from '../../enums.js';
import * as M from '../propMaterials.js';

export const PROP_VS = vertex(`
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec2 aMat; // material, occlusion
layout(location = 4) in vec4 iPos; // origin, yaw
layout(location = 5) in vec4 iShape; // scale, height factor, stretched below, seed
uniform sampler2D uHeightNear;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vLocalN;
out vec2 vUv;
out vec3 vData; // material, contact shade, seed
void main() {
  vec3 v = aPos, n = aNormal;
  v.y = v.y < iShape.z ? v.y * iShape.y : v.y - iShape.z * (1.0 - iShape.y);
  float mat = aMat.x;
  if (mat >= ${M.SPIN}.0) {
    mat -= ${M.SPIN}.0;
    float a = uCamPos.w * 0.9 + iShape.w * 6.28;
    mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    v.xy = r * (v.xy - vec2(0.0, 60.0)) + vec2(0.0, 60.0);
  }
  v *= iShape.x;
  vec3 right = vec3(cos(iPos.w), 0.0, sin(iPos.w)), back = vec3(-right.z, 0.0, right.x);
  vec3 world = iPos.xyz + right * v.x + vec3(0.0, v.y, 0.0) + back * v.z;
  vWorld = world;
  vNormal = right * n.x + vec3(0.0, n.y, 0.0) + back * n.z;
  vLocal = aPos + iShape.w * 3.0;
  vLocalN = n;
  vUv = aUv;
  float ground = textureLod(uHeightNear, world.xz / 3072.0, 0.0).r;
  float contact = mix(0.45, 1.0, smoothstep(-0.1, 0.7, world.y - ground));
  vData = vec3(mat, aMat.y * contact, iShape.w);
  gl_Position = uPassViewProj * vec4(world, 1.0);
}
`);

export const PROP_FS = fragment(LIGHTING + `
uniform sampler2DArray uMatAlbedo;
uniform sampler3D uNoise3D;
uniform sampler2D uTex0; // the sign atlas
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vLocalN;
in vec2 vUv;
in vec3 vData;
out vec4 outColor;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// coursed blocks: uv in metres, size of a block -> tone of this block, and how much mortar here
vec2 coursed(vec2 uv, vec2 size, float rough) {
  uv.y += (textureLod(uNoise3D, vec3(uv * 0.9, 0.3), 0.0).r - 0.5) * size.y * rough;
  float row = floor(uv.y / size.y);
  float x = uv.x / size.x + hash21(vec2(row, 3.1)) + (textureLod(uNoise3D, vec3(uv * 1.3, 0.7), 0.0).g - 0.5) * rough;
  vec2 f = abs(fract(vec2(x, uv.y / size.y)) * 2.0 - 1.0);
  float wide = max(fwidth(uv.y) / size.y * 2.0, 0.08);
  float joint = max(smoothstep(1.0 - 0.2 - wide, 1.0, f.y), smoothstep(1.0 - 0.12 - wide, 1.0, f.x));
  float fade = sat(1.0 - fwidth(uv.y) / size.y * 1.7);
  return vec2(mix(1.0, 0.45 + 1.25 * hash21(vec2(floor(x), row)), fade), joint * fade);
}

void main() {
  int mat = int(vData.x + 0.5);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 an = abs(vLocalN);
  vec2 uv = an.y > max(an.x, an.z) ? vLocal.xz : an.x > an.z ? vLocal.zy : vLocal.xy;
  vec4 nz = texture(uNoise3D, vLocal * 0.63);
  float fine = texture(uNoise3D, vLocal * 2.7).g;
  float wet = uWeather.y, rough = 0.85, metal = 0.0, ao = vData.y;
  vec3 alb = vec3(0.2);
  bool masonry = mat == ${M.RUBBLE} || mat == ${M.RUIN} || mat == ${M.CHIMNEY} || mat == ${M.ASHLAR};
  if (masonry) {
    bool dressed = mat == ${M.ASHLAR};
    vec2 c = coursed(uv, dressed ? vec2(0.62, 0.3) : vec2(0.34, 0.17), dressed ? 0.1 : 0.55);
    vec3 grit = texture(uMatAlbedo, vec3(uv * 0.9, ${MAT_ROCK}.0)).rgb;
    float grain = clamp(luma(grit) / 0.12, 0.45, 1.7);
    vec3 base = dressed ? vec3(0.27, 0.25, 0.21) : mat == ${M.RUIN} ? vec3(0.085, 0.08, 0.07) : mat == ${M.CHIMNEY} ? vec3(0.085, 0.068, 0.055) : vec3(0.12, 0.105, 0.088);
    alb = base * mix(vec3(1.0), uStone.rgb, 0.75) * c.x * mix(1.0, grain, 0.7);
    // pale lime mortar between the stones, shadowed where it is recessed
    alb = mix(alb, base * (mat == ${M.RUBBLE} ? 1.15 : 0.4), c.y);
    alb *= 0.8 + 0.45 * nz.r;
    float moss = smoothstep(0.62, 0.8, nz.b + uStone.w * 0.2 - 0.05) * uStone.w;
    alb = mix(alb, vec3(0.03, 0.05, 0.012), moss);
    N = normalize(N + (vec3(fine, nz.g, nz.a) - 0.5) * 0.6);
    ao *= 1.0 - 0.3 * c.y;
  } else if (mat == ${M.SLATE} || mat == ${M.SLAB}) {
    bool slab = mat == ${M.SLAB};
    vec2 s = vUv / (slab ? vec2(0.55, 0.42) : vec2(0.3, 0.22));
    float row = floor(s.y), x = s.x + 0.5 * mod(row, 2.0);
    float fade = sat(1.0 - fwidth(s.y) * 1.4);
    float tone = hash21(vec2(floor(x), row));
    float edge = max(smoothstep(0.75, 1.0, fract(s.y)), smoothstep(0.9, 1.0, abs(fract(x) * 2.0 - 1.0)));
    alb = (slab ? vec3(0.2, 0.19, 0.17) : vec3(0.043, 0.046, 0.053)) * mix(1.0, 0.65 + 0.8 * tone, fade) * (1.0 - 0.55 * edge * fade);
    alb = mix(alb, vec3(0.05, 0.06, 0.022), smoothstep(0.6, 0.78, nz.r + (fine - 0.5) * 0.3) * (0.25 + uStone.w));
    alb *= 0.7 + 0.65 * nz.g;
    rough = mix(0.72, 0.4, wet);
  } else if (mat == ${M.TRIM}) alb = vec3(0.34, 0.32, 0.27) * (0.8 + 0.4 * fine);
  else if (mat == ${M.GLASS}) { alb = vec3(0.012, 0.015, 0.018); rough = 0.08; }
  else if (mat == ${M.DOOR}) alb = vec3(0.075, 0.014, 0.011) * (0.75 + 0.25 * step(0.12, fract(uv.x / 0.16)));
  else if (mat == ${M.POT}) alb = vec3(0.19, 0.062, 0.03) * (0.7 + 0.6 * fine);
  else if (mat == ${M.METAL}) { alb = vec3(0.19, 0.2, 0.2) * (0.75 + 0.5 * fine); rough = 0.5; metal = 0.35; }
  else if (mat == ${M.WOOD} || mat == ${M.LEAD}) {
    float grain = luma(texture(uMatAlbedo, vec3(vec2(vLocal.x + vLocal.z, vLocal.y * 0.4) * 1.4, ${MAT_WOOD}.0)).rgb) / 0.1;
    alb = (mat == ${M.WOOD} ? vec3(0.052, 0.038, 0.027) : vec3(0.098, 0.087, 0.068)) * clamp(grain, 0.5, 1.6) * (0.75 + 0.5 * nz.g);
    rough = mix(0.88, 0.55, wet);
  } else if (mat == ${M.WHITE}) { alb = vec3(0.55, 0.55, 0.52) * (0.8 + 0.3 * nz.r) ; rough = 0.55; }
  else if (mat == ${M.RED}) { alb = vec3(0.3, 0.018, 0.012); rough = 0.45; }
  else if (mat == ${M.DARK}) alb = vec3(0.018, 0.017, 0.016);
  else if (mat == ${M.SIGN}) { alb = texture(uTex0, vUv).rgb * 0.8; rough = 0.55; }
  else if (mat == ${M.ROCK}) {
    vec3 tex = texture(uMatAlbedo, vec3(uv * 0.8, ${MAT_ROCK}.0)).rgb;
    alb = vec3(luma(tex)) * 1.75 * uStone.rgb * (0.7 + 0.7 * nz.r);
    alb = mix(alb, vec3(0.22, 0.23, 0.17), smoothstep(0.6, 0.75, nz.g));
    alb = mix(alb, vec3(0.032, 0.052, 0.012), smoothstep(0.45, 0.75, N.y * 0.7 + nz.b - 0.55 + uStone.w));
    N = normalize(N + (vec3(fine, nz.g, nz.a) - 0.5) * 0.9);
  } else if (mat == ${M.BALE}) {
    alb = fract(vData.z * 7.13) < 0.5 ? vec3(0.5, 0.52, 0.5) : vec3(0.2, 0.31, 0.19);
    N = normalize(N + (vec3(fine, nz.g, nz.a) - 0.5) * 0.5);
    alb *= 0.85 + 0.3 * nz.r;
    rough = 0.4;
  } else if (mat == ${M.SHEET}) {
    float ridge = sin(vUv.x * 31.0);
    N = normalize(N + vec3(vNormal.z, 0.0, -vNormal.x) * 0.0 + vec3(ridge * 0.25, 0.0, 0.0));
    alb = vec3(0.26, 0.27, 0.28) * (0.8 + 0.3 * nz.r) * (0.9 + 0.1 * ridge);
    rough = 0.55;
  } else if (mat == ${M.HOLE}) alb = vec3(0.004);
  else if (mat == ${M.RIDGE}) alb = vec3(0.075, 0.052, 0.04) * (0.7 + 0.6 * nz.r);
  else if (mat == ${M.BLUE}) { alb = vec3(0.015, 0.05, 0.22); rough = 0.4; }
  alb *= 1.0 - (mat == ${M.SIGN} ? 0.0 : 0.25 * wet);
  outColor = vec4(shadeSurface(alb, N, rough, metal, ao, 0.0, vWorld), 1.0);
}
`);
