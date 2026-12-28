// Spray spawning and the keyboard, pad and touch staging.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { PK_SPRAY } from '../src/enums.js';
import { initInput, pollInput } from '../src/board/input.js';
import { tickParticles } from '../src/logic/particles.js';
import { newData } from './helpers.js';

test('spray is spread over the distance driven in a tick, at 30 fps as at 60', () => {
  for (const fps of [30, 60]) {
    const gd = newData(1), travel = 30 / fps;
    gd.carSpeed = 30;
    gd.carWet = 1;
    gd.wheelWater.fill(1);
    tickParticles(gd, balance, 1 / fps);
    let near = 1e9, far = -1e9;
    for (let i = 0; i < gd.partCount; i++) {
      if (gd.partKind[i] !== PK_SPRAY) continue;
      // heading north, so behind the wheel is +z
      const behind = gd.partZ[i] - (balance.car.cgRear + 0.25);
      if (behind < -0.3) continue; // front wheels
      near = Math.min(near, behind);
      far = Math.max(far, behind);
    }
    assert.ok(far - near > 0.8 * travel && far < travel + 0.2, `${fps} fps: spread ${near}..${far} over ${travel} m`);
  }
});

function rig() {
  const heard = {}, win = { addEventListener: (type, fn) => { heard[type] = fn; } };
  const canvas = { clientWidth: 800, addEventListener: (type, fn) => { heard[type] = fn; } };
  const gd = newData(1), res = initInput(win, canvas, gd);
  const key = (type, code) => heard[type]({ code, repeat: false, preventDefault() {} });
  return { heard, gd, res, down: (code) => key('keydown', code), up: (code) => key('keyup', code), poll: () => pollInput(res, gd) };
}

test('releasing one of two keys for a control leaves the other one held', () => {
  const r = rig();
  for (const [a, b, field, value] of [['KeyW', 'ArrowUp', 'inThrottle', 1], ['KeyS', 'ArrowDown', 'inBrake', 1],
    ['KeyA', 'ArrowLeft', 'inSteer', -1], ['KeyD', 'ArrowRight', 'inSteer', 1]]) {
    r.down(a); r.down(b); r.poll();
    assert.equal(r.gd[field], value);
    r.up(a); r.poll();
    assert.equal(r.gd[field], value, `${b} still held`);
    r.up(b); r.poll();
    assert.equal(r.gd[field], 0);
  }
});

test('losing the window lets go of everything', () => {
  const r = rig();
  r.down('KeyW'); r.down('KeyD'); r.down('Space');
  r.heard.touchstart({ preventDefault() {}, touches: [{ identifier: 1, clientX: 700 }] });
  r.poll();
  assert.deepEqual([r.gd.inThrottle, r.gd.inSteer, r.gd.inHandbrake], [1, 1, 1]);
  r.heard.blur();
  r.poll();
  assert.deepEqual([r.gd.inThrottle, r.gd.inBrake, r.gd.inSteer, r.gd.inHandbrake], [0, 0, 0, 0]);
});

test('a stick resting past its dead zone does not outvote a held key, a pushed stick steers', () => {
  const r = rig();
  const pad = { connected: true, axes: [0.2], buttons: Array.from({ length: 8 }, () => ({ value: 0, pressed: false })) };
  navigator.getGamepads = () => [pad];
  r.heard.gamepadconnected();
  r.down('KeyA'); r.poll();
  assert.equal(r.gd.inSteer, -1);
  r.up('KeyA'); r.poll();
  assert.ok(r.gd.inSteer > 0.05 && r.gd.inSteer < 0.15, `stick alone ${r.gd.inSteer}`);
  pad.axes[0] = -0.8;
  r.poll();
  assert.ok(r.gd.inSteer < -0.7);
  delete navigator.getGamepads;
});
