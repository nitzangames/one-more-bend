// The live film's cache: its packing loses nothing, a cut and the streaming after it give what a full
// bake gives, nothing is baked during the film, the memory stays within its limit, and the way back to
// the drive takes the drive's own blocks again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import * as E from '../src/enums.js';
import { buildWorld, filmSeek, startFilm, startGame, tick } from '../src/logic/logic.js';
import { BLOCK_WORDS, packBlock, unpackBlock } from '../src/logic/blockCodec.js';
import { forTier } from '../src/logic/device.js';
import { cacheBytes, restoreDrive } from '../src/logic/filmCache.js';
import { markView, SEE_ALL, SEE_TREES } from '../src/logic/filmView.js';
import { bakeBlock } from '../src/logic/terrain.js';
import { newData } from './helpers.js';

const film = balance.film, DT = 1 / 60;

// Ticks until the film shows a picture; returns the ticks taken.
function toPicture(gd, b) {
  let n = 0;
  do {
    tick(gd, b, DT);
    assert.ok(++n < 2000, 'the film never showed a picture');
  } while (gd.filmState === E.FILM_BAKING);
  return n;
}

// The texels and the trees of one slot, as numbers.
function blockOf(gd, b, slot, bx, bz) {
  const h = new Int32Array(gd.heightNear.buffer), out = [];
  for (let j = 0; j < 64; j++) {
    const at = (((bz * 64 + j) & 2047) * 2048) + ((bx * 64) & 2047);
    for (let i = 0; i < 64; i++) out.push(h[at + i]);
    for (let i = 0; i < 256; i++) out.push(gd.maskNear[at * 4 + i]);
  }
  const t0 = slot * b.trees.perBlock;
  for (let t = t0; t < t0 + gd.treeBlockCount[slot]; t++) {
    out.push(gd.treeX[t], gd.treeY[t], gd.treeZ[t], gd.treeScale[t], gd.treeRot[t], gd.treeTint[t], gd.treeType[t]);
  }
  out.push(gd.treeBlockCount[slot], gd.blockMinY[slot], gd.blockMaxY[slot]);
  return out;
}

// Every block the cache filled is what a bake makes now; returns how many were filled and how many hollow.
function checkWindow(gd, b, truth, what) {
  let full = 0, hollow = 0;
  for (let slot = 0; slot < 1024; slot++) {
    const bx = truth.blockX[slot], bz = truth.blockZ[slot];
    assert.equal(gd.blockX[slot], bx, `${what}: block in slot ${slot}`);
    assert.equal(gd.blockZ[slot], bz, `${what}: block in slot ${slot}`);
    if (gd.blockHollow[slot]) {
      hollow++;
      continue;
    }
    full++;
    assert.deepEqual(blockOf(gd, b, slot, bx, bz), blockOf(truth, b, slot, bx, bz), `${what}: block ${bx}, ${bz}`);
  }
  return { full, hollow };
}

test('a packed block comes back exactly, and a flat one takes a few words', () => {
  const heights = new Int32Array(2048 * 2048), mask = new Uint8Array(2048 * 2048 * 4), words = new Uint32Array(BLOCK_WORDS);
  const h = new Float32Array(heights.buffer);
  const fill = (bx, bz, value) => {
    for (let j = 0; j < 64; j++) {
      const at = (((bz * 64 + j) & 2047) * 2048) + ((bx * 64) & 2047);
      for (let i = 0; i < 64; i++) value(at + i, i, j);
    }
  };
  // noise across zero and across powers of two, and masks that jump between their ends
  let seed = 7;
  const next = () => (seed = (Math.imul(seed, 48271) + 1) >>> 0) / 2 ** 32;
  for (const [bx, bz] of [[0, 0], [-1, -33], [31, 5]]) {
    fill(bx, bz, (e, i, j) => {
      h[e] = (i - 30) * 0.7 + Math.sin(j / 3) * 5 + next() * (i > 40 ? 1000 : 0.1);
      for (let c = 0; c < 4; c++) mask[e * 4 + c] = c === 0 ? (next() * 256) | 0 : c === 1 ? (i + j) & 255 : c === 2 ? 255 * (next() > 0.5) : 9;
    });
    const before = [], after = [];
    fill(bx, bz, (e) => before.push(heights[e], mask[e * 4], mask[e * 4 + 1], mask[e * 4 + 2], mask[e * 4 + 3]));
    const n = packBlock(heights, mask, bx, bz, words);
    assert.ok(n <= BLOCK_WORDS);
    fill(bx, bz, (e) => { heights[e] = 0; mask.fill(3, e * 4, e * 4 + 4); });
    unpackBlock(words, 0, heights, mask, bx, bz);
    fill(bx, bz, (e) => after.push(heights[e], mask[e * 4], mask[e * 4 + 1], mask[e * 4 + 2], mask[e * 4 + 3]));
    assert.deepEqual(after, before);
  }
  fill(2, 2, (e) => { h[e] = 0; mask.fill(255, e * 4, e * 4 + 4); });
  assert.equal(packBlock(heights, mask, 2, 2, words), 10);
});

test('after the wait, each cut shows its shot at once, filled as a full bake fills it', () => {
  const gd = newData(1), truth = newData(1);
  gd.viewAspect = 16 / 9;
  startFilm(gd, balance);
  assert.ok(toPicture(gd, balance) > 10, 'the film was prepared first');
  let shots = 1;
  let from = gd.filmTime;
  for (;;) {
    const k = gd.filmShot;
    filmSeek(truth, balance, film.shots[k].first);
    const { full, hollow } = checkWindow(gd, balance, truth, `shot ${k + 1}`);
    assert.ok(full > 300 && hollow > 200, `${full} blocks filled, ${hollow} left out`);
    for (let s = 0; s < 256; s++) assert.equal(gd.farBlockX[s], truth.farBlockX[s]);
    assert.deepEqual(Buffer.from(gd.heightFar.buffer), Buffer.from(truth.heightFar.buffer), 'far heights');
    assert.deepEqual(gd.stoneCount, truth.stoneCount, 'stones');
    for (let s = 0; s < balance.walls.chunks; s++) {
      if (gd.chunkId[s] < 0) continue;
      assert.equal(gd.chunkId[s], truth.chunkId[s]);
      const at = s * balance.walls.maxStones * 8, n = gd.stoneCount[s] * 8;
      assert.deepEqual(gd.stoneData.subarray(at, at + n), truth.stoneData.subarray(at, at + n), `stones of chunk ${gd.chunkId[s]}`);
    }
    assert.deepEqual(gd.wallLine, truth.wallLine, 'wall lines');
    if (shots === film.shots.length) break;
    // play to the next cut: no tick waits for the world
    while (gd.filmShot === k) {
      from = gd.filmTime;
      tick(gd, balance, DT);
      assert.equal(gd.filmState, E.FILM_PLAY, `a wait after ${from.toFixed(2)} s`);
    }
    shots++;
  }
  assert.ok(cacheBytes(gd.filmCache) <= balance.filmMode.cacheMB * 1.05e6 + balance.filmMode.driveMB * 1.05e6);
});

test('a second viewing starts on the next tick, on the first frame, and another shape of screen prepares again', () => {
  const gd = newData(1);
  gd.viewAspect = 16 / 9;
  buildWorld(gd, balance);
  startGame(gd, balance);
  startFilm(gd, balance);
  toPicture(gd, balance);
  assert.equal(gd.filmFrame, 1);
  for (let i = 0; i < 30; i++) tick(gd, balance, DT);
  startFilm(gd, balance);
  assert.equal(toPicture(gd, balance), 1);
  assert.equal(gd.filmFrame, 1);
  assert.equal(gd.filmTime, 0);
  // within what was allowed for nothing happens; past it the film waits, then goes on from where it was
  for (let i = 0; i < 30; i++) tick(gd, balance, DT);
  gd.viewAspect = 2.1;
  tick(gd, balance, DT);
  assert.equal(gd.filmState, E.FILM_PLAY);
  const at = gd.filmTime;
  gd.viewAspect = 9 / 19;
  tick(gd, balance, DT);
  assert.equal(gd.filmState, E.FILM_BAKING);
  assert.ok(toPicture(gd, balance) > 10);
  assert.equal(gd.filmShot, 0);
  assert.equal(gd.filmTime, at);
});

test('a phone keeps every block of every shot within its limit, upright or on its side', () => {
  const phone = forTier(balance, E.TIER_PHONE);
  for (const aspect of [390 / 844, 844 / 390]) {
    const gd = newData(1, phone);
    gd.viewAspect = aspect;
    startFilm(gd, phone);
    toPicture(gd, phone);
    const c = gd.filmCache, side = phone.filmMode.cacheSide;
    for (let k = 0; k < film.shots.length; k++) {
      assert.ok(c.nearN[k] > 200, `shot ${k + 1}: ${c.nearN[k]} blocks`);
      for (let i = 0; i < c.nearN[k]; i++) assert.ok(c.nearEntry[k * side * side + i] >= 0, `shot ${k + 1}: a block was left out`);
    }
    assert.ok(cacheBytes(c) <= phone.filmMode.cacheMB * 1.05e6, `${cacheBytes(c)} bytes`);
  }
});

test('the way back takes the blocks the drive had, and they are the ones a bake makes', () => {
  const gd = newData(1);
  gd.viewAspect = 16 / 9;
  buildWorld(gd, balance);
  startGame(gd, balance);
  gd.autopilot = 1;
  for (let i = 0; i < 600; i++) tick(gd, balance, DT);
  gd.inFilm++;
  toPicture(gd, balance);
  assert.ok(gd.filmActive && gd.filmCache.drive.entryN > 900, `${gd.filmCache.drive.entryN} blocks kept`);
  for (let i = 0; i < 100; i++) tick(gd, balance, DT);
  gd.inFilm++;
  let ticks = 0;
  do {
    tick(gd, balance, DT);
    assert.ok(++ticks < 2000);
  } while (gd.filmState === E.FILM_BAKING || gd.filmActive);
  assert.ok(ticks < 20, `${ticks} ticks, so the near blocks were baked again`);
  const truth = newData(1);
  for (let slot = 0, checked = 0; slot < 1024 && checked < 200; slot += 3, checked++) {
    const bx = gd.blockX[slot], bz = gd.blockZ[slot];
    assert.ok(!gd.blockHollow[slot]);
    const had = blockOf(gd, balance, slot, bx, bz);
    bakeBlock(gd, balance, slot, bx, bz);
    assert.deepEqual(had, blockOf(gd, balance, slot, bx, bz), `block ${bx}, ${bz}`);
  }
  // a world with nothing kept restores nothing
  truth.seed = 1;
  buildWorld(truth, balance);
  assert.equal(restoreDrive(truth, balance), 0);
});

test('what a camera sees is marked: ahead to the far fade, behind only close by', () => {
  const side = 48, seen = new Uint8Array(side * side), at = (bx, bz) => seen[(bz + side / 2) * side + bx + side / 2];
  // the camera at the origin looks along -z, level, with a plain landscape picture
  const cam = [0, 0, 0, 0, 0, 1, 0, -8];
  markView(seen, side, -side / 2, -side / 2, 0, 0, cam, balance, false, [16 / 9], 1, 400);
  assert.equal(at(0, -12), SEE_ALL);
  assert.equal(at(0, -2), SEE_ALL);
  assert.equal(at(2, 2), SEE_ALL, 'close behind');
  assert.equal(at(0, 8), 0, 'far behind');
  assert.equal(at(-14, 0), 0, 'far to the side');
  assert.equal(at(0, -16), SEE_TREES, 'past the hand over to the far heights');
});
