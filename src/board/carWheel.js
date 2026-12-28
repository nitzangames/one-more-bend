// One wheel, built about its axle (the x axis), outer face towards +x: a treaded tyre, a white rim
// with fifteen thin spokes, the hub and the brake disc behind. The same mesh is used four times.
// The exhaust flame is here too, being the only other small mesh. Pure.

import { createMesh, finishMesh, lathe, profileNormals, bevelBox, disc, quadV, normalize, add, scale } from './meshKit.js';
import { MAT, TYRE_RADIUS } from './carShape.js';

const SPOKES = 16, TREAD = 56;

export function buildWheel() {
  const mesh = createMesh();
  const R = TYRE_RADIUS;
  // tyre with rounded shoulders; every other step round the tread is cut down into blocks
  const tyre = [[-0.078, 0.204], [-0.102, 0.220], [-0.107, 0.258], [-0.100, R - 0.021], [-0.082, R - 0.005], [-0.055, R],
    [-0.018, R], [0.018, R], [0.055, R], [0.082, R - 0.005], [0.100, R - 0.021], [0.107, 0.258], [0.101, 0.222], [0.086, 0.209]];
  lathe(mesh, profileNormals(tyre), TREAD, MAT.TYRE, (i, k, r) => (i >= 4 && i <= 9 && k % 2 === 0 ? r - 0.007 : r));
  // rim lip and barrel
  lathe(mesh, profileNormals([[0.086, 0.218], [0.102, 0.212], [0.100, 0.199], [0.078, 0.192], [0.040, 0.186], [-0.085, 0.186]]), 32, MAT.RIM);
  // hub
  lathe(mesh, profileNormals([[0.058, 0.074], [0.080, 0.064], [0.090, 0.046], [0.096, 0.022], [0.097, 0.001]]), 15, MAT.RIM);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    disc(mesh, [0.0975, Math.cos(a) * 0.034, Math.sin(a) * 0.034], [1, 0, 0], 0, 0.009, 6, MAT.METAL);
  }
  // spokes, a little dished: deeper at the hub than at the rim
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2;
    const radial = [0, Math.cos(a), Math.sin(a)], tangent = [0, -Math.sin(a), Math.cos(a)];
    const along = normalize(add(radial, [0.14, 0, 0]));
    const out = normalize([1, -radial[1] * 0.14, -radial[2] * 0.14]);
    bevelBox(mesh, add(scale(radial, 0.128), [0.082, 0, 0]), [0.009, 0.068, 0.0118], 0.0052, MAT.SPOKE, null, 1, [out, along, tangent]);
  }
  // what shows between the spokes, and the back of the wheel
  disc(mesh, [0.040, 0, 0], [1, 0, 0], 0.0, 0.188, 32, MAT.DISC, (t) => [t, 0]);
  disc(mesh, [-0.070, 0, 0], [-1, 0, 0], 0.0, 0.212, 24, MAT.DARK, null, 0.2);
  return finishMesh(mesh);
}

// A short tongue of flame behind the tail pipe: a ball drawn out backwards, so it reads from any
// side. The shader breaks up its rim and scales it with the flame's strength.
export function buildFlame() {
  const mesh = createMesh();
  const RINGS = 8, SIDES = 12, CENTRE = [-0.545, 0.322, -2.085], R = [0.062, 0.056, 0.11];
  const vert = (i, k) => {
    const lat = (i / RINGS) * Math.PI - Math.PI / 2, lon = (k / SIDES) * Math.PI * 2;
    const n = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
    return { p: [CENTRE[0] + n[0] * R[0], CENTRE[1] + n[1] * R[1], CENTRE[2] + n[2] * R[2]], n: normalize([n[0] / R[0], n[1] / R[1], n[2] / R[2]]), uv: [0, 0], ao: 1 };
  };
  for (let i = 0; i < RINGS; i++) {
    for (let k = 0; k < SIDES; k++) quadV(mesh, vert(i, k), vert(i, k + 1), vert(i + 1, k + 1), vert(i + 1, k), MAT.FLAME);
  }
  return finishMesh(mesh);
}
