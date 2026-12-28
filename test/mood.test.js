import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import { tickMood } from '../src/logic/mood.js';
import { MOOD_DAWN, MOOD_GREY, MOOD_STORM, MP_COUNT, MP_SUN_EL } from '../src/enums.js';

function world(keys) {
  const gd = {};
  allocateGameData(gd, balance);
  for (const [s, mood, az] of keys) {
    const i = gd.moodKeyHead++;
    gd.moodKeyS[i] = s;
    gd.moodKeyId[i] = mood;
    gd.moodKeySunAz[i] = az;
  }
  return gd;
}

test('a mood is pure from its key onwards and blends on the way in', () => {
  const gd = world([[0, MOOD_DAWN, 1], [500, MOOD_GREY, 2], [1000, MOOD_STORM, 2]]);
  gd.carS = 100;
  tickMood(gd, balance, 0);
  assert.equal(gd.mood[MOOD_DAWN], 1);
  assert.equal(gd.env[MP_SUN_EL], balance.moods[MOOD_DAWN][MP_SUN_EL]);
  gd.carS = 500 - balance.moodBlend / 2;
  tickMood(gd, balance, 1 / 60);
  assert.ok(Math.abs(gd.mood[MOOD_DAWN] - 0.5) < 1e-6 && Math.abs(gd.mood[MOOD_GREY] - 0.5) < 1e-6);
  assert.ok(gd.sunAz > 1 && gd.sunAz < 2);
  assert.ok(gd.sunDim < 0.5, 'the sun fades while it swings');
  gd.carS = 1000;
  tickMood(gd, balance, 1 / 60);
  assert.equal(gd.mood[MOOD_STORM], 1);
  assert.equal(gd.sunDim, 1);
});

test('every mood row is complete and the config validates', () => {
  validate(balance);
  for (const row of balance.moods) {
    assert.equal(row.length, MP_COUNT);
    for (const v of row) assert.ok(Number.isFinite(v));
  }
});
