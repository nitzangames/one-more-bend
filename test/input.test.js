// Keys, pad and address: what reaches the game and what does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { initInput, pollInput } from '../src/board/input.js';
import { createRecorder, cutRecording, syncRecorder } from '../src/board/recorder.js';
import { startFilm, tick } from '../src/logic/logic.js';
import { worldNumber } from '../src/logic/menu.js';
import { carOnRoad, newData } from './helpers.js';

test('a world number from the address or the menu is whole and in range, or ignored', () => {
  const max = balance.ui.maxSeed;
  assert.deepEqual([0, 7, 1.5, -5, 1e99, max + 1].map((v) => worldNumber(balance, v)), [0, 7, 1, 0, max, max]);
  for (const v of [NaN, Infinity, Number('abc'), undefined]) assert.ok(Number.isNaN(worldNumber(balance, v)), String(v));
});

function pad(buttons = [], axes = [0, 0]) {
  return {
    connected: true,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), value: buttons.includes(i) ? 1 : 0 })),
  };
}

test('no pad press gets through while an overlay holds the game, nor when it lets go', (t) => {
  const listeners = {};
  const gd = newData(1);
  const input = initInput({ addEventListener: (type, f) => { listeners[type] = f; } }, gd);
  listeners.gamepadconnected();
  let now = pad();
  const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [now] } });
  t.after(() => Object.defineProperty(globalThis, 'navigator', real));
  const presses = () => [gd.inPause, gd.inCamera, gd.inStart, gd.inMenuActivate];
  gd.titleOn = 1;
  gd.hold = 1;
  // start, Y, A, right trigger and the stick
  now = pad([9, 3, 0, 7], [1, 0]);
  pollInput(input, gd, 1 / 60);
  assert.deepEqual(presses(), [0, 0, 0, 0]);
  assert.deepEqual([gd.inThrottle, gd.inSteer, gd.inHandbrake], [0, 0, 0]);
  // still down when the overlay closes: that was the overlay's press
  gd.hold = 0;
  pollInput(input, gd, 1 / 60);
  assert.deepEqual(presses(), [0, 0, 0, 0]);
  now = pad();
  pollInput(input, gd, 1 / 60);
  now = pad([9, 3]);
  pollInput(input, gd, 1 / 60);
  assert.deepEqual(presses(), [1, 1, 0, 0]);
});

test('a film opened by address stops at the title screen, whatever was pressed during it', () => {
  const gd = carOnRoad(1);
  gd.carS = 0;
  startFilm(gd, balance);
  gd.inStart = 1;
  tick(gd, balance, 0);
  gd.inPause = 1;
  tick(gd, balance, 0);
  assert.equal(gd.filmActive, 0);
  assert.equal(gd.titleOn, 1);
  assert.equal(gd.paused, 0);
});

test('nor does a key, which is left for the overlay to type with', () => {
  const listeners = {};
  const gd = newData(1);
  initInput({ addEventListener: (type, f) => { listeners[type] = f; }, document: {} }, gd);
  gd.hold = 1;
  let prevented = 0;
  for (const code of ['KeyC', 'KeyF', 'KeyV', 'Escape', 'Enter', 'Space']) listeners.keydown({ code, preventDefault: () => prevented++ });
  assert.deepEqual([gd.inCamera, gd.inFilm, gd.inRecord, gd.inPause, gd.inStart, prevented], [0, 0, 0, 0, 0, 0]);
});

test('a recording cut short is not started again on its own', () => {
  const gd = carOnRoad(1);
  const stopped = [];
  const rec = createRecorder(null, {}, () => {});
  rec.media = { state: 'recording', stop: () => stopped.push('media'), stream: { getVideoTracks: () => [{ stop: () => stopped.push('track') }] } };
  gd.recording = 1;
  cutRecording(rec, 'resized');
  assert.deepEqual(stopped, ['media', 'track']);
  // the frame after: the recorder reports it before it could start again, and the game takes it up
  syncRecorder(rec, gd);
  assert.equal(rec.media, null);
  tick(gd, balance, 0);
  syncRecorder(rec, gd);
  assert.deepEqual([gd.recording, gd.inRecordFail, rec.media], [0, 0, null]);
});
