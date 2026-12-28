// The automatic picture quality against made-up machines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { FILM_BAKING, FILM_OFF, QUALITY_AUTO, QUALITY_HIGH, QUALITY_LOW, QUALITY_MEDIUM } from '../src/enums.js';
import { settleQuality, tickQuality } from '../src/logic/quality.js';
import { newData } from './helpers.js';

const VSYNC = 1 / 60;

// A display that only shows whole refreshes: a fixed cost plus one that grows with the pixels drawn.
function run(gd, seconds, fixed, perPixel) {
  let t = 0, changes = 0, slow = 0, frames = 0, scale = gd.renderScale;
  while (t < seconds) {
    const cost = fixed + perPixel * gd.renderScale * gd.renderScale;
    const frame = Math.ceil(cost / VSYNC - 1e-9) * VSYNC;
    tickQuality(gd, balance, frame);
    t += frame;
    frames++;
    if (frame > VSYNC * 1.5) slow++;
    if (gd.renderScale !== scale) { changes++; scale = gd.renderScale; }
  }
  return { changes, slow: slow / frames };
}

function auto() {
  const gd = newData(1);
  gd.quality = QUALITY_AUTO;
  settleQuality(gd, balance);
  return gd;
}

test('a fast machine stays at full scale', () => {
  const gd = auto();
  assert.equal(run(gd, 60, 0.004, 0.006).changes, 0);
  assert.equal(gd.renderScale, 1);
});

test('a slow machine steps down until it keeps 60 frames a second, without pumping', () => {
  const gd = auto();
  run(gd, 20, 0.004, 0.02);
  assert.ok(gd.renderScale < 1 && gd.renderScale >= balance.quality.steps[0], String(gd.renderScale));
  const after = run(gd, 300, 0.004, 0.02);
  assert.ok(after.slow < 0.05, `slow share ${after.slow}`);
  // the tries at a step up get rarer: at most one every two minutes in the end
  const later = run(gd, 600, 0.004, 0.02);
  assert.ok(later.changes <= 12, `changes ${later.changes}`);
});

test('it comes back up when the machine gets faster', () => {
  const gd = auto();
  run(gd, 20, 0.004, 0.03);
  const low = gd.renderScale;
  run(gd, 400, 0.004, 0.006);
  assert.ok(low < 1);
  assert.equal(gd.renderScale, 1);
});

test('a browser held to 30 frames a second keeps the full picture', () => {
  const gd = auto();
  let low = 0, t = 0;
  while (t < 300) {
    tickQuality(gd, balance, 2 * VSYNC);
    t += 2 * VSYNC;
    if (gd.renderScale < 1) low += 2 * VSYNC;
  }
  assert.ok(low < 20, `${low} s below full scale`);
});

test('pauses and single hiccups do not count', () => {
  const gd = auto();
  gd.paused = 1;
  for (let i = 0; i < 600; i++) tickQuality(gd, balance, 0.05);
  gd.paused = 0;
  for (let i = 0; i < 600; i++) tickQuality(gd, balance, i % 100 === 0 ? 2 : VSYNC);
  assert.equal(gd.renderScale, 1);
});

test('the film never changes the scale under auto', () => {
  const gd = auto();
  run(gd, 20, 0.004, 0.02);
  const scale = gd.renderScale;
  gd.filmActive = 1;
  run(gd, 30, 0.004, 0.06);
  gd.filmActive = 0;
  gd.filmState = FILM_BAKING;
  run(gd, 30, 0.004, 0.06);
  assert.equal(gd.renderScale, scale);
  gd.filmState = FILM_OFF;
});

test('a chosen quality is its fixed scale', () => {
  const gd = newData(1);
  for (const q of [QUALITY_LOW, QUALITY_MEDIUM, QUALITY_HIGH]) {
    gd.quality = q;
    for (let i = 0; i < 200; i++) tickQuality(gd, balance, 0.04);
    assert.equal(gd.renderScale, balance.quality.preset[q]);
  }
});
