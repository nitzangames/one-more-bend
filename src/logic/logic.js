// Top level of the simulation. The driving task extends startGame and tick.
import { initNoise } from './rng.js';
import { ensureRoad, resetRoad } from './roadgen.js';
import { bakeSome, placeCar, resetStream, tickStream } from './stream.js';

export { bakeSome, warp } from './stream.js';

function noClock() {
  return 0;
}

// Sets the world up without baking it; call bakeSome until it returns 1 (loading screen).
export function beginWorld(gd, balance) {
  initNoise(gd, balance.terrainSeed);
  resetRoad(gd, balance);
  resetStream(gd);
  ensureRoad(gd, balance, -balance.road.ahead);
  placeCar(gd, balance, balance.startS);
}

// Heavy, load time only. Set gd.seed first to choose the world.
export function buildWorld(gd, balance) {
  beginWorld(gd, balance);
  bakeSome(gd, balance, Infinity, noClock);
}

export function startGame(gd, balance) {
  gd.time = 0;
  placeCar(gd, balance, balance.startS);
}

export function tick(gd, balance, dt) {
  gd.time += dt;
  tickStream(gd, balance);
}
