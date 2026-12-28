// Builds src/film.js from the camera solve and the frame analysis in docs/analysis.
//   node tools/buildfilm.mjs [--frames <dir with f_0001.jpg ...>]
// With --frames the repeated video frames are found again by image difference (ffmpeg) and must
// agree with the solve's list; without it the solve's list is used.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from './serve.mjs';
import { filmWorld, wheelGaps } from './filmcheck.mjs';
import { balance } from '../src/balance.js';
import { basis } from '../src/board/mat.js';
import * as E from '../src/enums.js';

const DEG = Math.PI / 180;
const ASPECT = 16 / 9;
const load = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/analysis', name), 'utf8'));

// What the analysts saw that the solve does not hold. sunAz is relative to the shot frame.
// patch: [frame, x, z, radius, strength] keys of an extra pool of sun, shot frame.
const SHOTS = [
  { first: 1, frames: 103, recipe: E.RC_A_DAWN, at: [0, 50, 0, 0], mood: E.MOOD_DAWN, sunAz: 60, patch: [],
    // the far hill over the middle ridge, pale with distance: it would stand in the later shots' way
    // in any recipe
    ranges: [
      [-900, 1200, 190, -650, 1338, 236, 420], [-650, 1338, 236, -469, 1411, 230, 420],
      [-469, 1411, 230, -271, 1463, 222, 420], [-271, 1463, 222, 17, 1488, 210, 420],
      [17, 1488, 210, 340, 1451, 204, 420], [340, 1451, 204, 569, 1378, 160, 420],
      [569, 1378, 160, 718, 1308, 146, 420], [718, 1308, 146, 1000, 1080, 130, 420],
    ] },
  { first: 104, frames: 87, recipe: E.RC_B_LAKE_BRIDGE, at: [0, 27, 0, 0], mood: E.MOOD_GREY, sunAz: 125, patch: [],
    // the blue ranges at the left skyline, one over the other: they would stand in the next shot's way
    // in any recipe
    ranges: [
      [-847, 452, 72, -775, 566, 96, 230], [-775, 566, 96, -727, 628, 72, 230], [-727, 628, 72, -661, 696, 90, 230],
      [-661, 696, 90, -597, 752, 56, 230],
      [-1330, 716, 90, -1215, 897, 140, 420], [-1215, 897, 140, -1139, 992, 148, 420],
      [-1200, 1110, 172, -1090, 1200, 160, 260], [-455, 430, 80, -385, 490, 80, 110],
      [-1139, 992, 148, -1034, 1100, 196, 420], [-1034, 1100, 196, -953, 1171, 134, 420], [-953, 1171, 134, -859, 1241, 116, 420],
    ] },
  { first: 191, frames: 88, recipe: E.RC_B_LAKE_BRIDGE, at: [-58.74, 7.34, 101.51, -3.43], mood: E.MOOD_STORM, sunAz: 110, patch: [] },
  { first: 279, frames: 68, recipe: E.RC_D_RIDGE, at: [0, 48, 0, 0], mood: E.MOOD_RAIN, sunAz: 25,
    patch: [[289, 38, 55, 40, 1], [337, 40, 85, 45, 1]] },
  { first: 347, frames: 73, recipe: E.RC_E_VILLAGE, at: [0, 40, 0, 0], mood: E.MOOD_SUNRISE, sunAz: 9, patch: [],
    // the valley left of the village: a middle slope with hedges and the far ridge with its conifers;
    // film only, for the road of the free drive runs off that way
    ranges: [
      [-730, 700, 110, -605, 700, 120, 240], [-605, 700, 120, -355, 700, 137, 240], [-355, 700, 137, -255, 705, 145, 220],
      [-255, 705, 145, -136, 705, 148, 220], [-136, 705, 148, -42, 695, 135, 220], [-42, 695, 135, 60, 680, 122, 220],
      [60, 680, 122, 200, 640, 100, 220], [-520, 470, 78, -330, 480, 72, 130], [-330, 480, 72, -180, 500, 66, 130],
      [-180, 500, 66, -60, 520, 58, 130],
    ],
    trees: [
      [-342, 701, E.TREE_SPRUCE, 0.76], [-335, 701, E.TREE_SPRUCE, 0.77], [-329, 696, E.TREE_SPRUCE, 0.79], [-323, 706, E.TREE_SPRUCE, 0.67],
      [-318, 695, E.TREE_SPRUCE, 0.94], [-312, 694, E.TREE_SPRUCE, 1.03], [-305, 704, E.TREE_SPRUCE, 0.93], [-300, 693, E.TREE_SPRUCE, 0.92],
      [-297, 696, E.TREE_SPRUCE, 0.83], [-293, 701, E.TREE_SPRUCE, 0.92], [-286, 702, E.TREE_SPRUCE, 1.01], [-281, 704, E.TREE_SPRUCE, 0.97],
      [-276, 710, E.TREE_SPRUCE, 1.18], [-269, 705, E.TREE_SPRUCE, 0.97], [-265, 698, E.TREE_SPRUCE, 0.90], [-258, 700, E.TREE_SPRUCE, 1.20],
      [-253, 709, E.TREE_SPRUCE, 1.22], [-250, 697, E.TREE_SPRUCE, 1.26], [-244, 710, E.TREE_SPRUCE, 1.10], [-241, 704, E.TREE_SPRUCE, 1.25],
      [-236, 694, E.TREE_SPRUCE, 1.11], [-229, 706, E.TREE_SPRUCE, 1.02], [-224, 695, E.TREE_SPRUCE, 0.98], [-217, 696, E.TREE_SPRUCE, 1.12],
      [-212, 696, E.TREE_SPRUCE, 1.16], [-208, 704, E.TREE_SPRUCE, 0.93], [-203, 697, E.TREE_SPRUCE, 0.96], [-196, 707, E.TREE_SPRUCE, 0.95],
      [-189, 697, E.TREE_SPRUCE, 0.95], [-182, 704, E.TREE_SPRUCE, 0.82], [-174, 697, E.TREE_SPRUCE, 0.84], [-168, 699, E.TREE_SPRUCE, 0.83],
      [-164, 695, E.TREE_SPRUCE, 0.91], [-159, 703, E.TREE_SPRUCE, 0.82], [-154, 709, E.TREE_SPRUCE, 0.84], [-148, 708, E.TREE_SPRUCE, 0.71],
      [-144, 708, E.TREE_SPRUCE, 0.91], [-140, 696, E.TREE_SPRUCE, 0.87], [-132, 696, E.TREE_SPRUCE, 0.91], [-372, 703, E.TREE_SPRUCE, 0.56],
      [-361, 696, E.TREE_SPRUCE, 0.46], [-120, 708, E.TREE_SPRUCE, 0.51], [-104, 704, E.TREE_SPRUCE, 0.51], [-81, 706, E.TREE_SPRUCE, 0.60],
      [-66, 699, E.TREE_SPRUCE, 0.49], [-527, 700, E.TREE_OAK, 1.4], [-334, 450, E.TREE_SPRUCE, 1.5], [-331, 452, E.TREE_SPRUCE, 0.8],
    ],
    blobs: [
      [-468, 452, 9, 0.9, E.MIX_BROADLEAF, 0.62], [-458, 454, 9, 0.9, E.MIX_BROADLEAF, 0.80], [-440, 457, 9, 0.9, E.MIX_BROADLEAF, 0.82],
      [-431, 458, 9, 0.9, E.MIX_BROADLEAF, 0.93], [-417, 461, 9, 0.9, E.MIX_BROADLEAF, 0.61], [-403, 463, 9, 0.9, E.MIX_BROADLEAF, 0.76],
      [-391, 465, 9, 0.9, E.MIX_BROADLEAF, 0.66], [-375, 468, 9, 0.9, E.MIX_BROADLEAF, 0.81], [-363, 470, 9, 0.9, E.MIX_BROADLEAF, 0.73],
      [-327, 479, 8, 0.9, E.MIX_BROADLEAF, 0.83], [-315, 481, 8, 0.9, E.MIX_BROADLEAF, 0.74], [-303, 483, 8, 0.9, E.MIX_BROADLEAF, 0.57],
      [-294, 484, 8, 0.9, E.MIX_BROADLEAF, 0.53], [-273, 488, 8, 0.9, E.MIX_BROADLEAF, 0.75], [-260, 490, 8, 0.9, E.MIX_BROADLEAF, 0.53],
      [-249, 492, 8, 0.9, E.MIX_BROADLEAF, 0.68], [-213, 500, 8, 0.9, E.MIX_BROADLEAF, 0.58], [-197, 503, 8, 0.9, E.MIX_BROADLEAF, 0.51],
      [-187, 504, 8, 0.9, E.MIX_BROADLEAF, 0.70], [-171, 507, 8, 0.9, E.MIX_BROADLEAF, 0.70], [-159, 509, 8, 0.9, E.MIX_BROADLEAF, 0.72],
      [-144, 511, 8, 0.9, E.MIX_BROADLEAF, 0.59], [-132, 513, 8, 0.9, E.MIX_BROADLEAF, 0.75], [-117, 515, 8, 0.9, E.MIX_BROADLEAF, 0.61],
      [-416, 402, 14, 0.9, E.MIX_BROADLEAF, 0.97], [-394, 410, 14, 0.9, E.MIX_BROADLEAF, 0.88], [-372, 419, 14, 0.9, E.MIX_BROADLEAF, 0.86],
      [-248, 420, 10, 0.9, E.MIX_BROADLEAF, 0.55], [-223, 425, 10, 0.9, E.MIX_BROADLEAF, 0.84], [-194, 431, 10, 0.9, E.MIX_BROADLEAF, 0.75],
    ] },
];

function duplicatesByImage(dir) {
  const out = path.join(os.tmpdir(), `ydiff_${process.pid}.txt`);
  execFileSync('ffmpeg', ['-v', 'error', '-framerate', '30', '-i', path.join(dir, 'f_%04d.jpg'), '-vf',
    `scale=480:270,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=${out}`,
    '-f', 'null', '-']);
  const diffs = [...fs.readFileSync(out, 'utf8').matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  fs.unlinkSync(out);
  // diffs[i] is between frames i+2 and i+1; a repeat differs only by JPEG noise
  return (f) => f >= 2 && diffs[f - 2] < 0.6;
}

// Ray through a normalised screen point, in the shot frame (x right, y up, z forward).
function ray(cam, sx, sy) {
  const b = basis(new Float64Array(9), cam.yawDeg * DEG, cam.pitchDeg * DEG, cam.rollDeg * DEG);
  const t = Math.tan((cam.fov * DEG) / 2);
  const x = (sx * 2 - 1) * t * ASPECT, y = (1 - sy * 2) * t;
  return [b[6] + b[0] * x + b[3] * y, b[7] + b[1] * x + b[4] * y, -(b[8] + b[2] * x + b[5] * y)];
}

// The point on that ray `dist` metres ahead of the camera, measured along the ground.
function unproject(cam, sx, sy, dist) {
  const d = ray(cam, sx, sy);
  const k = dist / Math.hypot(d[0], d[2]);
  return [cam.cam[0] + d[0] * k, cam.cam[1] + d[1] * k, cam.cam[2] + d[2] * k];
}

const frameArg = process.argv.indexOf('--frames');
const byImage = frameArg > 0 ? duplicatesByImage(process.argv[frameArg + 1]) : null;

const solves = SHOTS.map((_, i) => load(`solve_shot${i + 1}.json`));
const lamps = load('tail_lamps.json').frames;
const tracks = SHOTS.map((_, i) => load(`shot${i + 1}_track.json`));

function camAt(shot, f) {
  const s = solves[shot], fr = s.frames[f - SHOTS[shot].first];
  return { ...fr, fov: s.fovY_deg };
}

// Turns a value per video frame into as few linear ramps [type, from, to, v0, v1] as fit it.
function ramps(type, first, values, tolerance = 0.015) {
  const out = [];
  let a = 0;
  while (a < values.length) {
    let b = a;
    for (let c = a + 1; c < values.length; c++) {
      let ok = true;
      for (let k = a; k <= c; k++) {
        if (Math.abs(values[a] + ((values[c] - values[a]) * (k - a)) / (c - a) - values[k]) > tolerance) ok = false;
        if (values[k] === 0 && (values[a] !== 0 || values[c] !== 0)) ok = false;
      }
      if (!ok) break;
      b = c;
    }
    if (values[a] !== 0 || values[b] !== 0) out.push([type, first + a, first + b, values[a], values[b]]);
    a = b + 1;
  }
  return out;
}

const range = (type, from, to, v0 = 1, v1 = v0) => [type, from, to, v0, v1];
const perFrame = (shot, fn) => Array.from({ length: SHOTS[shot].frames }, (_, i) => fn(tracks[shot].frames[i], SHOTS[shot].first + i));

function events(shot) {
  if (shot === 0) {
    return [
      ...ramps(E.FEV_BRAKE, 1, perFrame(0, (f) => f.brake)),
      range(E.FEV_SPRAY, 1, 103), range(E.FEV_SPLASH, 97, 103, 1, 0.7),
    ];
  }
  if (shot === 1) {
    return [
      ...ramps(E.FEV_BRAKE, 104, perFrame(1, (f) => Number(f.brake))),
      ...[[160, 161], [167, 170], [172, 178], [187, 190]].map(([a, b]) => range(E.FEV_FLAME, a, b)),
    ];
  }
  if (shot === 2) {
    return [
      range(E.FEV_BRAKE, 206, 278),
      // the track's flash is the bolt light; its cloud glow (from 251) lights the sky only, so weaker
      ...ramps(E.FEV_FLASH, 191, perFrame(2, (f) => Math.max(f.flash, f.cloudGlow * 0.4))),
      range(E.FEV_BOLT, 227, 238), range(E.FEV_BOLT, 239, 243, 0.8, 0.6), range(E.FEV_BOLT, 244, 250, 0.4, 0.1),
      range(E.FEV_HEAD, 245, 278),
      ...[[204, 205], [212, 214], [221, 223], [240, 248], [269, 270], [272, 276]].map(([a, b]) => range(E.FEV_FLAME, a, b)),
      // little spray shows in the storm and the rain: the road there throws a thin mist
      range(E.FEV_SPRAY, 191, 278, 0.14),
      range(E.FEV_DUST, 195, 199, 1, 0.5), range(E.FEV_MUD, 251, 278),
      // past the bridge the climb is gravel, which the headlights pick out
      range(E.FEV_GRAVEL, 236, 250, 0, 1), range(E.FEV_GRAVEL, 251, 278),
      // rain as the video shows it: thick round the strikes, all but gone between them
      range(E.FEV_RAIN, 191, 226, 0.1), range(E.FEV_RAIN, 227, 238), range(E.FEV_RAIN, 239, 250, 0.12),
      range(E.FEV_RAIN, 251, 265, 1.7), range(E.FEV_RAIN, 266, 269, 0.55, 0.15), range(E.FEV_RAIN, 270, 278, 0.04),
    ];
  }
  if (shot === 3) {
    // no flash channel in the track: the envelope is read off the sky means in shot4.md
    const flash = [0.8, 0.5, 0.38, 0.45, 0.36, 0.42, 0.35, 0.4, 0.34, 0.38, 1, 0.65, 0.65, 0.45, 0.25, 0.14];
    return [
      range(E.FEV_BRAKE, 279, 346),
      ...ramps(E.FEV_FLASH, 301, flash, 0.001),
      range(E.FEV_BOLT, 301, 316), range(E.FEV_BOLT, 317, 320, 0.7, 0.45), range(E.FEV_BOLT, 321, 325, 0.2, 0.05),
      range(E.FEV_SPRAY, 279, 346, 0.16),
      range(E.FEV_RAIN, 279, 300, 0.2), range(E.FEV_RAIN, 301, 320), range(E.FEV_RAIN, 321, 346, 0.8),
    ];
  }
  return [
    ...ramps(E.FEV_BRAKE, 347, perFrame(4, (f) => Number(f.brakeLights))),
    range(E.FEV_SPRAY, 347, 419, 0.25), range(E.FEV_SPLASH, 381, 383, 0.6, 1), range(E.FEV_SPLASH, 384, 389, 1, 0.3),
    range(E.FEV_RAIN, 347, 419, 0.04), // a few sunlit drops
  ];
}

// Bolt polylines in pixels of a 1920x1080 frame, pushed out to `dist` behind the far hill.
function bolt(shot) {
  if (shot === 2) {
    const px = tracks[2].boltPolylinePx_f229, cam = camAt(2, 229);
    return px.map(([x, y]) => unproject(cam, x / 1920, y / 1080, 600));
  }
  if (shot === 3) {
    const px = [[768, 0], [762, 28], [758, 54], [742, 80], [738, 106], [736, 132], [741, 158], [743, 184], [744, 210],
      [756, 236], [770, 262], [783, 288], [799, 314], [821, 340], [835, 363]];
    const cam = camAt(3, 301);
    return px.map(([x, y]) => unproject(cam, x / 1920, y / 1080, 700));
  }
  return [];
}

// Birds as world points at a few key frames: { frames: [...], n, pos: [x, y, z] * n per key }.
function birds(shot) {
  if (shot === 0) {
    const keys = [44, 54, 64, 74, 84, 94, 103];
    const at = keys.map((f) => tracks[0].frames[f - 1].birds.map(([x, y]) => unproject(camAt(0, f), x, y, 60)));
    // the flock enters from the left edge about f36: run the first interval backwards
    const before = at[0].map((p, i) => p.map((v, c) => v - (at[1][i][c] - v) * 0.8));
    return { from: 36, n: at[0].length, early: at[0].length, lateFrom: 36, frames: [36, ...keys], pos: [before, ...at].flat(2) };
  }
  if (shot === 4) {
    // six high birds in a loose box, and a thicker far flock over the valley from about f387
    const boxes = [[347, 580, 250, 665, 330], [377, 548, 205, 633, 295], [397, 620, 178, 700, 268], [419, 660, 157, 737, 245]];
    const slots = [[0.05, 0.9], [0.25, 0.55], [0.45, 0.25], [0.6, 0.6], [0.8, 0.05], [0.95, 0.4]];
    const far = [[387, 360, 548], [419, 462, 512]];
    const pos = [];
    for (const [f, x0, y0, x1, y1] of boxes) {
      for (const [u, v] of slots) pos.push(unproject(camAt(4, f), (x0 + (x1 - x0) * u) / 1920, (y0 + (y1 - y0) * v) / 1080, 90));
      const t = Math.max(0, (f - 387) / 32);
      const x = far[0][1] + (far[1][1] - far[0][1]) * t, y = far[0][2] + (far[1][2] - far[0][2]) * t;
      for (let i = 0; i < 26; i++) {
        const u = ((i * 0.618) % 1) - 0.5, v = ((i * 0.381) % 1) - 0.5;
        pos.push(unproject(camAt(4, f), (x + u * 85) / 1920, (y + v * 16) / 1080, 420 + 40 * u));
      }
    }
    return { from: 347, n: 32, early: 6, lateFrom: 387, frames: boxes.map((b) => b[0]), pos: pos.flat() };
  }
  return null;
}

// Car speed, sideways speed and yaw rate per key from the solved track, through a triangular
// low-pass of +-3 keys (about 0.25 s at 24 fps). Rows are camera (7), car x y z yaw pitch roll.
function motion(rows) {
  const n = rows.length;
  const raw = rows.map((row, i) => {
    const a = rows[Math.max(0, i - 1)], b = rows[Math.min(n - 1, i + 1)];
    const per = 24 / (Math.min(n - 1, i + 1) - Math.max(0, i - 1));
    const vx = (b[7] - a[7]) * per, vz = (b[9] - a[9]) * per, yaw = row[10] * DEG;
    let turn = b[10] - a[10];
    turn -= 360 * Math.round(turn / 360);
    return [vx * Math.sin(yaw) + vz * Math.cos(yaw), vx * Math.cos(yaw) - vz * Math.sin(yaw), turn * DEG * per];
  });
  return raw.map((_, i) => [0, 1, 2].map((c) => {
    let sum = 0, weight = 0;
    for (let k = -3; k <= 3; k++) {
      if (i + k < 0 || i + k >= n) continue;
      sum += raw[i + k][c] * (4 - Math.abs(k));
      weight += 4 - Math.abs(k);
    }
    return sum / weight;
  }));
}

// The solve's car hovers over or sinks into the fitted road here and there. Its pitch and roll are
// brought to the road's where they differ by more than the slack, then it is slid along the ray from the
// camera through its middle (same place on screen, size within SLIDE) until the wheels touch. Where
// that ray runs along the road a slide cannot do it, and the rest is a straight lift or drop.
const SLIDE = 0.025, PITCH_SLACK = 0.6, ROLL_SLACK = 0.6, MIDDLE = 0.69, SOFT = 0.4;
const LEAN = [2, 8]; // deg, the most the body pitches and rolls over the wheels
const LAMP = [0.68, 0.79, -1.94]; // m, a tail lamp's centre: out from the middle, up, ahead
// per angle: row column, distance between the wheel pairs, slack, one pair, the other
const LEVELS = [[11, 2.5, PITCH_SLACK, [0, 1], [2, 3]], [12, 1.52, ROLL_SLACK, [0, 2], [1, 3]]];
const gaps = new Float64Array(4);

function seatCar(gd, data, row) {
  const mean = () => { wheelGaps(gd, data, row, gaps); return (gaps[0] + gaps[1] + gaps[2] + gaps[3]) / 4; };
  const level = () => {
    for (const [col, span, slack, a, b] of LEVELS) {
      const tilt = () => { wheelGaps(gd, data, row, gaps); return (gaps[a[0]] + gaps[a[1]] - gaps[b[0]] - gaps[b[1]]) / 2; };
      const allowed = span * Math.sin(slack * DEG);
      for (let it = 0; it < 3; it++) {
        const d = tilt();
        if (Math.abs(d) <= allowed) break;
        const angle = row[col];
        row[col] = angle + 0.5;
        row[col] = angle - (d - Math.sign(d) * allowed) / ((tilt() - d) / 0.5);
      }
    }
  };
  level();
  const cam = row.slice(0, 3), from = row.slice(7, 10);
  const slide = (k) => {
    row[7] = cam[0] + (from[0] - cam[0]) * k;
    row[8] = cam[1] + (from[1] + MIDDLE - cam[1]) * k - MIDDLE;
    row[9] = cam[2] + (from[2] - cam[2]) * k;
  };
  let k = 1;
  for (let it = 0; it < 4; it++) {
    slide(k);
    const g = mean();
    slide(k + 0.01);
    const per = (mean() - g) / 0.01; // damped: a slide that hardly changes the gap stays small
    k = Math.min(1 + SLIDE, Math.max(1 - SLIDE, k - (g * per) / (per * per + SOFT)));
  }
  slide(k);
  level();
  row[8] -= mean();
}

// Screen angle, deg, of the line between the tail lamps of a car at the row's pose with `roll` added.
function lampAngle(row, roll) {
  const cb = basis(new Float64Array(9), row[3] * DEG, row[4] * DEG, row[5] * DEG), t = Math.tan((row[6] * DEG) / 2);
  const b = basis(new Float64Array(9), row[10] * DEG, row[11] * DEG, (row[12] + roll) * DEG);
  const at = (side) => {
    // lamp centre in the car's axes (right, up, forward), then in the shot frame, from the camera
    const d = [0, 1, 2].map((c) => row[7 + c] + [b[0], b[1], -b[2]][c] * side * LAMP[0] + [b[3], b[4], -b[5]][c] * LAMP[1]
      + [b[6], b[7], -b[8]][c] * LAMP[2] - row[c]);
    const along = (x, y, z) => d[0] * x + d[1] * y + d[2] * z;
    const depth = along(cb[6], cb[7], -cb[8]);
    return [(along(cb[0], cb[1], -cb[2]) / depth / (2 * t * ASPECT)) * 1920, (-along(cb[3], cb[4], -cb[5]) / depth / (2 * t)) * 1080];
  };
  const l = at(-1), r = at(1);
  return { angle: Math.atan2(r[1] - l[1], r[0] - l[0]) / DEG, width: r[0] - l[0] };
}

// The roll the body needs over its wheels for its lamps to lie as the video's do, or null where the
// frame does not show both of them cleanly.
function rollSeen(row, seen) {
  if (!seen) return null;
  const [lx, ly, rx, ry] = seen;
  const flat = lampAngle(row, 0), per = lampAngle(row, 1).angle - flat.angle;
  const fits = (rx - lx) / flat.width;
  if (!(fits > 0.88 && fits < 1.15) || Math.abs(per) < 0.6) return null;
  return (Math.atan2(ry - ly, rx - lx) / DEG - flat.angle) / per;
}

// What the body did over its wheels. Pitch: the solve's less the road's. Roll: read off the tail lamps
// in the video (the solve's own roll is weak), gaps bridged. Both clamped to what springs allow and
// low-passed over +-3 keys.
function bodyLean(solved, rows, frames) {
  const roll = rows.map((row, i) => rollSeen(row, lamps[frames[i]]));
  const known = roll.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
  const filled = roll.map((v, i) => {
    if (v !== null) return v;
    const after = known.find((k) => k > i), before = known.findLast((k) => k < i);
    if (after === undefined) return before === undefined ? 0 : roll[before];
    if (before === undefined) return roll[after];
    return roll[before] + ((roll[after] - roll[before]) * (i - before)) / (after - before);
  });
  const raw = rows.map((row, i) => [solved[i] - row[11], filled[i]].map((v, c) => Math.max(-LEAN[c], Math.min(LEAN[c], v))));
  return raw.map((_, i) => [0, 1].map((c) => {
    let sum = 0, weight = 0;
    for (let k = -3; k <= 3; k++) {
      if (i + k < 0 || i + k >= raw.length) continue;
      sum += raw[i + k][c] * (4 - Math.abs(k));
      weight += 4 - Math.abs(k);
    }
    return sum / weight;
  }));
}

const num = (v) => String(Math.round(v * 1000) / 1000);
const list = (a) => a.map(num).join(', ');
const rows = (a, n) => {
  const out = [];
  for (let i = 0; i < a.length; i += n) out.push(`      ${list(a.slice(i, i + n))},`);
  return out.join('\n');
};

let total = 0;
const blocks = SHOTS.map((shot, i) => {
  const solve = solves[i];
  const dups = byImage
    ? Array.from({ length: shot.frames }, (_, k) => shot.first + k).filter((f) => f > shot.first && byImage(f))
    : solve.duplicateFrames;
  if (dups.join() !== solve.duplicateFrames.join()) throw new Error(`shot ${i + 1}: duplicates differ from the solve: ${dups}`);
  const keys = [];
  for (const fr of solve.frames) {
    if (dups.includes(fr.f)) continue;
    keys.push([...fr.cam, fr.yawDeg, fr.pitchDeg, fr.rollDeg, solve.fovY_deg, ...fr.car, fr.carYawDeg, fr.carPitchDeg, fr.carRollDeg]);
  }
  total += keys.length;
  const b = bolt(i), fl = birds(i);
  // the shot's world, with this solve in place of what src/film.js holds now
  const draft = { recipe: shot.recipe, at: shot.at, mood: shot.mood, sunAz: shot.sunAz, ranges: shot.ranges, trees: shot.trees, blobs: shot.blobs, keys: new Float32Array(keys.flat()), bolt: new Float32Array(b.flat()) };
  const data = { ...balance, film: { ...balance.film, shots: balance.film.shots.map((s, j) => (j === i ? draft : s)) } };
  const gd = filmWorld(data, i);
  const solved = keys.map((row) => row[11]);
  for (const row of keys) seatCar(gd, data, row);
  const frames = solve.frames.filter((fr) => !dups.includes(fr.f)).map((fr) => fr.f);
  const lean = bodyLean(solved, keys, frames);
  return `  { // shot ${i + 1}
    first: ${shot.first}, frames: ${shot.frames}, recipe: ${shot.recipe}, at: [${shot.at.join(', ')}], mood: ${shot.mood}, sunAz: ${shot.sunAz},
    patch: [${shot.patch.map((p) => `[${list(p)}]`).join(', ')}],${shot.ranges ? `\n    ranges: [${shot.ranges.map((p) => `[${list(p)}]`).join(', ')}],` : ''}${['trees', 'blobs'].map((k) => (shot[k] ? `\n    ${k}: [${shot[k].map((p) => `[${list(p)}]`).join(', ')}],` : '')).join('')}
    duplicates: [${dups.join(', ')}],
    // per distinct source frame: camera x y z yaw pitch roll vfov, car x y z yaw pitch roll
    keys: new Float32Array([
${keys.map((k) => `      ${list(k)},`).join('\n')}
    ]),
    // per key: body pitch and roll over the wheels, deg
    lean: new Float32Array([
${lean.map((l) => `      ${list(l)},`).join('\n')}
    ]),
    // per key: car speed and sideways speed m/s, yaw rate rad/s, low-passed
    motion: new Float32Array([
${motion(keys).map((m) => `      ${list(m)},`).join('\n')}
    ]),
    // [type, first frame, last frame, value at first, value at last]
    events: new Float32Array([
${events(i).map((e) => `      ${list(e)},`).join('\n')}
    ]),
    bolt: new Float32Array([
${rows(b.flat(), 3)}
    ]),
    birds: ${fl ? `{ from: ${fl.from}, n: ${fl.n}, early: ${fl.early}, lateFrom: ${fl.lateFrom}, frames: [${fl.frames.join(', ')}], pos: new Float32Array([\n${rows(fl.pos, 9)}\n    ]) }` : 'null'},
  },`;
});

const out = `// Generated by tools/buildfilm.mjs from docs/analysis. Do not edit.
// The mockup's five shots. Positions are metres in each shot's frame (x right, y up, z forward),
// angles degrees. Frames are the video's 1-based 30 fps numbers; the video is 24 fps footage, so
// the listed duplicates repeat the frame before them and carry no key.

export const film = {
  fps: 30, sourceFps: 24, frames: 419,
  shots: [
${blocks.join('\n')}
  ],
};

// The film frame closest to each reference picture in docs/ref.
export const SHOT_FRAMES = { A1: 10, A2: 97, B1: 118, B2: 172, C1: 199, C2: 220, C3: 250, C4: 271, D1: 289, D2: 337, E1: 361, E2: 415 };
`;
fs.writeFileSync(path.join(ROOT, 'src/film.js'), out);
console.log(`src/film.js: ${total} source keys, ${(out.length / 1024).toFixed(0)} KB`);
