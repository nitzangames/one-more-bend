// Debug layout layer (?proxy=1): boxes, cones and blobs where the trees, walls and props will stand.
import * as E from '../enums.js';
import { sampleHeight } from '../logic/terrain.js';
import { liftPart } from '../logic/footprint.js';
import { createProgram } from './gl.js';
import { PROXY_FS, PROXY_VS } from './glsl/proxy.js';
import { TERRAIN_SHADOW_FS } from './glsl/terrain.js';

const STRIDE = 8, SHAPES = 3; // shapes: box, cone, blob
const CAP = [6000, 14000, 14000];
const BROADLEAF = 6, CONIFER = 7, WALL = 8;
const REACH = 1800;

function cube(out) {
  for (let axis = 0; axis < 3; axis++) {
    for (const s of [-1, 1]) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const corner = (a, b) => {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[axis] = s * 0.5; p[u] = a * 0.5; p[v] = b * 0.5; n[axis] = s;
        out.push(p[0], p[1] + 0.5, p[2], n[0], n[1], n[2]);
      };
      corner(-1, -1); corner(s, -s); corner(1, 1);
      corner(-1, -1); corner(1, 1); corner(-s, s);
    }
  }
}

// A surface of revolution through [radius, height] rings, wound outwards.
function lathe(out, rings, sides) {
  for (let r = 0; r + 1 < rings.length; r++) {
    const [r0, y0] = rings[r], [r1, y1] = rings[r + 1];
    const slope = (r0 - r1) / (y1 - y0 || 1e-3);
    for (let k = 0; k < sides; k++) {
      const a = k / sides * Math.PI * 2, b = (k + 1) / sides * Math.PI * 2;
      const vert = (t, radius, y) => {
        const len = Math.hypot(1, slope);
        out.push(Math.cos(t) * radius, y, Math.sin(t) * radius, Math.cos(t) / len, slope / len, Math.sin(t) / len);
      };
      vert(a, r0, y0); vert(a, r1, y1); vert(b, r0, y0);
      vert(b, r0, y0); vert(a, r1, y1); vert(b, r1, y1);
    }
  }
}

export function init(gl) {
  const mesh = [], first = [], count = [];
  const add = (build) => { first.push(mesh.length / 6); build(); count.push(mesh.length / 6 - first[first.length - 1]); };
  add(() => cube(mesh));
  add(() => lathe(mesh, [[0.5, 0.06], [0.42, 0.25], [0.22, 0.65], [0.001, 1]], 7));
  add(() => lathe(mesh, [[0.07, -0.05], [0.07, 0.18], [0.36, 0.22], [0.5, 0.55], [0.36, 0.85], [0.001, 1]], 7)); // with a stem
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  const offset = [0, CAP[0], CAP[0] + CAP[1]];
  const data = new Float32Array((CAP[0] + CAP[1] + CAP[2]) * STRIDE);
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  for (const at of [2, 3]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  return {
    vao, instances, data, first, count, offset, used: new Int32Array(SHAPES),
    main: createProgram(gl, 'proxy', PROXY_VS, PROXY_FS),
    shadow: createProgram(gl, 'proxyShadow', PROXY_VS, TERRAIN_SHADOW_FS),
  };
}

function push(res, shape, x, y, z, yaw, sx, sy, sz, colour) {
  const n = res.used[shape];
  if (n >= CAP[shape]) return;
  const o = (res.offset[shape] + n) * STRIDE, d = res.data;
  d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = yaw;
  d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz; d[o + 7] = colour;
  res.used[shape] = n + 1;
}

export function update(gl, res, gd, balance) {
  res.used.fill(0);
  const trees = balance.trees, per = trees.perBlock;
  for (let slot = 0; slot < 1024; slot++) {
    const n = gd.treeBlockCount[slot];
    if (n === 0 || Math.abs(gd.treeX[slot * per] - gd.camX) > REACH || Math.abs(gd.treeZ[slot * per] - gd.camZ) > REACH) continue;
    for (let t = slot * per; t < slot * per + n; t++) {
      const type = gd.treeType[t], k = gd.treeScale[t];
      const conifer = type === E.TREE_SPRUCE || type === E.TREE_JUNIPER;
      const w = trees.radius[type] * k * 2;
      const slim = type === E.TREE_BIRCH ? 0.7 : 1;
      push(res, conifer ? 1 : 2, gd.treeX[t], gd.treeY[t], gd.treeZ[t], 0, w * slim, trees.height[type] * k, w * slim,
        conifer ? CONIFER : BROADLEAF);
    }
  }
  const mask = balance.road.cap - 1, here = Math.floor(gd.carS / 2);
  const last = Math.min(gd.trackHead - 1, here + 300);
  for (let id = Math.max(gd.trackTail, here - 100); id < last; id++) {
    const i = id & mask, j = (id + 1) & mask, h = gd.trackHeading[i];
    for (let side = 0; side < 2; side++) {
      const style = gd.wallSegStyle[i * 2 + side];
      if (style === E.WALL_NONE || gd.wallSegStyle[j * 2 + side] === E.WALL_NONE) continue;
      const a = gd.wallSegLat[i * 2 + side], b = gd.wallSegLat[j * 2 + side];
      const ax = gd.trackX[i] + Math.cos(h) * a, az = gd.trackZ[i] + Math.sin(h) * a;
      const bx = gd.trackX[j] + Math.cos(gd.trackHeading[j]) * b, bz = gd.trackZ[j] + Math.sin(gd.trackHeading[j]) * b;
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      const base = style === E.WALL_PARAPET ? gd.trackY[i] : sampleHeight(gd, balance, x, z);
      push(res, 0, x, base - 0.25, z, Math.atan2(bx - ax, az - bz), 0.42, gd.wallSegH[i * 2 + side] + 0.25,
        Math.hypot(bx - ax, bz - az) + 0.05, WALL);
    }
  }
  const parts = balance.props.parts, pmask = balance.props.cap - 1;
  for (let id = gd.propTail; id < gd.propHead; id++) {
    const i = id & pmask, list = parts[gd.propType[i]];
    const k = gd.propScale[i], yaw = gd.propYaw[i], s = Math.sin(yaw), c = Math.cos(yaw);
    const h = gd.propHScale[i], stretch = balance.props.stretch[gd.propType[i]];
    for (let p = 0; p < list.length; p++) {
      const q = list[p];
      const bottom = liftPart(q[1] - q[4] / 2, stretch, h), top = liftPart(q[1] + q[4] / 2, stretch, h);
      push(res, 0, gd.propX[i] + (c * q[0] + s * q[2]) * k, gd.propY[i] + bottom * k,
        gd.propZ[i] + (s * q[0] - c * q[2]) * k, yaw, q[3] * k, (top - bottom) * k, q[5] * k, q[6]);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
  for (let shape = 0; shape < SHAPES; shape++) {
    if (res.used[shape] === 0) continue;
    const at = res.offset[shape] * STRIDE;
    gl.bufferSubData(gl.ARRAY_BUFFER, at * 4, res.data, at, res.used[shape] * STRIDE);
  }
}

export function draw(gl, res, pass) {
  gl.useProgram(pass === E.PASS_SHADOW ? res.shadow.p : res.main.p);
  gl.bindVertexArray(res.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.instances);
  for (let shape = 0; shape < SHAPES; shape++) {
    if (res.used[shape] === 0) continue;
    const at = res.offset[shape] * STRIDE * 4;
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE * 4, at);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, STRIDE * 4, at + 16);
    gl.drawArraysInstanced(gl.TRIANGLES, res.first[shape], res.count[shape], res.used[shape]);
  }
  gl.bindVertexArray(null);
}
