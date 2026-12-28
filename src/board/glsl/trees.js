// Trees and bushes: instanced leaf-card meshes near the car, camera-facing impostors beyond, and the
// pass that renders those impostors from the meshes at load. All three light leaves the same way.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';
import { LEAF_LIGHT, WIND } from './grass.js';

const FADE = `
// Level of detail cross-fade. fade >= 0 keeps the pixels whose noise is below it, fade < 0 the
// complement of 1 + fade, so the two levels of one tree never overlap and never leave a hole.
void crossFade(float fade) {
  float n = ignFrame(gl_FragCoord.xy);
  if (fade >= 0.0 ? n >= fade : n < 1.0 + fade) discard;
}
`;

// species colour over the atlas, varied tree by tree
const TINT = `
vec3 treeTint(float species, float t) {
  // oak, birch, spruce, juniper, gorse, hawthorn
  vec3 c = species < 0.5 ? vec3(0.86, 0.9, 0.86) : species < 1.5 ? vec3(0.58, 0.68, 0.74) : species < 2.5 ? vec3(0.75, 0.86, 0.95)
    : species < 3.5 ? vec3(0.8, 0.9, 0.92) : species < 4.5 ? vec3(0.9, 0.88, 0.8) : vec3(0.88, 0.88, 0.74);
  // some crowns are yellower, some darker
  return c * (0.74 + 0.52 * fract(t * 7.13)) * mix(vec3(0.9, 1.0, 1.12), vec3(1.22, 1.06, 0.74), fract(t * 3.71));
}
// what the light of the mood does to a crown
vec3 leafColour(vec3 a, float species, float t) {
  vec3 c = a * treeTint(species, t);
  c *= mix(vec3(1.0), vec3(0.72, 0.96, 1.34), uLeaf.z);
  return mix(vec3(luma(c)), c, uLeaf.y) * uLeaf.x;
}
`;

const MESH_IN = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aData; // material, occlusion, sway, phase
`;

export const TREE_VS = vertex(LIGHTING + WIND + MESH_IN + `
layout(location = 4) in vec4 iPos;  // foot x, y, z, scale
layout(location = 5) in vec4 iData; // yaw, tint, fade, species
out vec3 vWorld;
out vec3 vN;
out vec2 vUv;
flat out float vMat;
out float vAo;
flat out float vFade;
flat out vec2 vKind; // species, tint

void main() {
  float c = cos(iData.x), s = sin(iData.x);
  mat3 turn = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
  vec3 local = turn * aPos * iPos.w;
  vec3 P = iPos.xyz + local;
  // the whole crown leans with the gusts, the outer twigs further, and the leaves flutter
  vec2 wind = windAt(iPos.xz, iData.y);
  float sway = aData.z;
  P.xz += wind * sway * (0.12 + 0.012 * local.y);
  P.y -= dot(wind, wind) * sway * 0.03;
  float t = uCamPos.w;
  if (aData.x > 1.5) {
    float f = sin(uDrift2.x + aData.w * 37.0 + dot(local, vec3(2.1, 1.3, 1.7)));
    P += vec3(0.6, 0.5, 0.4) * (f * 0.045 * (0.25 + uWeather.z) * sway);
  } else {
    P.xz += wind * sin(t * 1.7 + aData.w * 6.28) * sway * 0.03;
  }
  vWorld = P;
  vN = turn * aNormal;
  vUv = aUv;
  vMat = aData.x;
  vAo = aData.y;
  vFade = iData.z;
  vKind = vec2(iData.w, iData.y);
  gl_Position = uPassViewProj * vec4(P, 1.0);
}
`);

export const TREE_FS = fragment(LIGHTING + LEAF_LIGHT + FADE + TINT + `
uniform sampler2D uFoliageAlbedo;
uniform sampler2D uFoliageNormal;
in vec3 vWorld;
in vec3 vN;
in vec2 vUv;
flat in float vMat;
in float vAo;
flat in float vFade;
flat in vec2 vKind;
out vec4 outColor;

void main() {
  if (uPassInfo.x > 1.5 && vWorld.y < uPassInfo.z) discard; // under water, in the mirror
  crossFade(vFade);
  vec3 N = normalize(vN);
  vec3 albedo;
  float trans = 0.0;
  if (vMat > 1.5) {
    vec4 t = texture(uFoliageAlbedo, vUv);
    if (t.a < 0.42 + (ignFrame(gl_FragCoord.xy) - 0.5) * 0.2) discard;
    vec3 tilt = texture(uFoliageNormal, vUv).xyz;
    // the leaf's own tilt, laid into the view plane
    N = normalize(N + (uCamRight.xyz * (tilt.x * 2.0 - 1.0) + uCamUp.xyz * (tilt.y * 2.0 - 1.0)) * 0.55);
    albedo = leafColour(t.rgb, vKind.x, vKind.y);
    trans = tilt.z * 0.75;
  } else if (vMat > 0.5) {
    // silver birch: white bark, dark scars
    float scar = step(0.62, texture(uNoise2D, vec2(vUv.x * 0.6, vUv.y * 0.55)).g + texture(uNoise2D, vUv * vec2(1.0, 2.3)).a * 0.3);
    albedo = mix(vec3(0.34, 0.33, 0.29), vec3(0.035, 0.03, 0.026), scar);
  } else {
    float grain = texture(uNoise2D, vec2(vUv.x * 1.5, vUv.y * 0.18)).g;
    albedo = vec3(0.062, 0.045, 0.031) * (0.45 + 1.3 * grain);
  }
  // foliage is never a solid caster: some sun always finds its way down through a crown
  float shadow = mix(trans > 0.0 ? 0.24 : 0.0, 1.0, shadowFactor(vWorld, N));
  paintLit = 0.25;
  outColor = vec4(albedo * leafLight(vWorld, N, vAo, trans, shadow), 1.0);
}
`);

export const TREE_SHADOW_FS = fragment(`
uniform sampler2D uFoliageAlbedo;
in vec2 vUv;
flat in float vMat;
void main() {
  if (vMat > 1.5 && texture(uFoliageAlbedo, vUv).a < 0.4) discard;
}
`);

// --- impostors -----------------------------------------------------------------------------------

export const IMPOSTOR_VIEWS = 8;

// renders one view of a mesh into an impostor cell; positions are in the tree's own space
export const BAKE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aData;
uniform vec4 uView; // azimuth, half width, height, unused
out vec3 vN;
out vec2 vUv;
flat out float vMat;
out float vAo;
void main() {
  vec3 to = vec3(sin(uView.x), 0.0, cos(uView.x)), right = vec3(cos(uView.x), 0.0, -sin(uView.x));
  vN = aNormal;
  vUv = aUv;
  vMat = aData.x;
  vAo = aData.y;
  gl_Position = vec4(dot(aPos, right) / uView.y, aPos.y / uView.z * 2.0 - 1.0, 0.5 - 0.5 * dot(aPos, to) / (uView.y * 2.0 + 4.0), 1.0);
}
`;

export const BAKE_FS = `#version 300 es
precision highp float;
uniform sampler2D uFoliageAlbedo;
in vec3 vN;
in vec2 vUv;
flat in float vMat;
in float vAo;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outData;
void main() {
  vec3 albedo;
  if (vMat > 1.5) {
    vec4 t = texture(uFoliageAlbedo, vUv);
    if (t.a < 0.42) discard;
    albedo = t.rgb;
  } else if (vMat > 0.5) albedo = vec3(0.26, 0.25, 0.22);
  else albedo = vec3(0.055, 0.04, 0.028);
  outColor = vec4(albedo, 1.0);
  outData = vec4(normalize(vN) * 0.5 + 0.5, vAo);
}
`;

export const IMPOSTOR_VS = vertex(LIGHTING + WIND + `
uniform vec2 uKind[${16}]; // height, half width per tree kind
layout(location = 4) in vec4 iPos;  // foot x, y, z, scale
layout(location = 5) in vec4 iData; // yaw, tint, fade, kind + species / 8
out vec3 vWorld;
out vec2 vCell;
flat out vec3 vView;   // lower view, upper view, blend
flat out float vLayer;
flat out float vFade;
flat out vec2 vKind;
flat out vec2 vTurn;   // cos, sin of the tree's yaw

void main() {
  int kind = int(floor(iData.w));
  vec2 size = uKind[kind] * iPos.w;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // in the shadow maps the card faces the sun instead of the camera
  vec3 to = uPassInfo.x > 0.5 && uPassInfo.x < 1.5 ? uSunDir.xyz : uCamPos.xyz - (iPos.xyz + vec3(0.0, size.x * 0.5, 0.0));
  vec2 flat2 = normalize(to.xz + vec2(1e-5, 0.0));
  float c = cos(iData.x), s = sin(iData.x);
  // the camera's bearing in the tree's own space
  vec2 own = vec2(c * flat2.x + s * flat2.y, -s * flat2.x + c * flat2.y);
  float view = atan(own.x, own.y) / TAU * ${IMPOSTOR_VIEWS.toFixed(1)};
  float low = floor(view);
  vView = vec3(mod(low, ${IMPOSTOR_VIEWS.toFixed(1)}), mod(low + 1.0, ${IMPOSTOR_VIEWS.toFixed(1)}), view - low);
  vec3 right = vec3(flat2.y, 0.0, -flat2.x);
  float above = sat(to.y / max(length(to), 0.1));
  vec3 up = normalize(vec3(-flat2.x * above * 0.7, 1.0, -flat2.y * above * 0.7));
  vec3 P = iPos.xyz + right * ((corner.x - 0.5) * 2.0 * size.y) + up * (corner.y * size.x);
  P.xz += windAt(iPos.xz, iData.y) * (corner.y * corner.y * 0.22);
  vWorld = P;
  vCell = corner;
  vLayer = float(kind);
  vFade = iData.z;
  vKind = vec2(floor(fract(iData.w) * 8.0 + 0.5), iData.y);
  vTurn = vec2(c, s);
  gl_Position = uPassViewProj * vec4(P, 1.0);
}
`);

const SAMPLE_IMPOSTOR = `
uniform mediump sampler2DArray uImpostorAlbedo;
in vec3 vWorld;
in vec2 vCell;
flat in vec3 vView;
flat in float vLayer;
flat in float vFade;
flat in vec2 vKind;
flat in vec2 vTurn;

// picks one of the two views either side of the bearing, per pixel, for TAA to blend
vec3 cellUv() {
  float view = ignFrame(gl_FragCoord.yx + 17.0) < vView.z ? vView.y : vView.x;
  vec2 cell = vec2(mod(view, 4.0), floor(view / 4.0));
  return vec3((cell + clamp(vCell, 0.004, 0.996)) * vec2(0.25, 0.5), vLayer);
}
// alpha, lifted on small mips so distant crowns do not thin away
float coverage(float a) {
  vec2 d = fwidth(vCell) * float(textureSize(uImpostorAlbedo, 0).y / 2); // texels of one view
  return a * (1.0 + 0.1 * clamp(log2(max(d.x, d.y)), 0.0, 4.0));
}
`;

export const IMPOSTOR_FS = fragment(LIGHTING + LEAF_LIGHT + FADE + TINT + SAMPLE_IMPOSTOR + `
uniform mediump sampler2DArray uImpostorNormal;
out vec4 outColor;
void main() {
  if (uPassInfo.x > 1.5 && vWorld.y < uPassInfo.z) discard;
  crossFade(vFade);
  vec3 at = cellUv();
  vec4 t = texture(uImpostorAlbedo, at);
  if (coverage(t.a) < 0.45) discard;
  vec4 nd = texture(uImpostorNormal, at);
  vec3 n = nd.xyz * 2.0 - 1.0;
  vec3 N = normalize(vec3(vTurn.x * n.x - vTurn.y * n.z, n.y, vTurn.y * n.x + vTurn.x * n.z));
  // the edge colour is mixed with the clear colour: undo it
  vec3 albedo = leafColour(t.rgb, vKind.x, vKind.y);
  float shadow = shadowFactor(vWorld, N);
  paintLit = 0.25;
  outColor = vec4(albedo * leafLight(vWorld, N, nd.a, 0.55, shadow), 1.0);
}
`);

export const IMPOSTOR_SHADOW_FS = fragment(SAMPLE_IMPOSTOR + `
void main() {
  if (coverage(texture(uImpostorAlbedo, cellUv()).a) < 0.45) discard;
}
`);
