// Top level of the simulation. tick runs the game in a fixed order: presses, film or driver, car,
// world, weather, camera.
import { CAM_COUNT, FILM_BAKING, FILM_OFF, MP_RAIN } from '../enums.js';
import { initNoise } from './rng.js';
import { ensureRoad, resetRoad } from './roadgen.js';
import { bakeItems, bakeSome, placeCar, resetStream, tickStream, warp } from './stream.js';
import { placeOnRoad, resetCar, tickCar } from './car.js';
import { tickAutopilot } from './autopilot.js';
import { setDrift, setSunPatch, tickDrift, tickLightning, tickMood } from './mood.js';
import { resetParticles, tickParticles } from './particles.js';
import { tickBirds } from './birds.js';
import { resetCamera, tickCamera } from './camera.js';
import { startFilm, tickFilm } from './film.js';

export { bakeSome, warp } from './stream.js';
export { filmSeek, startFilm } from './film.js';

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

// Everything that moves, put back to rest around the car where it is.
function resetDynamics(gd, balance) {
  resetParticles(gd);
  gd.birdCount = 0;
  gd.flockSlot = -1;
  gd.flash = 0;
  gd.flame = 0;
  gd.boltCount = 0;
  gd.boltAlpha = 0;
  gd.boltAge = 1e9;
  gd.boltSlot = -1;
  gd.stuckT = 0;
  gd.carOdo = 0;
  gd.wheelSpin.fill(0);
  setSunPatch(gd, 0, 0, 1, 0);
  tickMood(gd, balance, 0);
  setDrift(gd, gd.time);
  gd.rainFall = Math.min(1, gd.env[MP_RAIN] * 1.1);
  resetCamera(gd);
  gd.cutCount++;
}

// From a built world: the car waits at the start and the autopilot drives it (the title screen).
export function startGame(gd, balance) {
  gd.time = 0;
  placeOnRoad(gd, balance, balance.startS);
  resetDynamics(gd, balance);
  gd.autopilot = 1;
  gd.cruise = 0;
  tickCamera(gd, balance, 0);
}

// Debug warp (?s=): at arc length s already doing v m/s, on autopilot.
export function startAt(gd, balance, s, v) {
  warp(gd, balance, s);
  gd.time = 0;
  placeOnRoad(gd, balance, s);
  resetDynamics(gd, balance);
  gd.carSpeed = v;
  const c = balance.car;
  while (gd.carGear < c.gearTop.length && (v * c.redRpm) / c.gearTop[gd.carGear - 1] > c.upRpm) gd.carGear++;
  gd.autopilot = 1;
  gd.cruise = v;
  tickCamera(gd, balance, 0);
}

// Back to the game from the film: the world is rebuilt over the next ticks.
function stopFilm(gd, balance) {
  gd.filmActive = 0;
  gd.seed = gd.gameSeed;
  beginWorld(gd, balance);
  gd.filmState = FILM_BAKING;
}

function presses(gd, balance) {
  if (gd.inFilm) {
    if (gd.filmActive) stopFilm(gd, balance);
    else if (gd.filmState === FILM_OFF) startFilm(gd, balance);
  }
  if (gd.inCamera) {
    gd.camMode = (gd.camMode + gd.inCamera) % CAM_COUNT;
    gd.cutCount++;
  }
  if (gd.inAutopilot) gd.autopilot ^= 1;
  if (gd.inReset && !gd.filmActive) resetCar(gd, balance);
  if (gd.inHide) gd.hideText ^= 1;
  if (gd.inMute) gd.muted ^= 1;
  if (gd.inRecord) gd.recording ^= 1;
  if (gd.inPause) gd.paused ^= 1;
  gd.inFilm = gd.inCamera = gd.inAutopilot = gd.inReset = 0;
  gd.inHide = gd.inMute = gd.inRecord = gd.inPause = 0;
}

// The player's controls, or the autopilot's, into the ctl fields.
function driver(gd, balance, dt) {
  const touched = gd.inThrottle > 0.05 || gd.inBrake > 0.05 || Math.abs(gd.inSteer) > 0.15 || gd.inHandbrake > 0.05;
  if (touched) gd.autopilot = 0;
  if (gd.autopilot) {
    tickAutopilot(gd, balance, dt);
    return;
  }
  gd.ctlThrottle = gd.inThrottle;
  gd.ctlBrake = gd.inBrake;
  gd.ctlSteer = gd.inSteer;
  gd.ctlHandbrake = gd.inHandbrake;
}

export function tick(gd, balance, dt) {
  presses(gd, balance);
  if (gd.filmActive) {
    if (!gd.paused) tickFilm(gd, balance, dt);
    return;
  }
  if (gd.filmState === FILM_BAKING) {
    if (bakeItems(gd, balance, balance.filmMode.bakePerTick) >= 1) {
      startGame(gd, balance);
      gd.filmState = FILM_OFF;
    }
    return;
  }
  if (gd.paused) return;
  gd.time += dt;
  if (dt > 0) driver(gd, balance, dt);
  tickCar(gd, balance, dt);
  tickStream(gd, balance);
  tickMood(gd, balance, dt);
  tickDrift(gd, dt);
  tickLightning(gd, balance, dt);
  tickBirds(gd, balance, dt);
  tickParticles(gd, balance, dt);
  tickCamera(gd, balance, dt);
}
