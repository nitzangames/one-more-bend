// Stand-in car: a few boxes so scale and composition can be judged. Alpha 0 marks the car.
import { fragment, vertex } from './common.js';
import { LIGHTING } from './lighting.js';

export const CAR_VS = vertex(`
uniform mat4 uModel;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aMat;
out vec3 vWorld;
out vec3 vN;
flat out float vMat;
void main() {
  vec4 p = uModel * vec4(aPos, 1.0);
  vWorld = p.xyz;
  vN = mat3(uModel) * aNormal;
  vMat = aMat;
  gl_Position = uPassViewProj * p;
}
`);

export const CAR_FS = fragment(LIGHTING + `
in vec3 vWorld;
in vec3 vN;
flat in float vMat;
out vec4 outColor;
void main() {
  // body, green skirt, glass, rubber, tail lamp
  vec3 alb = vMat < 0.5 ? vec3(0.55, 0.55, 0.5) : vMat < 1.5 ? vec3(0.025, 0.06, 0.03) : vMat < 2.5 ? vec3(0.008) : vMat < 3.5 ? vec3(0.012) : vec3(0.12, 0.004, 0.004);
  float rough = vMat < 1.5 ? 0.35 : vMat < 2.5 ? 0.08 : vMat < 3.5 ? 0.85 : 0.2;
  vec3 col = shadeSurface(alb, normalize(vN), rough, 0.0, 1.0, 0.0, vWorld);
  if (vMat > 3.5) col += vec3(1.0, 0.012, 0.006) * min(uTailL.w, 1.2) * 1.4;
  outColor = vec4(col, 0.0);
}
`);
