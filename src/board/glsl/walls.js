// Dry-stone walls: instanced stones near the camera, and a ribbon that is the dark heart of the wall
// there and the whole textured wall far off.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';
import { MAT_ROCK, MAT_STONE, WALL_PARAPET, WALL_RUBBLE_DARK } from '../../enums.js';

// stones give way to the ribbon between these distances, stone by stone
export const RIBBON_NEAR = 118, RIBBON_FAR = 150;

const HASH = `
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
`;

// colour of a piece of masonry before its own variation
const STONE_COLOUR = `
uniform sampler2DArray uMatAlbedo;
uniform sampler3D uNoise3D;

// p: metres in the stone's own frame, n: its normal there
vec3 stoneColour(vec3 p, vec3 n, vec3 world, float style, float up, float gain, out float rough) {
  vec3 an = abs(n);
  vec2 uv = an.y > max(an.x, an.z) ? p.xz : an.x > an.z ? p.zy : p.xy;
  vec3 tex = texture(uMatAlbedo, vec3(uv * 0.55, ${MAT_STONE}.0)).rgb;
  vec3 grit = texture(uMatAlbedo, vec3(uv * 1.3 + 0.37, ${MAT_ROCK}.0)).rgb;
  float grain = luma(grit) / 0.12;
  vec3 alb = mix(vec3(luma(tex)), tex, 0.5) * mix(1.0, clamp(grain, 0.4, 1.8), 0.6);
  alb *= uStone.rgb * gain;
  // the parapet is an older, browner sandstone, blotched dark
  if (style == ${WALL_PARAPET}.0) alb *= vec3(0.9, 0.9, 0.74) * mix(0.6, 1.15, smoothstep(0.34, 0.68, texture(uNoise3D, world * 1.7).r));
  vec4 big = textureLod(uNoise3D, world * 0.11, 0.0);
  float fine = texture(uNoise3D, world * 0.9).g;
  // pale lichen rosettes and, where water sits, moss
  float lichen = smoothstep(0.62, 0.74, texture(uNoise3D, world * 0.47).r + (fine - 0.5) * 0.5);
  alb = mix(alb, vec3(0.2, 0.21, 0.15) * uStone.rgb, lichen * 0.55 * (style == ${WALL_PARAPET}.0 ? 0.5 : 1.0));
  float moss = smoothstep(0.0, 0.25, up * 0.62 + (big.b - 0.5) * 1.5 + (fine - 0.5) * 0.6 - 0.75 + uStone.w);
  alb = mix(alb, vec3(0.036, 0.055, 0.012) * (0.6 + fine), moss * min(1.0, uStone.w * 2.2));
  float wet = uWeather.y;
  alb *= 1.0 - 0.34 * wet;
  rough = mix(0.92, 0.55, wet * (1.0 - moss));
  return alb;
}
`;

export const STONE_VS = vertex(HASH + `
layout(location = 0) in vec3 aCore;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 iPos;  // centre, length along the wall
layout(location = 3) in vec4 iSize; // height, depth, yaw, seed
uniform vec4 uLod; // nearest, farthest distance drawn by this mesh; 1 rounded
uniform sampler2D uHeightNear;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vLocalN;
out vec3 vData; // contact shade, style, colour of this stone
void main() {
  float style = floor(iSize.w * 0.5);
  bool cope = mod(floor(iSize.w), 2.0) > 0.5;
  float rnd = fract(iSize.w);
  vec3 r = hash33(vec3(rnd * 61.7, rnd * 13.1 + 0.3, style));
  // every stone changes level of detail at its own distance
  float dist = distance(iPos.xz, uCamPos.xz) + (r.x - 0.5) * 14.0;
  if (dist < uLod.x || dist >= uLod.y) { gl_Position = vec4(0.0); return; }
  bool parapet = style == ${WALL_PARAPET}.0;
  vec3 size = vec3(iPos.w, iSize.xy), half_ = size * 0.5;
  float rad = uLod.z * min(parapet ? 0.022 : 0.034, min(half_.x, min(half_.y, half_.z)) * 0.8);
  vec3 p = aCore * (half_ - rad) + aNormal * rad;
  // no two stones are the same block: push the surface about, corners most
  vec3 j = hash33(aCore * 7.3 + uLod.z * aNormal * 3.1 + rnd * 91.0) - 0.5;
  p += j * (parapet ? vec3(0.02, 0.016, 0.02) : vec3(0.075, 0.03, 0.06));
  // some stand proud of the face, some are set back
  if (!parapet && !cope) p.z += (r.x - 0.5) * 0.06;
  vec3 n = aNormal;
  if (!parapet) {
    p.y *= 1.0 + (r.y - 0.5) * 0.4 * aCore.x;
    float roll = (r.z - 0.5) * 0.12;
    p.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p.xy;
  }
  if (cope) {
    // a slab on edge, leaning on its neighbour: the saw tooth along the top
    float lean = 0.62 + (r.y - 0.5) * 0.4;
    p.x *= 1.0 - 0.45 * max(aCore.y, 0.0) * (0.4 + r.x);
    p.z *= 1.0 - 0.32 * max(aCore.y, 0.0) * r.z;
    mat2 m = mat2(cos(lean), -sin(lean), sin(lean), cos(lean));
    p.xy = m * p.xy;
    n.xy = m * n.xy;
  }
  float yaw = iSize.z;
  vec3 fwd = vec3(sin(yaw), 0.0, -cos(yaw)), right = vec3(cos(yaw), 0.0, sin(yaw));
  vec3 world = iPos.xyz + fwd * p.x + vec3(0.0, p.y, 0.0) + right * p.z;
  float ground = textureLod(uHeightNear, iPos.xz / 3072.0, 0.0).r;
  float ao = mix(0.35, 1.0, smoothstep(-0.05, 0.45, world.y - ground));
  ao *= 0.66 + 0.34 * smoothstep(-1.0, 0.5, aCore.y);
  float gain = 0.5 + 0.95 * r.z * r.z + 0.35 * r.y * r.y;
  if (cope) gain *= 1.35;
  vWorld = world;
  vNormal = fwd * n.x + vec3(0.0, n.y, 0.0) + right * n.z;
  vLocal = p + r * 7.0;
  vLocalN = n;
  vData = vec3(ao, style, gain);
  gl_Position = uPassViewProj * vec4(world, 1.0);
}
`);

export const STONE_FS = fragment(LIGHTING + STONE_COLOUR + `
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vLocalN;
in vec3 vData;
out vec4 outColor;
void main() {
  // half the facet of the mesh, half the round of the bevel
  vec3 flat_ = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 N = normalize(mix(normalize(vNormal), flat_, 0.72));
  float dist = distance(vWorld, uCamPos.xyz);
  float style = floor(vData.y + 0.5), gain = vData.z;
  if (style == ${WALL_PARAPET}.0) gain = mix(gain, 1.0, 0.1) * 0.85;
  else if (style == ${WALL_RUBBLE_DARK}.0) gain = 0.12 + gain * gain * 0.62;
  float rough;
  vec3 alb = stoneColour(vLocal, vLocalN, vWorld, style, N.y, gain, rough);
  // pits and seams of the face
  vec4 pit = texture(uNoise3D, vLocal * 2.3);
  N = normalize(N + (pit.rgb - 0.5) * 0.7 * (1.0 - smoothstep(12.0, 50.0, dist)));
  float ao = vData.x * (0.75 + 0.5 * pit.a);
  outColor = vec4(shadeSurface(alb, N, rough, 0.0, ao, 0.0, vWorld), 1.0);
}
`);

export const RIBBON_VS = vertex(`
layout(location = 0) in vec4 aFoot;  // x, ground y, z, wall height
layout(location = 1) in vec4 aCross; // unit across x, z; metres along; corner (0..3, +4 for no wall)
out vec3 vWorld;
out vec4 vWall; // metres along, above ground, present, style code
out float vTop;
uniform float uStyleScale;
void main() {
  float corner = mod(aCross.w, 4.0);
  float present = mod(floor(aCross.w / 4.0), 2.0) > 0.5 ? 0.0 : 1.0;
  float style = floor(aCross.w / 8.0);
  float side = corner < 1.5 ? -1.0 : 1.0;
  bool top = corner > 0.5 && corner < 2.5;
  float dist = distance(aFoot.xz, uCamPos.xz);
  float far = smoothstep(${RIBBON_NEAR}.0, ${RIBBON_FAR}.0, dist);
  bool parapet = style == ${WALL_PARAPET}.0;
  float width = mix(0.1, parapet ? 0.19 : 0.22, far);
  float h = aFoot.w - mix(parapet ? 0.34 : 0.26, -uStyleScale, far);
  // far off, the coarse ground can stand above the wall's true foot: lift it as the road is lifted
  float lift = smoothstep(150.0, 450.0, dist) * 0.4 + max(dist - 450.0, 0.0) * 0.0025;
  float up = top ? h : -0.7;
  vec3 world = vec3(aFoot.x + aCross.x * side * width, aFoot.y + up + lift, aFoot.z + aCross.y * side * width);
  vWorld = world;
  vWall = vec4(aCross.z, up, present, style);
  vTop = aFoot.w - mix(0.26, 0.0, far);
  gl_Position = uPassViewProj * vec4(world, 1.0);
}
`);

export const RIBBON_FS = fragment(LIGHTING + STONE_COLOUR + HASH + `
in vec3 vWorld;
in vec4 vWall;
in float vTop;
out vec4 outColor;
void main() {
  if (vWall.z < 0.999) discard;
  float dist = distance(vWorld.xz, uCamPos.xz);
  float far = smoothstep(${RIBBON_NEAR}.0, ${RIBBON_FAR}.0, dist);
  float style = floor(vWall.w + 0.5), u = vWall.x, v = vWall.y;
  vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  bool isTop = N.y > 0.7;
  bool parapet = style == ${WALL_PARAPET}.0;
  // the ragged cope (merlons on a parapet), while a tooth is still wider than a pixel
  if (!isTop && far > 0.0) {
    float period = parapet ? 0.84 : 0.42;
    float detail = sat(1.0 - fwidth(u) / period * 1.4);
    float tooth = parapet ? step(0.66, fract(u / period)) * 0.3 : fract(u / period) * 0.16;
    if (v > vTop - tooth * detail * far) discard;
  }
  // coursed stones drawn on: mortar shadows and a tone for each
  float row = floor(v / 0.2), cell = u / 0.38 + row * 0.41;
  float detail = sat(1.0 - fwidth(v) / 0.2 * 1.6);
  vec3 r = hash33(vec3(floor(cell), row, style));
  float joint = max(smoothstep(0.62, 0.95, abs(fract(v / 0.2) * 2.0 - 1.0)), smoothstep(0.75, 0.97, abs(fract(cell) * 2.0 - 1.0)));
  float gain = mix(1.05, (0.7 + 0.7 * r.x) * (1.0 - 0.6 * joint), detail);
  if (parapet) gain *= 0.85;
  else if (style == ${WALL_RUBBLE_DARK}.0) gain *= 0.8;
  // near by, this is only what shows in the gaps between stones
  gain *= mix(0.3, 1.0, far);
  float rough;
  vec3 alb = stoneColour(vec3(u, v, 0.0), vec3(0.0, 0.0, 1.0), vWorld, style, isTop ? 1.0 : 0.0, gain, rough);
  if (dot(N, uCamPos.xyz - vWorld) < 0.0) N = -N;
  float ao = mix(0.45, 1.0, smoothstep(-0.05, 0.4, v));
  outColor = vec4(shadeSurface(alb, N, rough, 0.0, ao, 0.0, vWorld), 1.0);
}
`);
