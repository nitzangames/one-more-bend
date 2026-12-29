// Top level of the simulation. tick runs the game in a fixed order: presses, film or driver, car,
// world, weather, camera.
import {
  CAM_COUNT, FILM_BAKING, FILM_OFF, MI_RECORD, MI_RESUME, MP_RAIN, NOTE_AUTOPILOT_OFF, NOTE_AUTOPILOT_ON, NOTE_CAMERA,
  NOTE_RECORD_FAILED, NOTE_ROAD_END, NOTE_ROAD_START, NOTE_SOUND_OFF, NOTE_SOUND_ON, NOTE_STUCK,
} from '../enums.js';
import { initNoise } from './rng.js';
import { ensureRoad, resetRoad } from './roadgen.js';
import { bakeItems, bakeSome, beginRoad, placeCar, placeRoad, resetStream, tickStream, warp } from './stream.js';
import { placeOnRoad, resetCar, tickCar } from './car.js';
import { tickAutopilot } from './autopilot.js';
import { setDrift, setSunPatch, tickDrift, tickLightning, tickMood } from './mood.js';
import { resetParticles, tickParticles } from './particles.js';
import { tickBirds } from './birds.js';
import { resetCamera, tickCamera } from './camera.js';
import { startFilm, tickFilm } from './film.js';
import { restoreDrive } from './filmCache.js';
import { tickExhaust } from './exhaust.js';
import { menuActivate, menuAdjust, menuMove, menuSet, worldNumber } from './menu.js';

export { bakeSome, warp } from './stream.js';
export { filmSeek, startFilm, stepFilm } from './film.js';

function noClock() {
  return 0;
}

// Sets the world up without baking it; call bakeSome until it returns 1 (loading screen). s is the
// road position the car will stand at (further along than the start when continuing a drive).
// later: a long way's road is left for bakeSome to make too, so that the page can show it working.
export function beginWorld(gd, balance, s = balance.startS, later = false) {
  initNoise(gd, balance.terrainSeed);
  if (s > balance.startS) {
    if (later) beginRoad(gd, balance, s);
    else placeRoad(gd, balance, s);
    return;
  }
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
  gd.popT = 0;
  gd.popGap = 0;
  gd.lastThrottle = 0;
  gd.lastGear = 1;
  gd.lastDeep = 0;
  gd.stuckHint = 0;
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

// From a built world: the car waits at s and the autopilot drives it (the title screen).
export function startGame(gd, balance, s = balance.startS) {
  gd.time = 0;
  placeOnRoad(gd, balance, s);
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

function note(gd, id) {
  gd.note = id;
  gd.noteSeq++;
}

// The title screen: shown over the autopilot's drive until the player takes the wheel.
export function openTitle(gd) {
  gd.titleOn = 1;
}

// Throws the world away and builds it again around road position s, over the next ticks.
function rebuild(gd, balance, s) {
  gd.filmRestore = 0;
  gd.resumeS = Math.max(balance.startS, s);
  beginWorld(gd, balance, gd.resumeS, true);
  gd.filmState = FILM_BAKING;
  gd.bakeProgress = 0;
  gd.paused = 0;
}

// Back to the game from the film, where the player left it.
function stopFilm(gd, balance) {
  gd.filmActive = 0;
  gd.filmOnce = 0;
  gd.filmPrep = -1;
  gd.seed = gd.gameSeed;
  rebuild(gd, balance, gd.gameS);
  gd.filmRestore = 1;
}

function newWorld(gd, balance, seed) {
  if (gd.filmActive || gd.filmState !== FILM_OFF) return;
  gd.seed = seed;
  gd.gameAutopilot = gd.autopilot;
  rebuild(gd, balance, balance.startS);
}

// A world number different from the current one, from where the last one was left.
function otherSeed(gd, balance) {
  return 1 + ((Math.imul(gd.seed + 1, 2654435761) ^ Math.floor(gd.time * 977) ^ gd.noteSeq) >>> 0) % balance.ui.maxSeed;
}

function menuPresses(gd, balance) {
  if (gd.inPause) {
    // Esc leaves the film before it opens anything
    if (gd.filmActive) stopFilm(gd, balance);
    else if (gd.filmState === FILM_OFF) {
      gd.paused ^= 1;
      gd.menuFocus = MI_RESUME;
      gd.seedDraft = gd.seed;
    }
  }
  // the film hides the title; only a press while driving takes it away
  if (gd.inStart && !gd.filmActive) gd.titleOn = 0;
  if (gd.paused) {
    if (gd.inMenuMove) menuMove(gd, gd.inMenuMove);
    if (gd.inMenuAdjust) menuAdjust(gd, balance, gd.inMenuAdjust);
    if (gd.inMenuPick >= 0) {
      gd.menuFocus = gd.inMenuPick;
      if (Number.isNaN(gd.inMenuValue)) menuActivate(gd);
      else menuSet(gd, gd.inMenuPick, gd.inMenuValue);
    }
    if (gd.inMenuActivate) menuActivate(gd);
  }
  gd.inPause = gd.inStart = gd.inMenuMove = gd.inMenuAdjust = gd.inMenuActivate = 0;
  gd.inMenuPick = -1;
}

function presses(gd, balance) {
  // first, because a menu row raises the same counters as its key
  menuPresses(gd, balance);
  if (gd.inFilm) {
    if (gd.filmActive) stopFilm(gd, balance);
    else if (gd.filmState === FILM_OFF) {
      gd.paused = 0;
      startFilm(gd, balance);
      gd.filmOnce = 1;
      gd.filmLoops = 0;
    }
  }
  if (gd.inCamera) {
    gd.camMode = (gd.camMode + gd.inCamera) % CAM_COUNT;
    gd.cutCount++;
    note(gd, NOTE_CAMERA);
    // the world stands still while paused, so the new view is put in place here
    if (gd.paused) {
      resetCamera(gd);
      tickCamera(gd, balance, 0);
    }
  }
  if (gd.inAutopilot && !gd.filmActive) {
    gd.autopilot ^= 1;
    note(gd, gd.autopilot ? NOTE_AUTOPILOT_ON : NOTE_AUTOPILOT_OFF);
  }
  if (gd.inReset && !gd.filmActive && gd.filmState === FILM_OFF) {
    resetCar(gd, balance);
    gd.stuckHint = 0;
    resetCamera(gd);
    tickCamera(gd, balance, 0);
  }
  if (gd.inHide) gd.showHud ^= 1;
  if (gd.inMute) {
    gd.muted ^= gd.inMute & 1;
    note(gd, gd.muted ? NOTE_SOUND_OFF : NOTE_SOUND_ON);
  }
  if (gd.inRecord && !(gd.menuHidden & (1 << MI_RECORD))) gd.recording ^= 1;
  if (gd.inRecordFail) {
    gd.recording = 0;
    note(gd, NOTE_RECORD_FAILED);
  }
  if (gd.inRecordEnd) gd.recording = 0; // the recorder has said why itself
  if (gd.inSeed !== -1) {
    const seed = gd.inSeed === -2 ? otherSeed(gd, balance) : worldNumber(balance, gd.inSeed);
    newWorld(gd, balance, seed);
  }
  gd.inFilm = gd.inCamera = gd.inAutopilot = gd.inReset = 0;
  gd.inHide = gd.inMute = gd.inRecord = gd.inRecordFail = gd.inRecordEnd = 0;
  gd.inSeed = -1;
}

// The player's controls, or the autopilot's, into the ctl fields.
function driver(gd, balance, dt) {
  const touched = gd.inThrottle > 0.05 || gd.inBrake > 0.05 || Math.abs(gd.inSteer) > 0.15 || gd.inHandbrake > 0.05;
  if (touched) {
    gd.autopilot = 0;
    gd.titleOn = 0;
  }
  if (gd.autopilot) {
    tickAutopilot(gd, balance, dt);
    return;
  }
  gd.ctlThrottle = gd.inThrottle;
  gd.ctlBrake = gd.inBrake;
  gd.ctlSteer = gd.inSteer;
  gd.ctlHandbrake = gd.inHandbrake;
}

// Distances driven by the player, and the hint for a car that will not move.
function progress(gd, balance, dt) {
  if (gd.autopilot || gd.titleOn) {
    gd.stuckHint = 0;
    return;
  }
  gd.totalM += Math.abs(gd.carSpeed) * dt;
  gd.bestM = Math.max(gd.bestM, gd.carS - balance.startS);
  if (gd.carEnd !== gd.endNoted) {
    gd.endNoted = gd.carEnd;
    if (gd.carEnd) note(gd, gd.carEnd < 0 ? NOTE_ROAD_START : NOTE_ROAD_END);
  }
  const pushing = gd.ctlThrottle > 0.5 || gd.ctlBrake > 0.5;
  const before = gd.stuckHint;
  // standing at an end of the road is not being stuck
  gd.stuckHint = pushing && !gd.carEnd && Math.abs(gd.carSpeed) < 1 ? before + dt : 0;
  if (before < balance.ui.stuckSeconds && gd.stuckHint >= balance.ui.stuckSeconds) note(gd, NOTE_STUCK);
}

export function tick(gd, balance, dt) {
  presses(gd, balance);
  if (gd.filmActive) {
    if (!gd.paused && !gd.hold) tickFilm(gd, balance, dt);
    // started from the game it plays once and hands the road back
    if (gd.filmOnce && gd.filmLoops > 0) stopFilm(gd, balance);
    return;
  }
  if (gd.filmState === FILM_BAKING) {
    if (gd.filmRestore && !gd.roadPending) {
      restoreDrive(gd, balance);
      gd.filmRestore = 0;
    }
    gd.bakeProgress = bakeItems(gd, balance, balance.filmMode.bakePerTick);
    if (gd.bakeProgress >= 1) {
      const autopilot = gd.gameAutopilot;
      startGame(gd, balance, gd.resumeS);
      gd.autopilot = autopilot;
      gd.filmState = FILM_OFF;
    }
    return;
  }
  if (gd.paused || gd.hold) return;
  gd.time += dt;
  if (dt > 0) driver(gd, balance, dt);
  tickCar(gd, balance, dt);
  tickExhaust(gd, balance, dt);
  progress(gd, balance, dt);
  tickStream(gd, balance);
  tickMood(gd, balance, dt);
  tickDrift(gd, dt);
  tickLightning(gd, balance, dt);
  tickBirds(gd, balance, dt);
  tickParticles(gd, balance, dt);
  tickCamera(gd, balance, dt);
}
