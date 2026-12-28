// The arched stone bridges under the road's bridge stretches: a mesh built once when one streams in,
// about its first track sample, so that a rebase of the world needs nothing done to it.
import { TRACK_BRIDGE } from '../enums.js';
import { createMesh, finishMesh, face, quadV, triangle, normalize, STRIDE } from './meshKit.js';
import { box } from './buildings.js';
import * as M from './propMaterials.js';

const SLOTS = 4, VERTS = 30000;
const R = 2.0, FOOT = -2.5, FACE = 0.57, ARCHES = 2.8; // arch centres off the middle
const CROWN = 0.42; // deck above the top of an arch

export function init(gl, layout) {
  const slots = [];
  for (let k = 0; k < SLOTS; k++) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, VERTS * STRIDE * 4, gl.DYNAMIC_DRAW);
    layout(gl, buffer);
    gl.bindVertexArray(null);
    slots.push({ vao, buffer, first: -1, count: 0 });
  }
  // one instance attribute pair: origin and yaw, then scale 1
  const instance = gl.createBuffer(), data = new Float32Array([0, 0, 0, 0, 1, 1, 0, 0]);
  gl.bindBuffer(gl.ARRAY_BUFFER, instance);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  return { slots, instance, data, next: 0, scanned: -1, epoch: -1 };
}

// samples i0..i1 of one bridge -> vertices relative to (trackX[i0], 0, trackZ[i0])
function build(gd, balance, first, last) {
  const mask = balance.road.cap - 1, mesh = createMesh();
  const ox = gd.trackX[first & mask], oz = gd.trackZ[first & mask];
  const n = last - first;
  // u: metres from the first sample; s: metres right of the centre line -> authoring coordinates
  const point = (u, s, y) => {
    const t = Math.max(0, Math.min(n - 1e-4, u / 2)), k = Math.floor(t), f = t - k;
    const a = (first + k) & mask, b = (first + k + 1) & mask;
    const h = gd.trackHeading[a];
    const x = gd.trackX[a] + (gd.trackX[b] - gd.trackX[a]) * f + Math.cos(h) * s - ox;
    const z = gd.trackZ[a] + (gd.trackZ[b] - gd.trackZ[a]) * f + Math.sin(h) * s - oz;
    return [x, y, -z];
  };
  const deck = (u) => {
    const t = Math.max(0, Math.min(n - 1e-4, u / 2)), k = Math.floor(t), f = t - k;
    return gd.trackY[(first + k) & mask] * (1 - f) + gd.trackY[(first + k + 1) & mask] * f;
  };
  const out = (u, side) => {
    const a = point(u, 0, 0), b = point(u, side, 0);
    return normalize([b[0] - a[0], 0, b[2] - a[2]]);
  };
  const length = n * 2, mid = length / 2, wide = gd.trackHalfW[first & mask] + FACE;
  const centres = [mid - ARCHES, mid + ARCHES];
  const spring = deck(mid) - R - CROWN;
  const under = (u) => {
    for (const c of centres) if (Math.abs(u - c) < R) return spring + Math.sqrt(R * R - (u - c) * (u - c));
    return FOOT;
  };
  // column edges: regular, plus the springing of each arch so that its feet are vertical
  const cuts = [];
  for (let u = -0.8; u < length + 0.8; u += 0.45) cuts.push(u);
  for (const c of centres) cuts.push(c - R, c + R, c - R + 0.06, c + R - 0.06);
  cuts.push(length + 0.8);
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2, open = under(m) > FOOT;
    if (b - a < 1e-3) continue;
    const ya = open ? under(Math.min(Math.max(a, m - R), m + R)) : FOOT, yb = open ? under(b) : FOOT;
    for (const side of [-1, 1]) {
      face(mesh, [point(a, side * wide, ya), point(b, side * wide, yb), point(b, side * wide, deck(b) - 0.02), point(a, side * wide, deck(a) - 0.02)],
        out(m, side), M.ASHLAR, null);
      // the string course under the parapet
      quadV(mesh, ...[[a, side * (wide + 0.1), deck(a) - 0.2], [b, side * (wide + 0.1), deck(b) - 0.2], [b, side * (wide + 0.1), deck(b) - 0.02], [a, side * (wide + 0.1), deck(a) - 0.02]]
        .map(([u, s, y]) => ({ p: point(u, s, y), n: out(m, side) })), M.ASHLAR);
      face(mesh, [point(a, side * wide, deck(a) - 0.02), point(b, side * wide, deck(b) - 0.02), point(b, side * (wide + 0.1), deck(b) - 0.02), point(a, side * (wide + 0.1), deck(a) - 0.02)], [0, 1, 0], M.ASHLAR, null);
    }
    // the deck itself, a little under the road ribbon
    face(mesh, [point(a, -wide, deck(a) - 0.06), point(b, -wide, deck(b) - 0.06), point(b, wide, deck(b) - 0.06), point(a, wide, deck(a) - 0.06)], [0, 1, 0], M.RUBBLE, null);
    if (open) face(mesh, [point(a, -wide, ya), point(b, -wide, yb), point(b, wide, yb), point(a, wide, ya)], [0, -1, 0], M.CHIMNEY, null, 0.5);
  }
  for (const c of centres) {
    // the ring of dressed wedge stones, proud of the face
    const steps = 13;
    for (let k = 0; k < steps; k++) {
      const q0 = Math.PI * k / steps + 0.008, q1 = Math.PI * (k + 1) / steps - 0.008;
      for (const side of [-1, 1]) {
        const at = (q, r, d) => point(c - Math.cos(q) * r, side * (wide + d), spring + Math.sin(q) * r);
        const r1 = R + (k % 2 ? 0.34 : 0.4);
        face(mesh, [at(q0, R, 0.07), at(q1, R, 0.07), at(q1, r1, 0.07), at(q0, r1, 0.07)], out(c, side), M.ASHLAR, null);
        face(mesh, [at(q0, r1, 0), at(q1, r1, 0), at(q1, r1, 0.07), at(q0, r1, 0.07)], [0, 1, 0], M.ASHLAR, null);
        face(mesh, [at(q0, R, 0), at(q1, R, 0), at(q1, R, 0.07), at(q0, R, 0.07)], [0, -1, 0], M.ASHLAR, null, 0.6);
      }
    }
  }
  // pointed cutwaters on the middle pier
  const half = ARCHES - R + 0.05;
  for (const side of [-1, 1]) {
    const top = spring + 1.0;
    const nose = (y) => point(mid, side * (wide + 1.15), y);
    for (const e of [-1, 1]) {
      const root = (y) => point(mid + e * half, side * wide, y);
      face(mesh, [root(FOOT), nose(FOOT), nose(top), root(top)], normalize([out(mid, side)[0] + e * (point(mid + 1, 0, 0)[0] - point(mid, 0, 0)[0]), 0, out(mid, side)[2] + e * (point(mid + 1, 0, 0)[2] - point(mid, 0, 0)[2])]), M.RUBBLE, null);
      const peak = point(mid, side * wide, top + 0.75);
      const v = (p) => ({ p, n: normalize([out(mid, side)[0], 1.2, out(mid, side)[2]]) });
      triangle(mesh, v(root(top)), v(nose(top)), v(peak), M.ASHLAR);
    }
  }
  // square pillars where the parapets end, on the far bank (the near one is where the camera sits)
  for (const u of [length - 0.1]) {
    for (const side of [-1, 1]) {
      const p = point(u, side * (wide - 0.2), 0), y = deck(u);
      box(mesh, p[0] - 0.3, y - 0.6, p[2] - 0.3, p[0] + 0.3, y + 1.1, p[2] + 0.3, M.RUBBLE, 0.05);
      box(mesh, p[0] - 0.36, y + 1.1, p[2] - 0.36, p[0] + 0.36, y + 1.2, p[2] + 0.36, M.ASHLAR, 0.03);
    }
  }
  return finishMesh(mesh);
}

// Finds bridges as the road reaches them.
export function update(gl, res, gd, balance) {
  const mask = balance.road.cap - 1;
  if (res.epoch !== gd.worldEpoch) {
    // a new or rebased world: every mesh is rebuilt from the samples that are there
    res.epoch = gd.worldEpoch;
    res.scanned = -1;
    for (const slot of res.slots) slot.first = -1;
  }
  const last = gd.trackHead - 1;
  let id = Math.max(gd.trackTail, res.scanned);
  while (id < last) {
    if (!(gd.trackFlags[id & mask] & TRACK_BRIDGE)) {
      id++;
      continue;
    }
    let end = id;
    while (end < last && gd.trackFlags[(end + 1) & mask] & TRACK_BRIDGE) end++;
    if (end >= last) break; // not all laid yet
    if (end - id >= 4) {
      const slot = res.slots[res.next++ % SLOTS], data = build(gd, balance, id, end);
      slot.first = id;
      slot.count = Math.min(VERTS, data.length / STRIDE);
      gl.bindBuffer(gl.ARRAY_BUFFER, slot.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, slot.count * STRIDE);
    }
    id = end + 1;
  }
  res.scanned = id;
}

export function draw(gl, res, gd, balance) {
  const mask = balance.road.cap - 1;
  for (const slot of res.slots) {
    if (slot.first < gd.trackTail || slot.first >= gd.trackHead) continue;
    res.data[0] = gd.trackX[slot.first & mask];
    res.data[2] = gd.trackZ[slot.first & mask];
    gl.bindVertexArray(slot.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.instance);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, res.data);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, slot.count, 1);
  }
}
