// What the game sounds like right now: gd read into the synth's parameter vector. Pure and
// allocation-free; used by the live audio and by the film's offline soundtrack alike.
import { FEV_GRAVEL, FEV_SPRAY, MOOD_DAWN, MOOD_GREY, MOOD_SUNRISE, MP_RAIN, MP_WET, MP_WIND, TRACK_BRIDGE } from '../enums.js';
import {
  S_CALM, S_DELAY, S_DIST, S_ENGINE, S_GRAVEL, S_LOAD, S_PAN, S_POPS, S_RAIN, S_RPM, S_SCRAPE, S_SHIFT, S_SLIP,
  S_RUSH, S_SPEED, S_SPLASHES, S_SPRAY, S_STREAM, S_STRIKES, S_WET, S_WIND,
} from './synth.js';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// 1 beside a bridge (and its stream), fading out along the road.
function bridgeNear(gd, balance) {
  const mask = balance.road.cap - 1, reach = balance.sound.bridgeReach;
  const steps = Math.ceil(reach / balance.road.step);
  const here = gd.carTrackIdx;
  for (let k = 0; k <= steps; k++) {
    for (let side = -1; side <= 1; side += 2) {
      const id = here + side * k;
      if (id < gd.trackTail || id >= gd.trackHead) continue;
      if (gd.trackFlags[id & mask] & TRACK_BRIDGE) return 1 - k / (steps + 1);
    }
  }
  return 0;
}

export function soundParams(gd, balance, out) {
  const film = gd.filmActive, env = gd.env;
  const speed = Math.abs(gd.carSpeed);
  out[S_RPM] = gd.carRpm;
  out[S_LOAD] = clamp01(gd.carThrottle);
  out[S_SPEED] = speed;
  out[S_SHIFT] = gd.carShift > 0 ? 1 : 0;
  out[S_ENGINE] = film ? balance.sound.filmEngine[gd.filmShot] : 1;
  const wet = film ? env[MP_WET] : gd.carWet;
  out[S_WET] = clamp01(wet);
  out[S_GRAVEL] = film ? gd.filmCh[FEV_GRAVEL] : gd.carOffroad ? 1 : clamp01(gd.carDirt);
  let slip = 0;
  for (let w = 0; w < 4; w++) slip = Math.max(slip, gd.wheelSlip[w]);
  out[S_SLIP] = film ? 0 : clamp01(slip);
  out[S_SCRAPE] = film ? 0 : clamp01(gd.carScrape);
  const spray = clamp01((wet - 0.2) / 0.5) * clamp01(speed / 15);
  out[S_SPRAY] = film ? gd.filmCh[FEV_SPRAY] * spray : spray;
  const rain = film ? balance.sound.filmRain[gd.filmShot] : clamp01(env[MP_RAIN]);
  out[S_RAIN] = rain;
  out[S_WIND] = env[MP_WIND] * (film ? balance.sound.filmWind[gd.filmShot] : balance.sound.driveWind);
  out[S_RUSH] = film ? 1 : balance.sound.driveWind;

  const dx = gd.carX - gd.camX, dy = gd.carY - gd.camY, dz = gd.carZ - gd.camZ;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  out[S_DIST] = dist;
  out[S_PAN] = dist > 0.5 ? (dx * Math.cos(gd.camYaw) + dz * Math.sin(gd.camYaw)) / dist : 0;

  // birdsong on dry mornings and overcast days, hushed by rain
  const fair = gd.mood[MOOD_DAWN] + gd.mood[MOOD_SUNRISE] + 0.45 * gd.mood[MOOD_GREY];
  out[S_CALM] = clamp01(fair) * (1 - clamp01(rain * 5));
  out[S_STREAM] = bridgeNear(gd, balance);
  out[S_STRIKES] = gd.strikeCount;
  out[S_DELAY] = gd.thunderT;
  out[S_POPS] = gd.popCount;
  out[S_SPLASHES] = gd.splashCount;
  return out;
}
