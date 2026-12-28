// A loose V of birds that circles slowly ahead and to the side of the car, now and then, in calm
// weather. The film places its own birds (logic/film.js) and only shares the flapping.
import { MP_LIGHTNING, MP_RAIN } from '../enums.js';
import { rand3 } from './rng.js';

const TAU = Math.PI * 2;

export function flapBirds(gd, balance) {
  const rate = balance.flock.flap;
  for (let i = 0; i < gd.birdCount; i++) gd.birdPhase[i] = (gd.time * rate + i * 1.7) % TAU;
}

export function tickBirds(gd, balance, dt) {
  const f = balance.flock;
  const slot = Math.floor(gd.time / f.period), into = gd.time - slot * f.period;
  const calm = gd.env[MP_RAIN] < 0.1 && gd.env[MP_LIGHTNING] <= 0;
  if (!calm || into >= f.stay || (slot > 0 && rand3(gd.seed, slot, 401) >= f.chance)) {
    gd.birdCount = 0;
    gd.flockSlot = -1;
    return;
  }
  const sh = Math.sin(gd.carHeading), ch = Math.cos(gd.carHeading);
  const gx = gd.carX + sh * f.ahead + ch * f.side, gz = gd.carZ - ch * f.ahead + sh * f.side;
  if (gd.flockSlot !== slot) {
    gd.flockSlot = slot;
    gd.flockX = gx;
    gd.flockZ = gz;
    gd.flockY = gd.carY + f.height;
    gd.flockH = rand3(gd.seed, slot, 402) * TAU;
  }
  // the circle drifts after the car, lagging enough that the birds are passed and caught up with
  const drift = Math.min(1, dt * 0.8);
  gd.flockX += (gx - gd.flockX) * drift;
  gd.flockZ += (gz - gd.flockZ) * drift;
  gd.flockY += (gd.carY + f.height - gd.flockY) * drift * 0.5;
  const farX = gd.flockX - gd.carX, farZ = gd.flockZ - gd.carZ;
  if (farX * farX + farZ * farZ > f.maxDist * f.maxDist) {
    gd.birdCount = 0;
    return;
  }
  const a = gd.flockH + into * f.turn;
  const lx = gd.flockX + Math.cos(a) * f.radius, lz = gd.flockZ + Math.sin(a) * f.radius;
  const dx = -Math.sin(a), dz = Math.cos(a); // direction of flight
  gd.birdCount = f.count;
  for (let i = 0; i < f.count; i++) {
    const k = (i + 1) >> 1, side = i & 1 ? 1 : -1;
    const back = k * f.spacing * 0.85 + rand3(i, 3, 7) * 0.8, out = side * k * f.spacing * 0.75;
    gd.birdX[i] = lx - dx * back - dz * out;
    gd.birdZ[i] = lz - dz * back + dx * out;
    gd.birdY[i] = gd.flockY + Math.sin(gd.time * 0.9 + i * 2.1) * 0.5 + (rand3(i, 4, 7) - 0.5) * 1.2;
  }
  flapBirds(gd, balance);
}
