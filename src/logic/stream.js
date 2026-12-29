// Keeps the world window around the car: road ahead, near blocks, wall chunks, props and far blocks.
// A tick does a bounded amount of work; loading and warps do all of it at once or in timed slices.
import { bakeBlock, bakeFarBlock } from './terrain.js';
import { tickPaint } from './paint.js';
import { ensureRoad, resetRoad } from './roadgen.js';
import { sampleAtS } from './samples.js';
import { emitProps } from './place.js';
import { buildWallChunk } from './walls.js';

const NO_BLOCK = -2147483648;
const BLOCK = 96, FAR_BLOCK = 1536;
const NEAR_HALF = 16, FAR_HALF = 8;
const LOOK_AHEAD = 200;
const ROAD_STEP = 400; // m of virtual drive made at a time

export function placeCar(gd, balance, s) {
  sampleAtS(gd, balance, s);
  gd.carX = gd.qX;
  gd.carY = gd.qY + balance.road.crown;
  gd.carZ = gd.qZ;
  gd.carHeading = gd.qHeading;
  gd.carPitch = gd.qPitch;
  gd.carS = gd.qS;
  gd.carTrackIdx = gd.qIdx;
  gd.carLat = 0;
  gd.carSpeed = 0;
}

// Picks the most urgent near block (closest to a point ahead of the car) into gd.pickSlot, pickX, pickZ.
export function pickNear(gd) {
  const cx = Math.floor(gd.carX / BLOCK), cz = Math.floor(gd.carZ / BLOCK);
  const ax = gd.carX + Math.sin(gd.carHeading) * LOOK_AHEAD, az = gd.carZ - Math.cos(gd.carHeading) * LOOK_AHEAD;
  let best = 1e18, bestSlot = -1, bestX = 0, bestZ = 0;
  for (let bz = cz - NEAR_HALF; bz < cz + NEAR_HALF; bz++) {
    for (let bx = cx - NEAR_HALF; bx < cx + NEAR_HALF; bx++) {
      const slot = (bz & 31) * 32 + (bx & 31);
      if (gd.blockX[slot] === bx && gd.blockZ[slot] === bz && !gd.blockStale[slot]) continue;
      const dx = (bx + 0.5) * BLOCK - ax, dz = (bz + 0.5) * BLOCK - az;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bestSlot = slot; bestX = bx; bestZ = bz; }
    }
  }
  if (bestSlot < 0) return false;
  gd.pickSlot = bestSlot;
  gd.pickX = bestX;
  gd.pickZ = bestZ;
  return true;
}

function bakeNearest(gd, balance) {
  if (!pickNear(gd)) return false;
  bakeBlock(gd, balance, gd.pickSlot, gd.pickX, gd.pickZ);
  return true;
}

export function bakeNearestFar(gd, balance) {
  const cx = Math.floor(gd.carX / FAR_BLOCK), cz = Math.floor(gd.carZ / FAR_BLOCK);
  let best = 1e18, bestSlot = -1, bestX = 0, bestZ = 0;
  for (let bz = cz - FAR_HALF; bz < cz + FAR_HALF; bz++) {
    for (let bx = cx - FAR_HALF; bx < cx + FAR_HALF; bx++) {
      const slot = (bz & 15) * 16 + (bx & 15);
      if (gd.farBlockX[slot] === bx && gd.farBlockZ[slot] === bz && !gd.farBlockStale[slot]) continue;
      const dx = (bx + 0.5) * FAR_BLOCK - gd.carX, dz = (bz + 0.5) * FAR_BLOCK - gd.carZ;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bestSlot = slot; bestX = bx; bestZ = bz; }
    }
  }
  if (bestSlot < 0) return false;
  bakeFarBlock(gd, balance, bestSlot, bestX, bestZ);
  return true;
}

// A chunk can be built once its whole span has walls assigned and its samples are still live.
function chunkWanted(gd, balance, c) {
  const len = balance.walls.chunkLen;
  return c >= 0 && (c + 1) * len <= gd.finalS && c * len >= gd.trackTail * 2
    && gd.chunkId[c & (balance.walls.chunks - 1)] !== c;
}

export function buildNearestChunk(gd, balance) {
  const w = balance.walls, here = Math.floor(gd.carS / w.chunkLen);
  for (let k = 0; k < w.chunks - w.chunksBehind; k++) {
    if (chunkWanted(gd, balance, here + k)) { buildWallChunk(gd, balance, here + k); return true; }
    if (k <= w.chunksBehind && chunkWanted(gd, balance, here - k)) {
      buildWallChunk(gd, balance, here - k);
      return true;
    }
  }
  return false;
}

function retireRoad(gd, balance) {
  const mask = balance.road.cap - 1, behind = gd.carZ + balance.road.behind;
  while (gd.trackTail < gd.trackHead - 2 && gd.trackZ[gd.trackTail & mask] > behind) gd.trackTail++;
}

// Forgets every block and chunk, so the next bakes rebuild the whole window.
export function resetStream(gd) {
  gd.worldEpoch++;
  gd.terrainEpoch++;
  gd.blockHollow.fill(0);
  gd.filmCached = -1;
  gd.roadPending = 0;
  gd.roadAt = 0;
  gd.roadTarget = 0;
  gd.blockX.fill(NO_BLOCK);
  gd.blockZ.fill(NO_BLOCK);
  gd.farBlockX.fill(NO_BLOCK);
  gd.farBlockZ.fill(NO_BLOCK);
  gd.chunkId.fill(-1);
  gd.stoneCount.fill(0);
  gd.wallLine.fill(0); gd.lineHead = 0;
}

// Fraction of the work that is done: the virtual drive, if one is being made, and the window.
function progress(gd, balance) {
  let done = 0;
  for (let s = 0; s < 1024; s++) if (gd.blockX[s] !== NO_BLOCK && !gd.blockStale[s]) done++;
  for (let s = 0; s < 256; s++) if (gd.farBlockX[s] !== NO_BLOCK && !gd.farBlockStale[s]) done++;
  const w = balance.walls, here = Math.floor(gd.carS / w.chunkLen);
  let total = 1024 + 256;
  for (let c = here - w.chunksBehind; c < here - w.chunksBehind + w.chunks; c++) {
    if (c < 0 || (c + 1) * w.chunkLen > gd.finalS || c * w.chunkLen < gd.trackTail * 2) continue;
    total++;
    if (gd.chunkId[c & (w.chunks - 1)] === c) done++;
  }
  // a step of road takes about as long as two blocks
  const steps = Math.ceil(gd.roadTarget / ROAD_STEP) * 2;
  return (done + Math.ceil(gd.roadAt / ROAD_STEP) * 2) / (total + steps);
}

// Works through the backlog for about maxMs (nowFn gives milliseconds) and returns progress 0..1.
export function bakeSome(gd, balance, maxMs, nowFn) {
  const start = nowFn();
  do {
    if (gd.roadPending) stepRoad(gd, balance);
    else if (!bakeNearest(gd, balance) && !bakeNearestFar(gd, balance) && !buildNearestChunk(gd, balance)) break;
  } while (nowFn() - start < maxMs);
  if (!gd.roadPending) {
    emitProps(gd, balance);
    tickPaint(gd, balance);
  }
  return progress(gd, balance);
}

function noClock() {
  return 0;
}

// Bakes the whole window around the car.
export function initStream(gd, balance) {
  resetStream(gd);
  bakeSome(gd, balance, Infinity, noClock);
}

// The road half of a tick: rebase, extend ahead, retire behind, move props. Enough to drive on.
export function tickRoad(gd, balance) {
  const limit = balance.terrain.rebaseDist;
  if (gd.carZ < -limit) rebase(gd, balance, limit);
  else if (gd.carZ > limit) rebase(gd, balance, -limit);
  ensureRoad(gd, balance, gd.carZ - balance.road.ahead);
  retireRoad(gd, balance);
  emitProps(gd, balance);
}

export function tickStream(gd, balance) {
  tickRoad(gd, balance);
  bakeNearest(gd, balance);
  buildNearestChunk(gd, balance);
  bakeNearestFar(gd, balance);
  tickPaint(gd, balance);
}

// Bakes up to n blocks or wall chunks and returns progress 0..1 (film cuts, no clock needed).
export function bakeItems(gd, balance, n) {
  if (gd.roadPending) {
    for (let k = 0; k < n && gd.roadPending; k += 2) stepRoad(gd, balance);
    return progress(gd, balance);
  }
  tickPaint(gd, balance);
  for (let k = 0; k < n; k++) {
    if (!bakeNearest(gd, balance) && !bakeNearestFar(gd, balance) && !buildNearestChunk(gd, balance)) break;
  }
  emitProps(gd, balance);
  return progress(gd, balance);
}

// Puts the car at arc length s. The road is regenerated from the start with a virtual drive, so the
// result is the same world a player would have reached by driving there.
export function warp(gd, balance, s) {
  placeRoad(gd, balance, s);
  bakeSome(gd, balance, Infinity, noClock);
}

// The same without the baking: road generated, car placed, window empty.
export function placeRoad(gd, balance, s) {
  beginRoad(gd, balance, s);
  while (gd.roadPending) stepRoad(gd, balance);
}

// placeRoad a piece at a time, for a long way while the page shows how far it has got.
export function beginRoad(gd, balance, s) {
  resetRoad(gd, balance);
  resetStream(gd);
  gd.roadTarget = Math.max(0, s);
  gd.roadPending = 1;
}

function stepRoad(gd, balance) {
  const at = Math.min(gd.roadTarget, gd.roadAt + ROAD_STEP);
  while (gd.finalS < at + 200) ensureRoad(gd, balance, gd.finalZ - 1);
  placeCar(gd, balance, at);
  if (gd.carZ < -balance.terrain.rebaseDist) rebase(gd, balance, balance.terrain.rebaseDist);
  ensureRoad(gd, balance, gd.carZ - balance.road.ahead);
  retireRoad(gd, balance);
  emitProps(gd, balance);
  gd.roadAt = at;
  if (at >= gd.roadTarget) gd.roadPending = 0;
}

function shiftArray(a, shift) {
  for (let i = 0; i < a.length; i++) a[i] += shift;
}

function shiftStride(a, count, stride, offset, shift) {
  for (let i = 0; i < count; i++) a[i * stride + offset] += shift;
}

function swapAt(a, i, j) {
  const t = a[i];
  a[i] = a[j];
  a[j] = t;
}

// Moves every world position by shift metres in z (a multiple of the near window). The near textures
// keep their texels. The far window is half a turn round, so its rows are swapped and marked dirty; the
// renderer sends that one again whole (rebaseCount).
export function rebase(gd, balance, shift) {
  gd.originZ -= shift;
  gd.rebaseCount++;
  gd.worldEpoch++;
  gd.genZ += shift;
  gd.finalZ += shift;
  gd.carZ += shift;
  gd.camZ += shift;
  gd.flockZ += shift;
  shiftArray(gd.nodeZ, shift);
  shiftArray(gd.instAnchorZ, shift);
  shiftArray(gd.trackZ, shift);
  shiftArray(gd.featZ, shift);
  shiftArray(gd.vegZ, shift);
  shiftArray(gd.paintZ, shift);
  gd.paintMapHead = -1;
  shiftArray(gd.padZ, shift);
  shiftArray(gd.pendZ, shift);
  shiftArray(gd.propZ, shift);
  shiftArray(gd.treeZ, shift);
  shiftArray(gd.partZ, shift);
  shiftArray(gd.birdZ, shift);
  shiftStride(gd.pwireData, balance.props.wireCap, 6, 2, shift);
  shiftStride(gd.pwireData, balance.props.wireCap, 6, 5, shift);
  shiftStride(gd.wireData, balance.props.wireCap, 6, 2, shift);
  shiftStride(gd.wireData, balance.props.wireCap, 6, 5, shift);
  shiftStride(gd.stoneData, gd.stoneData.length / 8, 8, 2, shift);
  shiftStride(gd.wallLine, gd.wallLine.length / 5, 5, 2, shift);
  shiftStride(gd.boltPts, balance.boltPoints, 3, 2, shift);
  for (let c = 0; c < gd.stoneCount.length; c++) if (gd.stoneCount[c] > 0) gd.chunkDirty[c] = 1;

  const blocks = shift / BLOCK;
  for (let s = 0; s < 1024; s++) if (gd.blockX[s] !== NO_BLOCK) gd.blockZ[s] += blocks;

  const half = gd.heightFar.length / 2;
  for (let i = 0; i < half; i++) swapAt(gd.heightFar, i, i + half);
  for (let s = 0; s < 128; s++) {
    swapAt(gd.farBlockX, s, s + 128);
    swapAt(gd.farBlockZ, s, s + 128);
    swapAt(gd.farBlockStale, s, s + 128);
    swapAt(gd.farBlockMinY, s, s + 128);
    swapAt(gd.farBlockMaxY, s, s + 128);
  }
  const farBlocks = shift / FAR_BLOCK;
  for (let s = 0; s < 256; s++) {
    if (gd.farBlockX[s] === NO_BLOCK) continue;
    gd.farBlockZ[s] += farBlocks;
    gd.farBlockDirty[s] = 1;
  }
}
