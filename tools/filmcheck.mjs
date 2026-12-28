// How well the film camera and car match the video: projects the car box, the horizon and the tracked
// landmarks through the film camera and compares them with docs/analysis/shotN_track.json.
//   node tools/filmcheck.mjs [every]     (default: every 10th frame)
// Errors are percent of the frame width. Landmarks have no 3D position in the shot frame, so each is
// first triangulated from its own image track with the film cameras; the error left over measures
// how consistent the camera motion is with the picture.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './serve.mjs';
import { balance } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import { basis, model } from '../src/board/mat.js';
import { KEY_STRIDE, samplePose, setupShot, sourceIndex } from '../src/logic/film.js';
import { roadSurfaceHeight } from '../src/logic/road.js';

const DEG = Math.PI / 180;
const ASPECT = 16 / 9;
const CAR = { half: 0.85, height: 1.38, length: 1.95 };
// the drawn car's wheels in its own axes (board/car.js): front left and right, rear left and right
const WHEELS = [[-0.76, -1.25], [0.76, -1.25], [-0.76, 1.25], [0.76, 1.25]];
const wheelBasis = new Float64Array(9), wheelModel = new Float64Array(16);

// The world of film shot `index`: its road and the frame the shot's coordinates live in.
export function filmWorld(data, index) {
  const gd = {};
  allocateGameData(gd, data);
  gd.seed = 1;
  setupShot(gd, data, index);
  return gd;
}

// Height of each wheel's underside above the road below it, m, for a source key (13 floats, or a row).
export function wheelGaps(gd, data, pose, out = new Float64Array(4)) {
  const h = gd.filmAnchorH, s = Math.sin(h), c = Math.cos(h);
  const x = gd.filmAnchorX + c * pose[7] + s * pose[9], z = gd.filmAnchorZ + s * pose[7] - c * pose[9];
  const b = basis(wheelBasis, h + pose[10] * DEG, pose[11] * DEG, pose[12] * DEG);
  const m = model(wheelModel, b, x, gd.filmAnchorY + pose[8], z);
  for (let k = 0; k < WHEELS.length; k++) {
    const [wx, wz] = WHEELS[k];
    out[k] = m[1] * wx + m[9] * wz + m[13] - roadSurfaceHeight(gd, data, m[0] * wx + m[8] * wz + m[12], m[2] * wx + m[10] * wz + m[14]);
  }
  return out;
}

export function loadTrack(index) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, `docs/analysis/shot${index + 1}_track.json`), 'utf8'));
}

// Camera of the shot pose: position and right/up/forward in the shot frame (z forward).
function camera(pose) {
  const b = basis(new Float64Array(9), pose[3] * DEG, pose[4] * DEG, pose[5] * DEG);
  const t = Math.tan((pose[6] * DEG) / 2);
  return { o: [pose[0], pose[1], pose[2]], r: [b[0], b[1], -b[2]], u: [b[3], b[4], -b[5]], f: [b[6], b[7], -b[8]], t };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Normalised screen position of a shot-frame point, or null behind the camera.
function project(cam, p) {
  const d = [p[0] - cam.o[0], p[1] - cam.o[1], p[2] - cam.o[2]];
  const z = dot(d, cam.f);
  if (z < 0.1) return null;
  return [0.5 + dot(d, cam.r) / z / (2 * cam.t * ASPECT), 0.5 - dot(d, cam.u) / z / (2 * cam.t)];
}

export function poseAt(shot, frame) {
  const pose = new Float64Array(KEY_STRIDE);
  samplePose(shot, sourceIndex(shot, frame), pose);
  return pose;
}

// Screen bounding box [x0, y0, x1, y1] of a 3.9 x 1.70 x 1.38 m car at the pose.
export function carBox(shot, frame) {
  const pose = poseAt(shot, frame), cam = camera(pose);
  const b = basis(new Float64Array(9), pose[10] * DEG, pose[11] * DEG, pose[12] * DEG);
  const r = [b[0], b[1], -b[2]], u = [b[3], b[4], -b[5]], f = [b[6], b[7], -b[8]];
  const box = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? CAR.half : -CAR.half, y = i & 2 ? CAR.height : 0, z = i & 4 ? CAR.length : -CAR.length;
    const p = [0, 1, 2].map((c) => pose[7 + c] + r[c] * x + u[c] * y + f[c] * z);
    const s = project(cam, p);
    if (!s) continue;
    box[0] = Math.min(box[0], s[0]); box[1] = Math.min(box[1], s[1]);
    box[2] = Math.max(box[2], s[0]); box[3] = Math.max(box[3], s[1]);
  }
  // the analysts' boxes are clipped to the frame
  return box.map((v) => Math.max(0, Math.min(1, v)));
}

export function carCentreError(shot, track, frame) {
  const ours = carBox(shot, frame), theirs = track.frames[frame - shot.first].carBox;
  const dx = (ours[0] + ours[2] - theirs[0] - theirs[2]) / 2, dy = (ours[1] + ours[3] - theirs[1] - theirs[3]) / 2;
  return { err: Math.hypot(dx, dy / ASPECT) * 100, dx: dx * 100, dy: (dy / ASPECT) * 100 };
}

// Least-squares intersection of the rays to a landmark over all the frames that see it.
function triangulate(shot, landmark) {
  const A = [[1e-7, 0, 0], [0, 1e-7, 0], [0, 0, 1e-7]], v = [0, 0, 0];
  let seen = 0;
  for (const [f, pt] of Object.entries(landmark.pts)) {
    const cam = camera(poseAt(shot, Number(f)));
    const x = (pt[0] * 2 - 1) * cam.t * ASPECT, y = (1 - pt[1] * 2) * cam.t;
    const d = [0, 1, 2].map((c) => cam.f[c] + cam.r[c] * x + cam.u[c] * y);
    const n = Math.hypot(...d);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const m = (i === j ? 1 : 0) - (d[i] * d[j]) / (n * n);
        A[i][j] += m;
        v[i] += m * cam.o[j];
      }
    }
    seen++;
  }
  if (seen < 8) return null;
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(A);
  return [0, 1, 2].map((c) => det(A.map((row, i) => row.map((a, j) => (j === c ? v[i] : a)))) / d);
}

export function checkShot(index, every = 10) {
  const shot = balance.film.shots[index], track = loadTrack(index);
  const marks = (track.landmarks ?? []).map((l) => ({ name: l.name, pts: l.pts, p: triangulate(shot, l) })).filter((l) => l.p);
  const rows = [];
  for (let f = shot.first; f < shot.first + shot.frames; f += every) {
    const pose = poseAt(shot, f), cam = camera(pose);
    const car = carCentreError(shot, track, f);
    const horizon = 0.5 + Math.tan(pose[4] * DEG) / (2 * cam.t);
    const theirs = track.frames[f - shot.first].horizonY;
    let sum = 0, count = 0, worst = '';
    let max = 0;
    for (const m of marks) {
      const pt = m.pts[f], s = pt && project(cam, m.p);
      if (!s) continue;
      const e = Math.hypot(s[0] - pt[0], (s[1] - pt[1]) / ASPECT) * 100;
      sum += e;
      count++;
      if (e > max) { max = e; worst = m.name; }
    }
    rows.push({ f, car: car.err, dx: car.dx, dy: car.dy, horizon: ((horizon - theirs) / ASPECT) * 100, landmarks: count ? sum / count : NaN, count, max, worst });
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const every = Number(process.argv[2] || 10);
  const pct = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-').padStart(6);
  for (let i = 0; i < balance.film.shots.length; i++) {
    const rows = checkShot(i, every);
    console.log(`shot ${i + 1}   frame    car    (dx     dy)  horizon  landmarks (n)  worst`);
    for (const r of rows) {
      console.log(`        ${String(r.f).padStart(6)} ${pct(r.car)} ${pct(r.dx)} ${pct(r.dy)}  ${pct(r.horizon)}  ${pct(r.landmarks)} (${String(r.count).padStart(2)})  ${r.worst} ${pct(r.max)}`);
    }
    const mean = (k) => rows.reduce((a, r) => a + (Number.isFinite(r[k]) ? Math.abs(r[k]) : 0), 0) / rows.filter((r) => Number.isFinite(r[k])).length;
    console.log(`  mean: car ${mean('car').toFixed(2)}%  max car ${Math.max(...rows.map((r) => r.car)).toFixed(2)}%  horizon ${mean('horizon').toFixed(2)}%  landmarks ${mean('landmarks').toFixed(2)}%`);
  }
}
