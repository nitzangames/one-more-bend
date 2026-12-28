// Sagging wires: a camera-facing ribbon never thinner than about a pixel, fading instead.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';

export const WIRE_SEGMENTS = 16;

export const WIRE_VS = vertex(`
layout(location = 0) in vec4 iFrom; // end, sag
layout(location = 1) in vec4 iTo;   // end, radius
out vec3 vWorld;
out float vAlpha;
void main() {
  float t = float(gl_VertexID >> 1) / ${WIRE_SEGMENTS}.0, side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec3 p = mix(iFrom.xyz, iTo.xyz, t);
  p.y -= 4.0 * iFrom.w * t * (1.0 - t);
  vec3 along = iTo.xyz - iFrom.xyz;
  along.y += 4.0 * iFrom.w * (2.0 * t - 1.0);
  vec3 to = uCamPos.xyz - p;
  vec3 across = normalize(cross(along, to));
  float pixel = 2.0 * uCamUp.w * length(to) / uScreen.y;
  float half_ = max(iTo.w, 0.62 * pixel);
  vWorld = p + across * side * half_;
  vAlpha = clamp(iTo.w / half_ * 1.5, 0.12, 1.0);
  gl_Position = uPassViewProj * vec4(vWorld, 1.0);
}
`);

export const WIRE_FS = fragment(LIGHTING + `
in vec3 vWorld;
in float vAlpha;
out vec4 outColor;
void main() {
  vec3 col = shadeSurface(vec3(0.012, 0.012, 0.012), normalize(uCamPos.xyz - vWorld), 0.6, 0.0, 1.0, 0.0, vWorld);
  outColor = vec4(col, vAlpha);
}
`);
