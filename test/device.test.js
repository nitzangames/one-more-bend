// Which devices get the lighter picture, what that changes, and the view on an upright screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import { TIER_FULL, TIER_LOW, TIER_PHONE } from '../src/enums.js';
import { turnToKeep, viewFov } from '../src/logic/camera.js';
import { forTier, pickTier } from '../src/logic/device.js';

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
