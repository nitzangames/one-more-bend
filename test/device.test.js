// Which devices get the lighter picture, what that changes, and the view on an upright screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { balance, validate } from '../src/balance.js';
import { TIER_FULL, TIER_LOW, TIER_PHONE } from '../src/enums.js';
import { turnToKeep, viewFov } from '../src/logic/camera.js';
import { createGuard } from '../src/board/device.js';
import { countStart, forTier, pickTier, readStarts, startsLow } from '../src/logic/device.js';

const desktop = { coarse: false, screen: 900, gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max)', maxTexture: 16384, failed: false };

test('phones and weak GPUs get the light picture, a failed device the lowest', () => {
  const pick = (over) => pickTier({ ...desktop, ...over });
  assert.equal(pick({}), TIER_FULL);
  assert.equal(pick({ coarse: true, screen: 390, gpu: 'Apple GPU' }), TIER_PHONE);
  assert.equal(pick({ coarse: true, screen: 800, gpu: 'Mali-G78' }), TIER_PHONE);
  assert.equal(pick({ coarse: true, screen: 900, gpu: 'ANGLE (NVIDIA, GeForce RTX 4070)' }), TIER_FULL, 'a touch screen desktop');
  assert.equal(pick({ gpu: 'Google SwiftShader' }), TIER_PHONE);
  assert.equal(pick({ gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620)' }), TIER_PHONE);
  assert.equal(pick({ maxTexture: 4096 }), TIER_PHONE);
  assert.equal(pick({ failed: true }), TIER_LOW);
});

test('a tier is a copy with some values replaced, and the full balance is left alone', () => {
  const before = JSON.stringify(balance.render);
  assert.equal(forTier(balance, TIER_FULL), balance);
  const phone = forTier(balance, TIER_PHONE), low = forTier(balance, TIER_LOW);
  validate(balance);
  assert.equal(JSON.stringify(balance.render), before);
  assert.ok(phone.render.shadowSize < balance.render.shadowSize && low.render.shadowSize < phone.render.shadowSize);
  assert.equal(phone.render.near, balance.render.near);
  assert.equal(phone.meadow.blades.tile, balance.meadow.blades.tile);
  assert.deepEqual(phone.render.shadowSplits, balance.render.shadowSplits);
  assert.equal(low.quality.steps[0], 0.4);
});

test('an upright screen keeps the view across its smaller side, a wide one is as before', () => {
  const fov = (58 * Math.PI) / 180;
  assert.equal(viewFov(fov, 16 / 9, 92), fov);
  assert.equal(viewFov(fov, 1, 92), fov);
  const tall = viewFov(fov, 390 / 844, 92);
  assert.ok(tall > fov && tall < (92.001 * Math.PI) / 180);
  // across the narrow side it sees as much as the cap allows, never less than the wide picture's 39 deg would
  assert.ok(2 * Math.atan(Math.tan(tall / 2) * (390 / 844)) > (38 * Math.PI) / 180);
});

test('on an upright screen the film camera turns only when the car would leave the picture', () => {
  const half = 0.3, at = (bearing) => [Math.sin(bearing) * 10, -Math.cos(bearing) * 10];
  assert.equal(turnToKeep(1, ...at(1.2), half), 1);
  assert.ok(Math.abs(turnToKeep(1, ...at(1.8), half) - 1.5) < 1e-9);
  assert.ok(Math.abs(turnToKeep(1, ...at(0.2), half) - 0.5) < 1e-9);
  // across the back of the compass it takes the short way
  assert.ok(Math.abs(turnToKeep(3.1, ...at(-3.0), half) - 3.1) < 1e-9);
});

test('the version the game goes by is the package\'s', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(balance.version, pkg.version);
});

test('failed starts are counted for one version; a damaged record is no record', () => {
  assert.deepEqual(countStart(null, false, '1'), { v: '1', n: 0, owed: 0 });
  assert.deepEqual(countStart(null, true, '1'), { v: '1', n: 1, owed: 1 });
  assert.equal(startsLow(countStart({ v: '1', n: 1, owed: 0 }, false, '1')), false);
  assert.equal(startsLow(countStart({ v: '1', n: 2, owed: 0 }, false, '1')), true);
  assert.deepEqual(countStart({ v: '1', n: 5, owed: 1 }, true, '2'), { v: '2', n: 0, owed: 0 });
  for (const text of [null, '', 'x', '5', '{}', '{"v":1,"n":2}', '{"v":"1","n":-1}', '{"v":"1","n":1.5}']) assert.equal(readStarts(text), null, String(text));
});

// One visit after another on one phone: each start, then how it ends.
function phone(t, touch = true) {
  const kept = new Map();
  const real = globalThis.window;
  globalThis.window = { localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) } };
  t.after(() => { globalThis.window = real; });
  return (end, version = '1.0.1') => {
    let later = null, hide = null, seen = null;
    const document = { hidden: false, addEventListener: (type, f) => { if (type === 'visibilitychange') seen = f; } };
    const show = (on) => { document.hidden = !on; seen?.(); };
    const win = {
      document,
      matchMedia: () => ({ matches: touch }),
      addEventListener: (type, f) => { if (type === 'pagehide') hide = f; },
      setTimeout: (f) => { later = f; return 1; },
      clearTimeout: () => { later = null; },
    };
    const guard = createGuard(win, true, version);
    if (end === 'cleared') show(false); // the phone took a hidden page away
    if (end === 'returned') { show(false); show(true); } // and this one was killed in view after all
    if (end === 'killed' || end === 'cleared' || end === 'returned') return guard.failed; // not a word
    guard.running();
    if (end === 'lost') assert.equal(guard.fail(), true);
    else if (end === 'lost hidden') { show(false); assert.equal(guard.fail(), false); }
    else {
      if (end === 'steady') later();
      hide?.();
    }
    return guard.failed;
  };
}

test('one failed start gives the lowest settings once, a second keeps them until the version changes', (t) => {
  const visit = phone(t);
  assert.equal(visit('steady'), false);
  assert.equal(visit('killed'), false);
  assert.equal(visit('steady'), true, 'the run after a failure');
  assert.equal(visit('steady'), false, 'then the usual settings again');
  assert.equal(visit('lost'), false);
  for (let i = 0; i < 4; i++) assert.equal(visit('steady'), true, `visit ${i} after the second failure`);
  assert.equal(visit('steady', '1.0.2'), false, 'a new version may run well');
  assert.equal(visit('steady', '1.0.2'), false);
});

test('leaving before the lowest run has lasted keeps it owed; a failure noted by 1.0.0 counts', (t) => {
  const visit = phone(t);
  window.localStorage.setItem('glina.failed', '1');
  assert.equal(visit('left'), true);
  assert.equal(visit('left'), true);
  assert.equal(visit('steady'), true);
  assert.equal(visit('left'), false);
  // leaving in the ordinary way, however soon, is not a failure
  assert.equal(visit('left'), false);
});

test('what a phone does to a page in the background says nothing about the settings', (t) => {
  const visit = phone(t);
  for (let i = 0; i < 3; i++) assert.equal(visit('cleared'), false);
  for (let i = 0; i < 3; i++) assert.equal(visit('lost hidden'), false);
  assert.equal(visit('returned'), false);
  assert.equal(visit('steady'), true, 'killed in view does count');
});

test('a desktop only counts what the game itself reported', (t) => {
  const visit = phone(t, false);
  assert.equal(visit('killed'), false);
  assert.equal(visit('steady'), false);
  assert.equal(visit('lost'), false);
  assert.equal(visit('steady'), true);
  assert.equal(visit('steady'), false);
});
