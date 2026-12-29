// The live film without a stop at its cuts. Before the first picture, what each shot's camera can see is
// baked once and kept (near blocks packed by logic/blockCodec.js, far blocks and wall stones as they
// are); a cut then only copies its shot into the window, and streaming during the shot takes from the same
// lists. A block no camera sees is left hollow: in its place, but with nothing in it. The export and the
// stills (filmSeek) bake the whole window instead, and draw the same pictures.
//
// The words are kept in pages of one megaword; an entry is one block or one chunk's stones, found again
// by the fingerprint of what made it, so what several shots share is made and held once.
import { bakeBlock, bakeFarBlock } from './terrain.js';
import { blockKey, farKey } from './blockKey.js';
import { bakeNearestFar, buildNearestChunk, pickNear, tickRoad } from './stream.js';
import { tickPaint } from './paint.js';
import { BLOCK_WORDS, packBlock, unpackBlock } from './blockCodec.js';
import { markView, SEE_ALL, SEE_TREES } from './filmView.js';
import { samplePose } from './film.js';

const NO_BLOCK = -2147483648;
const BLOCK = 96, FAR_BLOCK = 1536, NEAR_HALF = 16, FAR_HALF = 8, FAR_TEXELS = 32;
const PAGE_BITS = 18, PAGE = 1 << PAGE_BITS;
const TREE_WORDS = 7, STONE_WORDS = 8;
const NEAR = 1, BARE = 2, FAR = 3, STONES = 4; // kinds of entry; BARE is a near block's trees alone
const DEG = Math.PI / 180;

const scratch = new Uint32Array(BLOCK_WORDS);
let heights = null; // gd.heightNear as words, for the codec

function heightWords(gd) {
  if (heights?.buffer !== gd.heightNear.buffer) heights = new Int32Array(gd.heightNear.buffer);
  return heights;
}

// ---- the store ----

// Room for n words in one page, or -1 when the cache is full.
function reserve(c, n) {
  let at = c.used;
  if ((at & (PAGE - 1)) + n > PAGE) at = (at | (PAGE - 1)) + 1;
  if (at + n > c.cap) return -1;
  const page = at >>> PAGE_BITS;
  if (page === c.pages.length) {
    c.pages.push(new Uint32Array(PAGE));
    c.floats.push(new Float32Array(c.pages[page].buffer));
  }
  c.used = at + n;
  return at;
}

function find(c, kind, keyA, keyB) {
  const size = c.table.length;
  for (let i = (keyA >>> 0) % size; c.table[i] !== 0; i = (i + 1) % size) {
    const e = c.table[i] - 1;
    if (c.keyA[e] === keyA && c.keyB[e] === keyB && c.kind[e] === kind) return e;
  }
  return -1;
}

// A new entry of `words` words, or -1 when the cache is full.
function add(c, kind, keyA, keyB, words) {
  if (c.entryN >= c.at.length) return -1;
  const at = reserve(c, words);
  if (at < 0) return -1;
  const e = c.entryN++, size = c.table.length;
  c.at[e] = at;
  c.words[e] = words;
  c.kind[e] = kind;
  c.keyA[e] = keyA;
  c.keyB[e] = keyB;
  let i = (keyA >>> 0) % size;
  while (c.table[i] !== 0) i = (i + 1) % size;
  c.table[i] = e + 1;
  return e;
}

// Bytes the cache holds.
export function cacheBytes(c) {
  return (c.pages.length + c.drive.pages.length) * PAGE * 4;
}

function empty(c) {
  c.table.fill(0);
  c.entryN = 0;
  c.used = 0;
}

// ---- one block ----

function keepBlock(c, gd, balance, slot, bx, bz, kind, keyA, keyB) {
  const n = gd.treeBlockCount[slot], t0 = slot * balance.trees.perBlock;
  const packed = kind === NEAR ? packBlock(heightWords(gd), gd.maskNear, bx, bz, scratch) : 0;
  const e = add(c, kind, keyA, keyB, n * TREE_WORDS + packed);
  if (e < 0) return -1;
  c.trees[e] = n;
  c.minY[e] = gd.blockMinY[slot];
  c.maxY[e] = gd.blockMaxY[slot];
  const page = c.at[e] >>> PAGE_BITS, off = c.at[e] & (PAGE - 1), f = c.floats[page];
  for (let k = 0, o = off; k < n; k++, o += TREE_WORDS) {
    const t = t0 + k;
    f[o] = gd.treeX[t];
    f[o + 1] = gd.treeY[t];
    f[o + 2] = gd.treeZ[t];
    f[o + 3] = gd.treeScale[t];
    f[o + 4] = gd.treeRot[t];
    f[o + 5] = gd.treeTint[t];
    f[o + 6] = gd.treeType[t];
  }
  for (let k = 0; k < packed; k++) c.pages[page][off + n * TREE_WORDS + k] = scratch[k];
  return e;
}

// `shared`: the entry is of the shots' store, whose blocks gd.slotEntry remembers by number.
function loadBlock(c, gd, balance, slot, e, bx, bz, shared = true) {
  const n = c.trees[e], t0 = slot * balance.trees.perBlock, full = c.kind[e] === NEAR;
  const page = c.at[e] >>> PAGE_BITS, off = c.at[e] & (PAGE - 1), f = c.floats[page];
  for (let k = 0, o = off; k < n; k++, o += TREE_WORDS) {
    const t = t0 + k;
    gd.treeX[t] = f[o];
    gd.treeY[t] = f[o + 1];
    gd.treeZ[t] = f[o + 2];
    gd.treeScale[t] = f[o + 3];
    gd.treeRot[t] = f[o + 4];
    gd.treeTint[t] = f[o + 5];
    gd.treeType[t] = f[o + 6];
  }
  // the heights and mask are often there already, from the shot before
  if (full && (!shared || gd.slotEntry[slot] !== e)) {
    unpackBlock(c.pages[page], off + n * TREE_WORDS, heightWords(gd), gd.maskNear, bx, bz);
    gd.slotEntry[slot] = shared ? e : -1;
    gd.blockDirty[slot] = 1;
  }
  gd.treeBlockCount[slot] = n;
  gd.blockX[slot] = bx;
  gd.blockZ[slot] = bz;
  gd.blockMinY[slot] = c.minY[e];
  gd.blockMaxY[slot] = c.maxY[e];
  gd.blockStale[slot] = 0;
  gd.blockHollow[slot] = full ? 0 : 1;
}

function hollow(gd, slot, bx, bz) {
  gd.blockX[slot] = bx;
  gd.blockZ[slot] = bz;
  gd.treeBlockCount[slot] = 0;
  gd.blockMinY[slot] = 1e9;
  gd.blockMaxY[slot] = -1e9;
  gd.blockStale[slot] = 0;
  gd.blockHollow[slot] = 1;
}

const slotOf = (bx, bz) => (bz & 31) * 32 + (bx & 31);

// ---- the drive left behind ----

// Keeps the window as the player left it (only what is up to date).
export function saveDrive(gd, balance) {
  const c = gd.filmCache.drive;
  empty(c);
  if (!c.cap) return;
  for (let slot = 0; slot < 1024; slot++) {
    const bx = gd.blockX[slot], bz = gd.blockZ[slot];
    if (bx === NO_BLOCK || gd.blockStale[slot] || gd.blockHollow[slot]) continue;
    blockKey(gd, balance, bx, bz);
    if (keepBlock(c, gd, balance, slot, bx, bz, NEAR, gd.keyA, gd.keyB) < 0) return;
  }
}

// The road back is made: fill the blocks of the window round the car that would bake as they were kept.
export function restoreDrive(gd, balance) {
  const c = gd.filmCache?.drive;
  if (!c || !c.entryN) return 0;
  const cx = Math.floor(gd.carX / BLOCK), cz = Math.floor(gd.carZ / BLOCK);
  let n = 0;
  for (let bz = cz - NEAR_HALF; bz < cz + NEAR_HALF; bz++) {
    for (let bx = cx - NEAR_HALF; bx < cx + NEAR_HALF; bx++) {
      blockKey(gd, balance, bx, bz);
      const e = find(c, NEAR, gd.keyA, gd.keyB);
      if (e < 0) continue;
      loadBlock(c, gd, balance, slotOf(bx, bz), e, bx, bz, false);
      n++;
    }
  }
  return n;
}

// ---- what a shot needs ----

// Empties the cache and sets the screen shapes it is to be made for.
export function coverView(c, gd, balance) {
  const m = balance.filmMode, a = gd.viewAspect, out = c.aspects;
  let n = 0;
  if (m.coverSlack) {
    c.lo = a / m.coverSlack;
    c.hi = a * m.coverSlack;
  } else {
    c.lo = a >= 1 ? 1 : a * 0.9;
    c.hi = Math.max(a, m.coverWide);
  }
  // an upright view turns to keep the car, by an amount that goes with its shape: a few are tried
  if (c.lo < 1) {
    out[n++] = c.lo;
    out[n++] = Math.min(0.75, c.hi);
    out[n++] = Math.min(0.999, c.hi);
  }
  out[n++] = c.hi;
  c.aspectN = n;
  c.ready.fill(0);
  empty(c);
}

export function covers(c, gd) {
  return gd.viewAspect >= c.lo && gd.viewAspect <= c.hi;
}

export function allReady(c) {
  return c.ready.every((r) => r === 1);
}

// Lists what shot k (already set up: anchor, road and car) can show over its whole length.
export function planShot(c, gd, balance, k) {
  const film = balance.film, shot = film.shots[k], m = balance.filmMode, side = m.cacheSide;
  const sh = Math.sin(gd.filmAnchorH), ch = Math.cos(gd.filmAnchorH), pose = gd.filmPose, cam = c.pose;
  const x0 = Math.floor(gd.carX / BLOCK) - side / 2, z0 = Math.floor(gd.carZ / BLOCK) - side / 2;
  const last = (shot.frames / film.fps) * film.sourceFps;
  c.seen.fill(0);
  for (let u = 0; u < last + 0.5; u += 0.5) {
    samplePose(shot, u, pose);
    cam[0] = gd.filmAnchorX + ch * pose[0] + sh * pose[2];
    cam[1] = gd.filmAnchorZ + sh * pose[0] - ch * pose[2];
    cam[2] = gd.filmAnchorH + pose[3] * DEG;
    cam[3] = pose[4] * DEG;
    cam[4] = pose[5] * DEG;
    cam[5] = pose[6] * DEG;
    cam[6] = gd.filmAnchorX + ch * pose[7] + sh * pose[9];
    cam[7] = gd.filmAnchorZ + sh * pose[7] - ch * pose[9];
    markView(c.seen, side, x0, z0, cam[6], cam[7], cam, balance, true, c.aspects, c.aspectN, m.seeNear);
    // the cut fills the window round the car as the road has it, before the film's car takes over
    if (u < 1) markView(c.seen, side, x0, z0, gd.carX, gd.carZ, cam, balance, true, c.aspects, c.aspectN, m.seeNear);
  }
  let n = 0;
  const base = k * side * side;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const see = c.seen[j * side + i];
      if (!see) continue;
      c.nearX[base + n] = x0 + i;
      c.nearZ[base + n] = z0 + j;
      c.see[base + n] = see;
      c.nearEntry[base + n] = -1;
      n++;
    }
  }
  c.nearN[k] = n;
  const fx = Math.floor(gd.carX / FAR_BLOCK), fz = Math.floor(gd.carZ / FAR_BLOCK);
  for (let j = 0, at = k * 256; j < 2 * FAR_HALF; j++) {
    for (let i = 0; i < 2 * FAR_HALF; i++, at++) {
      c.farX[at] = fx - FAR_HALF + i;
      c.farZ[at] = fz - FAR_HALF + j;
      c.farEntry[at] = -1;
    }
  }
  c.chunkN[k] = 0;
}

// ---- preparing ----

function prepNear(c, gd, balance, k, i) {
  const at = k * balance.filmMode.cacheSide ** 2 + i, bx = c.nearX[at], bz = c.nearZ[at];
  blockKey(gd, balance, bx, bz);
  const keyA = gd.keyA, keyB = gd.keyB;
  let e = find(c, NEAR, keyA, keyB);
  if (e < 0 && c.see[at] === SEE_TREES) e = find(c, BARE, keyA, keyB);
  if (e >= 0) {
    c.nearEntry[at] = e;
    return 0.04;
  }
  if (c.used >= c.cap - BLOCK_WORDS) return 0.04; // full: this one is baked at its cut
  const slot = slotOf(bx, bz);
  bakeBlock(gd, balance, slot, bx, bz);
  const kind = c.see[at] === SEE_ALL ? NEAR : BARE;
  e = keepBlock(c, gd, balance, slot, bx, bz, kind, keyA, keyB);
  if (kind === NEAR) gd.slotEntry[slot] = e;
  c.nearEntry[at] = e;
  return 1;
}

// A far block's heights, as they lie in the window (32 x 32 from a corner that never wraps).
const farOrigin = (bx, bz) => ((bz * FAR_TEXELS) & 511) * 512 + ((bx * FAR_TEXELS) & 511);

function prepFar(c, gd, balance, k, i) {
  const at = k * 256 + i, bx = c.farX[at], bz = c.farZ[at], slot = (bz & 15) * 16 + (bx & 15);
  farKey(gd, balance, bx, bz);
  const keyA = gd.keyA, keyB = gd.keyB;
  let e = find(c, FAR, keyA, keyB);
  if (e >= 0) {
    c.farEntry[at] = e;
    return 0.02;
  }
  bakeFarBlock(gd, balance, slot, bx, bz);
  e = add(c, FAR, keyA, keyB, FAR_TEXELS * FAR_TEXELS);
  if (e >= 0) {
    const f = c.floats[c.at[e] >>> PAGE_BITS], off = c.at[e] & (PAGE - 1), from = farOrigin(bx, bz);
    for (let j = 0; j < FAR_TEXELS; j++) {
      for (let q = 0; q < FAR_TEXELS; q++) f[off + j * FAR_TEXELS + q] = gd.heightFar[from + j * 512 + q];
    }
    c.minY[e] = gd.farBlockMinY[slot];
    c.maxY[e] = gd.farBlockMaxY[slot];
  }
  c.farEntry[at] = e;
  return 0.2;
}

// What buildWallChunk writes for a chunk: its stones and, after them, the line of its two walls (which
// the renderer and the vegetation map read).
const lineWords = (balance) => 2 * (balance.walls.chunkLen + 1) * 5;

function hashWords(gd, words, from, to) {
  for (let w = from; w < to; w++) {
    gd.keyA = Math.imul(gd.keyA ^ words[w], 0x01000193);
    gd.keyB = Math.imul(gd.keyB ^ words[w], 0x5bd1e995);
    gd.keyB ^= gd.keyB >>> 13;
  }
}

// Builds the walls the shot starts with and keeps them.
function prepWalls(c, gd, balance, k) {
  while (buildNearestChunk(gd, balance));
  const chunks = balance.walls.chunks, max = balance.walls.maxStones, line = lineWords(balance);
  const stoneBits = new Int32Array(gd.stoneData.buffer), lineBits = new Int32Array(gd.wallLine.buffer);
  let n = 0;
  for (let slot = 0; slot < chunks; slot++) {
    if (gd.chunkId[slot] < 0) continue;
    const stones = gd.stoneCount[slot], from = slot * max * STONE_WORDS, words = stones * STONE_WORDS;
    gd.keyA = 0x2545f491 | STONES;
    gd.keyB = 0x4f1bbcdc ^ stones;
    hashWords(gd, stoneBits, from, from + words);
    hashWords(gd, lineBits, slot * line, (slot + 1) * line);
    const keyA = gd.keyA, keyB = gd.keyB;
    let e = find(c, STONES, keyA, keyB);
    if (e < 0) {
      e = add(c, STONES, keyA, keyB, words + line);
      if (e >= 0) {
        const page = c.floats[c.at[e] >>> PAGE_BITS], off = c.at[e] & (PAGE - 1);
        for (let w = 0; w < words; w++) page[off + w] = gd.stoneData[from + w];
        for (let w = 0; w < line; w++) page[off + words + w] = gd.wallLine[slot * line + w];
      }
    }
    if (e < 0) continue; // the cut builds what was not kept
    const at = k * chunks + n++;
    c.chunkId[at] = gd.chunkId[slot];
    c.chunkStones[at] = stones;
    c.chunkEntry[at] = e;
  }
  c.chunkN[k] = n;
}

// Does up to `budget` blocks' worth of shot k's list, from item gd.filmPrepAt on. The road must be the
// shot's (setupShot and planShot first). Returns the part of the shot done, 1 = all of it.
export function prepShot(gd, balance, k, budget) {
  const c = gd.filmCache, near = c.nearN[k], items = near + 256 + 1;
  let spent = 0;
  while (gd.filmPrepAt < items && spent < budget) {
    const i = gd.filmPrepAt++;
    if (i < near) spent += prepNear(c, gd, balance, k, i);
    else if (i < near + 256) spent += prepFar(c, gd, balance, k, i - near);
    else prepWalls(c, gd, balance, k);
  }
  return gd.filmPrepAt / items;
}

// ---- the cut ----

// Fills the window of shot k, just set up, from the cache. Returns how many blocks it could not: those
// are left missing for the usual baking.
export function loadShot(gd, balance, k) {
  const c = gd.filmCache, m = balance.filmMode, chunks = balance.walls.chunks;
  const cx = Math.floor(gd.carX / BLOCK), cz = Math.floor(gd.carZ / BLOCK);
  for (let bz = cz - NEAR_HALF; bz < cz + NEAR_HALF; bz++) {
    for (let bx = cx - NEAR_HALF; bx < cx + NEAR_HALF; bx++) hollow(gd, slotOf(bx, bz), bx, bz);
  }
  let missing = 0;
  for (let i = 0, at = k * m.cacheSide ** 2; i < c.nearN[k]; i++, at++) {
    const bx = c.nearX[at], bz = c.nearZ[at];
    if (bx < cx - NEAR_HALF || bx >= cx + NEAR_HALF || bz < cz - NEAR_HALF || bz >= cz + NEAR_HALF) continue;
    const slot = slotOf(bx, bz), e = c.nearEntry[at];
    if (e >= 0) loadBlock(c, gd, balance, slot, e, bx, bz);
    else {
      gd.blockX[slot] = NO_BLOCK;
      gd.blockHollow[slot] = 0;
      missing++;
    }
  }
  for (let i = 0, at = k * 256; i < 256; i++, at++) {
    const bx = c.farX[at], bz = c.farZ[at], slot = (bz & 15) * 16 + (bx & 15), e = c.farEntry[at];
    if (e < 0) {
      missing++;
      continue;
    }
    const f = c.floats[c.at[e] >>> PAGE_BITS], off = c.at[e] & (PAGE - 1), to = farOrigin(bx, bz);
    for (let j = 0; j < FAR_TEXELS; j++) {
      for (let q = 0; q < FAR_TEXELS; q++) gd.heightFar[to + j * 512 + q] = f[off + j * FAR_TEXELS + q];
    }
    gd.farBlockX[slot] = bx;
    gd.farBlockZ[slot] = bz;
    gd.farBlockMinY[slot] = c.minY[e];
    gd.farBlockMaxY[slot] = c.maxY[e];
    gd.farBlockStale[slot] = 0;
    gd.farBlockDirty[slot] = 1;
  }
  const max = balance.walls.maxStones, line = lineWords(balance);
  for (let i = 0, at = k * chunks; i < c.chunkN[k]; i++, at++) {
    const id = c.chunkId[at], slot = id & (chunks - 1), e = c.chunkEntry[at], words = c.chunkStones[at] * STONE_WORDS;
    const page = c.floats[c.at[e] >>> PAGE_BITS], off = c.at[e] & (PAGE - 1), to = slot * max * STONE_WORDS;
    for (let w = 0; w < words; w++) gd.stoneData[to + w] = page[off + w];
    for (let w = 0; w < line; w++) gd.wallLine[slot * line + w] = page[off + words + w];
    gd.stoneCount[slot] = c.chunkStones[at];
    gd.chunkId[slot] = id;
    gd.chunkDirty[slot] = 1;
  }
  gd.terrainCut = gd.terrainEpoch;
  gd.filmCached = k;
  return missing;
}

// Fills the block streaming picked from the shot's list: tickStream's bakeNearest, in the same order, one
// a tick.
function fillPicked(gd, balance) {
  const c = gd.filmCache, k = gd.filmCached, slot = gd.pickSlot, bx = gd.pickX, bz = gd.pickZ;
  if (gd.blockX[slot] === bx && gd.blockZ[slot] === bz) {
    // a new piece of road touched it: baked again as ever, unless there is nothing in it to redo
    if (gd.blockHollow[slot] && gd.treeBlockCount[slot] === 0) gd.blockStale[slot] = 0;
    else bakeBlock(gd, balance, slot, bx, bz);
    return;
  }
  for (let i = 0, at = k * balance.filmMode.cacheSide ** 2; i < c.nearN[k]; i++, at++) {
    if (c.nearX[at] !== bx || c.nearZ[at] !== bz) continue;
    // the road has grown since the cut: an entry that no longer matches what a bake would read is left be
    const e = c.nearEntry[at];
    if (e >= 0) blockKey(gd, balance, bx, bz);
    if (e >= 0 && c.keyA[e] === gd.keyA && c.keyB[e] === gd.keyB) loadBlock(c, gd, balance, slot, e, bx, bz);
    else bakeBlock(gd, balance, slot, bx, bz);
    return;
  }
  hollow(gd, slot, bx, bz);
}

// tickStream while the film plays from its cache.
export function streamCached(gd, balance) {
  tickRoad(gd, balance);
  if (pickNear(gd)) fillPicked(gd, balance);
  buildNearestChunk(gd, balance);
  bakeNearestFar(gd, balance);
  tickPaint(gd, balance);
}
