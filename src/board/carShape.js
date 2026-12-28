// The car's dimensions and profile curves, shared by the body, the parts, the shaders and the tests.
// Authored with +x right, +y up, +z FORWARD; origin on the road under the middle of the car.
// Lengths were read off the mockup frames through the film cameras.

import { table, normalize } from './meshKit.js';
import { regionUV } from './carLivery.js';

export const MAT = {
  PAINT: 0, GLASS: 1, TRIM: 2, DECAL: 3, LAMP: 4, HEADLAMP: 5, METAL: 6, TYRE: 7, RIM: 8, DARK: 9,
  DISC: 10, SPOKE: 11, FLAME: 12,
};

export const AXLE_Z = 1.24, HALF_TRACK = 0.74, TYRE_RADIUS = 0.315;

// the waist line at the foot of the windows and along the bonnet edge, [z, y]
// the foot of the hatch glass, [y, z]: low, so that the window is tall above the number plate
export const HATCH_Y = 1.05, HATCH_Z = -1.738;
const BELT = [[-1.90, 0.955], [HATCH_Z, HATCH_Y], [-1.55, 1.072], [-0.5, 1.035], [0.3, 0.99], [0.80, 0.962],
  [0.83, 0.95], [1.2, 0.91], [1.5, 0.865], [1.8, 0.80], [1.92, 0.765]];
const ROOF = [[-1.43, 1.358], [-1.1, 1.385], [-0.2, 1.405], [0.21, 1.37]];
const WAIST = [[-1.86, 0.772], [-1.70, 0.808], [-1.50, 0.842], [-0.95, 0.85], [-0.55, 0.832], [0.55, 0.832],
  [0.95, 0.85], [1.55, 0.845], [1.78, 0.815], [1.90, 0.79]];
const BONNET_X = [[0.80, 0.806], [1.2, 0.80], [1.6, 0.79], [1.92, 0.755]];
const BOTTOM = [[-1.86, 0.40], [-1.70, 0.29], [1.70, 0.29], [1.86, 0.40]];
// the wheel opening, [distance from the axle, height]
const ARCH = [[0, 0.728], [0.15, 0.718], [0.27, 0.672], [0.36, 0.588], [0.418, 0.47], [0.45, 0]];

export const beltY = (z) => table(BELT, z);
export const roofY = (z) => table(ROOF, z);
export const eaveY = (z) => roofY(z) - 0.032;
// the flat flank of the glasshouse: it leans in towards the roof
export const glassX = (y) => 0.775 - (y - 1.02) * 0.63;
export const beltX = (z) => (z < HATCH_Z ? table([[-1.90, 0.752], [HATCH_Z, glassX(HATCH_Y)]], z) : z < 0.80 ? glassX(beltY(z)) : table(BONNET_X, z));
export const archY = (z) => table(ARCH, Math.abs(Math.abs(z) - AXLE_Z));

// cross section of the lower body at z, from the sill up to the waist line
export function section(z) {
  const w = table(WAIST, z), yb = table(BOTTOM, z);
  return [[w - 0.06, yb], [w - 0.022, Math.max(0.40, yb + 0.002)], [w - 0.004, 0.55], [w, 0.645], [w - 0.012, 0.80], [beltX(z), beltY(z)]];
}

// where the flank is at height y
export function sideX(y, z) {
  const s = section(z);
  return table(s.map((p) => [p[1], p[0]]), y);
}

export const sideUV = (sign) => (p) => regionUV(sign < 0 ? 'left' : 'right', p);
export const rearUV = (p) => regionUV('rear', p);
export const topUV = (p) => regionUV('top', p);
export const frontUV = (p) => regionUV('front', p);
export const tailZ = (y) => table([[0.62, -1.925], [0.955, -1.90]], y);

export const occlusion = (y) => table([[0.25, 0.45], [0.45, 0.82], [0.68, 1]], y);

// the plane of the hatch, from the foot of the glass to the lip of the roof: u across, v metres up
const HATCH_FOOT = [HATCH_Y, HATCH_Z], HATCH_TOP = [eaveY(-1.43), -1.43];
const HATCH_DIR = normalize([0, HATCH_TOP[0] - HATCH_FOOT[0], HATCH_TOP[1] - HATCH_FOOT[1]]);
export const HATCH_N = [0, HATCH_DIR[2], -HATCH_DIR[1]];
export const HATCH_LEN = Math.hypot(HATCH_TOP[0] - HATCH_FOOT[0], HATCH_TOP[1] - HATCH_FOOT[1]);
export const hatchPoint = (u, v, lift = 0) =>
  [u, HATCH_FOOT[0] + v * HATCH_DIR[1] + HATCH_N[1] * lift, HATCH_FOOT[1] + v * HATCH_DIR[2] + HATCH_N[2] * lift];
