// The buildings: two stone cottages, the roofless engine house with its round chimney, and the
// outbuilding in the near corner of the village. Sizes are metres at scale 1, authored +z forward
// about the prop's origin; walls reach well below it, so that falling ground never shows under them.
import { bevelBox, disc, face, quadV, tube, normalize } from './meshKit.js';
import * as M from './propMaterials.js';

const Y = [0, 1, 0];

// an axis box from its low to its high corner
export function box(mesh, x0, y0, z0, x1, y1, z1, mat, r = 0.02, ao = 1) {
  bevelBox(mesh, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], r, mat, null, ao);
}

// a vertical cylinder or cone, or a ring profile: rings [[y, radius], ...] about (x, z)
export function turned(mesh, x, z, rings, sides, mat, ao = 1) {
  for (let i = 0; i + 1 < rings.length; i++) {
    const [y0, r0] = rings[i], [y1, r1] = rings[i + 1];
    const slope = (r0 - r1) / (y1 - y0 || 1e-3);
    const at = (k, y, r) => {
      const q = (k / sides) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q);
      return { p: [x + c * r, y, z + s * r], n: normalize([c, slope, s]) };
    };
    for (let k = 0; k < sides; k++) quadV(mesh, at(k, y0, r0), at(k, y1, r1), at(k + 1, y1, r1), at(k + 1, y0, r0), mat, ao);
  }
}

// A window on the plane z = at (dir = +1 or -1 is the way out) or, with axis 'x', on x = at.
function opening(mesh, axis, at, dir, u, y, w, h, glazed) {
  const pane = (du0, dy0, du1, dy1, depth, mat) => {
    const lo = Math.min(at, at + dir * depth), hi = Math.max(at, at + dir * depth);
    if (axis === 'z') box(mesh, u + du0, y + dy0, lo, u + du1, y + dy1, hi, mat, 0.008);
    else box(mesh, lo, y + dy0, u + du0, hi, y + dy1, u + du1, mat, 0.008);
  };
  const a = w / 2;
  pane(-a, 0, a, h, 0.02, glazed ? M.GLASS : M.DOOR);
  // pale surround: lintel, sill and jambs
  pane(-a - 0.13, h, a + 0.13, h + 0.17, 0.07, M.TRIM);
  if (glazed) {
    pane(-a - 0.1, -0.11, a + 0.1, 0, 0.1, M.TRIM);
    pane(-0.025, 0, 0.025, h, 0.045, M.TRIM);
    pane(-a, h / 2 - 0.025, a, h / 2 + 0.025, 0.045, M.TRIM);
  }
  pane(-a - 0.07, 0, -a, h, 0.05, M.TRIM);
  pane(a, 0, a + 0.07, h, 0.05, M.TRIM);
}

// A gabled house body with its ridge along x.
function gabled(mesh, w, d, eave, ridge, foot) {
  const x = w / 2, z = d / 2;
  for (const s of [-1, 1]) {
    face(mesh, [[-x, foot, s * z], [x, foot, s * z], [x, eave, s * z], [-x, eave, s * z]], [0, 0, s], M.RUBBLE, null);
    face(mesh, [[s * x, foot, -z], [s * x, foot, z], [s * x, eave, z], [s * x, ridge, 0], [s * x, eave, -z]], [s, 0, 0], M.RUBBLE, null);
  }
  // slate slopes, a little proud of the walls, with their underside at the verge
  const over = 0.34, drop = over * (ridge - eave) / z, t = 0.1;
  for (const s of [-1, 1]) {
    const out = normalize([0, z, s * (ridge - eave)]);
    const a = [-x - 0.12, eave - drop + t, s * (z + over)], b = [x + 0.12, eave - drop + t, s * (z + over)];
    const c = [x + 0.12, ridge + t, 0], e = [-x - 0.12, ridge + t, 0];
    const uv = (p) => [p[0], Math.hypot(p[2], p[1] - ridge)];
    face(mesh, [a, b, c, e], out, M.SLATE, uv);
    const low = (p) => [p[0], p[1] - t, p[2]];
    face(mesh, [low(a), low(b), low(c), low(e)], [0, -out[1], -out[2]], M.DARK, null, 0.5);
    face(mesh, [a, b, low(b), low(a)], [0, 0, s], M.TRIM, null, 0.8);
    for (const end of [[a, e], [b, c]]) face(mesh, [end[0], end[1], low(end[1]), low(end[0])], [Math.sign(end[0][0]), 0, 0], M.TRIM, null, 0.8);
  }
  // ridge tiles, each a little out of line with the next
  for (let k = -x - 0.1, i = 0; k < x + 0.1; k += 0.45, i++) {
    box(mesh, k, ridge + 0.06, -0.11, Math.min(k + 0.43, x + 0.14), ridge + 0.17 + (i % 3) * 0.012, 0.11, M.RIDGE, 0.04);
  }
}

function chimney(mesh, x, z, from, top) {
  const w = 0.42, d = 0.5;
  box(mesh, x - w, from, z - d, x + w, top - 0.42, z + d, M.CHIMNEY, 0.03);
  box(mesh, x - w - 0.09, top - 0.42, z - d - 0.09, x + w + 0.09, top - 0.26, z + d + 0.09, M.ASHLAR, 0.03);
  for (const s of [-0.21, 0.21]) turned(mesh, x + s, z, [[top - 0.27, 0.15], [top + 0.12, 0.11], [top + 0.14, 0.135], [top + 0.2, 0.13]], 8, M.POT);
}

export function houseA(mesh) {
  const w = 8.6, d = 7.8, eave = 3.2, ridge = 5.7;
  gabled(mesh, w, d, eave, ridge, -2.6);
  for (const s of [-1, 1]) {
    chimney(mesh, s * 3.7, 0, 3.4, 7.3);
    opening(mesh, 'z', s * d / 2, s, -2.5, 1.0, 0.95, 1.05, true);
    opening(mesh, 'z', s * d / 2, s, 2.5, 1.0, 0.95, 1.05, true);
    opening(mesh, 'z', s * d / 2, s, 0, -0.2, 1.0, 2.1, false);
  }
  // one small window in each gable, high up on the side towards the road
  opening(mesh, 'x', -w / 2, -1, -1.2, 1.5, 0.6, 0.7, true);
  opening(mesh, 'x', w / 2, 1, -0.9, 3.15, 0.7, 0.85, true);
  // a dish and a meter box on the gable towards the road
  box(mesh, 4.3, 4.1, -0.3, 4.46, 4.65, 0.2, M.METAL);
  tube(mesh, [[4.3, 2.55, 2.1], [4.72, 2.65, 2.1]], 0.03, 5, M.DARK);
  disc(mesh, [4.72, 2.65, 2.1], [1, 0, 0], 0, 0.45, 12, M.WHITE);
  disc(mesh, [4.7, 2.65, 2.1], [-1, 0, 0], 0, 0.45, 12, M.METAL);
}

export function houseB(mesh) {
  const w = 9.4, d = 7, eave = 4.6, ridge = 6.9;
  gabled(mesh, w, d, eave, ridge, -2.6);
  for (const s of [-1, 1]) {
    chimney(mesh, s * 3.2, 0, 4.8, 9.3);
    opening(mesh, 'x', s * w / 2, s, 0.6, 1.3, 0.8, 0.9, true);
  }
  for (const x of [-2.6, 1.2]) {
    opening(mesh, 'z', d / 2, 1, x, 0.9, 1.1, 1.2, true);
    opening(mesh, 'z', d / 2, 1, x, 2.9, 0.9, 0.9, true);
  }
  // the lean-to on the camera side, under a pale sheet roof
  const x0 = -3.0, x1 = 4.6, z0 = -6.6, z1 = -d / 2;
  for (const [a, b] of [[x0, x0 + 0.3], [x1 - 0.3, x1]]) box(mesh, a, -2.6, z0, b, 2.7, z1, M.RUBBLE, 0.03);
  box(mesh, x0, -2.6, z0 + 0.1, x1, 2.55, z0 + 0.45, M.RUBBLE, 0.03);
  opening(mesh, 'z', z0 + 0.1, -1, 0.2, 0.0, 1.2, 1.9, false);
  opening(mesh, 'z', z0 + 0.1, -1, 2.9, 0.9, 0.8, 0.9, true);
  const hi = 3.55, lo = 2.85;
  const roof = [[x0 - 0.25, lo, z0 - 0.35], [x1 + 0.25, lo, z0 - 0.35], [x1 + 0.25, hi, z1], [x0 - 0.25, hi, z1]];
  face(mesh, roof, [0, 1, -0.2], M.SHEET, (p) => [p[0], p[2]]);
  face(mesh, roof.map((p) => [p[0], p[1] - 0.14, p[2]]), [0, -1, 0.2], M.DARK, null, 0.5);
  face(mesh, [roof[0], roof[1], [roof[1][0], lo - 0.14, roof[1][2]], [roof[0][0], lo - 0.14, roof[0][2]]], [0, 0, -1], M.TRIM, null);
}

export function shed(mesh) {
  box(mesh, -1.7, -2.6, -1.5, 1.7, 2.14, 1.5, M.RUBBLE, 0.05);
  // the walls rise to the back under a slab roof of pale slate with a white fascia
  for (const s of [-1, 1]) face(mesh, [[s * 1.7, 2.14, -1.5], [s * 1.7, 2.14, 1.5], [s * 1.7, 2.78, 1.5]].slice(), [s, 0, 0], M.RUBBLE, (p) => [p[2], p[1]]);
  face(mesh, [[-1.7, 2.14, 1.5], [1.7, 2.14, 1.5], [1.7, 2.78, 1.5], [-1.7, 2.78, 1.5]], [0, 0, 1], M.RUBBLE, (p) => [p[0], p[1]]);
  const top = [[-1.95, 2.25, -1.75], [1.95, 2.25, -1.75], [1.95, 3.0, 1.75], [-1.95, 3.0, 1.75]];
  const under = top.map((p) => [p[0], p[1] - 0.17, p[2]]);
  face(mesh, top, Y, M.SLATE, (p) => [p[0], p[2]]);
  face(mesh, under, [0, -1, 0], M.DARK, null, 0.5);
  for (let k = 0; k < 4; k++) {
    const a = k, b = (k + 1) % 4, out = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][k];
    face(mesh, [top[a], top[b], under[b], under[a]], out, M.WHITE, null);
  }
  opening(mesh, 'z', -1.5, -1, 0.3, 0.9, 0.6, 0.55, true);
  opening(mesh, 'x', 1.7, 1, -0.2, 0.9, 0.55, 0.55, true);
  opening(mesh, 'x', -1.7, -1, 0.2, -0.2, 0.8, 1.6, false);
}

// A ragged stone wall with window holes: a row of blocks, each with its own top.
function broken(mesh, along, at, t, from, tops, holes) {
  const n = tops.length, width = (along[1] - along[0]) / n;
  for (let k = 0; k < n; k++) {
    const a = along[0] + k * width, b = a + width;
    if (at.axis === 'z') box(mesh, a, from, at.v - t, b, tops[k], at.v + t, M.RUIN, 0.05);
    else box(mesh, at.v - t, from, a, at.v + t, tops[k], b, M.RUIN, 0.05);
  }
  for (const [u, y, w, h] of holes) {
    for (const s of [-1, 1]) {
      const lo = at.v + s * t - 0.03, hi = at.v + s * t + 0.03;
      if (at.axis === 'z') box(mesh, u, y, lo, u + w, y + h, hi, M.HOLE, 0.01);
      else box(mesh, lo, y, u, hi, y + h, u + w, M.HOLE, 0.01);
    }
  }
}

export function ruin(mesh) {
  const windows = (u) => [[u - 2.2, 4.6, 1.1, 1.7], [u + 1.1, 4.6, 1.1, 1.7], [u - 0.6, 0.6, 1.2, 2.4]];
  broken(mesh, [-2.8, 5.0], { axis: 'z', v: -3.1 }, 0.4, -40, [10.6, 11.4, 12.2, 11.0, 9.8, 8.6, 8.6, 8.9], windows(1));
  broken(mesh, [-2.8, 5.0], { axis: 'z', v: 3.1 }, 0.4, -40, [11.2, 11.9, 11.4, 10.6, 9.9, 9.0, 9.2, 7.6], windows(1));
  broken(mesh, [-3.5, 3.5], { axis: 'x', v: -2.4 }, 0.4, -40, [9.8, 10.8, 12.4, 11.8, 10.6, 9.4], [[-0.7, 0.4, 1.4, 2.6]]);
  broken(mesh, [-3.5, 3.5], { axis: 'x', v: 4.6 }, 0.4, -40, [8.6, 9.4, 9.9, 9.4, 8.8, 8.3], [[-0.6, 4.2, 1.2, 1.8]]);
  turned(mesh, -3.5, -2.4, [[-40, 1.15], [3, 1.05], [15.6, 0.72], [15.7, 0.86], [16.2, 0.86], [16.25, 0.72], [17, 0.68], [16.9, 0.3]], 12, M.RUIN);
}
