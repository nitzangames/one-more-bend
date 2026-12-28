// Spray, droplets, splashes, dust, grass, smoke, sparks and exhaust flame: parallel arrays with swap-remove. Every
// random choice comes from the running spawn counter, so a replay from a reset is identical.
import {
  FEV_DUST, FEV_MUD, FEV_SPLASH, FEV_SPRAY, MP_WIND, PK_DROP, PK_DUST, PK_FLAME, PK_GRASS, PK_SMOKE, PK_SPARK,
  PK_SPLASH, PK_SPRAY,
} from '../enums.js';
import { rand3, smoothstep } from './rng.js';

export function resetParticles(gd) {
  gd.partCount = 0;
  gd.partSpawn = 0;
  gd.partAccum.fill(0);
}

// How many to spawn now from emitter channel c at `rate` per second.
function due(gd, c, rate, dt) {
  const total = gd.partAccum[c] + rate * dt;
  const n = Math.floor(total);
  gd.partAccum[c] = total - n;
  return n;
}

function spawn(gd, balance, kind, x, y, z, vx, vy, vz) {
  if (gd.partCount >= balance.particles) return;
  const i = gd.partCount++, k = balance.particleKinds[kind], id = gd.partSpawn++;
  const life = k[3] + (k[4] - k[3]) * rand3(id, kind, 5);
  gd.partX[i] = x + (rand3(id, kind, 6) - 0.5) * 0.25;
  gd.partY[i] = y + rand3(id, kind, 7) * 0.1;
  gd.partZ[i] = z + (rand3(id, kind, 8) - 0.5) * 0.25;
  gd.partVX[i] = vx;
  gd.partVY[i] = vy;
  gd.partVZ[i] = vz;
  gd.partLife[i] = life;
  gd.partMaxLife[i] = life;
  gd.partSize[i] = k[5] * (0.6 + 0.8 * rand3(id, kind, 9));
  gd.partKind[i] = kind;
  gd.partSeed[i] = rand3(id, kind, 10);
}

function move(gd, balance, dt) {
  const wind = gd.env[MP_WIND] * balance.emit.windSpeed;
  const wx = wind * 0.94, wz = wind * 0.34;
  for (let i = 0; i < gd.partCount; i++) {
    gd.partLife[i] -= dt;
    if (gd.partLife[i] <= 0) {
      const last = --gd.partCount;
      gd.partX[i] = gd.partX[last]; gd.partY[i] = gd.partY[last]; gd.partZ[i] = gd.partZ[last];
      gd.partVX[i] = gd.partVX[last]; gd.partVY[i] = gd.partVY[last]; gd.partVZ[i] = gd.partVZ[last];
      gd.partLife[i] = gd.partLife[last]; gd.partMaxLife[i] = gd.partMaxLife[last];
      gd.partSize[i] = gd.partSize[last]; gd.partKind[i] = gd.partKind[last]; gd.partSeed[i] = gd.partSeed[last];
      i--;
      continue;
    }
    const k = balance.particleKinds[gd.partKind[i]];
    const drag = Math.min(1, k[1] * dt);
    gd.partVX[i] += (wx - gd.partVX[i]) * drag;
    gd.partVZ[i] += (wz - gd.partVZ[i]) * drag;
    gd.partVY[i] += -gd.partVY[i] * drag - k[0] * dt;
    gd.partX[i] += gd.partVX[i] * dt;
    gd.partY[i] += gd.partVY[i] * dt;
    gd.partZ[i] += gd.partVZ[i] * dt;
    gd.partSize[i] += k[2] * dt;
  }
}

// n particles from a point in car space (ahead, side, up), thrown back, out and up from the car.
function burst(gd, balance, dt, kind, n, ahead, side, up, keep, out, lift) {
  if (n <= 0) return;
  const fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  const u = gd.carSpeed, v = gd.carLatV;
  const cx = u * fx - v * fz, cz = u * fz + v * fx;
  const x = gd.carX + fx * ahead - fz * side, z = gd.carZ + fz * ahead + fx * side;
  const y = gd.carY + up;
  const sign = side < 0 ? -1 : 1;
  for (let k = 0; k < n; k++) {
    const id = gd.partSpawn;
    const a = rand3(id, kind, 21), b = rand3(id, kind, 22), c = rand3(id, kind, 23);
    // the flame is fire still at the pipe: it goes with the car, the rest is left behind
    const share = kind === PK_FLAME ? keep : keep * (0.4 + 1.2 * a);
    const push = sign * out * (b * 1.3 - 0.25);
    // spread the spawn points along the distance driven this tick, so streams stay continuous
    const back = kind === PK_FLAME ? 0 : rand3(id, kind, 24) * u * dt;
    spawn(gd, balance, kind, x - fx * back, y, z - fz * back, cx * share - fz * push, lift * (0.3 + c), cz * share + fx * push);
  }
}

function emitFromCar(gd, balance, dt) {
  const c = balance.car, e = balance.emit, u = Math.abs(gd.carSpeed);
  const speedK = smoothstep(2, 12, u) * Math.min(2, u / 20);
  const film = gd.filmActive;
  const wet = gd.carWet;
  const scale = film ? gd.filmCh[FEV_SPRAY] : 1;
  for (let w = 0; w < 4; w++) {
    const side = w & 1 ? c.halfTrack : -c.halfTrack, ahead = w < 2 ? c.cgFront : -c.cgRear - 0.25;
    // out of the film the wet road itself always carries a film of water, so the trail never breaks up;
    // puddles add to it
    const water = film ? balance.filmMode.wetSpray : e.roadWater + (1 - e.roadWater) * gd.wheelWater[w];
    const rate = (w < 2 ? e.sprayFront : e.sprayRear) * speedK * smoothstep(0.25, 0.8, wet) * (0.4 + water) * (film ? scale : e.roadSpray);
    burst(gd, balance, dt, PK_SPRAY, due(gd, w, rate, dt), ahead, side, 0.1, 0.3, film ? 1.5 : 1.1, (w < 2 ? 1.5 : 2.3) * (film ? 1 : e.roadLift));
    // the churned water right off the rear tyres
    if (w >= 2) {
      // none where the film shows only a little spray: a few lone clumps would read as litter
      // out of the film it flies only where a tyre is in a puddle: elsewhere the clumps read as puffs
      const churn = e.churn * speedK * smoothstep(0.25, 0.8, wet) * (film ? (0.4 + water) * scale * scale : gd.wheelWater[w]);
      burst(gd, balance, dt, PK_SPLASH, due(gd, 16 + w, churn, dt), ahead - 0.3, side, 0.1, 0.5, 1.1, 1.9);
    }
    const drops = (w < 2 ? e.dropFront : e.dropRear) * speedK * smoothstep(0.25, 0.8, wet) * (0.4 + water) * scale;
    burst(gd, balance, dt, PK_DROP, due(gd, 12 + w, drops, dt), ahead - 0.15, side, 0.1, 0.55, 2.2, 2.4);
  }
  const dry = 1 - smoothstep(0.1, 0.55, wet);
  burst(gd, balance, dt, PK_DUST, due(gd, 4, film ? 0 : e.dust * speedK * gd.carDirt * dry, dt), -c.cgRear - 0.3, 0.6, 0.1, 0.25, 1.4, 0.7);
  burst(gd, balance, dt, PK_GRASS, due(gd, 5, gd.carOffroad * e.grass * speedK, dt), -c.cgRear, 0.7, 0.12, 0.5, 2.5, 2.5);

  const puffs = e.smoke * (0.15 + 0.85 * gd.carThrottle) * (u < 15 ? 1 : 0.35);
  burst(gd, balance, dt, PK_SMOKE, due(gd, 6, puffs, dt), -2.05, -0.48, 0.3, 0.55, 0.2, 0.25);
  if (gd.flame > 0) {
    burst(gd, balance, dt, PK_FLAME, due(gd, 11, 45 * gd.flame, dt), -2.2, -0.52, 0.31, 1, 0.05, 0.02);
  }
  const side = gd.carLat > 0 ? c.halfWidth : -c.halfWidth;
  burst(gd, balance, dt, PK_SPARK, due(gd, 7, gd.carScrape > 0.2 ? e.spark * gd.carScrape : 0, dt), -0.4, side, 0.45, 0.8, 2.5, 2);

  // puddle hits: the film's timed ones, or any rear wheel in deep water at speed
  const hit = film ? gd.filmCh[FEV_SPLASH] : smoothstep(0.7, 1, Math.max(gd.wheelWater[2], gd.wheelWater[3])) * (u > 8 ? 1 : 0);
  // a crown of white water thrown out to the side, its droplets and the mist it leaves
  burst(gd, balance, dt, PK_SPLASH, due(gd, 9, e.splash * hit * speedK, dt), -c.cgRear - 0.2, -c.halfTrack, 0.1, 0.45, 2.8, 2.6);
  burst(gd, balance, dt, PK_DROP, due(gd, 20, e.splash * hit * speedK, dt), -c.cgRear - 0.1, -c.halfTrack, 0.15, 0.5, 3.6, 3.4);
  burst(gd, balance, dt, PK_SPRAY, due(gd, 21, e.splash * 0.3 * hit * speedK, dt), -c.cgRear - 0.3, -c.halfTrack, 0.15, 0.3, 2, 2);
  if (film) {
    burst(gd, balance, dt, PK_DUST, due(gd, 10, e.dust * 1.5 * gd.filmCh[FEV_DUST], dt), -c.cgRear - 0.4, 0.3, 0.1, 0.2, 2.2, 0.8);
    burst(gd, balance, dt, PK_GRASS, due(gd, 8, e.mud * gd.filmCh[FEV_MUD], dt), -c.cgRear - 0.3, -c.halfTrack, 0.2, 0.75, 1.2, 2.6);
  }
}

export function tickParticles(gd, balance, dt) {
  if (dt <= 0) return;
  move(gd, balance, dt);
  emitFromCar(gd, balance, dt);
}
