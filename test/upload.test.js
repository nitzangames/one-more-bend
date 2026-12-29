// The renderer keeps copies of world data on the GPU; it must take everything again when the world
// moves or is replaced. A stand-in GL records the uploads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { beginWorld, warp } from '../src/logic/logic.js';
import { initStream, rebase } from '../src/logic/stream.js';
import * as terrain from '../src/board/terrain.js';
import * as road from '../src/board/road.js';
import { newData, world } from './helpers.js';

function fakeGl(uploads) {
  return new Proxy({}, {
    get: (_, name) => (name === 'texSubImage2D' ? (...a) => uploads.push({ width: a[4], height: a[5] }) : () => {}),
  });
}

test('warp, rebase and initStream bump gd.worldEpoch', () => {
  const gd = newData(1);
  beginWorld(gd, balance);
  let epoch = gd.worldEpoch;
  const bumped = (what) => {
    assert.ok(gd.worldEpoch > epoch, what);
    epoch = gd.worldEpoch;
  };
  warp(gd, balance, 400);
  bumped('warp');
  rebase(gd, balance, balance.terrain.rebaseDist);
  bumped('rebase');
  initStream(gd, balance);
  bumped('initStream');
});

test('terrain and road are uploaded whole after an epoch change, and only then', () => {
  const gd = world();
  const uploads = [], gl = fakeGl(uploads);
  const ground = { epoch: -1, rebase: 0, heightNear: 0, maskNear: 0, heightFar: 0 };
  const ribbon = { epoch: -1, head: 0, data: 0, dirty: new Uint8Array(8), mirror: new Float32Array(3072 * 8 * 4) };
  const update = () => {
    uploads.length = 0;
    terrain.update(gl, ground, gd, balance);
    road.update(gl, ribbon, gd, balance);
  };
  const nearWhole = () => uploads.filter((u) => u.width === balance.terrain.nearSize).length;
  const farWhole = () => uploads.some((u) => u.width === balance.terrain.farSize);
  const whole = () => nearWhole() === 2 && farWhole();
  update();
  assert.ok(whole(), 'first frame');
  update();
  assert.equal(uploads.length, 0, 'nothing changed');
  rebase(gd, balance, balance.terrain.rebaseDist);
  update();
  // the near textures keep their texels across a rebase; only the far one, whose rows are swapped, goes again
  assert.ok(farWhole() && nearWhole() === 0, 'after a rebase');
  assert.ok(uploads.some((u) => u.width === 3072), 'road rows after a rebase');
  warp(gd, balance, 3000);
  update();
  assert.ok(whole(), 'after a warp');
  assert.equal(ribbon.head, gd.trackHead);
});
