import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody, MAT, TYRE_RADIUS } from '../src/board/carMesh.js';
import { buildWhip } from '../src/board/carParts.js';
import { buildFlame, buildWheel } from '../src/board/carWheel.js';
import { regionUV } from '../src/board/carLivery.js';
import { STRIDE } from '../src/board/meshKit.js';

const body = buildBody(), wheel = buildWheel(), flame = buildFlame(), whip = buildWhip();

// every triangle as { p, n, uv, mat }
function triangles(data) {
  const out = [];
  for (let i = 0; i < data.length; i += STRIDE * 3) {
    const v = [0, 1, 2].map((k) => Array.from(data.subarray(i + k * STRIDE, i + (k + 1) * STRIDE)));
    out.push({ p: v.map((a) => a.slice(0, 3)), n: v.map((a) => a.slice(3, 6)), uv: v.map((a) => a.slice(6, 8)), mat: v[0][8] });
  }
  return out;
}

function faceNormal([a, b, c]) {
  const u = [0, 1, 2].map((i) => b[i] - a[i]), w = [0, 1, 2].map((i) => c[i] - a[i]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const len = Math.hypot(...n);
  return n.map((x) => x / len);
}

test('the car stays within its triangle budget', () => {
  const total = (body.length + wheel.length * 4 + flame.length) / (STRIDE * 3);
  assert.ok(total >= 15000 && total <= 40000, `${total} triangles`);
});

test('vertices are finite, normals are unit and agree with the winding', () => {
  for (const [name, data] of [['body', body], ['wheel', wheel], ['flame', flame], ['whip', whip]]) {
    assert.ok(data.every(Number.isFinite), `${name} has a non-finite value`);
    for (const t of triangles(data)) {
      for (const n of t.n) assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-4, `${name}: normal length`);
      const f = faceNormal(t.p);
      const along = t.n.reduce((s, n) => s + f[0] * n[0] + f[1] * n[1] + f[2] * n[2], 0);
      assert.ok(along > 0, `${name}: triangle at ${t.p[0]} is wound against its normals`);
    }
  }
});

test('the car keeps its size and the wheel its radius', () => {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < body.length; i += STRIDE) {
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], body[i + k]); hi[k] = Math.max(hi[k], body[i + k]); }
  }
  assert.ok(Math.abs(hi[2] - lo[2] - 3.98) < 0.1, `length ${hi[2] - lo[2]}`);
  assert.ok(hi[0] < 1.05 && lo[0] > -1.15 && lo[1] > 0.05 && hi[1] < 1.8, `bounds ${lo} ${hi}`);
  let radius = 0;
  for (let i = 0; i < wheel.length; i += STRIDE) radius = Math.max(radius, Math.hypot(wheel[i + 1], wheel[i + 2]));
  assert.ok(Math.abs(radius - TYRE_RADIUS) < 1e-4);
});

test('nothing sticks out beside the roof or the wing', () => {
  for (let i = 0; i < body.length; i += STRIDE) {
    if (body[i + 1] > 1.2) assert.ok(Math.abs(body[i]) < 0.7, `at ${body.subarray(i, i + 3)}`);
  }
});

test('the atlas holds every uv and no lettering is mirrored', () => {
  for (const t of triangles(body)) {
    if (t.mat !== MAT.PAINT && t.mat !== MAT.DECAL) continue;
    for (const [u, v] of t.uv) assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1, `uv ${u},${v}`);
    const n = faceNormal(t.p);
    if (Math.abs(n[0]) < 0.8 && Math.abs(n[2]) < 0.8) continue;
    // the hidden backs of bolted-on parts face into the car and carry no lettering anyone sees
    if (n[0] * t.p[0][0] < 0 && Math.abs(n[0]) >= 0.8) continue;
    if (n[2] * t.p[0][2] < 0 && Math.abs(n[2]) >= 0.8) continue;
    // seen from outside, u runs right and v runs down: the uv triangle is wound the other way
    const [a, b, c] = t.uv;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    assert.ok(area < 1e-7, `mirrored at ${t.p[0]} facing ${n.map((x) => x.toFixed(1))}`);
  }
});

test('each side of the atlas reads the right way for someone facing it', () => {
  const u = (name, p) => regionUV(name, p)[0];
  assert.ok(u('right', [0, 0.5, 0.5]) > u('right', [0, 0.5, -0.5]));
  assert.ok(u('left', [0, 0.5, -0.5]) > u('left', [0, 0.5, 0.5]));
  assert.ok(u('rear', [0.3, 0.5, 0]) > u('rear', [-0.3, 0.5, 0]));
  assert.ok(u('front', [-0.3, 0.5, 0]) > u('front', [0.3, 0.5, 0]));
});
