// Transparent effects: particles, rain, lightning and birds. Reads the particle, bolt and bird
// arrays of gd into preallocated vertex buffers and draws them over the finished image.
import { bindTexture, createFramebuffer, createProgram, uniform, UNITS } from './gl.js';
import {
  BIRD_FS, BIRD_VS, BOLT_FS, BOLT_VS, PARTICLE_FS, PARTICLE_VS, RAIN_FS, RAIN_VS,
} from './glsl/fx.js';

const PART_FLOATS = 10;

// A vertex array of one instanced buffer. attrs: [location, size, offset in floats].
function instanced(gl, buffer, stride, attrs, vao = gl.createVertexArray()) {
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [at, size, offset] of attrs) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  return vao;
}

function dynamic(gl, bytes) {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
  return b;
}

export function init(gl, balance) {
  const parts = new Float32Array(balance.particles * PART_FLOATS);
  const partBuf = dynamic(gl, parts.byteLength);
  const boltBuf = dynamic(gl, balance.boltPoints * 12);
  const widthBuf = dynamic(gl, balance.boltPoints * 4);
  const birds = new Float32Array(balance.birds * 4);
  const birdBuf = dynamic(gl, birds.byteLength);
  const boltVao = instanced(gl, boltBuf, 6, [[0, 3, 0], [1, 3, 3]]);
  instanced(gl, widthBuf, 2, [[2, 2, 0]], boltVao);
  return {
    parts, partBuf, boltBuf, widthBuf, birds, birdBuf, boltVao,
    partVao: instanced(gl, partBuf, PART_FLOATS, [[0, 4, 0], [1, 4, 4], [2, 2, 8]]),
    birdVao: instanced(gl, birdBuf, 4, [[0, 4, 0]]),
    emptyVao: gl.createVertexArray(),
    particle: createProgram(gl, 'particles', PARTICLE_VS, PARTICLE_FS),
    rain: createProgram(gl, 'rain', RAIN_VS, RAIN_FS),
    bolt: createProgram(gl, 'bolt', BOLT_VS, BOLT_FS),
    bird: createProgram(gl, 'bird', BIRD_VS, BIRD_FS),
    uBox: null, uFade: null, fbo: null, target: null,
  };
}

export function link(gl, res, balance) {
  res.uBox = uniform(gl, res.rain, 'uBox');
  res.uFade = uniform(gl, res.bolt, 'uFade');
  gl.useProgram(res.rain.p);
  const box = balance.render.rainBox;
  gl.uniform3f(res.uBox, box[0], box[1], box[2]);
}

// The framebuffer on the image the effects draw over (made again whenever that image is).
export function resize(gl, res, target) {
  if (res.fbo) gl.deleteFramebuffer(res.fbo);
  res.target = target;
  res.fbo = createFramebuffer(gl, [target], null);
}

function uploadParticles(gl, res, gd) {
  const d = res.parts;
  for (let i = 0, at = 0; i < gd.partCount; i++, at += PART_FLOATS) {
    d[at] = gd.partX[i]; d[at + 1] = gd.partY[i]; d[at + 2] = gd.partZ[i]; d[at + 3] = gd.partSize[i];
    d[at + 4] = gd.partVX[i]; d[at + 5] = gd.partVY[i]; d[at + 6] = gd.partVZ[i];
    d[at + 7] = 1 - gd.partLife[i] / gd.partMaxLife[i];
    d[at + 8] = gd.partKind[i]; d[at + 9] = gd.partSeed[i];
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, res.partBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, gd.partCount * PART_FLOATS);
}

// depth: the scene depth texture; w, h: size of the target.
export function draw(gl, res, gd, balance, depth, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
  gl.viewport(0, 0, w, h);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  // the alpha channel of the image is the car mask: leave it
  gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, depth);

  if (gd.birdCount > 0) {
    const d = res.birds;
    for (let i = 0; i < gd.birdCount; i++) {
      d[i * 4] = gd.birdX[i]; d[i * 4 + 1] = gd.birdY[i]; d[i * 4 + 2] = gd.birdZ[i]; d[i * 4 + 3] = gd.birdPhase[i];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, res.birdBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, gd.birdCount * 4);
    gl.useProgram(res.bird.p);
    gl.bindVertexArray(res.birdVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, gd.birdCount);
  }

  if (gd.boltCount > 0 && gd.boltAlpha > 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, res.boltBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, gd.boltPts, 0, gd.boltCount * 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.widthBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, gd.boltW, 0, gd.boltCount);
    gl.blendEquation(gl.MAX);
    gl.useProgram(res.bolt.p);
    gl.uniform1f(res.uFade, gd.boltAlpha);
    gl.bindVertexArray(res.boltVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, gd.boltCount >> 1);
    gl.blendEquation(gl.FUNC_ADD);
  }

  if (gd.partCount > 0) {
    uploadParticles(gl, res, gd);
    gl.useProgram(res.particle.p);
    gl.bindVertexArray(res.partVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, gd.partCount);
  }

  const drops = Math.floor(Math.min(1, gd.rainFall) * balance.render.rainDrops);
  if (drops > 0) {
    gl.useProgram(res.rain.p);
    gl.bindVertexArray(res.emptyVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops);
  }

  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
}
