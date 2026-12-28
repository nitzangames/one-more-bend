// Impostors: every tree kind photographed from eight bearings at load into two texture arrays
// (colour + coverage, normal + occlusion), one layer per kind, four cells by two.
import { createProgram, uniform, UNITS } from './gl.js';
import { BAKE_FS, BAKE_VS, IMPOSTOR_VIEWS } from './glsl/trees.js';

export function init(gl) {
  return { bake: createProgram(gl, 'impostorBake', BAKE_VS, BAKE_FS), albedo: null, normal: null };
}

function array(gl, internal, levels, w, h, layers) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, internal, w, h, layers);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

// meshes: { vao, ranges: [{ first, count }], size: Float32Array of (height, half width) per kind,
// colour: mean leaf colour per kind }
// cell: one view's size in texels
export function render(gl, res, meshes, atlas, CELL) {
  const kinds = meshes.ranges.length;
  const W = CELL * 4, H = CELL * 2, LEVELS = Math.log2(CELL) - 3;
  res.albedo = array(gl, gl.SRGB8_ALPHA8, LEVELS, W, H, kinds);
  res.normal = array(gl, gl.RGBA8, LEVELS, W, H, kinds);

  const msaa = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
  const buffers = [gl.SRGB8_ALPHA8, gl.RGBA8, gl.DEPTH_COMPONENT24].map((internal, i) => {
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, internal, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i === 2 ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, rb);
    return rb;
  });
  const fbo = gl.createFramebuffer();

  gl.useProgram(res.bake.p);
  const view = uniform(gl, res.bake, 'uView');
  gl.activeTexture(gl.TEXTURE0 + UNITS.uFoliageAlbedo);
  gl.bindTexture(gl.TEXTURE_2D, atlas.albedo);
  gl.bindVertexArray(meshes.vao);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);
  gl.depthMask(true);
  for (let k = 0; k < kinds; k++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, W, H);
    gl.clearBufferfv(gl.COLOR, 0, [meshes.colour[k * 3], meshes.colour[k * 3 + 1], meshes.colour[k * 3 + 2], 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.8, 0.5, 0.7]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    for (let v = 0; v < IMPOSTOR_VIEWS; v++) {
      gl.viewport((v % 4) * CELL, Math.floor(v / 4) * CELL, CELL, CELL);
      gl.uniform4f(view, v / IMPOSTOR_VIEWS * Math.PI * 2, meshes.size[k * 2 + 1], meshes.size[k * 2], 0);
      gl.drawElements(gl.TRIANGLES, meshes.ranges[k].count, gl.UNSIGNED_INT, meshes.ranges[k].first * 4);
    }
    [res.albedo, res.normal].forEach((tex, i) => {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, k);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    });
  }
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.activeTexture(gl.TEXTURE15);
  for (const tex of [res.albedo, res.normal]) {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteFramebuffer(msaa);
  for (const rb of buffers) gl.deleteRenderbuffer(rb);
}
