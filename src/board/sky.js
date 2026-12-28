// Environment map of the sky (lighting and reflections) and the background behind the world.
import { bindTexture, createFramebuffer, createProgram, createTexture, uniform, UNITS } from './gl.js';
import { FULLSCREEN_VS } from './glsl/common.js';
import { SKY_ENV_FS, SKY_FS } from './glsl/sky.js';

const W = 512, H = 256;

export function initSky(gl) {
  const env = createTexture(gl, gl.TEXTURE_2D, gl.RGBA16F, W, H, 1, { mip: true });
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  return {
    env, fbo: createFramebuffer(gl, [env], null),
    envProg: createProgram(gl, 'skyEnv', FULLSCREEN_VS, SKY_ENV_FS),
    bg: createProgram(gl, 'sky', FULLSCREEN_VS, SKY_FS),
    uClipZ: null,
  };
}

export function linkSky(gl, res) {
  res.uClipZ = uniform(gl, res.bg, 'uClipZ');
}

export function drawSkyEnv(gl, res) {
  // the map is about to be written, so it must not sit on the unit lit programs read
  bindTexture(gl, UNITS.uSkyEnv, gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
  gl.viewport(0, 0, W, H);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(res.envProg.p);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  bindTexture(gl, UNITS.uSkyEnv, gl.TEXTURE_2D, res.env);
  gl.generateMipmap(gl.TEXTURE_2D);
}

// Fills whatever the world left untouched (depth still at the far value).
export function drawSky(gl, res) {
  gl.useProgram(res.bg.p);
  gl.uniform1f(res.uClipZ, gl.zeroToOne ? 0 : -1);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.GEQUAL);
  gl.depthMask(false);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthMask(true);
}
