// Everything see-through, drawn over the blurred image: what the wheels throw up, the falling rain,
// the lightning and the birds. All blend premultiplied (alpha 0 is light added on top), test the
// scene depth themselves (uTex0) and smear along their motion past the camera, since the motion
// blur has already run.
import { fragment, vertex } from './common.js';
import { CLOUD_SHADOW } from './lighting.js';
import * as E from '../../enums.js';

const KINDS = ['SPRAY', 'DUST', 'GRASS', 'SMOKE', 'SPARK', 'FLAME', 'DROP', 'SPLASH']
  .map((n) => `#define PK_${n} ${E['PK_' + n]}`).join('\n') + '\n';

const CORNER = 'vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;';

// world size of one pixel at view depth z
const PIXEL = `
float pixelSize(float z) { return 2.0 * uCamUp.w * max(z, 0.2) * uScreen.w; }
`;

const SCENE_Z = `
uniform sampler2D uTex0;
float sceneZ() { return viewZ(texture(uTex0, gl_FragCoord.xy * uScreen.zw).r); }
`;

export const PARTICLE_VS = vertex(KINDS + CLOUD_SHADOW + PIXEL + `
layout(location = 0) in vec4 aPosSize;
layout(location = 1) in vec4 aVelAge;
layout(location = 2) in vec2 aKindSeed;
out vec2 vUv;
out vec4 vColor;   // rgb radiance, a opacity
out vec4 vInfo;    // view depth, seed, age, shape: 0 puff, 1 streak, 2 glow
out float vSoft;

void main() {
  ${CORNER}
  int kind = int(aKindSeed.x + 0.5);
  float age = aVelAge.w, seed = aKindSeed.y, size = aPosSize.w;
  vec3 P = aPosSize.xyz;
  vec3 toCam = uCamPos.xyz - P;
  vec3 V = normalize(toCam);
  float z = dot(-toCam, uCamFwd.xyz);
  float px = pixelSize(z);
  vec3 rel = aVelAge.xyz - uCamVel.xyz;

  // the air round the car is lit like the mist of the mood, and the sun shines through it
  float sun = cloudShadow(P);
  vec3 haze = hazeAmbient(-V) + hazeSun(-V) * sun;
  vec3 lamp = P - (uTailL.xyz + uTailR.xyz) * 0.5;
  haze += vec3(1.0, 0.07, 0.02) * (uTailL.w * exp(-dot(lamp, lamp) * 0.7) * 0.1);

  vec3 col = haze;
  float alpha = 1.0, shape = 0.0, squash = 1.0, smear = 1.0;
  if (kind == PK_SPRAY) {
    col = haze * 0.56 + vec3(0.006);
    // thick and thin, or the trail reads as one smooth band
    alpha = 0.19 * smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.7) * (0.25 + 2.0 * fract(seed * 7.7) * fract(seed * 7.7));
    squash = 0.75;
  } else if (kind == PK_SPLASH) {
    col = haze * 0.92 + vec3(0.018);
    alpha = 0.48 * pow(1.0 - age, 1.3);
    squash = 0.85;
  } else if (kind == PK_DUST) {
    col = haze * vec3(0.8, 0.64, 0.47) + uSunColor.rgb * vec3(0.03, 0.022, 0.012) * uSunDir.w * sun;
    alpha = 0.24 * smoothstep(0.0, 0.08, age) * (1.0 - age);
    squash = 0.75;
  } else if (kind == PK_SMOKE) {
    col = haze * 0.5;
    alpha = 0.2 * smoothstep(0.0, 0.1, age) * (1.0 - age);
  } else if (kind == PK_DROP) {
    col = haze * 0.8 + vec3(0.012);
    alpha = 0.36 * (1.0 - age * age);
    shape = 1.0;
  } else if (kind == PK_GRASS) {
    col = mix(vec3(0.05, 0.045, 0.02), vec3(0.025, 0.035, 0.008), seed) * (haze * 1.6 + 0.25);
    alpha = 0.95 * (1.0 - age * age * age);
    size *= 1.0 + seed;
    shape = 1.0;
  } else if (kind == PK_SPARK) {
    col = vec3(14.0, 6.0, 1.3) * (1.0 - age);
    alpha = 1.0;
    shape = 1.0;
  } else { // PK_FLAME
    col = mix(vec3(6.0, 2.6, 0.55), vec3(2.6, 0.55, 0.08), sat(age * 1.4 + seed * 0.3));
    alpha = (1.0 - age) * 0.8;
    shape = 2.0;
    smear = 0.25;
  }

  vec3 pos;
  // relative motion over the shutter, as the lens sees it
  vec3 axis = rel * uRainVel.w * smear;
  axis -= V * dot(axis, V);
  float len = length(axis);
  if (shape == 1.0) {
    vec3 dir = len > 1e-5 ? axis / len : uCamUp.xyz;
    vec3 side = normalize(cross(dir, V));
    float w = max(size, px * 0.55);
    alpha *= sqrt(size / w);
    pos = P + dir * corner.y * (len * 0.8 + w) + side * corner.x * w;
    vSoft = 0.08;
  } else {
    float r = max(size, px);
    vec3 dir = len > 1e-4 ? axis / len : uCamRight.xyz;
    vec3 side = normalize(cross(V, dir));
    if (dot(side, uCamUp.xyz) < 0.0) side = -side;
    float stretch = min(len * 0.45, r * 0.6);
    pos = P + dir * corner.x * (r + stretch) + side * corner.y * r * squash;
    // a long smear carries the same water over more of the picture
    alpha *= r / (r + stretch * 0.5);
    vSoft = r * 0.8;
  }
  // nothing may sit on the lens; the old tail of the trail thins away well before it gets there
  alpha *= kind == PK_SPRAY ? smoothstep(1.5, 9.0, z) : smoothstep(0.6, 2.4, z);
  vUv = corner;
  vColor = vec4(col, alpha);
  vInfo = vec4(dot(pos - uCamPos.xyz, uCamFwd.xyz), seed, age, shape);
  gl_Position = uViewProjNJ * vec4(pos, 1.0);
}
`);

export const PARTICLE_FS = fragment(SCENE_Z + `
uniform sampler3D uNoise3D;
in vec2 vUv;
in vec4 vColor;
in vec4 vInfo;
in float vSoft;
out vec4 outColor;
void main() {
  float a = vColor.a;
  a *= sat((sceneZ() - vInfo.x) / vSoft);
  if (a <= 0.002) discard;
  float additive = 0.0;
  if (vInfo.w == 1.0) {
    a *= (1.0 - abs(vUv.x)) * (1.0 - vUv.y * vUv.y * vUv.y * vUv.y);
    if (vColor.r > 4.0) additive = 1.0;
  } else {
    float r2 = dot(vUv, vUv);
    if (r2 >= 1.0) discard;
    // a ragged, churning edge and droplets inside
    vec4 n = texture(uNoise3D, vec3(vUv * 0.3 + vInfo.y * 7.31, vInfo.y * 3.7 + vInfo.z * 0.35));
    float lump = sat((n.g - 0.5) * 3.4 + 0.55);
    float grain = texture(uNoise3D, vec3(vUv * 1.15 + vInfo.y * 3.1, vInfo.y * 9.3 + vInfo.z * 0.8)).a;
    float fall = 1.0 - r2;
    // churned water: clumps, and single drops standing out of them
    a *= fall * mix(0.08, 1.9, lump) * mix(0.35, 1.65, grain);
    if (vInfo.w == 2.0) {
      additive = 1.0;
      a *= 1.4;
    }
  }
  a = sat(a);
  outColor = vec4(vColor.rgb * a, a * (1.0 - additive));
}
`);

// Drops in a box that travels with the camera, each wrapping round as it leaves: no state at all.
export const RAIN_VS = vertex(PIXEL + `
uniform vec3 uBox;
out vec2 vUv;
out vec4 vColor;
out float vZ;
void main() {
  ${CORNER}
  uint h = uint(gl_InstanceID) * 2654435761u + 12345u;
  h ^= h >> 15; h *= 2246822519u; h ^= h >> 13;
  uint h2 = h * 3266489917u; h2 ^= h2 >> 16;
  vec3 r = vec3(h & 1023u, (h >> 10) & 1023u, (h >> 20) & 1023u) / 1024.0;
  vec4 s = vec4(h2 & 255u, (h2 >> 8) & 255u, (h2 >> 16) & 255u, h2 >> 24) / 255.0;
  vec3 vel = uRainVel.xyz * (0.8 + 0.4 * s.x) + vec3(s.y - 0.5, 0.0, s.z - 0.5) * 1.6;
  vec3 centre = uCamPos.xyz + uCamFwd.xyz * uBox.z * 0.36;
  vec3 p = r * uBox + vel * uCamPos.w;
  p = centre + mod(p - centre + uBox * 0.5, uBox) - uBox * 0.5;

  // the car's own speed is stretched a little, so the streaks open out from the road ahead
  vec3 streak = (vel - uCamVel.xyz * 1.25) * uRainVel.w * (0.5 + s.w);
  vec3 V = normalize(uCamPos.xyz - p);
  float z = dot(p - uCamPos.xyz, uCamFwd.xyz);
  float px = pixelSize(z);
  // heavy rain falls as short fat dashes
  float heavy = sat((uWeather.x - 0.6) * 4.0);
  streak *= 1.0 - 0.15 * heavy;
  vec3 side = normalize(cross(streak, V));
  float along = corner.y * 0.5 + 0.5;
  float w = px * (0.6 + 0.45 * heavy + 1.7 * s.w * sat(1.0 - z / 10.0));
  vec3 pos = p - streak * along + side * corner.x * w;

  // lit by the grey sky, far more by a flash, and red behind the car
  vec3 col = (uFogColor.rgb * 0.55 + uSkyHorizon.rgb * 0.45) + vec3(0.6, 0.72, 1.0) * uWeather.w * 1.4;
  // the thickest of the film's cloudbursts shows even against the sky
  col *= 1.0 + max(uDrift2.w - 1.5, 0.0) * 4.0;
  vec3 d = p - (uTailL.xyz + uTailR.xyz) * 0.5;
  col += vec3(1.0, 0.1, 0.04) * uTailL.w * exp(-dot(d, d) * 0.3) * 0.5;
  float a = (0.09 + 0.36 * s.y * s.y * s.y) * (1.0 + uWeather.w * 0.5) * (1.0 + 0.6 * heavy) * uDrift2.w;
  // drops too near are a blur too wide to see; the far end of the box fades into the haze
  a *= smoothstep(0.5, 2.2, z) * (1.0 - smoothstep(uBox.z * 0.55, uBox.z * 0.85, z));
  vUv = vec2(corner.x, along);
  vColor = vec4(col, a);
  vZ = z;
  gl_Position = uViewProjNJ * vec4(pos, 1.0);
}
`);

export const RAIN_FS = fragment(SCENE_Z + `
in vec2 vUv;
in vec4 vColor;
in float vZ;
out vec4 outColor;
void main() {
  float a = vColor.a * (1.0 - abs(vUv.x)) * sin(PI * clamp(vUv.y, 0.02, 0.98));
  if (sceneZ() < vZ - 0.05) discard;
  outColor = vec4(vColor.rgb * a, a * 0.55);
}
`);

// The bolt: each segment a screen-space quad, lit by its distance to the segment. Drawn with MAX
// blending, so joints do not add up.
export const BOLT_VS = vertex(`
layout(location = 0) in vec3 aP0;
layout(location = 1) in vec3 aP1;
layout(location = 2) in vec2 aWidth;
uniform float uFade;
flat out vec4 vSeg;    // end points in pixels
flat out vec4 vShape;  // view depth of both ends, width, glow radius
void main() {
  ${CORNER}
  vec4 c0 = uViewProjNJ * vec4(aP0, 1.0), c1 = uViewProjNJ * vec4(aP1, 1.0);
  if (c0.w < 1.0 || c1.w < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 s0 = (c0.xy / c0.w * 0.5 + 0.5) * uScreen.xy, s1 = (c1.xy / c1.w * 0.5 + 0.5) * uScreen.xy;
  vec2 d = s1 - s0;
  float len = length(d);
  d = len > 1e-3 ? d / len : vec2(0.0, 1.0);
  vec2 n = vec2(-d.y, d.x);
  float w = (aWidth.x + aWidth.y) * 0.5, scale = uScreen.y / 1080.0;
  float R = (8.0 + 30.0 * w * w) * scale;
  vec2 p = (corner.y < 0.0 ? s0 - d * R : s1 + d * R) + n * corner.x * R;
  vSeg = vec4(s0, s1);
  vShape = vec4(c0.w, c1.w, w, R);
  gl_Position = vec4(p * uScreen.zw * 2.0 - 1.0, 0.0, 1.0);
}
`);

export const BOLT_FS = fragment(SCENE_Z + `
uniform float uFade;
flat in vec4 vSeg;
flat in vec4 vShape;
out vec4 outColor;
void main() {
  vec2 a = vSeg.xy, d = vSeg.zw - a, p = gl_FragCoord.xy - a;
  float t = sat(dot(p, d) / max(dot(d, d), 1e-4));
  float dist = length(p - d * t);
  float z = 1.0 / mix(1.0 / vShape.x, 1.0 / vShape.y, t);
  if (sceneZ() < z * 0.96) discard;
  float scale = uScreen.y / 1080.0, w = vShape.z;
  float core = (0.25 + 1.35 * w * w) * scale;
  float line = 1.0 - smoothstep(core - 0.7, core + 0.9, dist);
  float glow = exp(-dist / (vShape.w * 0.24)) * (1.0 - smoothstep(vShape.w * 0.6, vShape.w, dist));
  // as it dies the channel breaks into beads
  float bead = uFade < 0.7 ? mix(smoothstep(0.25, 0.75, hash12(floor((a + d * t) / (9.0 * scale)))), 1.0, uFade) : 1.0;
  vec3 col = vec3(0.82, 0.88, 1.0) * line * (4.0 + 11.0 * w) * bead + vec3(0.55, 0.66, 1.0) * glow * (0.25 + 0.95 * w * w);
  outColor = vec4(col * uFade, 0.0);
}
`);

// A bird is two triangles: wings that beat, seen as a flat shape facing the lens.
export const BIRD_VS = vertex(PIXEL + `
layout(location = 0) in vec4 aPosPhase;
out vec4 vColor;
out float vZ;
void main() {
  int wing = gl_VertexID / 3, k = gl_VertexID % 3;
  float sideSign = wing == 0 ? -1.0 : 1.0;
  vec3 P = aPosPhase.xyz;
  float z = dot(P - uCamPos.xyz, uCamFwd.xyz);
  float span = max(0.62, pixelSize(z) * 6.0 * uScreen.y / 1080.0);
  float beat = sin(aPosPhase.w);
  vec2 q = k == 0 ? vec2(0.0, 0.11) : k == 1 ? vec2(0.0, -0.1) : vec2(sideSign * (0.5 - 0.07 * abs(beat)), 0.3 * beat);
  vec3 pos = P + uCamRight.xyz * q.x * span + uCamUp.xyz * q.y * span;
  vec3 d = P - uCamPos.xyz;
  float dist = length(d);
  float clear = airClear(d / dist, dist);
  vColor = vec4(mix(airColor(d / dist), vec3(0.008, 0.008, 0.01), clear), 0.92);
  vZ = z;
  gl_Position = uViewProjNJ * vec4(pos, 1.0);
}
`);

export const BIRD_FS = fragment(SCENE_Z + `
in vec4 vColor;
in float vZ;
out vec4 outColor;
void main() {
  if (sceneZ() < vZ - 0.5) discard;
  outColor = vec4(vColor.rgb * vColor.a, vColor.a);
}
`);
