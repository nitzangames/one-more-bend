// Title, pause menu, new worlds, the film and back, driven through logic.tick as the board would.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import {
  CAM_CHASE, FILM_OFF, MI_CAMERA, MI_COUNT, MI_FILM, MI_FPS, MI_HUD, MI_NEW_WORLD, MI_QUALITY, MI_RECORD, MI_RESUME, MI_SEED,
  MI_SOUND, MI_VOLUME, NOTE_RECORD_FAILED, NOTE_STUCK, QUALITY_AUTO, QUALITY_HIGH,
} from '../src/enums.js';
import { buildWorld, openTitle, startGame, tick } from '../src/logic/logic.js';
import { newData } from './helpers.js';

const DT = 1 / 60;
const gd = newData(1);
buildWorld(gd, balance);
startGame(gd, balance);
openTitle(gd);

function run(seconds) {
  for (let i = 0; i < Math.round(seconds / DT); i++) tick(gd, balance, DT);
}

// one frame carrying the given presses
function press(fields) {
  Object.assign(gd, fields);
  tick(gd, balance, DT);
}

function built() {
  for (let i = 0; i < 20000 && gd.filmState !== FILM_OFF; i++) tick(gd, balance, DT);
  assert.equal(gd.filmState, FILM_OFF);
}

function choose(item, value = NaN) {
  press({ inMenuPick: item, inMenuValue: value });
}

test('the title drives itself until the wheel is taken', () => {
  run(2);
  assert.deepEqual([gd.titleOn, gd.autopilot, gd.totalM], [1, 1, 0]);
  gd.inThrottle = 1;
  run(2);
  assert.deepEqual([gd.titleOn, gd.autopilot], [0, 0]);
  assert.ok(gd.totalM > 3 && gd.bestM > 0);
  gd.inThrottle = 0;
});

test('Esc stops the world and the menu keys move about in it', () => {
  press({ inPause: 1 });
  assert.deepEqual([gd.paused, gd.menuFocus, gd.seedDraft], [1, MI_RESUME, gd.seed]);
  const s = gd.carS, time = gd.time;
  run(1);
  assert.deepEqual([gd.carS, gd.time], [s, time]);
  press({ inMenuMove: -1 });
  assert.equal(gd.menuFocus, MI_COUNT - 1);
  press({ inMenuMove: 1 });
  assert.equal(gd.menuFocus, MI_RESUME);
  choose(MI_QUALITY, QUALITY_HIGH);
  assert.equal(gd.quality, QUALITY_HIGH);
  press({ inMenuAdjust: 1 });
  assert.equal(gd.quality, QUALITY_AUTO);
  choose(MI_VOLUME, 0.25);
  press({ inMenuAdjust: -1 });
  assert.equal(gd.volume, 0.15);
  choose(MI_SOUND, 1);
  assert.equal(gd.muted, 1);
  choose(MI_VOLUME, 0.5);
  assert.equal(gd.muted, 0);
  choose(MI_CAMERA, CAM_CHASE);
  assert.equal(gd.camMode, CAM_CHASE);
  choose(MI_HUD, 1);
  choose(MI_HUD, 1);
  assert.equal(gd.showHud, 1);
  choose(MI_HUD);
  assert.equal(gd.showHud, 0);
  // the frame counter is a switch of its own
  choose(MI_FPS);
  assert.deepEqual([gd.showFps, gd.showHud], [1, 0]);
  choose(MI_FPS, 1);
  assert.equal(gd.showFps, 1);
  choose(MI_FPS);
  assert.equal(gd.showFps, 0);
  press({ inPause: 1 });
  assert.equal(gd.paused, 0);
});

test('a typed or random world is built and the drive starts at its beginning', () => {
  run(1);
  press({ inPause: 1 });
  choose(MI_SEED, 42);
  assert.equal(gd.seed, 1, 'typing alone changes nothing');
  choose(MI_SEED);
  assert.deepEqual([gd.seed, gd.paused], [42, 0]);
  built();
  assert.ok(Math.abs(gd.carS - balance.startS) < 1);
  assert.equal(gd.autopilot, 0, 'still in the player\'s hands');
  press({ inPause: 1 });
  choose(MI_NEW_WORLD);
  assert.ok(gd.seed !== 42 && gd.seed >= 1 && gd.seed <= balance.ui.maxSeed);
  built();
});

test('the film plays from the menu and hands the same place back', () => {
  gd.inThrottle = 1;
  run(4);
  gd.inThrottle = 0;
  const s = gd.carS, seed = gd.seed;
  press({ inPause: 1 });
  choose(MI_FILM);
  assert.deepEqual([gd.filmActive, gd.paused, gd.seed], [1, 0, balance.defaultSeed]);
  run(1);
  press({ inPause: 1 });
  assert.equal(gd.filmActive, 0);
  built();
  assert.equal(gd.seed, seed);
  assert.ok(Math.abs(gd.carS - s) < 1, `${gd.carS} against ${s}`);
});

test('recording toggles, and a browser that cannot says so', () => {
  press({ inPause: 1 });
  choose(MI_RECORD);
  assert.deepEqual([gd.recording, gd.paused], [1, 0]);
  press({ inRecordFail: 1 });
  assert.deepEqual([gd.recording, gd.note], [0, NOTE_RECORD_FAILED]);
});

test('pushing a car that will not move brings the reset hint, once', () => {
  gd.inThrottle = gd.inBrake = 1;
  const seq = gd.noteSeq;
  run(8);
  gd.inThrottle = gd.inBrake = 0;
  assert.equal(gd.note, NOTE_STUCK);
  assert.equal(gd.noteSeq, seq + 1);
});
