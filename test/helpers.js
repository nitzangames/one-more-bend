// Shared by the logic tests: throwaway worlds and brute-force road queries.
import { balance } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import { MP_RAIN, MP_WET, SURF_DIRT, SURF_STRIDE, SURF_WET } from '../src/enums.js';
import { initNoise } from '../src/logic/rng.js';
import { ensureRoad, resetRoad } from '../src/logic/road.js';
import { bakeBlock, idAtZ, sampleHeight } from '../src/logic/terrain.js';
import { emitProps } from '../src/logic/place.js';
import { beginWorld, buildWorld } from '../src/logic/logic.js';
import { tickRoad } from '../src/logic/stream.js';
import { placeOnRoad, tickCar } from '../src/logic/car.js';
import { tickAutopilot } from '../src/logic/autopilot.js';
import { tickMood } from '../src/logic/mood.js';

export const MASK = balance.road.cap - 1;

export function newData(seed, b = balance) {
  const gd = {};
  allocateGameData(gd, b);
  gd.seed = seed;
  return gd;
}

export function world(seed = 1) {
  const gd = newData(seed);
  buildWorld(gd, balance);
  return gd;
}

// Road, scenery and noise only: no terrain is baked.
export function roadOnly(seed, b = balance) {
  const gd = newData(seed, b);
  initNoise(gd, b.terrainSeed);
  resetRoad(gd, b);
  return gd;
}

// Appends the next instance and keeps the prop queues drained, as a moving car would.
export function grow(gd, b = balance) {
  ensureRoad(gd, b, gd.finalZ - 1);
  gd.carS = gd.finalS;
  emitProps(gd, b);
}

// Makes sure the block holding world texel (ix, iz) is baked and current.
export function needTexel(gd, ix, iz) {
  const bx = ix >> 6, bz = iz >> 6, slot = (bz & 31) * 32 + (bx & 31);
  if (gd.blockX[slot] !== bx || gd.blockZ[slot] !== bz || gd.blockStale[slot]) bakeBlock(gd, balance, slot, bx, bz);
}

export function bakedHeight(gd, x, z) {
  const ix = Math.floor(x / 1.5 - 0.5), iz = Math.floor(z / 1.5 - 0.5);
  needTexel(gd, ix, iz);
  needTexel(gd, ix + 1, iz);
  needTexel(gd, ix, iz + 1);
  needTexel(gd, ix + 1, iz + 1);
  return sampleHeight(gd, balance, x, z);
}

// Brute-force distance from (x, z) to the road polyline near that z; also reports the half width there.
export function bruteRoad(gd, x, z, reach = 60) {
  let best = 1e9, halfW = 3, bestId = -1;
  for (let id = Math.max(gd.trackTail, idAtZ(gd, balance, z + reach) - 2); id + 1 < gd.trackHead; id++) {
    const a = id & MASK, b = (id + 1) & MASK;
    if (gd.trackZ[a] < z - reach) break;
    const dx = gd.trackX[b] - gd.trackX[a], dz = gd.trackZ[b] - gd.trackZ[a];
    const t = Math.max(0, Math.min(1, ((x - gd.trackX[a]) * dx + (z - gd.trackZ[a]) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - gd.trackX[a] - dx * t, z - gd.trackZ[a] - dz * t);
    if (d < best) { best = d; halfW = gd.trackHalfW[a]; bestId = id; }
  }
  return { d: best, halfW, id: bestId };
}

// A car on the road of a world with no terrain baked: enough to drive, and much faster.
export function carOnRoad(seed) {
  const gd = newData(seed);
  beginWorld(gd, balance);
  placeOnRoad(gd, balance, balance.startS);
  tickMood(gd, balance, 0);
  return gd;
}

// One simulation step of the driving half of logic.tick.
export function drive(gd, dt) {
  gd.time += dt;
  if (gd.autopilot) tickAutopilot(gd, balance, dt);
  tickCar(gd, balance, dt);
  tickRoad(gd, balance);
  tickMood(gd, balance, dt);
}

// A car on an open plain: walls and verges moved away, the surface as wet as asked, no dirt.
// Step it with tickCar (not drive), so the weather does not change under it.
export function openPlain(wet = 0, seed = 1) {
  const gd = carOnRoad(seed);
  placeOnRoad(gd, balance, 400);
  gd.trackLimL.fill(1e4);
  gd.trackLimR.fill(1e4);
  gd.trackHalfW.fill(1e4);
  gd.env[MP_WET] = wet;
  gd.env[MP_RAIN] = 0;
  for (let i = 0; i < balance.road.cap; i++) {
    gd.trackSurf[i * SURF_STRIDE + SURF_WET] = 0;
    gd.trackSurf[i * SURF_STRIDE + SURF_DIRT] = 0;
  }
  return gd;
}

// Every live road sample on one dead straight line with a wall `lim` metres either side.
export function straightRoad(lim = 4) {
  const gd = carOnRoad(1);
  const from = 200, k0 = from & MASK, x = gd.trackX[k0], y = gd.trackY[k0], z = gd.trackZ[k0];
  for (let id = gd.trackTail; id < gd.trackHead; id++) {
    const k = id & MASK;
    gd.trackX[k] = x;
    gd.trackY[k] = y;
    gd.trackZ[k] = z - 2 * (id - from);
    gd.trackHeading[k] = 0;
    gd.trackPitch[k] = 0;
    gd.trackCurv[k] = 0;
    gd.trackHalfW[k] = lim - 1;
    gd.trackLimL[k] = lim;
    gd.trackLimR[k] = lim;
    gd.trackFlags[k] = 0;
  }
  placeOnRoad(gd, balance, from * 2);
  return gd;
}

export function setSpeed(gd, kmh) {
  const c = balance.car, v = kmh / 3.6;
  gd.carSpeed = v;
  gd.carGear = 1;
  while (gd.carGear < c.gearTop.length && (v * c.redRpm) / c.gearTop[gd.carGear - 1] > c.upRpm) gd.carGear++;
}

// The controls held for `secs`, stepping only the car; `each` sees every step.
export function hold(gd, secs, throttle, steer = 0, hand = 0, brake = 0, each = null) {
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(secs / dt); i++) {
    gd.ctlThrottle = throttle;
    gd.ctlBrake = brake;
    gd.ctlSteer = steer;
    gd.ctlHandbrake = hand;
    gd.time += dt;
    tickCar(gd, balance, dt);
    if (each) each(i * dt);
  }
}

// Angle between the nose and the way the car is going, degrees; nothing at walking pace.
export function slipDeg(gd) {
  return Math.hypot(gd.carSpeed, gd.carLatV) > 2 ? (Math.atan2(Math.abs(gd.carLatV), gd.carSpeed) * 180) / Math.PI : 0;
}
