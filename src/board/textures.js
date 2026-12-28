// Procedural textures, generated on the GPU at load: two noise volumes and twelve materials.
import { MAT_COUNT } from '../enums.js';
import { createFramebuffer, createProgram, createTexture, uniform, bindTexture, UNITS } from './gl.js';
import { FULLSCREEN_VS } from './glsl/common.js';
import { MATERIAL_FS, NOISE2D_FS, NOISE3D_FS, NORMAL_FS, VIEW_FS } from './glsl/textures.js';

// height strength and base roughness per material layer
const SHAPE = [
  [2.2, 0.9], [2.2, 0.88], [3.2, 0.85], [2.6, 0.72], [3.5, 0.82], [4.0, 0.8],
  [3.0, 0.86], [1.0, 0.9], [2.4, 0.55], [4.0, 0.92], [1.6, 0.8], [2.4, 0.93],
];

export function initTextures(gl) {
  return {
    material: createProgram(gl, 'material', FULLSCREEN_VS, MATERIAL_FS),
    normal: createProgram(gl, 'matNormal', FULLSCREEN_VS, NORMAL_FS),
    noise2: createProgram(gl, 'noise2D', FULLSCREEN_VS, NOISE2D_FS),
    noise3: createProgram(gl, 'noise3D', FULLSCREEN_VS, NOISE3D_FS),
    view: createProgram(gl, 'texView', FULLSCREEN_VS, VIEW_FS),
    noise2D: null, noise3D: null, albedo: null, normalArr: null, viewMat: null,
  };
}

function pass(gl, w, h) {
  gl.viewport(0, 0, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

export function generateTextures(gl, res, size) {
  const repeat = { wrap: gl.REPEAT, mip: true, aniso: 8 };
  res.noise2D = createTexture(gl, gl.TEXTURE_2D, gl.RGBA8, 512, 512, 1, repeat);
  res.noise3D = createTexture(gl, gl.TEXTURE_3D, gl.RGBA8, 64, 64, 64, { wrap: gl.REPEAT, mip: true });
  res.albedo = createTexture(gl, gl.TEXTURE_2D_ARRAY, gl.SRGB8_ALPHA8, size, size, MAT_COUNT, repeat);
  res.normalArr = createTexture(gl, gl.TEXTURE_2D_ARRAY, gl.RGBA8, size, size, MAT_COUNT, repeat);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);

  gl.useProgram(res.noise2.p);
  const fbo2 = createFramebuffer(gl, [res.noise2D], null);
  pass(gl, 512, 512);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.useProgram(res.noise3.p);
  const slice = uniform(gl, res.noise3, 'uSlice');
  for (let z = 0; z < 64; z++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, res.noise3D, 0, z);
    gl.uniform1f(slice, (z + 0.5) / 64);
    pass(gl, 64, 64);
  }

  gl.useProgram(res.material.p);
  const mat = uniform(gl, res.material, 'uMat');
  for (let m = 0; m < MAT_COUNT; m++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, res.albedo, 0, m);
    gl.uniform1i(mat, m);
    pass(gl, size, size);
  }

  // the normal pass reads the albedo array, so the array being written must not be bound with it
  bindTexture(gl, UNITS.uMatAlbedo, gl.TEXTURE_2D_ARRAY, res.albedo);
  bindTexture(gl, UNITS.uMatNormal, gl.TEXTURE_2D_ARRAY, null);
  bindTexture(gl, 15, gl.TEXTURE_2D_ARRAY, null);
  gl.useProgram(res.normal.p);
  const nmat = uniform(gl, res.normal, 'uMat'), shape = uniform(gl, res.normal, 'uShape');
  for (let m = 0; m < MAT_COUNT; m++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, res.normalArr, 0, m);
    gl.uniform1i(nmat, m);
    gl.uniform2f(shape, SHAPE[m][0] * (size / 1024), SHAPE[m][1]);
    pass(gl, size, size);
  }
  gl.deleteFramebuffer(fbo);
  gl.deleteFramebuffer(fbo2);

  bindTexture(gl, 15, gl.TEXTURE_2D, res.noise2D);
  gl.generateMipmap(gl.TEXTURE_2D);
  bindTexture(gl, 15, gl.TEXTURE_3D, res.noise3D);
  gl.generateMipmap(gl.TEXTURE_3D);
  bindTexture(gl, 15, gl.TEXTURE_2D_ARRAY, res.albedo);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  bindTexture(gl, 15, gl.TEXTURE_2D_ARRAY, res.normalArr);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  bindTexture(gl, 15, gl.TEXTURE_2D_ARRAY, null);
  res.viewMat = uniform(gl, res.view, 'uMat');
}

export function bindMaterialTextures(gl, res) {
  bindTexture(gl, UNITS.uNoise2D, gl.TEXTURE_2D, res.noise2D);
  bindTexture(gl, UNITS.uNoise3D, gl.TEXTURE_3D, res.noise3D);
  bindTexture(gl, UNITS.uMatAlbedo, gl.TEXTURE_2D_ARRAY, res.albedo);
  bindTexture(gl, UNITS.uMatNormal, gl.TEXTURE_2D_ARRAY, res.normalArr);
}

// ?tex=N: layer N (12 = the 2D noise) on screen
export function viewTexture(gl, res, layer) {
  bindMaterialTextures(gl, res);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(res.view.p);
  gl.uniform1i(res.viewMat, layer);
  pass(gl, gl.drawingBufferWidth, gl.drawingBufferHeight);
}
