// Ambient occlusion and volumetric fog at half resolution, composited over the opaque scene.
import { bindTexture, createFramebuffer, createProgram, createTarget, uniform, UNITS } from './gl.js';
import { FULLSCREEN_VS } from './glsl/common.js';
import { AOBLUR_FS, COMPOSITE_FS, FOG_FS, HALFZ_FS, SSAO_FS } from './glsl/fog.js';

export function initFog(gl) {
  return {
    halfZ: createProgram(gl, 'halfZ', FULLSCREEN_VS, HALFZ_FS),
    ssao: createProgram(gl, 'ssao', FULLSCREEN_VS, SSAO_FS),
    blur: createProgram(gl, 'aoBlur', FULLSCREEN_VS, AOBLUR_FS),
    fog: createProgram(gl, 'fog', FULLSCREEN_VS, FOG_FS),
    composite: createProgram(gl, 'composite', FULLSCREEN_VS, COMPOSITE_FS),
    uSteps: null, uReach: null, occlusion: true,
    w: 0, h: 0,
    zTex: null, aoTex: null, aoBlurTex: null, fogTex: null, hdr: null,
    zFbo: null, aoFbo: null, aoBlurFbo: null, fogFbo: null, hdrFbo: null,
  };
}

export function linkFog(gl, res, balance) {
  res.uSteps = uniform(gl, res.fog, 'uSteps');
  res.uReach = uniform(gl, res.fog, 'uReach');
  gl.useProgram(res.fog.p);
  gl.uniform2i(res.uSteps, balance.render.fogSteps, 0);
  gl.uniform1f(res.uReach, balance.render.fogReach);
  res.occlusion = balance.render.ssao;
}

export function resizeFog(gl, res, w, h) {
  for (const k of ['zTex', 'aoTex', 'aoBlurTex', 'fogTex', 'hdr']) if (res[k]) gl.deleteTexture(res[k]);
  for (const k of ['zFbo', 'aoFbo', 'aoBlurFbo', 'fogFbo', 'hdrFbo']) if (res[k]) gl.deleteFramebuffer(res[k]);
  const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), near = { filter: gl.NEAREST };
  res.w = w; res.h = h;
  res.zTex = createTarget(gl, gl.fullFloat ? gl.R32F : gl.R16F, hw, hh, near);
  res.aoTex = createTarget(gl, gl.R8, hw, hh);
  res.aoBlurTex = createTarget(gl, gl.R8, hw, hh);
  res.fogTex = createTarget(gl, gl.RGBA16F, hw, hh);
  res.hdr = createTarget(gl, gl.RGBA16F, w, h);
  res.zFbo = createFramebuffer(gl, [res.zTex], null);
  res.aoFbo = createFramebuffer(gl, [res.aoTex], null);
  res.aoBlurFbo = createFramebuffer(gl, [res.aoBlurTex], null);
  res.fogFbo = createFramebuffer(gl, [res.fogTex], null);
  res.hdrFbo = createFramebuffer(gl, [res.hdr], null);
}

function full(gl, prog, fbo, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.useProgram(prog.p);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// scene colour + depth in, fogged HDR out (res.hdr)
export function drawFog(gl, res, color, depth) {
  const hw = Math.ceil(res.w / 2), hh = Math.ceil(res.h / 2);
  gl.disable(gl.DEPTH_TEST);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, depth);
  full(gl, res.halfZ, res.zFbo, hw, hh);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, res.zTex);
  if (res.occlusion) full(gl, res.ssao, res.aoFbo, hw, hh);
  full(gl, res.fog, res.fogFbo, hw, hh);
  if (res.occlusion) {
    bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, res.aoTex);
    bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, res.zTex);
    full(gl, res.blur, res.aoBlurFbo, hw, hh);
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.aoBlurFbo);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, color);
  bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, depth);
  bindTexture(gl, UNITS.uTex2, gl.TEXTURE_2D, res.aoBlurTex);
  bindTexture(gl, UNITS.uTex3, gl.TEXTURE_2D, res.fogTex);
  bindTexture(gl, UNITS.uTex4, gl.TEXTURE_2D, res.zTex);
  full(gl, res.composite, res.hdrFbo, res.w, res.h);
}
