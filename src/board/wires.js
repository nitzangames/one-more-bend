// Telephone wires (gd.wireData) and the strands of the field fences, strung between the posts of the
// prop ring.
import { PROP_FENCE_POST } from '../enums.js';
import { createProgram } from './gl.js';
import { setFrustum, sphereVisible } from './frustum.js';
import { WIRE_FS, WIRE_SEGMENTS, WIRE_VS } from './glsl/wires.js';

const STRIDE = 8;
const REACH = 900, FENCE_REACH = 260;
const STRANDS = [0.42, 0.72, 0.99];
const RECENT = 4;

export function init(gl, gd, balance) {
  const cap = balance.props.wireCap + balance.props.cap * STRANDS.length;
  const data = new Float32Array(cap * STRIDE);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  for (let at = 0; at < 2; at++) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 4, gl.FLOAT, false, STRIDE * 4, at * 16);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  return {
    vao, buffer, data, cap, count: 0,
    recent: new Int32Array(RECENT),
    planes: new Float32Array(24),
    main: createProgram(gl, 'wires', WIRE_VS, WIRE_FS),
  };
}

function push(res, ax, ay, az, bx, by, bz, sag, radius) {
  if (res.count >= res.cap) return;
  const o = res.count++ * STRIDE, d = res.data;
  d[o] = ax; d[o + 1] = ay; d[o + 2] = az; d[o + 3] = sag;
  d[o + 4] = bx; d[o + 5] = by; d[o + 6] = bz; d[o + 7] = radius;
}

function visible(res, gd, ax, ay, az, bx, by, bz, reach) {
  const x = (ax + bx) / 2, z = (az + bz) / 2;
  const half = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az)) / 2;
  const dx = x - gd.camX, dz = z - gd.camZ;
  return dx * dx + dz * dz < (reach + half) * (reach + half) && sphereVisible(res.planes, x, (ay + by) / 2, z, half + Math.abs(by - ay) / 2 + 2);
}

export function update(gl, res, gd, balance, fr) {
  setFrustum(res.planes, fr.viewProjNJ);
  res.count = 0;
  const wmask = balance.props.wireCap - 1;
  for (let id = gd.wireTail; id < gd.wireHead; id++) {
    const o = (id & wmask) * 6, w = gd.wireData;
    if (!visible(res, gd, w[o], w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5], REACH)) continue;
    const len = Math.hypot(w[o + 3] - w[o], w[o + 5] - w[o + 2]);
    push(res, w[o], w[o + 1], w[o + 2], w[o + 3], w[o + 4], w[o + 5], len * 0.018, 0.018);
  }
  // fences: each post to the nearest of the few before it, so that both sides of a road can carry one
  const mask = balance.props.cap - 1, gap = balance.fence.spacing + 1;
  res.recent.fill(-1);
  let next = 0;
  for (let id = gd.propTail; id < gd.propHead; id++) {
    const i = id & mask;
    if (gd.propType[i] !== PROP_FENCE_POST) continue;
    const x = gd.propX[i], y = gd.propY[i], z = gd.propZ[i];
    let best = gap * gap, from = -1;
    for (let k = 0; k < RECENT; k++) {
      const j = res.recent[k];
      if (j < 0) continue;
      const d = (gd.propX[j] - x) ** 2 + (gd.propZ[j] - z) ** 2;
      if (d < best) { best = d; from = j; }
    }
    res.recent[next++ % RECENT] = i;
    if (from < 0 || !visible(res, gd, gd.propX[from], gd.propY[from], gd.propZ[from], x, y, z, FENCE_REACH)) continue;
    for (let s = 0; s < STRANDS.length; s++) {
      push(res, gd.propX[from], gd.propY[from] + STRANDS[s], gd.propZ[from], x, y + STRANDS[s], z, 0.025, 0.006);
    }
  }
  if (!res.count) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, res.buffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, res.data, 0, res.count * STRIDE);
}

// after the sky, over the opaque scene, keeping its alpha
export function draw(gl, res) {
  if (!res.count) return;
  gl.useProgram(res.main.p);
  gl.bindVertexArray(res.vao);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.GREATER);
  gl.depthMask(true);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (WIRE_SEGMENTS + 1) * 2, res.count);
  gl.disable(gl.BLEND);
  gl.enable(gl.CULL_FACE);
  gl.bindVertexArray(null);
}
