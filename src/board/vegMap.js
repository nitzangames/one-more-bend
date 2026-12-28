// A top-down map of where plants may not stand, redrawn round the camera: R = metres beyond the edge
// of the nearest road, (v * 6 - 2), G = under a wall or a building. The blade and card shaders read
// it, so nothing grows through the tarmac or the stonework.
import { WALL_NONE } from '../enums.js';
import { createFramebuffer, createProgram, createTexture, uniform } from './gl.js';
import { VEGMAP_FS, VEGMAP_VS } from './glsl/grass.js';

const SIZE = 1024;
export const VEG_METRES = 256;
const SNAP = 16;          // the window moves in steps, so it is redrawn only now and then
const REACH = 200;        // track samples either side of the car
const WALL_HALF = 0.3;
const MAX_VERTS = (REACH * 2) * 24 + 4096;

export function init(gl) {
  const tex = createTexture(gl, gl.TEXTURE_2D, gl.RG8, SIZE, SIZE, 1);
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  const data = new Float32Array(MAX_VERTS * 3);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return {
    tex, fbo: createFramebuffer(gl, [tex], null), vao, buf, data, count: 0,
    prog: createProgram(gl, 'vegMap', VEGMAP_VS, VEGMAP_FS), uWin: null,
    x0: NaN, z0: NaN, head: -1, propHead: -1, epoch: -1, rebase: -1,
  };
}

export function link(gl, res) {
  res.uWin = uniform(gl, res.prog, 'uWin');
}

function vert(res, x, z, v) {
  const o = res.count * 3;
  res.data[o] = x;
  res.data[o + 1] = z;
  res.data[o + 2] = v;
  res.count++;
}

function quad(res, ax, az, av, bx, bz, bv, cx, cz, cv, dx, dz, dv) {
  if (res.count + 6 > MAX_VERTS) return;
  vert(res, ax, az, av); vert(res, bx, bz, bv); vert(res, cx, cz, cv);
  vert(res, cx, cz, cv); vert(res, bx, bz, bv); vert(res, dx, dz, dv);
}

// two quads per segment, centre to 4 m beyond each edge: the value rises linearly with distance
function addRoad(res, gd, balance, i, j) {
  const hi = gd.trackHalfW[i], hj = gd.trackHalfW[j];
  const ri = Math.cos(gd.trackHeading[i]), si = Math.sin(gd.trackHeading[i]);
  const rj = Math.cos(gd.trackHeading[j]), sj = Math.sin(gd.trackHeading[j]);
  const x = gd.trackX[i], z = gd.trackZ[i], u = gd.trackX[j], w = gd.trackZ[j];
  const ci = (2 - hi) / 6, cj = (2 - hj) / 6;
  for (let side = -1; side <= 1; side += 2) {
    const li = side * (hi + 4), lj = side * (hj + 4);
    quad(res, x, z, ci, x + ri * li, z + si * li, 1, u, w, cj, u + rj * lj, w + sj * lj, 1);
  }
}

function addWall(res, gd, i, j, side) {
  if (gd.wallSegStyle[i * 2 + side] === WALL_NONE || gd.wallSegStyle[j * 2 + side] === WALL_NONE) return;
  const ri = Math.cos(gd.trackHeading[i]), si = Math.sin(gd.trackHeading[i]);
  const rj = Math.cos(gd.trackHeading[j]), sj = Math.sin(gd.trackHeading[j]);
  const a = gd.wallSegLat[i * 2 + side], b = gd.wallSegLat[j * 2 + side];
  quad(res,
    gd.trackX[i] + ri * (a - WALL_HALF), gd.trackZ[i] + si * (a - WALL_HALF), 1,
    gd.trackX[i] + ri * (a + WALL_HALF), gd.trackZ[i] + si * (a + WALL_HALF), 1,
    gd.trackX[j] + rj * (b - WALL_HALF), gd.trackZ[j] + sj * (b - WALL_HALF), 1,
    gd.trackX[j] + rj * (b + WALL_HALF), gd.trackZ[j] + sj * (b + WALL_HALF), 1);
}

function addProp(res, gd, balance, i) {
  const list = balance.props.parts[gd.propType[i]], k = gd.propScale[i];
  const s = Math.sin(gd.propYaw[i]), c = Math.cos(gd.propYaw[i]);
  for (let p = 0; p < list.length; p++) {
    const q = list[p];
    if ((q[1] - q[4] / 2) * k >= balance.props.headroom) continue;
    const x = gd.propX[i] + (c * q[0] + s * q[2]) * k, z = gd.propZ[i] + (s * q[0] - c * q[2]) * k;
    const hx = (q[3] / 2) * k + 0.12, hz = (q[5] / 2) * k + 0.12;
    // the prop's own axes: x across (c, s), z along (s, -c)
    quad(res, x - c * hx - s * hz, z - s * hx + c * hz, 1, x + c * hx - s * hz, z + s * hx + c * hz, 1,
      x - c * hx + s * hz, z - s * hx - c * hz, 1, x + c * hx + s * hz, z + s * hx - c * hz, 1);
  }
}

export function update(gl, res, gd, balance) {
  const x0 = Math.round(gd.camX / SNAP) * SNAP - VEG_METRES / 2;
  const z0 = Math.round(gd.camZ / SNAP) * SNAP - VEG_METRES / 2;
  if (x0 === res.x0 && z0 === res.z0 && res.head === gd.trackHead && res.propHead === gd.propHead
    && res.epoch === gd.worldEpoch && res.rebase === gd.rebaseCount) return;
  res.x0 = x0; res.z0 = z0; res.head = gd.trackHead; res.propHead = gd.propHead;
  res.epoch = gd.worldEpoch; res.rebase = gd.rebaseCount;

  const mask = balance.road.cap - 1;
  const a = Math.max(gd.trackTail, gd.carTrackIdx - REACH), b = Math.min(gd.trackHead - 1, gd.carTrackIdx + REACH);
  res.count = 0;
  for (let id = a; id < b; id++) addRoad(res, gd, balance, id & mask, (id + 1) & mask);
  const roadVerts = res.count;
  for (let id = a; id < b; id++) {
    addWall(res, gd, id & mask, (id + 1) & mask, 0);
    addWall(res, gd, id & mask, (id + 1) & mask, 1);
  }
  const pmask = balance.props.cap - 1;
  for (let id = gd.propTail; id < gd.propHead; id++) {
    const i = id & pmask;
    if (Math.abs(gd.propX[i] - x0 - VEG_METRES / 2) > VEG_METRES || Math.abs(gd.propZ[i] - z0 - VEG_METRES / 2) > VEG_METRES) continue;
    addProp(res, gd, balance, i);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
  gl.viewport(0, 0, SIZE, SIZE);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(1, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (res.count > 0) {
    gl.useProgram(res.prog.p);
    gl.uniform3f(res.uWin, x0, z0, 1 / VEG_METRES);
    gl.bindVertexArray(res.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, res.data, 0, res.count * 3);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    gl.colorMask(true, false, false, false);
    gl.drawArrays(gl.TRIANGLES, 0, roadVerts);
    gl.blendEquation(gl.MAX);
    gl.colorMask(false, true, false, false);
    if (res.count > roadVerts) gl.drawArrays(gl.TRIANGLES, roadVerts, res.count - roadVerts);
    gl.colorMask(true, true, true, true);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
