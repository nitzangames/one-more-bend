// Which look the car is driving through: blends the mood presets along the road's mood keys and
// works out where the sun stands.
import { MOOD_COUNT, MP_COUNT, MP_FOG_BASE, MP_MIST_TOP } from '../enums.js';
import { smoothstep } from './rng.js';
import { lerpAngle } from './samples.js';

const TAU = Math.PI * 2;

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
}

export function setSunPatch(gd, x, z, radius, strength) {
  gd.sunPatchX = x;
  gd.sunPatchZ = z;
  gd.sunPatchR = radius;
  gd.sunPatchK = strength;
}
