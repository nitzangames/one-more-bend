// The foliage atlas: the drawings of foliageShapes.js rendered once at load into an albedo (alpha =
// leaf) and a normal / translucency texture, 2048 square. Albedo mips keep each cell's coverage, or
// distant leaves would thin away to nothing under the alpha test.
import { createProgram } from './gl.js';
import { BACKGROUND, buildShapes, CELL, CELLS, STRIDE } from './foliageShapes.js';

const SIZE = CELL * CELLS; // of the drawings; the textures may be smaller by a power of two
export const CUTOFF = 0.42; // alpha test threshold the coverage is kept for

const VS = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec3 aData; // tilt x, y, translucency
out vec3 vColor;
out vec3 vData;
void main() {
  vColor = aColor;
  vData = aData;
  gl_Position = vec4(aPos / ${SIZE.toFixed(1)} * 2.0 - 1.0, 0.0, 1.0);
}
`;
const FS = `#version 300 es
precision highp float;
uniform float uAlpha;
in vec3 vColor;
in vec3 vData;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outData;
void main() {
  outColor = vec4(vColor, uAlpha);
  outData = vec4(vData.xy * 0.5 + 0.5, vData.z, uAlpha);
}
`;

const VIEW_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;
const VIEW_FS = `#version 300 es
precision highp float;
uniform sampler2D uFoliageAlbedo;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 t = texture(uFoliageAlbedo, vUv * vec2(16.0 / 9.0, 1.0));
  vec2 c = step(0.5, fract(vUv * vec2(16.0 / 9.0, 1.0) * 16.0));
  vec3 back = vec3(0.35 + 0.1 * abs(c.x - c.y));
  outColor = vec4(pow(mix(back, t.rgb * 2.0, t.a), vec3(1.0 / 2.2)), 1.0);
}
`;

export function init(gl) {
  return { prog: createProgram(gl, 'foliageAtlas', VS, FS), view: createProgram(gl, 'foliageView', VIEW_VS, VIEW_FS), albedo: null, normal: null };
}

// debug (?tex=20): the atlas on screen
export function view(gl, res, unit) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(res.view.p);
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, res.albedo);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function texture(gl, internal, size, levels) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, levels, internal, size, size);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels - 1);
  if (gl.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.aniso, 4);
  return t;
}

function toLinear(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function toByte(c) {
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
}

// Scales the alpha of one cell of a mip so that the share of texels passing the cutoff is `target`.
function keepCoverage(px, size, x0, y0, n, target, hist) {
  hist.fill(0);
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) hist[px[(y * size + x) * 4 + 3]]++;
  let sum = 0, t = 255;
  const want = target * n * n;
  while (t > 1 && sum + hist[t] < want) sum += hist[t--];
  const s = Math.min(4, (CUTOFF * 255) / t);
  if (s <= 1) return;
  for (let y = y0; y < y0 + n; y++) {
    for (let x = x0; x < x0 + n; x++) {
      const o = (y * size + x) * 4 + 3;
      px[o] = Math.min(255, px[o] * s);
    }
  }
}

// Box filtered mips in linear light, colour weighted by alpha, coverage restored cell by cell.
function uploadMips(gl, tex, base, full, levels) {
  const across = full / CELLS; // one cell, texels
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) lut[i] = toLinear(i);
  const hist = new Uint32Array(256);
  const target = new Float32Array(CELLS * CELLS);
  for (let c = 0; c < target.length; c++) {
    const x0 = (c % CELLS) * across, y0 = Math.floor(c / CELLS) * across;
    let n = 0;
    for (let y = y0; y < y0 + across; y++) for (let x = x0; x < x0 + across; x++) if (base[(y * full + x) * 4 + 3] > CUTOFF * 255) n++;
    target[c] = n / (across * across);
  }
  gl.bindTexture(gl.TEXTURE_2D, tex);
  let src = base, size = full;
  for (let level = 1; level < levels; level++) {
    const half = size >> 1, cell = half / CELLS;
    const dst = new Uint8Array(half * half * 4);
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const a = (y * 2 * size + x * 2) * 4, b = a + 4, c = a + size * 4, d = c + 4;
        const wa = src[a + 3], wb = src[b + 3], wc = src[c + 3], wd = src[d + 3], w = wa + wb + wc + wd;
        const o = (y * half + x) * 4;
        for (let k = 0; k < 3; k++) {
          const v = w > 0
            ? (lut[src[a + k]] * wa + lut[src[b + k]] * wb + lut[src[c + k]] * wc + lut[src[d + k]] * wd) / w
            : (lut[src[a + k]] + lut[src[b + k]] + lut[src[c + k]] + lut[src[d + k]]) / 4;
          dst[o + k] = toByte(v);
        }
        dst[o + 3] = w / 4;
      }
    }
    const kept = dst.slice();
    for (let c = 0; c < target.length; c++) {
      keepCoverage(kept, half, (c % CELLS) * cell, Math.floor(c / CELLS) * cell, cell, target[c], hist);
    }
    gl.texSubImage2D(gl.TEXTURE_2D, level, 0, 0, half, half, gl.RGBA, gl.UNSIGNED_BYTE, kept);
    src = dst;
    size = half;
  }
}

// size: of the two textures
export function generate(gl, res, size) {
  const shapes = buildShapes();
  const shrink = size / SIZE, cell = CELL * shrink, levels = Math.log2(size) - 3; // down to 4 px a cell
  gl.activeTexture(gl.TEXTURE15);
  res.albedo = texture(gl, gl.SRGB8_ALPHA8, size, levels);
  res.normal = texture(gl, gl.RGBA8, size, levels);

  // multisampled targets so thin needles and blades keep soft coverage
  const msaa = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
  const buffers = [gl.SRGB8_ALPHA8, gl.RGBA8].map((internal, i) => {
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, internal, size, size);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, rb);
    return rb;
  });
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.viewport(0, 0, size, size);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);

  // background: the mean colour of each cell, fully transparent
  gl.enable(gl.SCISSOR_TEST);
  for (let c = 0; c < CELLS * CELLS; c++) {
    gl.scissor((c % CELLS) * cell, Math.floor(c / CELLS) * cell, cell, cell);
    gl.clearBufferfv(gl.COLOR, 0, [...BACKGROUND[c], 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.5, 0.7, 0]);
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, shapes.data, gl.STATIC_DRAW);
  [[0, 2, 0], [1, 3, 8], [2, 3, 20]].forEach(([at, n, off]) => {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, gl.FLOAT, false, STRIDE * 4, off);
  });
  gl.useProgram(res.prog.p);
  gl.uniform1f(gl.getUniformLocation(res.prog.p, 'uAlpha'), 1);
  for (let c = 0; c < CELLS * CELLS; c++) {
    gl.scissor((c % CELLS) * cell + 2, Math.floor(c / CELLS) * cell + 2, cell - 4, cell - 4);
    gl.drawArrays(gl.TRIANGLES, shapes.first[c], shapes.count[c]);
  }
  gl.disable(gl.SCISSOR_TEST);
  gl.bindVertexArray(null);

  const fbo = gl.createFramebuffer();
  [res.albedo, res.normal].forEach((tex, i) => {
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa);
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
    gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  });
  gl.bindTexture(gl.TEXTURE_2D, res.normal);
  gl.generateMipmap(gl.TEXTURE_2D);

  const base = new Uint8Array(size * size * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, res.albedo, 0);
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, base);
  uploadMips(gl, res.albedo, base, size, levels);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteFramebuffer(msaa);
  for (const rb of buffers) gl.deleteRenderbuffer(rb);
  gl.deleteBuffer(buf);
  gl.deleteVertexArray(vao);
}
