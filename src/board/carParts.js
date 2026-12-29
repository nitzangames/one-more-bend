// Everything bolted to the shell: bumpers, lamps, number plate, roof wing, wiper, mirrors, handles,
// mud flaps, exhaust, aerial and the front lamp pod. Same authored space as carMesh.js.

import { bevelBox, createMesh, disc, face, finishMesh, quadV, tube, add, scale, normalize, sub } from './meshKit.js';
import { regionUV, decalUV } from './carLivery.js';
import { MAT, HATCH_N, hatchPoint, sideX, sideUV, rearUV, frontUV, tailZ, occlusion } from './carShape.js';

const swatch = (name) => () => decalUV(name, 0.5, 0.5);
const white = swatch('white'), grey = swatch('grey'), red = swatch('red'), wingGreen = swatch('wingGreen');

// tubes carry no uv of their own, so the red one is built as short boxes
function redTube(mesh, pts, r) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], along = sub(b, a), len = Math.hypot(along[0], along[1], along[2]);
    const d = scale(along, 1 / len), up = normalize([-d[1], d[0], 0]), out = [0, 0, 1];
    bevelBox(mesh, scale(add(a, b), 0.5), [len * 0.55, r, r], r * 0.5, MAT.DECAL, red, 1, [d, up, out]);
  }
}

// A bumper: a profile [[inset, y]] swept round the end of the car along a plan path [[x, z]] that
// starts on the centreline; mirrored to the other side. endUV paints the faces across the car.
function bumper(mesh, path, profile, endUV) {
  for (const sign of [-1, 1]) {
    const out = path.map((p, i) => {
      const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, path.length - 1)];
      // outwards: away from the middle of the car
      const dz = path[path.length - 1][1] > path[0][1] ? 1 : -1;
      return normalize([(b[1] - a[1]) * dz, 0, -(b[0] - a[0]) * dz]);
    });
    const vert = (i, k, ny, n2) => {
      const [inset, y] = profile[k];
      const p = [sign * (path[i][0] + out[i][0] * inset), y, path[i][1] + out[i][2] * inset];
      return { p, n: normalize([sign * out[i][0] * n2, ny, out[i][2] * n2]), ao: occlusion(y) };
    };
    for (let i = 0; i + 1 < path.length; i++) {
      const across = Math.abs(path[i + 1][0] - path[i][0]) > Math.abs(path[i + 1][1] - path[i][1]);
      const uv = across ? endUV : sideUV(sign);
      for (let k = 0; k + 1 < profile.length; k++) {
        const dIn = profile[k + 1][0] - profile[k][0], dy = profile[k + 1][1] - profile[k][1];
        const len = Math.hypot(dIn, dy) || 1;
        // the profile runs from the top down
        const ny = dIn / len, n2 = -dy / len;
        const q = [vert(i, k, ny, n2), vert(i, k + 1, ny, n2), vert(i + 1, k + 1, ny, n2), vert(i + 1, k, ny, n2)];
        for (const v of q) v.uv = uv(v.p);
        quadV(mesh, q[0], q[1], q[2], q[3], MAT.PAINT);
      }
    }
    // close the ends
    const last = path.length - 1;
    face(mesh, profile.map((_, k) => vert(last, k, 0, 1).p), [0, 0, path[last][1] > path[0][1] ? 1 : -1], MAT.PAINT, sideUV(sign));
  }
}

function bumpers(mesh) {
  bumper(mesh, [[0, -1.978], [0.63, -1.978], [0.735, -1.955], [0.792, -1.90], [0.822, -1.80], [0.838, -1.665]],
    [[-0.07, 0.645], [-0.014, 0.643], [0, 0.628], [0, 0.415], [-0.016, 0.398], [-0.07, 0.392]], rearUV);
  bumper(mesh, [[0, 1.975], [0.60, 1.975], [0.73, 1.945], [0.795, 1.87], [0.83, 1.74], [0.838, 1.668]],
    [[-0.08, 0.52], [-0.016, 0.515], [0, 0.498], [0, 0.265], [-0.018, 0.245], [-0.09, 0.238]], frontUV);
  // the splitter and the dark valance under the tail
  bevelBox(mesh, [0, 0.232, 1.91], [0.70, 0.012, 0.07], 0.008, MAT.TRIM);
  bevelBox(mesh, [0, 0.335, -1.875], [0.70, 0.065, 0.045], 0.02, MAT.DARK, null, 0.5);
  // slot in the foot of the rear bumper and the red towing eye
  bevelBox(mesh, [0.02, 0.448, -1.979], [0.058, 0.017, 0.006], 0.008, MAT.DARK, null, 0.3);
  const loop = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    loop.push([0.54 + Math.cos(a) * 0.022, 0.36 + Math.sin(a) * 0.04, -1.985]);
  }
  redTube(mesh, loop, 0.009);
  // two tail pipes, sooted black
  for (const [x, r] of [[-0.545, 0.043], [-0.445, 0.028]]) {
    tube(mesh, [[x, 0.318, -1.82], [x, 0.318, -1.985]], r, 12, MAT.TRIM, 0.45);
    disc(mesh, [x, 0.318, -1.975], [0, 0, -1], 0, r * 0.82, 12, MAT.DARK, null, 0.05);
  }
}

// The tall three-band clusters: a shallow block whose outer edge leans in towards the top and wraps
// a little way round the corner of the car.
function tailLamps(mesh) {
  const Y0 = 0.664, Y1 = 0.946, IN = 0.606, F = -1.944, B = -1.89;
  for (const sign of [-1, 1]) {
    const uv = (p) => [(Math.abs(p[0]) - IN) / 0.15, (p[1] - Y0) / (Y1 - Y0)];
    const at = (x, y, z) => [sign * x, y, z];
    const OB = 0.756, OT = 0.737;
    const front = [at(IN, Y0, F), at(OB, Y0, F + 0.006), at(OT, Y1, F + 0.028), at(IN, Y1, F + 0.022)];
    const back = [at(IN, Y0, B), at(OB + 0.008, Y0, B), at(OT + 0.008, Y1, B + 0.02), at(IN, Y1, B + 0.02)];
    face(mesh, front, [0, 0.15, -1], MAT.LAMP, uv);
    const sides = [[0, -1, 0], [sign, 0.1, -0.2], [0, 1, 0], [-sign, 0, 0]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(mesh, [front[i], front[j], back[j], back[i]], sides[i], MAT.LAMP, (p) => [0.5, uv(p)[1]]);
    }
  }
}

function plate(mesh) {
  const z = tailZ(0.86);
  // the raised surround of the plate recess with a grey block at each end
  for (const y of [0.782, 0.944]) bevelBox(mesh, [0, y, tailZ(y) - 0.004], [0.312, 0.011, 0.011], 0.006, MAT.PAINT, rearUV);
  for (const x of [-0.286, 0.286]) bevelBox(mesh, [x, 0.863, z - 0.004], [0.028, 0.072, 0.011], 0.006, MAT.DECAL, grey);
  face(mesh, [[-0.256, 0.794, tailZ(0.794) - 0.001], [0.256, 0.794, tailZ(0.794) - 0.001], [0.256, 0.932, tailZ(0.932) - 0.001], [-0.256, 0.932, tailZ(0.932) - 0.001]],
    [0, 0, -1], MAT.DARK, null, 0.35);
  face(mesh, [[-0.245, 0.805, z - 0.008], [0.245, 0.805, z - 0.008], [0.245, 0.920, z - 0.008], [-0.245, 0.920, z - 0.008]],
    [0, 0, -1], MAT.DECAL, (p) => decalUV('plate', (p[0] + 0.245) / 0.49, (0.920 - p[1]) / 0.115));
  // tailgate release
  bevelBox(mesh, [0, 0.722, -1.925], [0.075, 0.029, 0.016], 0.008, MAT.TRIM);
}

function wing(mesh) {
  const half = 0.535;
  // the lettered face looks back and a little down, so from above it narrows to a dark lip
  const a = [1.400, -1.492], b = [1.502, -1.505], c = [1.505, -1.470], d = [1.394, -1.457];
  const quad = (p, q, out, mat, uv) => face(mesh, [[-half, p[0], p[1]], [half, p[0], p[1]], [half, q[0], q[1]], [-half, q[0], q[1]]], out, mat, uv);
  quad(a, b, [0, -0.12, -1], MAT.DECAL, (p) => decalUV('wing', (p[0] + half) / (2 * half), (b[0] - p[1]) / (b[0] - a[0])));
  quad(b, c, [0, 1, 0], MAT.DECAL, wingGreen);
  quad(c, d, [0, 0, 1], MAT.DECAL, wingGreen);
  quad(d, a, [0, -1, 0], MAT.DECAL, wingGreen);
  bevelBox(mesh, [0, 1.483, -1.438], [half, 0.008, 0.036], 0.006, MAT.DECAL, wingGreen);
  // end plates
  for (const sign of [-1, 1]) {
    const outline = [[1.374, -1.512], [1.522, -1.522], [1.514, -1.385], [1.362, -1.31]];
    const at = (x) => outline.map(([y, z]) => [sign * x, y, z]);
    const inner = at(half - 0.004), outer = at(half + 0.018);
    face(mesh, inner, [-sign, 0, 0], MAT.DECAL, wingGreen);
    face(mesh, outer, [sign, 0, 0], MAT.DECAL, wingGreen);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const mid = [0, (outline[i][0] + outline[j][0]) / 2, (outline[i][1] + outline[j][1]) / 2];
      face(mesh, [inner[i], inner[j], outer[j], outer[i]], sub(mid, [0, 1.44, -1.43]), MAT.DECAL, wingGreen);
    }
    bevelBox(mesh, [sign * 0.33, 1.360, -1.455], [0.02, 0.022, 0.028], 0.006, MAT.TRIM);
  }
}

function wiperAndAerial(mesh) {
  const lift = 0.022;
  disc(mesh, hatchPoint(0.27, 0.004, 0.012), HATCH_N, 0, 0.028, 10, MAT.TRIM);
  tube(mesh, [hatchPoint(0.27, 0.004, lift), hatchPoint(0.19, 0.062, lift + 0.01), hatchPoint(-0.04, 0.086, lift)], 0.009, 5, MAT.TRIM);
  tube(mesh, [hatchPoint(0.22, 0.064, lift), hatchPoint(-0.35, 0.095, 0.018)], 0.011, 5, MAT.TRIM);
  // roof aerial
  bevelBox(mesh, [0, 1.397, -0.17], [0.018, 0.012, 0.028], 0.008, MAT.TRIM);
  tube(mesh, [[0, 1.39, -0.17], [0, 1.73, -0.245]], 0.0065, 5, MAT.TRIM);
}

// The bent whip that sticks out left of the wing, and the loose white strapping by it. The mockup's
// car has them in one shot only, so they are a mesh of their own (balance.render.looseWhip).
export function buildWhip() {
  const mesh = createMesh();
  tube(mesh, [[-0.57, 1.385, -1.49], [-0.74, 1.428, -1.54], [-0.86, 1.405, -1.575], [-0.98, 1.412, -1.60], [-1.09, 1.45, -1.62]],
    (i) => 0.012 - i * 0.0016, 5, MAT.TRIM);
  for (const [dx, dy] of [[0, 0], [0.02, -0.02]]) {
    tube(mesh, [[-0.565 - dx, 1.37 + dy, -1.43], [-0.66 - dx, 1.33 + dy, -1.50], [-0.655, 1.265 + dy, -1.54], [-0.615, 1.30 + dy, -1.56], [-0.60, 1.36, -1.53]],
      0.0055, 4, MAT.PAINT);
  }
  return finishMesh(mesh);
}

function sideFittings(mesh) {
  for (const sign of [-1, 1]) {
    // door mirror: white shell, dark glass facing back, black foot
    bevelBox(mesh, [sign * 0.892, 1.045, 0.62], [0.070, 0.056, 0.046], 0.028, MAT.PAINT, white);
    bevelBox(mesh, [sign * 0.892, 1.045, 0.574], [0.064, 0.050, 0.003], 0.003, MAT.GLASS);
    bevelBox(mesh, [sign * 0.815, 1.005, 0.645], [0.045, 0.016, 0.025], 0.008, MAT.TRIM);
    // door handles
    for (const [z, y] of [[-0.33, 0.93], [-1.22, 0.968]]) {
      bevelBox(mesh, [sign * (sideX(y, z) - 0.001), y, z], [0.008, 0.022, 0.055], 0.006, MAT.TRIM);
    }
    // the sill step between the arches
    bevelBox(mesh, [sign * 0.804, 0.338, 0], [0.028, 0.052, 0.81], 0.016, MAT.PAINT, sideUV(sign), 0.8);
  }
}

function mudFlaps(mesh) {
  for (const sign of [-1, 1]) {
    for (const [z, x, hw] of [[-1.69, 0.76, 0.092], [0.775, 0.772, 0.082]]) {
      bevelBox(mesh, [sign * x, 0.235, z], [hw, 0.125, 0.007], 0.004, MAT.TRIM);
      const zb = z - 0.0085;
      face(mesh, [[sign * x - hw * 0.9, 0.12, zb], [sign * x + hw * 0.9, 0.12, zb], [sign * x + hw * 0.9, 0.265, zb], [sign * x - hw * 0.9, 0.265, zb]],
        [0, 0, -1], MAT.DECAL, (p) => decalUV('flap', (p[0] - sign * x + hw * 0.9) / (hw * 1.8), (0.265 - p[1]) / 0.145));
    }
  }
}

function frontEnd(mesh) {
  // twin round headlamps in their chrome rings
  for (const sign of [-1, 1]) {
    for (const [x, r] of [[0.44, 0.072], [0.625, 0.066]]) {
      disc(mesh, [sign * x, 0.64, 1.958], [0, 0, 1], r, r + 0.014, 18, MAT.METAL);
      disc(mesh, [sign * x, 0.64, 1.956], [0, 0, 1], 0, r, 18, MAT.HEADLAMP, (t) => [t, 0]);
    }
    bevelBox(mesh, [sign * 0.74, 0.55, 1.945], [0.055, 0.022, 0.012], 0.008, MAT.DECAL, () => regionUV('right', [0, 0.70, 1.80]));
  }
  // rally lamp pod with its four white covers
  bevelBox(mesh, [0, 0.802, 1.90], [0.47, 0.048, 0.045], 0.028, MAT.PAINT, white);
  for (const x of [-0.345, -0.115, 0.115, 0.345]) {
    tube(mesh, [[x, 0.806, 1.905], [x, 0.806, 1.98]], 0.068, 14, MAT.PAINT);
    disc(mesh, [x, 0.806, 1.98], [0, 0, 1], 0, 0.068, 14, MAT.PAINT, () => decalUV('white', 0.5, 0.5));
  }
  // wipers on the screen
  for (const x of [-0.25, 0.3]) tube(mesh, [[x, 0.985, 0.80], [x - 0.34, 1.07, 0.66]], 0.009, 4, MAT.TRIM);
}

export function addDetails(mesh) {
  bumpers(mesh);
  tailLamps(mesh);
  plate(mesh);
  wing(mesh);
  wiperAndAerial(mesh);
  sideFittings(mesh);
  mudFlaps(mesh);
  frontEnd(mesh);
}
