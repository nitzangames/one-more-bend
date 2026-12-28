// Planar reflection for the lakes and streams: terrain and trees drawn mirrored in y = 0 at half
// resolution, sampled by the terrain shader where it paints water (glsl/terrain.js). Skipped while
// no flooded ground is on screen. The sky is not drawn here: where the mirror is empty the water
// reads the sky map.
import { PASS_REFLECT } from '../enums.js';
import { bindTexture, createFramebuffer, createTarget, UNITS } from './gl.js';
import { uploadPass } from './frame.js';
import { setFrustum, sphereVisible } from './frustum.js';

const BLOCK = 96, NO_BLOCK = -2147483648;
const HALF_DIAG = 68; // of a block, seen from above

export function initWater() {
  return { color: null, depth: null, fbo: null, w: 0, h: 0, planes: new Float64Array(16), viewProj: new Float32Array(16) };
}

export function resizeWater(gl, res, w, h) {
  if (res.color) {
    gl.deleteTexture(res.color);
    gl.deleteTexture(res.depth);
    gl.deleteFramebuffer(res.fbo);
  }
  res.w = Math.max(2, w >> 1);
  res.h = Math.max(2, h >> 1);
  res.color = createTarget(gl, gl.RGBA16F, res.w, res.h);
  res.depth = createTarget(gl, gl.DEPTH_COMPONENT32F, res.w, res.h, { filter: gl.NEAREST });
  res.fbo = createFramebuffer(gl, [res.color], res.depth);
}

// Is any block with ground below the water on screen and near enough to matter?
export function waterInView(res, gd, balance, viewProj) {
  const reach = balance.render.reflectReach;
  setFrustum(res.planes, viewProj);
  for (let s = 0; s < 1024; s++) {
    if (gd.blockMinY[s] >= -0.1 || gd.blockX[s] === NO_BLOCK) continue;
    const x = (gd.blockX[s] + 0.5) * BLOCK, z = (gd.blockZ[s] + 0.5) * BLOCK;
    const dx = x - gd.camX, dz = z - gd.camZ;
    if (dx * dx + dz * dz < reach * reach && sphereVisible(res.planes, x, 0, z, HALF_DIAG)) return true;
  }
  return false;
}

// Clears the mirror and leaves it bound, with the pass matrix mirrored in the water plane. Draw the
// PASS_REFLECT modules between this and endReflection.
export function beginReflection(gl, res, fr) {
  // the mirror must not sit on a unit while it is written
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, null);
  bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
  gl.viewport(0, 0, res.w, res.h);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.GREATER);
  gl.depthMask(true);
  gl.clearDepth(0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const m = res.viewProj;
  m.set(fr.viewProj);
  // world y -> -y, which also turns every triangle's winding over
  m[4] = -m[4]; m[5] = -m[5]; m[6] = -m[6]; m[7] = -m[7];
  uploadPass(gl, fr, m, PASS_REFLECT, 0);
  gl.enable(gl.CULL_FACE);
  gl.frontFace(gl.CW);
}

export function endReflection(gl) {
  gl.frontFace(gl.CCW);
}

// for the terrain shader in the main pass
export function bindReflection(gl, res) {
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, res.color);
  bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, res.depth);
}
