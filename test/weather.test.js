// Moods, lightning, particles and birds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import * as E from '../src/enums.js';
import { tickDrift, tickLightning, tickMood } from '../src/logic/mood.js';
import { tickParticles } from '../src/logic/particles.js';
import { tickBirds } from '../src/logic/birds.js';

const DT = 1 / 60;

function data(mood) {
  const gd = {};
  allocateGameData(gd, balance);
  gd.env.set(balance.moods[mood]);
  gd.camFov = 0.9;
  gd.carTrackIdx = 0;
  return gd;
}

test('the sun swings the short way round when azimuths cross north or south', () => {
  const gd = data(E.MOOD_GREY);
  const keys = [[0, E.MOOD_GREY, 3.0], [500, E.MOOD_DAWN, -3.0]];
  for (const [s, mood, az] of keys) {
    const i = gd.moodKeyHead++;
    gd.moodKeyS[i] = s; gd.moodKeyId[i] = mood; gd.moodKeySunAz[i] = az;
  }
  for (let s = 340; s <= 500; s += 4) {
    gd.carS = s;
    tickMood(gd, balance, DT);
    assert.ok(Math.cos(gd.sunAz) < -0.98, `azimuth ${gd.sunAz} at ${s} went the long way`);
  }
});

test('wetness follows the rain with a lag, and snaps on a reset', () => {
  const gd = data(E.MOOD_GREY);
  gd.moodKeyS[0] = 0; gd.moodKeyId[0] = E.MOOD_RAIN; gd.moodKeyHead = 1;
  gd.wetness = 0.2;
  tickMood(gd, balance, DT);
  assert.ok(gd.env[E.MP_WET] > 0.2 && gd.env[E.MP_WET] < 0.25);
  for (let i = 0; i < 1200; i++) tickMood(gd, balance, DT);
  assert.ok(Math.abs(gd.env[E.MP_WET] - balance.moods[E.MOOD_RAIN][E.MP_WET]) < 0.02);
  gd.wetness = 0;
  tickMood(gd, balance, 0);
  assert.equal(gd.env[E.MP_WET], balance.moods[E.MOOD_RAIN][E.MP_WET]);
});

function storm(gd, seconds) {
  let strikes = 0, last = gd.strikeCount, peak = 0;
  for (let i = 0; i < seconds * 60; i++) {
    gd.time += DT;
    tickLightning(gd, balance, DT);
    assert.ok(gd.flash >= 0 && gd.flash <= 1);
    peak = Math.max(peak, gd.flash);
    if (gd.strikeCount !== last) {
      strikes++;
      last = gd.strikeCount;
      assert.ok(gd.boltCount % 2 === 0 && gd.boltCount <= balance.boltPoints);
      assert.ok(gd.boltCount >= 2 * (balance.lightning.mainSegments + 3 * balance.lightning.branchSegments));
      assert.ok(gd.thunderT > 1.3 && gd.thunderT < 4.6, `thunder ${gd.thunderT}`);
      for (let k = 0; k < gd.boltCount * 3; k++) assert.ok(Number.isFinite(gd.boltPts[k]));
    }
  }
  return { strikes, peak };
}

test('lightning strikes only where the mood has a rate, about that often, and replays identically', () => {
  for (const mood of [E.MOOD_DAWN, E.MOOD_GREY, E.MOOD_SUNRISE]) assert.equal(storm(data(mood), 600).strikes, 0);
  const gd = data(E.MOOD_STORM);
  const { strikes, peak } = storm(gd, 1000);
  const expected = balance.moods[E.MOOD_STORM][E.MP_LIGHTNING] * 1000;
  assert.ok(strikes > expected * 0.6 && strikes < expected * 1.4, `${strikes} strikes`);
  assert.ok(peak > 0.9);
  assert.equal(storm(data(E.MOOD_STORM), 1000).strikes, strikes);
});

test('particles never exceed capacity and die on time', () => {
  validate(balance);
  const gd = data(E.MOOD_RAIN);
  gd.carSpeed = 44; gd.carWet = 1; gd.carDirt = 1; gd.carOffroad = 1; gd.carScrape = 1; gd.flame = 1; gd.carThrottle = 1;
  gd.wheelWater.fill(1);
  let most = 0;
  for (let i = 0; i < 900; i++) {
    gd.carScrape = 1;
    tickParticles(gd, balance, DT);
    assert.ok(gd.partCount <= balance.particles);
    most = Math.max(most, gd.partCount);
  }
  assert.equal(most, balance.particles);
  for (let i = 0; i < gd.partCount; i++) assert.ok(gd.partLife[i] > 0 && Number.isFinite(gd.partX[i] + gd.partY[i] + gd.partZ[i]));
  gd.carSpeed = 0; gd.carScrape = 0; gd.carThrottle = 0; gd.flame = 0; gd.carOffroad = 0;
  for (let i = 0; i < 240; i++) tickParticles(gd, balance, DT);
  assert.ok(gd.partCount < 20, `${gd.partCount} left`);
});

test('a dry road at a walk raises no spray', () => {
  const gd = data(E.MOOD_GREY);
  gd.carSpeed = 1; gd.carWet = 0;
  for (let i = 0; i < 300; i++) tickParticles(gd, balance, DT);
  for (let i = 0; i < gd.partCount; i++) assert.equal(gd.partKind[i], E.PK_SMOKE);
});

test('birds come out in calm weather, stay 45..75 m off, and never in rain', () => {
  const gd = data(E.MOOD_DAWN);
  for (let i = 0; i < 600; i++) {
    gd.time += DT;
    tickBirds(gd, balance, DT);
  }
  assert.equal(gd.birdCount, balance.flock.count);
  const d = Math.hypot(gd.birdX[0] - gd.carX, gd.birdZ[0] - gd.carZ);
  assert.ok(d > 40 && d < 80, `${d} m`);
  gd.env.set(balance.moods[E.MOOD_RAIN]);
  tickBirds(gd, balance, DT);
  assert.equal(gd.birdCount, 0);
});

test('cloud and mist drift carry on from where they are when the mood changes their speed', () => {
  const gd = data(E.MOOD_DAWN);
  for (let i = 0; i < 60 * 600; i++) tickDrift(gd, DT);
  const before = [gd.driftCloud, gd.driftMist, gd.driftGust];
  gd.env.set(balance.moods[E.MOOD_STORM]);
  tickDrift(gd, DT);
  [gd.driftCloud, gd.driftMist, gd.driftGust].forEach((now, i) => {
    assert.ok(now >= before[i] && now - before[i] < 0.5, `drift ${i} jumped from ${before[i]} to ${now}`);
  });
  assert.ok(gd.rainFall > 0 && gd.rainFall <= 1, 'a storm rains');
  gd.env.set(balance.moods[E.MOOD_DAWN]);
  tickDrift(gd, DT);
  assert.equal(gd.rainFall, 0);
});
