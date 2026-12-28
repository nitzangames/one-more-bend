// The mesh of every prop type, in one buffer: metres at scale 1 about the prop's origin, +x right,
// +z forward (signs face the traffic, which is -z). Sizes follow balance.props.parts.
import * as E from '../enums.js';
import { createMesh, finishMesh, face, tube, normalize, STRIDE } from './meshKit.js';
import { box, turned, houseA, houseB, ruin, shed } from './buildings.js';
import * as M from './propMaterials.js';

// cells of the sign atlas: [u0, v0, u1, v1] with v down
export const ATLAS = {
  size: 1024,
  bump: [0, 0, 0.25, 0.25], bend: [0.25, 0, 0.5, 0.25], chippings: [0.5, 0, 0.75, 0.25],
  village: [0, 0.25, 1, 0.5], boards: [0, 0.5, 1, 0.75],
};

const at = (cell, s, t) => [cell[0] + (cell[2] - cell[0]) * s, cell[1] + (cell[3] - cell[1]) * t];

// a flat board facing -z, its painted face from the atlas
function board(mesh, x0, y0, x1, y1, z, cell, back = M.METAL) {
  face(mesh, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, -1], M.SIGN, (p) => at(cell, (p[0] - x0) / (x1 - x0), 1 - (p[1] - y0) / (y1 - y0)));
  box(mesh, x0, y0, z + 0.003, x1, y1, z + 0.035, back, 0.008);
}

function warningSign(mesh, cell) {
  turned(mesh, 0, 0.05, [[-0.4, 0.045], [1.5, 0.045], [1.52, 0.01]], 7, M.METAL);
  const half = 0.47, y0 = 1.29, y1 = 2.1;
  const corner = [[-half, y0], [half, y0], [0, y1]];
  face(mesh, corner.map(([x, y]) => [x, y, -0.02]), [0, 0, -1], M.SIGN, (p) => at(cell, (p[0] + half) / (2 * half), 1 - (p[1] - y0) / (y1 - y0)));
  face(mesh, corner.map(([x, y]) => [x, y, 0.012]), [0, 0, 1], M.METAL, null);
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = corner[i], [bx, by] = corner[(i + 1) % 3];
    face(mesh, [[ax, ay, -0.02], [bx, by, -0.02], [bx, by, 0.012], [ax, ay, 0.012]], normalize([by - ay, ax - bx, 0]), M.METAL, null);
  }
}

function markerPost(mesh) {
  box(mesh, -0.06, -0.3, -0.05, 0.06, 1.08, 0.05, M.WHITE, 0.025);
  box(mesh, -0.064, 0.78, -0.054, 0.064, 0.93, 0.054, M.RED, 0.008);
  box(mesh, -0.028, 0.82, -0.062, 0.028, 0.89, -0.05, M.METAL, 0.004);
}

function platePost(mesh) {
  box(mesh, -0.05, -0.3, -0.04, 0.05, 0.62, 0.04, M.DARK, 0.012);
  box(mesh, -0.25, 0.58, -0.04, 0.25, 1.14, 0.01, M.DARK, 0.02);
  box(mesh, -0.19, 0.64, -0.048, 0.19, 1.08, -0.038, M.LEAD, 0.004);
}

function fieldGate(mesh) {
  for (const s of [-1, 1]) {
    box(mesh, s * 1.6 - 0.09, -0.4, -0.09, s * 1.6 + 0.09, 1.28, 0.09, M.WOOD, 0.025);
    box(mesh, s * 1.6 - 0.07, 1.28, -0.07, s * 1.6 + 0.07, 1.33, 0.07, M.WOOD, 0.03);
  }
  for (const y of [0.3, 0.48, 0.66, 0.9, 1.14]) box(mesh, -1.51, y - 0.04, -0.028, 1.51, y + 0.04, 0.028, M.WOOD, 0.012);
  for (const x of [-1.47, 1.47]) box(mesh, x - 0.04, 0.24, -0.04, x + 0.04, 1.2, 0.04, M.WOOD, 0.012);
  tube(mesh, [[-1.45, 0.28, -0.045], [1.45, 1.14, -0.045]], 0.035, 5, M.WOOD);
}

function pole(mesh, lamp) {
  turned(mesh, 0, 0, [[-0.8, 0.165], [4, 0.145], [9, 0.11], [9.06, 0.02]], 9, M.WOOD);
  box(mesh, -0.85, 8.54, -0.19, 0.85, 8.66, -0.09, M.WOOD, 0.012);
  for (const x of [-0.65, 0.65, -0.3, 0.3]) {
    turned(mesh, x, -0.14, [[8.66, 0.018], [8.72, 0.018], [8.73, 0.045], [8.8, 0.052], [8.86, 0.03], [8.87, 0.005]], 7, Math.abs(x) > 0.5 ? M.WHITE : M.DARK);
  }
  for (const s of [-1, 1]) tube(mesh, [[s * 0.55, 8.55, -0.14], [0, 8.05, -0.13]], 0.017, 4, M.DARK);
  for (const y of [7.6, 8.3]) turned(mesh, 0, 0, [[y, 0.135], [y + 0.07, 0.135]], 9, M.DARK);
  if (!lamp) return;
  tube(mesh, [[0.08, 6.9, 0], [0.45, 7.35, 0], [0.95, 7.57, 0], [1.65, 7.6, 0]], 0.035, 6, M.METAL);
  box(mesh, 1.55, 7.5, -0.13, 2.12, 7.64, 0.13, M.METAL, 0.05);
  box(mesh, 1.72, 7.465, -0.1, 2.06, 7.5, 0.1, M.TRIM, 0.015);
}

function poleStay(mesh) {
  tube(mesh, [[-2.55, -0.4, 0], [-1.25, 2.8, 0], [-0.1, 5.7, 0]], 0.09, 7, M.WOOD);
  box(mesh, -1.36, 2.22, -0.05, 0, 2.34, 0.05, M.WOOD, 0.012);
}

// a wall-mounted post box on its stone pier, the slot to the traffic and to the road
function postbox(mesh) {
  box(mesh, -0.3, -0.4, -0.3, 0.3, 1.34, 0.3, M.RUBBLE, 0.04);
  box(mesh, -0.36, 1.34, -0.36, 0.36, 1.45, 0.36, M.ASHLAR, 0.04);
  box(mesh, -0.17, 0.72, -0.39, 0.17, 1.24, -0.29, M.RED, 0.035);
  box(mesh, -0.11, 1.08, -0.4, 0.11, 1.12, -0.385, M.DARK, 0.004);
  box(mesh, 0.29, 0.72, -0.17, 0.39, 1.24, 0.17, M.RED, 0.035);
  box(mesh, 0.385, 1.08, -0.11, 0.4, 1.12, 0.11, M.DARK, 0.004);
}

function villageSign(mesh) {
  for (const x of [-1.3, 1.3]) box(mesh, x - 0.06, -0.3, 0.02, x + 0.06, 0.98, 0.12, M.DARK, 0.012);
  board(mesh, -1.95, 0.86, 1.95, 1.77, 0, ATLAS.village, M.WHITE);
  // the white slatted gate beside it
  for (const x of [2.25, 3.95]) box(mesh, x - 0.06, -0.3, -0.06, x + 0.06, 1.38, 0.06, M.WHITE, 0.02);
  for (const y of [0.42, 1.22]) box(mesh, 2.3, y - 0.05, -0.03, 3.9, y + 0.05, 0.03, M.WHITE, 0.012);
  for (let x = 2.45; x < 3.85; x += 0.22) box(mesh, x - 0.035, 0.28, -0.045, x + 0.035, 1.36, -0.02, M.WHITE, 0.008);
}

function bale(mesh) {
  turned(mesh, 0, 0, [[-0.2, 0.01], [-0.18, 0.56], [-0.04, 0.68], [0.3, 0.72], [0.9, 0.71], [1.18, 0.66], [1.3, 0.52], [1.33, 0.01]], 14, M.BALE);
}

function fencePost(mesh) {
  turned(mesh, 0, 0, [[-0.4, 0.062], [1.06, 0.052], [1.1, 0.012]], 6, M.LEAD);
}

// a boulder: a ball pushed about, flat underneath
function rock(mesh) {
  const rows = 7, cols = 11;
  const point = (i, k) => {
    const v = (i / rows) * Math.PI, q = ((k % cols) / cols) * Math.PI * 2;
    const h = Math.sin(i * 12.9898 + (k % cols) * 78.233) * 43758.5453;
    const bump = i === 0 || i === rows ? 1 : 0.76 + 0.46 * (h - Math.floor(h));
    return [Math.sin(v) * Math.cos(q) * 0.46 * bump, Math.max(-0.15, 0.22 - Math.cos(v) * 0.37 * bump), Math.sin(v) * Math.sin(q) * 0.38 * bump];
  };
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < cols; k++) {
      const q = [point(i, k), point(i + 1, k), point(i + 1, k + 1), point(i, k + 1)];
      for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
        const out = [t[0][0] + t[1][0] + t[2][0], t[0][1] + t[1][1] + t[2][1] - 0.6, t[0][2] + t[1][2] + t[2][2]];
        face(mesh, t, out, M.ROCK, null);
      }
    }
  }
}

function pillar(mesh) {
  box(mesh, -0.34, -0.5, -0.34, 0.34, 1.4, 0.34, M.RUBBLE, 0.05);
  box(mesh, -0.45, 1.4, -0.45, 0.45, 1.5, 0.45, M.ASHLAR, 0.03);
  const apex = [0, 1.68, 0], c = [[-0.42, 1.5, -0.42], [0.42, 1.5, -0.42], [0.42, 1.5, 0.42], [-0.42, 1.5, 0.42]];
  for (let k = 0; k < 4; k++) {
    const a = c[k], b = c[(k + 1) % 4];
    face(mesh, [a, b, apex], [a[0] + b[0], 1, a[2] + b[2]], M.ASHLAR, null);
  }
}

// a mast with a dish, far off on the hill
function dish(mesh) {
  turned(mesh, 0, 0, [[-34, 0.3], [6.5, 0.16]], 7, M.LEAD);
  turned(mesh, 0, -0.5, [[5.4, 0.05], [6.2, 1.7], [8, 2.6], [9.8, 1.7], [10.6, 0.05]], 12, M.WHITE);
}

function churns(mesh) {
  const churn = (x, z, k) => turned(mesh, x, z, [[0, 0.17 * k], [0.02, 0.185 * k], [0.46 * k, 0.18 * k], [0.57 * k, 0.1 * k], [0.66 * k, 0.095 * k], [0.69 * k, 0.13 * k], [0.73 * k, 0.12 * k], [0.74 * k, 0.01]], 10, M.WHITE);
  // four on the stand by the door, waiting for the lorry
  churn(-0.86, 0.02, 1);
  churn(-0.36, -0.03, 0.96);
  churn(0.14, 0.05, 1);
  churn(0.72, -0.02, 1.06);
  box(mesh, -1.9, 0.4, -0.16, -1.25, 0.47, 0.16, M.LEAD, 0.012);
  for (const x of [-1.8, -1.35]) box(mesh, x - 0.04, -0.2, -0.13, x + 0.04, 0.4, 0.13, M.LEAD, 0.012);
}

function jetty(mesh) {
  box(mesh, -0.14, -2.0, -0.14, 0.14, 0.77, 0.14, M.WOOD, 0.03);
  for (let x = 0.1, i = 0; x < 4.9; x += 0.3, i++) box(mesh, x, -0.16, -1.2 + (i % 3) * 0.03, x + 0.26, -0.08, 1.2, M.LEAD, 0.01);
  for (const x of [1.2, 3, 4.8]) {
    for (const z of [-1.05, 1.05]) turned(mesh, x, z, [[-2.0, 0.09], [0.02, 0.09], [0.04, 0.01]], 6, M.WOOD);
  }
}

function boards(mesh) {
  for (let k = 0; k < 3; k++) {
    const x = -2.1 + k * 1.42;
    board(mesh, x, 0.22, x + 1.34, 1.04, 0, [ATLAS.boards[0] + k * 0.25, ATLAS.boards[1], ATLAS.boards[0] + (k + 1) * 0.25, ATLAS.boards[3]], M.LEAD);
    box(mesh, x + 0.62, -0.3, 0.035, x + 0.72, 0.9, 0.1, M.LEAD, 0.012);
  }
}

function turbine(mesh) {
  turned(mesh, 0, 0, [[-84, 2.0], [0, 1.5], [58.5, 0.85], [59, 0.1]], 10, M.WHITE);
  box(mesh, -0.9, 58.6, -1.4, 0.9, 60.8, 1.3, M.WHITE, 0.4);
  // three blades about the hub, turning in the shader
  for (let b = 0; b < 3; b++) {
    const a = b * Math.PI * 2 / 3, c = Math.cos(a), s = Math.sin(a);
    const p = (r, w) => [c * w + s * r, 60 - s * w + c * r, -1.75];
    face(mesh, [p(0.8, -0.5), p(5, -1.1), p(23, -0.2), p(23, 0.15), p(5, 0.9), p(0.8, 0.45)], [0, 0, -1], M.WHITE + M.SPIN, null);
  }
}

const BUILD = [];
BUILD[E.PROP_SIGN_BUMP] = (m) => warningSign(m, ATLAS.bump);
BUILD[E.PROP_SIGN_BEND] = (m) => warningSign(m, ATLAS.bend);
BUILD[E.PROP_SIGN_CHIPPINGS] = (m) => warningSign(m, ATLAS.chippings);
BUILD[E.PROP_MARKER_POST] = markerPost;
BUILD[E.PROP_GATE] = fieldGate;
BUILD[E.PROP_RUIN] = ruin;
BUILD[E.PROP_TURBINE] = turbine;
BUILD[E.PROP_HOUSE_A] = houseA;
BUILD[E.PROP_HOUSE_B] = houseB;
BUILD[E.PROP_POLE] = (m) => pole(m, false);
BUILD[E.PROP_POLE_LAMP] = (m) => pole(m, true);
BUILD[E.PROP_POSTBOX] = postbox;
BUILD[E.PROP_VILLAGE_SIGN] = villageSign;
BUILD[E.PROP_BALE] = bale;
BUILD[E.PROP_FENCE_POST] = fencePost;
BUILD[E.PROP_ROCK] = rock;
BUILD[E.PROP_PILLAR] = pillar;
BUILD[E.PROP_DISH] = dish;
BUILD[E.PROP_CHURNS] = churns;
BUILD[E.PROP_SHED] = shed;
BUILD[E.PROP_JETTY] = jetty;
BUILD[E.PROP_BOARDS] = boards;
BUILD[E.PROP_PLATE_POST] = platePost;
BUILD[E.PROP_STAY] = poleStay;

// -> vertices of all types end to end, and each type's range and radius about its origin
export function propMeshes() {
  const first = new Int32Array(E.PROP_COUNT), count = new Int32Array(E.PROP_COUNT);
  const radius = new Float32Array(E.PROP_COUNT), height = new Float32Array(E.PROP_COUNT);
  const parts = [];
  let total = 0;
  for (let type = 0; type < E.PROP_COUNT; type++) {
    const mesh = createMesh();
    BUILD[type](mesh);
    const data = finishMesh(mesh);
    first[type] = total;
    count[type] = data.length / STRIDE;
    total += count[type];
    for (let v = 0; v < data.length; v += STRIDE) {
      radius[type] = Math.max(radius[type], Math.hypot(data[v], data[v + 2]), Math.abs(data[v + 1]));
      height[type] = Math.max(height[type], data[v + 1]);
    }
    parts.push(data);
  }
  const all = new Float32Array(total * STRIDE);
  for (let type = 0; type < E.PROP_COUNT; type++) all.set(parts[type], first[type] * STRIDE);
  return { data: all, first, count, radius, height };
}
