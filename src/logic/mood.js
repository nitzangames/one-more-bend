// Which look the car is driving through: blends the mood presets along the road's mood keys, works
// out where the sun stands, and throws the lightning of stormy ones.
import {
  MOOD_COUNT, MP_AIR_DENSITY, MP_AIR_FAR, MP_BLOOM, MP_CLOUD_SPEED, MP_CONTRAST, MP_COUNT, MP_EXPOSURE, MP_FOG_BASE,
  MP_FOG_DENSITY, MP_GFOG_DENSITY, MP_GRAIN, MP_LIFT, MP_LIGHTNING, MP_MIST_DENSITY, MP_MIST_SPEED, MP_MIST_TOP, MP_RAIN,
  MP_SATURATION, MP_SHAFT_STRENGTH, MP_VIGNETTE, MP_WARMTH, MP_WET, MP_WIND,
} from '../enums.js';
import { rand3, smoothstep } from './rng.js';
import { lerpAngle } from './samples.js';
import { sampleHeight } from './terrain.js';

const TAU = Math.PI * 2;
const WET_RISE = 0.25, WET_DRY = 0.08; // 1/s: the road wets after the rain starts and dries later
// gusts travel (GUST + GUST_WIND * wind) m/s; plants sway and leaves flutter at these rad/s
const GUST = 3, GUST_WIND = 8, SWAY = 2.2, SWAY_WIND = 3, LEAF = 5, LEAF_WIND = 3;

const FOG = [MP_FOG_DENSITY, MP_MIST_DENSITY, MP_GFOG_DENSITY, MP_AIR_DENSITY, MP_AIR_FAR, MP_SHAFT_STRENGTH];
const GRADE_ZERO = [MP_WARMTH, MP_LIFT, MP_VIGNETTE, MP_GRAIN, MP_BLOOM];
const GRADE_ONE = [MP_EXPOSURE, MP_CONTRAST, MP_SATURATION];

// A copy of the mood table for looking at how the picture is made: one mood everywhere (only >= 0),
// the air clear, or the colours as the scene has them, before the grade.
export function studyMoods(moods, only, clear, plain) {
  return moods.map((mood) => {
    const row = Float32Array.from(only >= 0 ? moods[only] : mood);
    if (clear) for (const i of FOG) row[i] = 0;
    if (plain) {
      for (const i of GRADE_ZERO) row[i] = 0;
      for (const i of GRADE_ONE) row[i] = 1;
    }
    return row;
  });
}

// Call after the car has moved. Writes gd.mood, gd.env, gd.sunAz, gd.sunDim and gd.envRefY.
export function tickMood(gd, balance, dt) {
  const cap = balance.features.moodCap, mask = cap - 1;
  const first = Math.max(0, gd.moodKeyHead - cap);
  const weights = gd.mood;
  weights.fill(0);
  if (gd.moodKeyHead === 0) weights[0] = 1;
  let az = 0, dim = 1;
  for (let id = first; id < gd.moodKeyHead; id++) {
    const k = id & mask;
    const mood = gd.moodKeyId[k];
    if (id === first) {
      weights[mood] = 1;
      az = gd.moodKeySunAz[k];
      continue;
    }
    // a key is fully in force at its own s, so a scene is pure from its anchor onwards
    const w = smoothstep(gd.moodKeyS[k] - balance.moodBlend, gd.moodKeyS[k], gd.carS);
    if (w <= 0) continue;
    for (let m = 0; m < MOOD_COUNT; m++) weights[m] *= 1 - w;
    weights[mood] += w;
    let turn = gd.moodKeySunAz[k] - az;
    turn -= TAU * Math.round(turn / TAU);
    // the sun fades while it swings, so shadows never visibly sweep
    const swing = Math.min(1, Math.abs(turn) / 1.05);
    dim *= 1 - 0.85 * swing * 4 * w * (1 - w);
    az = lerpAngle(az, gd.moodKeySunAz[k], w);
  }
  const env = gd.env;
  env.fill(0);
  for (let m = 0; m < MOOD_COUNT; m++) {
    const w = weights[m];
    if (w === 0) continue;
    const row = balance.moods[m];
    for (let p = 0; p < MP_COUNT; p++) env[p] += w * row[p];
  }
  gd.sunAz = az;
  gd.sunDim = dim;
  // fog base and mist top follow the road's height slowly, so scenes keep their layering
  if (dt <= 0 || Math.abs(gd.carY - gd.envRefY) > 20) gd.envRefY = gd.carY;
  else gd.envRefY += (gd.carY - gd.envRefY) * Math.min(1, dt * 0.15);
  env[MP_FOG_BASE] += gd.envRefY;
  env[MP_MIST_TOP] += gd.envRefY;
  if (dt <= 0) gd.wetness = env[MP_WET];
  else gd.wetness += (env[MP_WET] - gd.wetness) * Math.min(1, dt * (env[MP_WET] > gd.wetness ? WET_RISE : WET_DRY));
  env[MP_WET] = gd.wetness;
}

// Carries clouds, mist, gusts and plant sway on by dt at the current mood's speeds.
export function tickDrift(gd, dt) {
  const env = gd.env, wind = env[MP_WIND];
  gd.driftCloud += env[MP_CLOUD_SPEED] * dt;
  gd.driftMist += env[MP_MIST_SPEED] * dt;
  gd.driftWind += wind * dt;
  gd.driftGust += (GUST + GUST_WIND * wind) * dt;
  gd.phaseSway = (gd.phaseSway + (SWAY + SWAY_WIND * wind) * dt) % TAU;
  gd.phaseLeaf = (gd.phaseLeaf + (LEAF + LEAF_WIND * wind) * dt) % TAU;
  gd.rainFall = Math.min(1, env[MP_RAIN] * 1.1);
}

// The film's moods are fixed per shot, so there everything is a function of the film's time and a
// seek shows the same sky as a straight playback.
export function setDrift(gd, time) {
  const env = gd.env, wind = env[MP_WIND];
  gd.driftCloud = env[MP_CLOUD_SPEED] * time;
  gd.driftMist = env[MP_MIST_SPEED] * time;
  gd.driftWind = wind * time;
  gd.driftGust = (GUST + GUST_WIND * wind) * time;
  gd.phaseSway = ((SWAY + SWAY_WIND * wind) * time) % TAU;
  gd.phaseLeaf = ((LEAF + LEAF_WIND * wind) * time) % TAU;
}

function boltPoint(gd, i, x, y, z, width) {
  gd.boltPts[i * 3] = x;
  gd.boltPts[i * 3 + 1] = y;
  gd.boltPts[i * 3 + 2] = z;
  gd.boltW[i] = width;
}

// A jagged polyline from (x0,y0,z0) to (x1,y1,z1) written as segment pairs from point `at`.
function jagged(gd, balance, at, segments, x0, y0, z0, x1, y1, z1, key, width, pin) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const amp = len * balance.lightning.jitter * 2;
  let px = x0, py = y0, pz = z0, ox = 0, oz = 0;
  for (let k = 1; k <= segments; k++) {
    const f = k / segments;
    ox += (rand3(key, k, 1) - 0.5) * amp * 2;
    oz += (rand3(key, k, 2) - 0.5) * amp * 2;
    const hold = pin ? Math.min(1, (segments - k) / 6) : 1; // the trunk ends exactly on its target
    const x = x0 + (x1 - x0) * f + ox * hold, z = z0 + (z1 - z0) * f + oz * hold;
    const y = y0 + (y1 - y0) * f + (k < segments ? (rand3(key, k, 3) - 0.5) * amp : 0);
    boltPoint(gd, at, px, py, pz, width);
    boltPoint(gd, at + 1, x, y, z, width * (pin ? 1 : 1 - f * 0.7));
    at += 2;
    px = x; py = y; pz = z;
  }
  return at;
}

// Builds a branching bolt into gd.boltPts from the cloud to the ground somewhere in view.
export function strike(gd, balance, key) {
  const L = balance.lightning;
  const half = Math.atan(Math.tan(gd.camFov / 2) * (16 / 9));
  const az = gd.camYaw + (rand3(key, 0, 11) - 0.5) * 2 * L.cone * half;
  const dist = L.near + (L.far - L.near) * rand3(key, 0, 12);
  const x = gd.camX + Math.sin(az) * dist, z = gd.camZ - Math.cos(az) * dist;
  const ground = sampleHeight(gd, balance, x, z);
  const top = Math.max(ground + 250, gd.carY + L.cloud);
  const tx = x + (rand3(key, 0, 13) - 0.5) * 220, tz = z + (rand3(key, 0, 14) - 0.5) * 220;
  let at = jagged(gd, balance, 0, L.mainSegments, tx, top, tz, x, ground, z, key, 1, true);
  const branches = 3 + Math.floor(rand3(key, 0, 15) * 3);
  for (let b = 0; b < branches; b++) {
    const node = 3 + Math.floor(rand3(key, b, 16) * (L.mainSegments - 10));
    const i = node * 2 * 3;
    const bx = gd.boltPts[i], by = gd.boltPts[i + 1], bz = gd.boltPts[i + 2];
    const reach = 50 + 110 * rand3(key, b, 17), a = TAU * rand3(key, b, 18);
    at = jagged(gd, balance, at, L.branchSegments, bx, by, bz, bx + Math.cos(a) * reach, by - reach * 0.8,
      bz + Math.sin(a) * reach, key + 977 * (b + 1), 0.45, false);
  }
  gd.boltCount = at;
  gd.boltAge = 0;
  gd.thunderT = Math.hypot(dist, (top - gd.camY) / 3) / 340;
  gd.strikeCount++;
}

function pulse(t, at, level) {
  return t < at ? 0 : level * Math.exp(-(t - at) / 0.055);
}

// Strikes arrive at the mood's rate, decided per time slot so that a run replays identically.
export function tickLightning(gd, balance, dt) {
  const L = balance.lightning;
  gd.boltAge += dt;
  const slot = Math.floor(gd.time / L.slot);
  if (slot !== gd.boltSlot) {
    gd.boltSlot = slot;
    if (rand3(gd.seed, slot, 311) < gd.env[MP_LIGHTNING] * L.slot) strike(gd, balance, gd.seed + slot * 131);
  }
  const t = gd.boltAge;
  if (t < L.duration) {
    gd.flash = Math.max(pulse(t, 0, 1), pulse(t, 0.14, 0.75), pulse(t, 0.28, 0.55));
    gd.boltAlpha = Math.min(1, gd.flash * 1.5);
  } else {
    gd.flash = 0;
    gd.boltAlpha = 0;
    gd.boltCount = 0;
  }
}

export function setSunPatch(gd, x, z, radius, strength) {
  gd.sunPatchX = x;
  gd.sunPatchZ = z;
  gd.sunPatchR = radius;
  gd.sunPatchK = strength;
}
