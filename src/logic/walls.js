// Dry-stone walls, built stone by stone in 16 m chunks of s. Stone positions come from global s and
// the world seed, so a chunk is identical whenever it is (re)built.
// stoneData: x, y, z, length, height, depth, yaw, seed where seed = style * 2 + cope + random[0,1).
import { WALL_NONE, WALL_PARAPET } from '../enums.js';
import { hash3, rand3 } from './rng.js';
import { lerpAngle } from './samples.js';
import { terrainHeightAt } from './terrain.js';

const MAX_COURSES = 7;

function sampleIndex(gd, balance, id) {
  const clamped = id < gd.trackTail ? gd.trackTail : id > gd.trackHead - 1 ? gd.trackHead - 1 : id;
  return clamped & (balance.road.cap - 1);
}

function styleAt(gd, balance, s, side) {
  return gd.wallSegStyle[sampleIndex(gd, balance, Math.round(s / 2)) * 2 + side];
}

function heightAt(gd, balance, s, side) {
  return gd.wallSegH[sampleIndex(gd, balance, Math.round(s / 2)) * 2 + side];
}

// Lateral position of the wall line at s -> gd.wallX/wallZ (offset `across` from it, right positive).
function wallPoint(gd, balance, s, side, across) {
  const id = Math.floor(s / 2), t = s / 2 - id;
  const a = sampleIndex(gd, balance, id), b = sampleIndex(gd, balance, id + 1);
  // interpolate between samples of the same wall only; otherwise follow the nearer one
  let la = gd.wallSegLat[a * 2 + side], lb = gd.wallSegLat[b * 2 + side];
  if (gd.wallSegStyle[a * 2 + side] !== gd.wallSegStyle[b * 2 + side]) {
    if (t < 0.5) lb = la;
    else la = lb;
  }
  const h = lerpAngle(gd.trackHeading[a], gd.trackHeading[b], t);
  const lat = la + (lb - la) * t + across;
  gd.wallX = gd.trackX[a] + (gd.trackX[b] - gd.trackX[a]) * t + Math.cos(h) * lat;
  gd.wallZ = gd.trackZ[a] + (gd.trackZ[b] - gd.trackZ[a]) * t + Math.sin(h) * lat;
  gd.wallHeading = h;
}

function groundAt(gd, s, s0) {
  const f = s - s0;
  const m = Math.min(gd.wallGround.length - 2, Math.max(0, Math.floor(f)));
  return gd.wallGround[m] + (gd.wallGround[m + 1] - gd.wallGround[m]) * (f - m);
}

// Appends one stone to the chunk being built; returns the new count.
function stone(gd, balance, slot, n, s, side, across, y, sx, sy, sz, style, cope, key) {
  const max = balance.walls.maxStones;
  if (n >= max) { gd.overflow++; return n; }
  wallPoint(gd, balance, s, side, across);
  const o = (slot * max + n) * 8;
  gd.stoneData[o] = gd.wallX;
  gd.stoneData[o + 1] = y;
  gd.stoneData[o + 2] = gd.wallZ;
  gd.stoneData[o + 3] = sx;
  gd.stoneData[o + 4] = sy;
  gd.stoneData[o + 5] = sz;
  gd.stoneData[o + 6] = gd.wallHeading + (rand3(key, 1, 0) - 0.5) * 0.09;
  gd.stoneData[o + 7] = style * 2 + cope + rand3(key, 2, 0) * 0.99;
  return n + 1;
}

// Start of stone k of a course: a jittered regular division of global s.
function boundary(seed, k, phase, len, jitter) {
  return (k + phase + (rand3(seed, k, 5) - 0.5) * jitter) * len;
}

function buildCourses(gd, balance, slot, n, side, s0, s1) {
  const w = balance.walls;
  const len = (w.stoneMin + w.stoneMax) / 2, jitter = (w.stoneMax - w.stoneMin) / (2 * len);
  for (let c = 0; c < MAX_COURSES; c++) {
    const seed = hash3(gd.seed ^ 0x3a11, side, c), phase = rand3(seed, 0, 1);
    for (let k = Math.floor(s0 / len) - 2; ; k++) {
      const a = boundary(seed, k, phase, len, jitter), b = boundary(seed, k + 1, phase, len, jitter);
      const mid = (a + b) / 2;
      if (mid >= s1) break;
      if (mid < s0) continue;
      const style = styleAt(gd, balance, mid, side);
      if (style === WALL_NONE) continue;
      const height = heightAt(gd, balance, mid, side);
      const body = style === WALL_PARAPET ? height : height - w.copeHeight * 0.75;
      const courses = Math.round(body / w.course);
      if (c >= courses) continue;
      const ch = body / courses;
      const half = w.thick / 2 - (w.thick / 2 - 0.15) * ((c + 0.5) * ch / height); // batter inwards
      const y = groundAt(gd, mid, s0) + (c + 0.5) * ch - 0.03;
      const key = hash3(seed, k, 11);
      const sx = b - a - 0.012, sy = ch * (0.9 + 0.2 * rand3(key, 3, 0));
      if (c === courses - 1) { // through stone across both faces
        n = stone(gd, balance, slot, n, mid, side, 0, y, sx, sy, 2 * half, style, 0, key);
      } else {
        const depth = 0.19 + 0.05 * rand3(key, 4, 0);
        for (let face = -1; face <= 1; face += 2) {
          n = stone(gd, balance, slot, n, mid, side, face * (half - depth / 2), y, sx, sy, depth, style, 0,
            hash3(key, face, 13));
        }
      }
    }
  }
  return n;
}

// Leaning cope stones on rubble walls, merlons on the bridge parapet.
function buildCaps(gd, balance, slot, n, side, s0, s1) {
  const w = balance.walls;
  for (let k = Math.ceil(s0 / w.copeSpacing - 0.5); (k + 0.5) * w.copeSpacing < s1; k++) {
    const s = (k + 0.5) * w.copeSpacing;
    const style = styleAt(gd, balance, s, side);
    if (style === WALL_NONE || style === WALL_PARAPET) continue;
    const key = hash3(gd.seed ^ 0x6c0b, side, k);
    const h = w.copeHeight * (0.85 + 0.3 * rand3(key, 3, 0));
    const y = groundAt(gd, s, s0) + heightAt(gd, balance, s, side) - h / 2 + (rand3(key, 4, 0) - 0.5) * 0.04;
    n = stone(gd, balance, slot, n, s, side, 0, y, w.copeLen * (0.9 + 0.4 * rand3(key, 5, 0)), h, 0.4, style, 1, key);
  }
  for (let k = Math.ceil(s0 / w.merlonSpacing - 0.5); (k + 0.5) * w.merlonSpacing < s1; k++) {
    const s = (k + 0.5) * w.merlonSpacing;
    if (styleAt(gd, balance, s, side) !== WALL_PARAPET) continue;
    const base = groundAt(gd, s, s0) + heightAt(gd, balance, s, side) - 0.03, ch = w.merlonHeight / 2;
    for (let c = 0; c < 2; c++) {
      for (let p = -1; p <= 1; p += 2) {
        // a half block reaching past the end of the parapet has no wall line to stand on
        const at = s + p * w.merlonLen / 4;
        if (styleAt(gd, balance, at, side) !== WALL_PARAPET) continue;
        const key = hash3(gd.seed ^ 0x3e71, k * 8 + side * 4 + c * 2, p);
        n = stone(gd, balance, slot, n, at, side, 0, base + (c + 0.5) * ch,
          w.merlonLen / 2 - 0.01, ch, 0.34, WALL_PARAPET, 0, key);
      }
    }
  }
  return n;
}

export function buildWallChunk(gd, balance, chunk) {
  const w = balance.walls, slot = chunk & (w.chunks - 1);
  const s0 = chunk * w.chunkLen, s1 = s0 + w.chunkLen;
  let n = 0;
  for (let side = 0; side < 2; side++) {
    let any = false;
    for (let m = 0; m <= w.chunkLen; m++) {
      if (styleAt(gd, balance, s0 + m, side) !== WALL_NONE) any = true;
    }
    if (!any) continue;
    // ground under the wall line every metre; parapets stand on the deck
    for (let m = 0; m <= w.chunkLen; m++) {
      wallPoint(gd, balance, s0 + m, side, 0);
      const i = sampleIndex(gd, balance, Math.round((s0 + m) / 2));
      gd.wallGround[m] = gd.wallSegStyle[i * 2 + side] === WALL_PARAPET
        ? gd.trackY[i] : terrainHeightAt(gd, balance, gd.wallX, gd.wallZ);
    }
    n = buildCourses(gd, balance, slot, n, side, s0, s1);
    n = buildCaps(gd, balance, slot, n, side, s0, s1);
  }
  gd.stoneCount[slot] = n;
  gd.chunkId[slot] = chunk;
  gd.chunkDirty[slot] = 1;
}
