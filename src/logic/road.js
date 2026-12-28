// The road as the rest of the game sees it: generation entry point and queries on the sample ring.
// Samples sit every 2 m of arc, so sample id and arc length convert directly: s = 2 * id.
import { TRACK_BRIDGE } from '../enums.js';
import { idAtZ, sampleHeight } from './terrain.js';
import { lerpAngle } from './samples.js';

export { ensureRoad, resetRoad, compileRecipes } from './roadgen.js';
export { sampleAtS } from './samples.js';

const WINDOW = 40;

function dist2(gd, mask, id, x, z) {
  const i = id & mask;
  const dx = x - gd.trackX[i], dz = z - gd.trackZ[i];
  return dx * dx + dz * dz;
}

// Projects onto the two segments around sample `near` and stores the closer one in gd.q*.
function project(gd, balance, x, z, near) {
  const mask = balance.road.cap - 1;
  let best = 1e18, bestId = near, bestT = 0;
  for (let id = near - 1; id <= near; id++) {
    if (id < gd.trackTail || id + 1 >= gd.trackHead) continue;
    const a = id & mask, b = (id + 1) & mask;
    const dx = gd.trackX[b] - gd.trackX[a], dz = gd.trackZ[b] - gd.trackZ[a];
    let t = ((x - gd.trackX[a]) * dx + (z - gd.trackZ[a]) * dz) / (dx * dx + dz * dz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - gd.trackX[a] - dx * t, ez = z - gd.trackZ[a] - dz * t;
    const d = ex * ex + ez * ez;
    if (d < best) { best = d; bestId = id; bestT = t; }
  }
  const a = bestId & mask, b = (bestId + 1) & mask;
  const h = lerpAngle(gd.trackHeading[a], gd.trackHeading[b], bestT);
  const px = gd.trackX[a] + (gd.trackX[b] - gd.trackX[a]) * bestT;
  const pz = gd.trackZ[a] + (gd.trackZ[b] - gd.trackZ[a]) * bestT;
  gd.qIdx = bestId;
  gd.qS = (bestId + bestT) * 2;
  gd.qHeading = h;
  gd.qLat = (x - px) * Math.cos(h) + (z - pz) * Math.sin(h); // right positive
  gd.qDist = Math.sqrt(best);
}

// Nearest point of the road, searching from a hint sample. Writes qIdx qS qLat qHeading qDist.
export function trackQuery(gd, balance, x, z, hintId) {
  const mask = balance.road.cap - 1;
  const lo = gd.trackTail, hi = gd.trackHead - 1;
  let id = hintId < lo ? lo : hintId > hi ? hi : hintId;
  if (Math.abs(gd.trackZ[id & mask] - z) > 60) id = Math.min(hi, Math.max(lo, idAtZ(gd, balance, z)));
  let best = id, bestD = dist2(gd, mask, id, x, z);
  let from = Math.max(lo, id - WINDOW), to = Math.min(hi, id + WINDOW);
  for (let k = from; k <= to; k++) {
    const d = dist2(gd, mask, k, x, z);
    if (d < bestD) { bestD = d; best = k; }
  }
  // the window edge won: keep walking downhill
  while (best === to && to < hi) {
    to++;
    const d = dist2(gd, mask, to, x, z);
    if (d < bestD) { bestD = d; best = to; }
  }
  while (best === from && from > lo) {
    from--;
    const d = dist2(gd, mask, from, x, z);
    if (d < bestD) { bestD = d; best = from; }
  }
  project(gd, balance, x, z, best);
}

// Same result without a hint, over every live sample (resets and teleports).
export function trackQueryFull(gd, balance, x, z) {
  const mask = balance.road.cap - 1;
  let best = gd.trackTail, bestD = 1e18;
  for (let id = gd.trackTail; id < gd.trackHead; id++) {
    const d = dist2(gd, mask, id, x, z);
    if (d < bestD) { bestD = d; best = id; }
  }
  project(gd, balance, x, z, best);
}

// What a wheel stands on: crowned road or bridge deck where the road is, terrain elsewhere.
export function roadSurfaceHeight(gd, balance, x, z) {
  trackQuery(gd, balance, x, z, gd.carTrackIdx);
  const mask = balance.road.cap - 1;
  const a = gd.qIdx & mask, b = (gd.qIdx + 1) & mask;
  const t = gd.qS / 2 - gd.qIdx;
  const halfW = gd.trackHalfW[a] + (gd.trackHalfW[b] - gd.trackHalfW[a]) * t;
  const bridge = (gd.trackFlags[a] & TRACK_BRIDGE) !== 0;
  if (gd.qDist > halfW + (bridge ? balance.walls.parapetOffset : 0)) return sampleHeight(gd, balance, x, z);
  const across = Math.min(1, Math.abs(gd.qLat) / halfW);
  return gd.trackY[a] + (gd.trackY[b] - gd.trackY[a]) * t + balance.road.crown * (1 - across * across);
}
