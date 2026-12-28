// TAA, motion blur, bloom and the final grade to the canvas.
import { bindTexture, createFramebuffer, createProgram, createTarget, uniform, UNITS } from './gl.js';
import { FULLSCREEN_VS } from './glsl/common.js';
import { DOWN_FS, FINAL_FS, MOTION_FS, TAA_FS, UP_FS } from './glsl/post.js';

const MIPS = 6;

export function initPost(gl) {
  return {
    taa: createProgram(gl, 'taa', FULLSCREEN_VS, TAA_FS),
    motion: createProgram(gl, 'motion', FULLSCREEN_VS, MOTION_FS),
    down: createProgram(gl, 'bloomDown', FULLSCREEN_VS, DOWN_FS),
    up: createProgram(gl, 'bloomUp', FULLSCREEN_VS, UP_FS),
    final: createProgram(gl, 'final', FULLSCREEN_VS, FINAL_FS),
    uTaa: null, uBlur: null, uDownTexel: null, uUpTexel: null, uBloomNorm: null,
    w: 0, h: 0,
    history: [null, null], historyFbo: [null, null], blurred: null, blurredFbo: null,
    mips: new Array(MIPS).fill(null), mipFbo: new Array(MIPS).fill(null),
    mipW: new Int32Array(MIPS), mipH: new Int32Array(MIPS),
    cur: 0,
  };
}

export function linkPost(gl, res) {
  res.uTaa = uniform(gl, res.taa, 'uTaa');
  res.uBlur = uniform(gl, res.motion, 'uBlur');
  res.uDownTexel = uniform(gl, res.down, 'uTexel');
  res.uUpTexel = uniform(gl, res.up, 'uTexel');
  res.uBloomNorm = uniform(gl, res.final, 'uBloomNorm');
}

export function resizePost(gl, res, w, h) {
  for (const t of [...res.history, res.blurred, ...res.mips]) if (t) gl.deleteTexture(t);
  for (const f of [...res.historyFbo, res.blurredFbo, ...res.mipFbo]) if (f) gl.deleteFramebuffer(f);
  res.w = w; res.h = h;
  for (let i = 0; i < 2; i++) {
    res.history[i] = createTarget(gl, gl.RGBA16F, w, h);
    res.historyFbo[i] = createFramebuffer(gl, [res.history[i]], null);
  }
  res.blurred = createTarget(gl, gl.RGBA16F, w, h);
  res.blurredFbo = createFramebuffer(gl, [res.blurred], null);
  for (let i = 0; i < MIPS; i++) {
    res.mipW[i] = Math.max(1, w >> (i + 1));
    res.mipH[i] = Math.max(1, h >> (i + 1));
    res.mips[i] = createTarget(gl, gl.fullFloat ? gl.R11F_G11F_B10F : gl.RGBA16F, res.mipW[i], res.mipH[i]);
    res.mipFbo[i] = createFramebuffer(gl, [res.mips[i]], null);
  }
}

function full(gl, prog, fbo, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.useProgram(prog.p);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// Returns the antialiased texture (also next frame's history).
export function drawTaa(gl, res, hdr, depth, balance, reset) {
  const r = balance.render;
  const prev = res.cur;
  res.cur = 1 - res.cur;
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(res.taa.p);
  gl.uniform3f(res.uTaa, r.taaBlend, r.taaGamma, reset ? 1 : 0);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, hdr);
  bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, res.history[prev]);
  bindTexture(gl, UNITS.uTex2, gl.TEXTURE_2D, depth);
  full(gl, res.taa, res.historyFbo[res.cur], res.w, res.h);
  return res.history[res.cur];
}

// scale turns one frame of motion into the shutter's worth, so frame rate does not change the look
export function drawMotionBlur(gl, res, src, depth, balance, dt) {
  const r = balance.render;
  gl.useProgram(res.motion.p);
  gl.uniform2f(res.uBlur, dt > 0 ? Math.min(r.shutter / dt, 3) : 0, r.maxBlur * res.w);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, src);
  bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, depth);
  full(gl, res.motion, res.blurredFbo, res.w, res.h);
  return res.blurred;
}

export function drawBloom(gl, res, src) {
  gl.useProgram(res.down.p);
  for (let i = 0; i < MIPS; i++) {
    const w = i === 0 ? res.w : res.mipW[i - 1], h = i === 0 ? res.h : res.mipH[i - 1];
    gl.useProgram(res.down.p);
    gl.uniform3f(res.uDownTexel, 1 / w, 1 / h, i === 0 ? 1 : 0);
    bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, i === 0 ? src : res.mips[i - 1]);
    full(gl, res.down, res.mipFbo[i], res.mipW[i], res.mipH[i]);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = MIPS - 2; i >= 0; i--) {
    gl.useProgram(res.up.p);
    gl.uniform3f(res.uUpTexel, 1 / res.mipW[i + 1], 1 / res.mipH[i + 1], 0);
    bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, res.mips[i + 1]);
    full(gl, res.up, res.mipFbo[i], res.mipW[i], res.mipH[i]);
  }
  gl.disable(gl.BLEND);
}

export function drawFinal(gl, res, src, canvasW, canvasH) {
  gl.useProgram(res.final.p);
  gl.uniform1f(res.uBloomNorm, 1 / MIPS);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, src);
  bindTexture(gl, UNITS.uTex1, gl.TEXTURE_2D, res.mips[0]);
  full(gl, res.final, null, canvasW, canvasH);
}
