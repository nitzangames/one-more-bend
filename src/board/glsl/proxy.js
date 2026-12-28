// Layout proxies: flat-coloured boxes, cones and blobs standing in for trees, walls and props.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';

export const PROXY_VS = vertex(`
layout(location = 0) in vec3 aPos;      // unit shape: x, z in -0.5..0.5, y 0..1
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 iPosYaw;   // x, y, z, compass yaw
layout(location = 3) in vec4 iSize;     // width, height, length, colour
out vec3 vWorld;
out vec3 vN;
flat out float vColour;
void main() {
  vec3 right = vec3(cos(iPosYaw.w), 0.0, sin(iPosYaw.w));
  vec3 back = vec3(-sin(iPosYaw.w), 0.0, cos(iPosYaw.w)); // shape z points back, keeping the winding
  vec3 q = aPos * iSize.xyz;
  vec3 n = aNormal / max(iSize.xyz, vec3(0.01));
  vWorld = iPosYaw.xyz + right * q.x + vec3(0.0, q.y, 0.0) + back * q.z;
  vN = right * n.x + vec3(0.0, n.y, 0.0) + back * n.z;
  vColour = iSize.w;
  gl_Position = uPassViewProj * vec4(vWorld, 1.0);
}
`);

export const PROXY_FS = fragment(LIGHTING + `
in vec3 vWorld;
in vec3 vN;
flat in float vColour;
out vec4 outColor;
// stone, wood, white, slate, red, dark, broadleaf, conifer, wall
const vec3 COLOURS[9] = vec3[9](vec3(0.16, 0.14, 0.11), vec3(0.09, 0.055, 0.03), vec3(0.55, 0.55, 0.52),
  vec3(0.06, 0.065, 0.08), vec3(0.3, 0.02, 0.015), vec3(0.02), vec3(0.035, 0.065, 0.018), vec3(0.012, 0.032, 0.014),
  vec3(0.11, 0.1, 0.08));
void main() {
  vec3 col = shadeSurface(COLOURS[int(vColour + 0.5)], normalize(vN), 0.85, 0.0, 1.0, 0.0, vWorld);
  outColor = vec4(col, 1.0);
}
`);
