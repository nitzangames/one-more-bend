// Which blocks of the near window a camera can show: those inside the ground its view spans, on any of the
// screen shapes asked for, and those near enough to reach into the picture from any side (shadows do).
// The film's cache bakes only these, and so does the way back from the film.
import { turnToKeep, viewFov } from './camera.js';

export const SEE_TREES = 1; // only its trees show: further off than the near heights are drawn
export const SEE_ALL = 2;

const BLOCK = 96, HALF = 16;
const RADIUS = 72;     // m from a block's middle to its corners, and a little over
const MARGIN = 0.06;   // rad added to each side of the view
// m past the hand over to the far heights (square, round the car) within which a block keeps its own: the
// mist reads near heights up to that distance from the camera, which in the film stands up to 25 m off the car
const FADE_PAST = 30;

// Half the angle of ground a view spans: the widest bearing of its corners and edges.
export function groundSpread(fov, aspect, pitch, roll) {
  const ty = Math.tan(fov / 2), tx = ty * aspect, cr = Math.cos(roll), sr = Math.sin(roll);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  let spread = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const x = i * tx * cr - j * ty * sr, y = i * tx * sr + j * ty * cr;
      spread = Math.max(spread, Math.atan2(Math.abs(x), cp - y * sp));
    }
  }
  return spread;
}

// Marks into `seen`, a square of side x side blocks from block (x0, z0), what the camera shows of the
// window round (winX, winZ). cam: [x, z, yaw, pitch, roll, fov, car x, car z]; film: the camera is the
// film's, which turns to keep the car on an upright screen; near: m seen from all sides.
export function markView(seen, side, x0, z0, winX, winZ, cam, balance, film, aspects, aspectN, near) {
  const r = balance.render, camX = cam[0], camZ = cam[1], carX = cam[6], carZ = cam[7];
  const faded = r.nearFadeEnd + FADE_PAST, trees = balance.treeLod.far + RADIUS;
  const cx = Math.floor(winX / BLOCK), cz = Math.floor(winZ / BLOCK);
  for (let a = 0; a < aspectN; a++) {
    const aspect = aspects[a], fov = viewFov(cam[5], aspect, r.portraitFov);
    const yaw = film && aspect < 1
      ? turnToKeep(cam[2], carX - camX, carZ - camZ, Math.atan(Math.tan(fov / 2) * aspect * r.portraitKeep))
      : cam[2];
    const half = Math.min(Math.PI, groundSpread(fov, aspect, cam[3], cam[4]) + MARGIN);
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), ch = Math.cos(half), sh = Math.sin(half);
    for (let bz = cz - HALF; bz < cz + HALF; bz++) {
      const j = bz - z0;
      if (j < 0 || j >= side) continue;
      for (let bx = cx - HALF; bx < cx + HALF; bx++) {
        const i = bx - x0;
        if (i < 0 || i >= side || seen[j * side + i] === SEE_ALL) continue;
        const ex = Math.max(bx * BLOCK - camX, 0, camX - (bx + 1) * BLOCK);
        const ez = Math.max(bz * BLOCK - camZ, 0, camZ - (bz + 1) * BLOCK);
        const d2 = ex * ex + ez * ez;
        if (d2 < near * near) {
          seen[j * side + i] = SEE_ALL;
          continue;
        }
        const x = (bx + 0.5) * BLOCK - camX, z = (bz + 0.5) * BLOCK - camZ;
        const q = x * x + z * z;
        if (half < 2.9 && q > RADIUS * RADIUS && x * fx + z * fz < ch * Math.sqrt(q - RADIUS * RADIUS) - sh * RADIUS) continue;
        const gap = Math.max(bx * BLOCK - carX, carX - (bx + 1) * BLOCK, bz * BLOCK - carZ, carZ - (bz + 1) * BLOCK);
        if (gap < faded) seen[j * side + i] = SEE_ALL;
        else if (d2 < trees * trees) seen[j * side + i] = SEE_TREES;
      }
    }
  }
}
