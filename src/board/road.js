// Draws the live track samples as a ribbon. Sample data goes to the GPU only as samples appear.
import { PASS_SHADOW, SURF_STRIDE, TRACK_BRIDGE } from '../enums.js';
import { bindTexture, createProgram, createTexture, uniform, UNITS } from './gl.js';
import { ROAD_FS, ROAD_VS } from './glsl/road.js';

const ROW = 1024, TEXELS = 3; // samples per texture row, texels per sample
const NEAR_BACK = 50, NEAR_AHEAD = 90, ACROSS = 14;

// grid of `along` x ACROSS quads, x = 0..1 along the segment, y = -1..1 across
function grid(gl, along) {
  const verts = new Float32Array((along + 1) * (ACROSS + 1) * 2);
  const idx = new Uint16Array(along * ACROSS * 6);
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= ACROSS; i++) {
      verts[(j * (ACROSS + 1) + i) * 2] = j / along;
      verts[(j * (ACROSS + 1) + i) * 2 + 1] = (i / ACROSS) * 2 - 1;
    }
  }
  let k = 0;
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < ACROSS; i++) {
      const a = j * (ACROSS + 1) + i, b = a + ACROSS + 1;
      // counter-clockwise seen from above: across is rightwards, along is forwards
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = b;
      idx[k++] = a + 1; idx[k++] = b + 1; idx[k++] = b;
    }
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: idx.length };
}

export function initRoad(gl, gd, balance) {
  const rows = balance.road.cap / ROW;
  return {
    near: grid(gl, 4), far: grid(gl, 1),
    data: createTexture(gl, gl.TEXTURE_2D, gl.RGBA32F, ROW * TEXELS, rows, 1, { filter: gl.NEAREST }),
    mirror: new Float32Array(ROW * TEXELS * rows * 4),
    dirty: new Uint8Array(rows),
    head: 0, rebase: 0, full: true,
    main: createProgram(gl, 'road', ROAD_VS, ROAD_FS),
    uRange: null,
  };
}

export function linkRoad(gl, res, balance) {
  res.uRange = uniform(gl, res.main, 'uRange');
  gl.useProgram(res.main.p);
  gl.uniform1f(uniform(gl, res.main, 'uCrown'), balance.road.crown);
}

export function updateRoad(gl, res, gd, balance) {
  const mask = balance.road.cap - 1;
  let from = res.head;
  if (res.full || res.rebase !== gd.rebaseCount || gd.trackHead < res.head || from < gd.trackTail) from = gd.trackTail;
  res.full = false;
  res.rebase = gd.rebaseCount;
  res.head = gd.trackHead;
  const m = res.mirror;
  for (let id = from; id < gd.trackHead; id++) {
    const i = id & mask, o = i * TEXELS * 4;
    m[o] = gd.trackX[i]; m[o + 1] = gd.trackY[i]; m[o + 2] = gd.trackZ[i]; m[o + 3] = gd.trackHalfW[i];
    m[o + 4] = gd.trackS[i] % 12288; m[o + 5] = gd.trackFlags[i] & TRACK_BRIDGE ? 1 : 0;
    m[o + 6] = gd.trackHeading[i]; m[o + 7] = 0;
    for (let c = 0; c < SURF_STRIDE; c++) m[o + 8 + c] = gd.trackSurf[i * SURF_STRIDE + c];
    res.dirty[i >> 10] = 1;
  }
  for (let r = 0; r < res.dirty.length; r++) {
    if (!res.dirty[r]) continue;
    res.dirty[r] = 0;
    gl.activeTexture(gl.TEXTURE15);
    gl.bindTexture(gl.TEXTURE_2D, res.data);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, ROW * TEXELS, 1, gl.RGBA, gl.FLOAT, m, r * ROW * TEXELS * 4);
  }
}

function segments(gl, res, gd, mesh, from, to) {
  if (to <= from) return;
  gl.uniform3i(res.uRange, from, gd.trackTail, gd.trackHead);
  gl.bindVertexArray(mesh.vao);
  gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0, to - from);
}

export function drawRoad(gl, res, gd, balance, pass) {
  if (pass === PASS_SHADOW) return; // the ground under it casts the same shadow
  gl.useProgram(res.main.p);
  bindTexture(gl, UNITS.uTex0, gl.TEXTURE_2D, res.data);
  const first = gd.trackTail + 1, last = gd.trackHead - 2;
  const a = Math.max(first, gd.carTrackIdx - NEAR_BACK), b = Math.min(last, gd.carTrackIdx + NEAR_AHEAD);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1, 4); // reverse-Z: positive pulls towards the camera
  segments(gl, res, gd, res.near, a, b);
  segments(gl, res, gd, res.far, first, a);
  segments(gl, res, gd, res.far, Math.max(b, first), last);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindVertexArray(null);
}
