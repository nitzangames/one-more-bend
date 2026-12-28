// The whole tick, driving and streaming, keeps nothing. Own file: a clean V8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { balance } from '../src/balance.js';
import { buildWorld, filmSeek, startGame, tick } from '../src/logic/logic.js';
import { newData } from './helpers.js';

const DT = 1 / 60;
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

function heap() {
  gc();
  gc();
  return process.memoryUsage().heapUsed;
}

// Heap growth between collections: what the ticks throw away.
function garbage(gd, ticks) {
  let sum = 0, last = process.memoryUsage().heapUsed;
  for (let i = 0; i < ticks; i++) {
    tick(gd, balance, DT);
    const now = process.memoryUsage().heapUsed;
    if (now > last) sum += now - last;
    last = now;
  }
  return sum / ticks;
}

test('20000 ticks of driving retain nothing measurable', (t) => {
  const gd = newData(1);
  buildWorld(gd, balance);
  startGame(gd, balance);
  for (let i = 0; i < 4000; i++) tick(gd, balance, DT);
  const before = heap();
  for (let i = 0; i < 20000; i++) tick(gd, balance, DT);
  const kept = heap() - before;
  const per = garbage(gd, 2000);
  t.diagnostic(`retained ${(kept / 1024).toFixed(0)} KB over 20000 ticks, garbage ${(per / 1024).toFixed(1)} KB per tick, ${gd.carS.toFixed(0)} m`);
  assert.ok(kept < 200 * 1024, `retained ${kept}`);
  assert.ok(per < 16 * 1024, `garbage ${per} per tick`);
});

test('film playback retains nothing measurable', (t) => {
  const gd = newData(1);
  filmSeek(gd, balance, 4);
  for (let i = 0; i < 150; i++) tick(gd, balance, DT);
  filmSeek(gd, balance, 4);
  for (let i = 0; i < 20; i++) tick(gd, balance, DT);
  const before = heap();
  const per = garbage(gd, 120);
  const kept = heap() - before;
  t.diagnostic(`retained ${(kept / 1024).toFixed(0)} KB, garbage ${(per / 1024).toFixed(1)} KB per tick`);
  assert.ok(kept < 200 * 1024, `retained ${kept}`);
});
