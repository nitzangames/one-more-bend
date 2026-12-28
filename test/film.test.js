// The film: frame bookkeeping, fit against the video, deterministic seeking and playback over cuts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import * as E from '../src/enums.js';
import { filmSeek, startFilm, tick } from '../src/logic/logic.js';
import { filmShotOf, frameOfSource, sourceIndex } from '../src/logic/film.js';
import { checkShot } from '../tools/filmcheck.mjs';
import { newData } from './helpers.js';

const film = balance.film;

test('every film frame maps to a source key and back', () => {
  let keys = 0, next = 1;
  for (const shot of film.shots) {
    assert.equal(shot.first, next);
    next += shot.frames;
    const n = shot.keys.length / 13;
    keys += n;
    for (let f = shot.first; f < shot.first + shot.frames; f++) {
      const k = sourceIndex(shot, f);
      assert.ok(k >= 0 && k < n);
      const shown = frameOfSource(shot, k);
      assert.equal(shown, shot.duplicates.includes(f) ? f - 1 : f);
    }
  }
  assert.equal(next - 1, film.frames);
  assert.equal(keys, 335);
});

test('film camera and car sit where the video has them', (t) => {
  // solve confidence: shots 1, 2 and 5 high, 4 medium-high, 3 medium
  const limits = [2, 2, 2, 2, 2];
  for (let i = 0; i < 5; i++) {
    const rows = checkShot(i);
    const worst = Math.max(...rows.map((r) => r.car));
    t.diagnostic(`shot ${i + 1}: car centre within ${worst.toFixed(2)}% of the frame width`);
    assert.ok(worst < limits[i], `shot ${i + 1}: ${worst}%`);
    assert.ok(rows.every((r) => !(r.landmarks > 1)), `shot ${i + 1} landmarks`);
  }
});

function picture(gd) {
  const out = [gd.camX, gd.camY, gd.camZ, gd.camYaw, gd.camPitch, gd.carX, gd.carY, gd.carZ, gd.carHeading,
    gd.flash, gd.boltAlpha, gd.boltCount, gd.partCount, gd.birdCount, gd.time, gd.filmFrame, gd.carBrake, gd.sunAz];
  for (let i = 0; i < gd.partCount; i++) out.push(gd.partX[i], gd.partY[i], gd.partZ[i], gd.partKind[i]);
  for (let i = 0; i < gd.birdCount; i++) out.push(gd.birdX[i], gd.birdY[i], gd.birdZ[i], gd.birdPhase[i]);
  return out;
}

test('seeking is deterministic, whatever was shown before', () => {
  const gd = newData(9);
  filmSeek(gd, balance, 250);
  const first = picture(gd);
  assert.equal(gd.filmFrame, 250);
  assert.equal(gd.filmState, E.FILM_PLAY);
  assert.ok(gd.partCount > 50, 'spray has run in');
  assert.equal(gd.env[E.MP_HEADLIGHTS], 1);
  assert.equal(gd.carBrake, 1);
  filmSeek(gd, balance, 60);
  assert.ok(gd.birdCount === 12);
  filmSeek(gd, balance, 250);
  assert.deepEqual(picture(gd), first);
  const other = newData(1);
  filmSeek(other, balance, 250);
  assert.deepEqual(picture(other), first, 'the world seed must not change the film');
});

test('lightning, flames and splashes happen on their frames', () => {
  const gd = newData(1);
  filmSeek(gd, balance, 227);
  assert.equal(gd.flash, 1);
  assert.ok(gd.boltCount === 24 && gd.boltAlpha === 1);
  filmSeek(gd, balance, 222);
  assert.equal(gd.flash, 0);
  assert.equal(gd.flame, 1);
  assert.equal(gd.boltCount, 0);
});

test('playback holds the frame counter while a cut bakes, then carries on in the next shot', () => {
  const gd = newData(1);
  startFilm(gd, balance, 95);
  let last = gd.filmFrame, baked = 0, played = 0, smooth = 0;
  for (let i = 0; i < 2000 && !(gd.filmShot === 1 && gd.filmState === E.FILM_PLAY && gd.filmFrame > 130); i++) {
    const before = gd.filmState, z = gd.camZ, x = gd.camX;
    tick(gd, balance, 1 / 60);
    if (before === E.FILM_BAKING) baked++;
    else played++;
    assert.ok(gd.filmFrame >= last, `frame went back: ${last} -> ${gd.filmFrame}`);
    // a repeated video frame is skipped, so the camera moves on every tick of the smooth playback
    if (before === E.FILM_PLAY && gd.filmState === E.FILM_PLAY && filmShotOf(film, gd.filmFrame) === 1) {
      smooth += Math.hypot(gd.camX - x, gd.camZ - z) > 1e-4 ? 1 : 0;
    }
    last = gd.filmFrame;
  }
  assert.equal(gd.filmShot, 1);
  assert.ok(baked > 10 && played > 20);
  assert.ok(smooth > 40, `camera moved on ${smooth} ticks of the second shot`);
  const x = gd.camX - gd.filmAnchorX, frame = gd.filmFrame;
  const seek = newData(1);
  filmSeek(seek, balance, frame);
  assert.ok(Math.abs(seek.camX - seek.filmAnchorX - x) < 0.5, 'playback and seek agree');
  // F returns to the game on the player's seed
  gd.inFilm++;
  for (let i = 0; i < 400 && (gd.filmActive || gd.filmState !== E.FILM_OFF); i++) tick(gd, balance, 1 / 60);
  assert.equal(gd.filmActive, 0);
  assert.equal(gd.seed, 1);
  assert.equal(gd.autopilot, 1);
});
