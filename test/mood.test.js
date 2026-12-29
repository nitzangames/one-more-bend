import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import { studyMoods, tickMood } from '../src/logic/mood.js';
import {
  MOOD_DAWN, MOOD_GREY, MOOD_RAIN, MOOD_STORM, MP_BLOOM, MP_COUNT, MP_EXPOSURE, MP_FOG_DENSITY, MP_MIST_DENSITY, MP_RAIN, MP_SUN_EL,
} from '../src/enums.js';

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

test('the study copies of the moods leave the real ones alone', () => {
  const before = balance.moods.map((m) => Float32Array.from(m));
  const all = studyMoods(balance.moods, MOOD_RAIN, true, true);
  assert.equal(all.length, balance.moods.length);
  for (const m of all) {
    assert.deepEqual([m[MP_FOG_DENSITY], m[MP_MIST_DENSITY], m[MP_BLOOM], m[MP_EXPOSURE]], [0, 0, 0, 1]);
    assert.equal(m[MP_RAIN], balance.moods[MOOD_RAIN][MP_RAIN]);
  }
  assert.deepEqual(studyMoods(balance.moods, -1, false, false), balance.moods);
  assert.deepEqual(balance.moods, before);
});

test('every mood row is complete and the config validates', () => {
  validate(balance);
  for (const row of balance.moods) {
    assert.equal(row.length, MP_COUNT);
    for (const v of row) assert.ok(Number.isFinite(v));
  }
});
