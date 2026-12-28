// The film: frame bookkeeping, fit against the video, deterministic seeking and playback over cuts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { balance } from '../src/balance.js';
import * as E from '../src/enums.js';
import { filmSeek, startFilm, tick } from '../src/logic/logic.js';
import { filmShotOf, frameOfSource, KEY_STRIDE, sourceIndex } from '../src/logic/film.js';
import { checkShot, filmWorld, wheelGaps } from '../tools/filmcheck.mjs';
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

const DEG = Math.PI / 180;

// What gd shows, back in the shot frame, in the order of a source key.
function shown(gd) {
  const s = Math.sin(gd.filmAnchorH), c = Math.cos(gd.filmAnchorH);
  const local = (x, y, z) => {
    const dx = x - gd.filmAnchorX, dz = z - gd.filmAnchorZ;
    return [c * dx + s * dz, y - gd.filmAnchorY, s * dx - c * dz];
  };
  const turn = (a) => (a - 2 * Math.PI * Math.round(a / (2 * Math.PI))) / DEG;
  return [
    ...local(gd.camX, gd.camY, gd.camZ), turn(gd.camYaw - gd.filmAnchorH), gd.camPitch / DEG, gd.camRoll / DEG, gd.camFov / DEG,
    // the keys hold the attitude of the wheels; the body leans over them by the suspension's share
    ...local(gd.carX, gd.carY, gd.carZ), turn(gd.carHeading - gd.filmAnchorH), (gd.carPitch - gd.susPitch) / DEG, (gd.carRoll - gd.susRoll) / DEG,
  ];
}

// The whole film exported frame by frame: seek to 1, then one 30 fps tick per frame. Rows hold what
// each output frame shows. Run once, for the tests that need it.
let exported = null;
function exportFilm() {
  if (exported) return exported;
  const gd = newData(1);
  gd.filmExact = 1;
  filmSeek(gd, balance, 1);
  exported = [];
  const record = () => exported.push({ frame: gd.filmFrame, shot: gd.filmShot, at: shown(gd), birds: gd.birdCount ? gd.birdX[0] : 0 });
  record();
  for (let i = 0; i < 4000 && exported.length < film.frames; i++) {
    tick(gd, balance, 1 / 30);
    if (gd.filmState === E.FILM_PLAY) record();
  }
  return exported;
}

test('frame-exact export shows the video frame on all 419, repeated frames included', () => {
  const rows = exportFilm();
  assert.equal(rows.length, film.frames);
  let held = 0;
  for (let f = 1; f <= film.frames; f++) {
    const row = rows[f - 1], index = filmShotOf(film, f), shot = film.shots[index];
    assert.equal(row.frame, f);
    assert.equal(row.shot, index, `frame ${f}`);
    const k = sourceIndex(shot, f) * KEY_STRIDE;
    for (let c = 0; c < KEY_STRIDE; c++) {
      assert.ok(Math.abs(row.at[c] - shot.keys[k + c]) < 1e-3, `frame ${f} value ${c}: ${row.at[c]} for ${shot.keys[k + c]}`);
    }
    if (f === shot.first) continue;
    // against the video's own list: a duplicate repeats the frame before, every other frame moves on
    const same = row.at.every((v, c) => Math.abs(v - rows[f - 2].at[c]) < 1e-6);
    assert.equal(same, shot.duplicates.includes(f), `frame ${f} ${same ? 'repeats' : 'moves'} where the video does not`);
    if (same) {
      assert.equal(row.birds, rows[f - 2].birds, `birds move on repeated frame ${f}`);
      held++;
    }
  }
  assert.equal(held, 84);
});

test('the frame-exact seek shows the frame asked for', () => {
  const gd = newData(1);
  gd.filmExact = 1;
  for (const f of [3, 107, 108]) {
    filmSeek(gd, balance, f);
    const shot = film.shots[filmShotOf(film, f)], k = sourceIndex(shot, f) * KEY_STRIDE;
    assert.equal(gd.filmFrame, f);
    shown(gd).forEach((v, c) => assert.ok(Math.abs(v - shot.keys[k + c]) < 1e-3, `frame ${f} value ${c}`));
  }
});

test('film wheels and speed follow the track without twitching', (t) => {
  const gd = newData(1);
  for (const index of [2, 4]) {
    const shot = film.shots[index];
    filmSeek(gd, balance, shot.first);
    let steer = gd.carSteer, speed = gd.carSpeed, way = 0, flips = 0, most = 0, jump = 0, driven = 0;
    while (gd.filmShot === index && gd.filmState === E.FILM_PLAY) {
      driven += gd.carSpeed / 60;
      const d = (gd.carSteer - steer) / DEG;
      most = Math.max(most, Math.abs(d));
      jump = Math.max(jump, Math.abs(gd.carSpeed - speed));
      if (Math.abs(d) > 0.3) { if (way * d < 0) flips++; way = Math.sign(d); }
      steer = gd.carSteer;
      speed = gd.carSpeed;
      tick(gd, balance, 1 / 60);
    }
    let path = 0;
    for (let k = KEY_STRIDE; k < shot.keys.length; k += KEY_STRIDE) {
      path += Math.hypot(shot.keys[k + 7] - shot.keys[k - KEY_STRIDE + 7], shot.keys[k + 9] - shot.keys[k - KEY_STRIDE + 9]);
    }
    t.diagnostic(`shot ${index + 1}: steer step ${most.toFixed(2)} deg, speed step ${jump.toFixed(2)} m/s, ${flips} reversals`);
    assert.ok(most < 2, `steer jumps ${most} deg in a tick`);
    assert.ok(jump < 1, `speed jumps ${jump} m/s in a tick`);
    assert.ok(flips < 8, `${flips} steering reversals`);
    assert.ok(Math.abs(driven / path - 1) < 0.05, `speed adds up to ${driven} m over a ${path} m path`);
  }
});

test('film camera and car sit where the video has them', (t) => {
  // what is on screen is the track: playback must not move, turn or zoom what the data says
  for (const row of exportFilm()) {
    const shot = film.shots[row.shot], k = sourceIndex(shot, row.frame) * KEY_STRIDE;
    row.at.forEach((v, c) => assert.ok(Math.abs(v - shot.keys[k + c]) < 1e-3, `frame ${row.frame} value ${c} is off the track`));
  }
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

test('the film car leans on its springs as the solve saw it, over wheels that stay flat', () => {
  const at = (frame) => {
    const gd = newData(1);
    gd.filmExact = 1;
    filmSeek(gd, balance, frame);
    return { roll: gd.susRoll / DEG, pitch: gd.susPitch / DEG };
  };
  // the tail lamp line of the video: the body rolls left on the bridge, at the end of shot 3 and off the
  // crest of shot 4, and stands level by the middle of shot 4
  assert.ok(at(121).roll < -5, `frame 121 rolls ${at(121).roll}`);
  assert.ok(at(274).roll < -3, `frame 274 rolls ${at(274).roll}`);
  assert.ok(at(281).roll < -3.5, `frame 281 rolls ${at(281).roll}`);
  assert.ok(Math.abs(at(322).roll) < 1.5, `frame 322 rolls ${at(322).roll}`);
  for (const shot of film.shots) {
    for (let i = 0; i < shot.lean.length; i += 2) {
      assert.ok(Math.abs(shot.lean[i]) <= 2 && Math.abs(shot.lean[i + 1]) <= 8, 'lean within what springs allow');
    }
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

test('every wheel of the film car stands on the road in all 419 frames, at its size in the video', (t) => {
  const gap = new Float64Array(4), deg = 180 / Math.PI;
  let frames = 0;
  film.shots.forEach((shot, i) => {
    const gd = filmWorld(balance, i);
    let worst = 0, tilt = 0;
    for (let f = shot.first; f < shot.first + shot.frames; f++, frames++) {
      const k = sourceIndex(shot, f) * KEY_STRIDE;
      wheelGaps(gd, balance, shot.keys.subarray(k, k + KEY_STRIDE), gap);
      for (const g of gap) worst = Math.max(worst, Math.abs(g));
      const pitch = Math.asin((gap[0] + gap[1] - gap[2] - gap[3]) / 2 / 2.5), roll = Math.asin((gap[0] + gap[2] - gap[1] - gap[3]) / 2 / 1.52);
      tilt = Math.max(tilt, Math.abs(pitch) * deg, Math.abs(roll) * deg);
    }
    t.diagnostic(`shot ${i + 1}: wheels within ${worst.toFixed(3)} m, car within ${tilt.toFixed(2)} deg of the road`);
    assert.ok(worst <= 0.05, `shot ${i + 1}: a wheel ${worst.toFixed(3)} m off the road`);
    assert.ok(tilt <= 1.5, `shot ${i + 1}: car ${tilt.toFixed(2)} deg off the road`);
    // the car was slid along the camera's ray to get there: its size on screen is all that may change
    const solve = JSON.parse(fs.readFileSync(new URL(`../docs/analysis/solve_shot${i + 1}.json`, import.meta.url)));
    const measured = solve.frames.filter((row) => !shot.duplicates.includes(row.f));
    const far = (cam, car) => Math.hypot(car[0] - cam[0], car[1] + 0.69 - cam[1], car[2] - cam[2]);
    let size = 0;
    measured.forEach((row, n) => {
      const p = shot.keys.subarray(n * KEY_STRIDE, (n + 1) * KEY_STRIDE);
      size = Math.max(size, Math.abs(far(p, row.car) / far(p, p.subarray(7, 10)) - 1));
    });
    assert.equal(measured.length, shot.keys.length / KEY_STRIDE);
    assert.ok(size < 0.03, `shot ${i + 1}: car size off by ${(size * 100).toFixed(1)}%`);
  });
  assert.equal(frames, film.frames);
});
