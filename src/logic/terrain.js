// Terrain: the natural landform, the road conforming to it, and the near/far height windows.
// Every height is a pure function of absolute position + registered road, features and pads, so
// neighbouring blocks always agree whatever order they were baked in.
import { FEAT_HILL, FEAT_LAKE, FEAT_STREAM, FEAT_RIDGE, FEAT_BASIN, VEG_BLOB, VEG_CLEAR, TRACK_BRIDGE } from '../enums.js';
import { addFbmGrid, smoothstep } from './rng.js';
import { scatterTrees, BLOB_RAGGED, BLOB_REACH } from './scatter.js';

export const TEXEL = 1.5, BLOCK_TEXELS = 64, BLOCK = 96, FAR_TEXEL = 48, FAR_TEXELS = 32;
const NO_ROAD = 1e12;
const STREAM_RISE = 16;
const DECK_OPEN = 15; // m from a bridge end over which water comes fully in under the deck
const BASIN_REACH = 1.3; // a basin's pull ends this many radii out

const CUT_STRIDE = 8; // samples per chord when measuring how far a ridge texel is from the road
const LAKE_BANK = 33;

// Where a lake's bank meets the land again, in ellipse radii: at least LAKE_BANK metres wide, so that a
// small water does not sit in a pit.
export function lakeTop(sx, sz) {
  return 0.93 + Math.max(0.52, LAKE_BANK / Math.min(sx, sz));
}

// First live sample id whose z is <= z. Road z decreases strictly with id, so bisect.
export function idAtZ(gd, balance, z) {
  const mask = balance.road.cap - 1;
  let lo = gd.trackTail, hi = gd.trackHead;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (gd.trackZ[mid & mask] > z) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Landform without road or recipe features on an n x n grid. |x| is the distance from the main axis.
function baseGrid(gd, out, x0, z0, n, step) {
  const count = n * n;
  out.fill(26, 0, count);
  addFbmGrid(gd, out, x0, z0, step, n, 430, 0, 0, 5, 16, false);
  addFbmGrid(gd, out, x0, z0, step, n, 130, 31.3, 17.7, 5, 6, false);
  addFbmGrid(gd, out, x0, z0, step, n, 38, 5.1, 91.9, 5, 1.4, false);
  const widest = Math.max(Math.abs(x0), Math.abs(x0 + (n - 1) * step));
  const a = gd.nA;
  if (widest > 600) { // valley sides
    a.fill(0, 0, count);
    addFbmGrid(gd, a, x0, z0, step, n, 700, 53.2, 11.4, 5, 1, false);
    for (let e = 0; e < count; e++) {
      const xa = Math.abs(x0 + (e % n) * step);
      if (xa > 600) out[e] += 90 * smoothstep(600, 1900, xa) * (0.7 + 0.4 * a[e]);
    }
  }
  if (widest > 2400) { // mountains
    a.fill(0, 0, count);
    addFbmGrid(gd, a, x0, z0, step, n, 2600, 7.7, 3.3, 5, 1, true);
    for (let e = 0; e < count; e++) {
      const xa = Math.abs(x0 + (e % n) * step);
      if (xa > 2400) out[e] += 220 * smoothstep(2400, 7000, xa) * a[e];
    }
  }
  if (widest > 150) { // cross ridges so the view up the axis closes with hills
    a.fill(0, 0, count);
    addFbmGrid(gd, a, x0, z0, step, n, 2100, 71.5, 29.5, 5, 1, false);
    for (let e = 0; e < count; e++) {
      const xa = Math.abs(x0 + (e % n) * step);
      if (xa > 150) out[e] += 70 * smoothstep(0.1, 0.7, a[e]) * smoothstep(150, 900, xa);
    }
  }
}

export function baseHeight(gd, x, z) {
  baseGrid(gd, gd.nOne, x, z, 1, 1);
  return gd.nOne[0];
}

// Horizontal reach of a feature from its centre along world x (axis 0) or z (axis 1).
export function featureExtent(gd, f, axis) {
  const sx = gd.featSX[f], sz = gd.featSZ[f];
  if (gd.featType[f] === FEAT_STREAM) return sx + 90;
  const c = Math.cos(gd.featRot[f]), s = Math.sin(gd.featRot[f]);
  if (gd.featType[f] === FEAT_RIDGE) return sx * Math.abs(axis === 0 ? s : c) + sz;
  const k = gd.featType[f] === FEAT_HILL ? 3 : gd.featType[f] === FEAT_BASIN ? BASIN_REACH : lakeTop(sx, sz) + 0.1;
  const a = axis === 0 ? sx * c : sx * s, b = axis === 0 ? sz * s : sz * c;
  return k * Math.sqrt(a * a + b * b);
}

// Lists the features and pads touching a rectangle into gd.ovFeat / gd.ovPad.
export function collectOverlaps(gd, balance, x0, z0, x1, z1) {
  const fc = balance.features.cap;
  gd.ovFeatN = 0;
  for (let id = Math.max(0, gd.featHead - fc); id < gd.featHead; id++) {
    const f = id & (fc - 1);
    const ex = featureExtent(gd, f, 0), ez = featureExtent(gd, f, 1);
    if (gd.featX[f] + ex < x0 || gd.featX[f] - ex > x1 || gd.featZ[f] + ez < z0 || gd.featZ[f] - ez > z1) continue;
    gd.ovFeat[gd.ovFeatN++] = f;
  }
  const pc = balance.props.padCap;
  gd.ovPadN = 0;
  for (let id = Math.max(0, gd.padHead - pc); id < gd.padHead; id++) {
    const p = id & (pc - 1);
    const r = gd.padR[p] + balance.props.padBlend;
    if (gd.padR[p] === 0 || gd.padX[p] + r < x0 || gd.padX[p] - r > x1 || gd.padZ[p] + r < z0 || gd.padZ[p] - r > z1) continue;
    gd.ovPad[gd.ovPadN++] = p;
  }
}

// Additive hills: a rotated gaussian with compact support (zero beyond 3 sigma), added to gd.eH.
function hillsGrid(gd, x0, z0, n, step) {
  for (let k = 0; k < gd.ovFeatN; k++) {
    const f = gd.ovFeat[k];
    if (gd.featType[f] !== FEAT_HILL) continue;
    const c = Math.cos(gd.featRot[f]), s = Math.sin(gd.featRot[f]);
    const height = gd.featH[f], sx = gd.featSX[f], sz = gd.featSZ[f];
    for (let j = 0; j < n; j++) {
      const dz = z0 + j * step - gd.featZ[f];
      for (let i = 0; i < n; i++) {
        const dx = x0 + i * step - gd.featX[f];
        const u = (dx * c + dz * s) / sx, v = (dx * s - dz * c) / sz;
        const q = u * u + v * v;
        if (q < 9) gd.eH[j * n + i] += height * Math.exp(-0.5 * q) * smoothstep(9, 5, q);
      }
    }
  }
}

// Basins pull the natural landform towards their level, so authored valleys and ridge lines read clearly.
function basinGrid(gd, x0, z0, n, step) {
  for (let k = 0; k < gd.ovFeatN; k++) {
    const f = gd.ovFeat[k];
    if (gd.featType[f] !== FEAT_BASIN) continue;
    const c = Math.cos(gd.featRot[f]), s = Math.sin(gd.featRot[f]);
    const level = gd.featH[f], strength = gd.featH2[f], sx = gd.featSX[f], sz = gd.featSZ[f];
    for (let j = 0; j < n; j++) {
      const dz = z0 + j * step - gd.featZ[f];
      for (let i = 0; i < n; i++) {
        const dx = x0 + i * step - gd.featX[f];
        const u = (dx * c + dz * s) / sx, v = (dx * s - dz * c) / sz;
        const r = u * u + v * v;
        if (r >= BASIN_REACH * BASIN_REACH) continue;
        const e = j * n + i;
        gd.eH[e] += (level - gd.eH[e]) * strength * smoothstep(BASIN_REACH, 0.7, Math.sqrt(r));
      }
    }
  }
}

// Ridge lines lift the ground up to a sloping crest and fade out `width` metres to either side.
// The lifts go to gd.eLift (the largest wins, so joints between segments do not bulge).
function ridgeGrid(gd, x0, z0, n, step) {
  gd.eLift.fill(0, 0, n * n);
  for (let k = 0; k < gd.ovFeatN; k++) {
    const f = gd.ovFeat[k];
    if (gd.featType[f] !== FEAT_RIDGE) continue;
    const c = Math.cos(gd.featRot[f]), s = Math.sin(gd.featRot[f]);
    const mid = gd.featH[f], rise = gd.featH2[f], half = gd.featSX[f], width = gd.featSZ[f];
    for (let j = 0; j < n; j++) {
      const dz = z0 + j * step - gd.featZ[f];
      for (let i = 0; i < n; i++) {
        const dx = x0 + i * step - gd.featX[f];
        let along = dx * s - dz * c;
        along = along > half ? half : along < -half ? -half : along;
        const ex = dx - s * along, ez = dz + c * along;
        const d2 = ex * ex + ez * ez;
        if (d2 >= width * width) continue;
        const e = j * n + i;
        const d = Math.sqrt(d2) / width;
        // a rounded crest with long concave feet
        const w = (1 - d * d) * (1 - d) * (1 + d);
        const lift = (mid + rise * (half > 0 ? along / half : 0) - gd.eH[e]) * w;
        if (lift > gd.eLift[e]) gd.eLift[e] = lift;
      }
    }
  }
}

// Lakes and streams cut gd.eH down towards (or below) the water plane y = 0, scaled by gd.eKeep.
function waterGrid(gd, x0, z0, n, step) {
  let shore = false;
  for (let k = 0; k < gd.ovFeatN; k++) {
    const f = gd.ovFeat[k];
    const type = gd.featType[f];
    if (type !== FEAT_LAKE && type !== FEAT_STREAM) continue;
    const c = Math.cos(gd.featRot[f]), s = Math.sin(gd.featRot[f]);
    const bedY = gd.featH[f], sx = gd.featSX[f], sz = gd.featSZ[f];
    if (type === FEAT_LAKE && !shore) { // ragged shoreline noise, once per grid
      shore = true;
      gd.nShore.fill(0, 0, n * n);
      gd.nRipple.fill(0, 0, n * n);
      addFbmGrid(gd, gd.nShore, x0, z0, step, n, 70, 0, 0, 1, 1, false);
      addFbmGrid(gd, gd.nRipple, x0, z0, step, n, 19, 0, 0, 1, 1, false);
    }
    for (let j = 0; j < n; j++) {
      const dz = z0 + j * step - gd.featZ[f];
      for (let i = 0; i < n; i++) {
        const e = j * n + i;
        const keep = gd.eKeep[e];
        if (keep <= 0) continue;
        const dx = x0 + i * step - gd.featX[f];
        let h = gd.eH[e];
        if (type === FEAT_LAKE) {
          const u = (dx * c + dz * s) / sx, v = (dx * s - dz * c) / sz;
          let r = Math.sqrt(u * u + v * v);
          const top = lakeTop(sx, sz);
          if (r >= top + 0.05) continue;
          // +-.05 in all; the fine part fades out so the steep banks stay smooth
          r += 0.035 * gd.nShore[e] + 0.015 * gd.nRipple[e] * (1 - smoothstep(1, 1.2, r));
          const lake = bedY + (h - bedY) * smoothstep(0.93, top, r);
          h += (lake - h) * keep;
        } else {
          // segment centred on the feature, pointing from source to mouth, half length sx
          let along = dx * s - dz * c;
          along = along > sx ? sx : along < -sx ? -sx : along;
          const ex = dx - s * along, ez = dz + c * along;
          const d = Math.sqrt(ex * ex + ez * ez);
          if (d >= 90) continue;
          // the bed climbs towards the source, so the water ends in a gully rather than a pit
          const bed = bedY + STREAM_RISE * smoothstep(0.5, 1, (sx - along) / (2 * sx));
          const valley = bed + Math.max(0, d - 4.5) * 0.5;
          if (valley >= h) continue;
          const cut = valley + (h - valley) * smoothstep(60, 90, d);
          h += (cut - h) * keep;
        }
        gd.eH[e] = h;
      }
    }
  }
}

// The natural landscape with recipe features on a grid, ignoring the road -> gd.eH.
function naturalGrid(gd, balance, x0, z0, n, step) {
  collectOverlaps(gd, balance, x0, z0, x0 + (n - 1) * step, z0 + (n - 1) * step);
  baseGrid(gd, gd.eH, x0, z0, n, step);
  basinGrid(gd, x0, z0, n, step);
  hillsGrid(gd, x0, z0, n, step);
  // the road's cuttings through ridge lines reach beyond the near terrain, so the far terrain needs them
  gd.eHW.fill(3, 0, n * n);
  ridgeGrid(gd, x0, z0, n, step);
  cutRidges(gd, balance, x0, z0, n, step);
  gd.eKeep.fill(1, 0, n * n);
  waterGrid(gd, x0, z0, n, step);
}

export function naturalHeight(gd, balance, x, z) {
  naturalGrid(gd, balance, x, z, 1, 1);
  return gd.eH[0];
}

// Accumulates, for every grid point, a smooth inverse-distance average of the nearby road.
// Weights fall off as d^-8 so the closest road dominates without medial-axis seams.
function splatRoad(gd, balance, x0, z0, n, step) {
  const mask = balance.road.cap - 1, reach = balance.terrain.conformReach, reach2 = reach * reach;
  const count = n * n;
  for (let e = 0; e < count; e++) {
    gd.eW[e] = 0; gd.eWY[e] = 0; gd.eWSlope[e] = 0; gd.eWHW[e] = 0; gd.eWDry[e] = 0; gd.eWGrass[e] = 0;
    gd.eD2[e] = NO_ROAD; gd.eBridgeD2[e] = NO_ROAD;
  }
  const x1 = x0 + (n - 1) * step, z1 = z0 + (n - 1) * step;
  // segments always start on even ids so every block sees the same polyline
  let id = (idAtZ(gd, balance, z1 + reach) - 2) & ~1;
  if (id < gd.trackTail) id = (gd.trackTail + 1) & ~1;
  for (; id + 2 < gd.trackHead; id += 2) {
    const a = id & mask, b = (id + 2) & mask;
    const ax = gd.trackX[a], az = gd.trackZ[a], bx = gd.trackX[b], bz = gd.trackZ[b];
    if (az < z0 - reach) break;
    if (bz > z1 + reach) continue;
    const minX = Math.min(ax, bx) - reach, maxX = Math.max(ax, bx) + reach;
    if (maxX < x0 || minX > x1) continue;
    const i0 = Math.max(0, Math.ceil((minX - x0) / step)), i1 = Math.min(n - 1, Math.floor((maxX - x0) / step));
    const j0 = Math.max(0, Math.ceil((bz - reach - z0) / step)), j1 = Math.min(n - 1, Math.floor((az + reach - z0) / step));
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    if (len2 === 0) continue;
    const inv = 1 / len2, invLen = Math.sqrt(inv);
    const rx = -dz * invLen, rz = dx * invLen; // right of travel
    // heights follow the sample in the middle too, or a sharp dip would leave the chord above the road
    const ay = gd.trackY[a], my = gd.trackY[(id + 1) & mask], by = gd.trackY[b];
    const bridge = (gd.trackFlags[a] & gd.trackFlags[b] & TRACK_BRIDGE) !== 0;
    const hw = 0.5 * (gd.trackHalfW[a] + gd.trackHalfW[b]);
    const bankL = 0.5 * (gd.trackBankL[a] + gd.trackBankL[b]), bankR = 0.5 * (gd.trackBankR[a] + gd.trackBankR[b]);
    const dry = gd.trackDry[a], grL = gd.trackGrassL[a], grR = gd.trackGrassR[a];
    for (let j = j0; j <= j1; j++) {
      const pz = z0 + j * step - az;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + i * step - ax;
        let t = (px * dx + pz * dz) * inv;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t, ez = pz - dz * t;
        const d2 = ex * ex + ez * ez;
        if (d2 >= reach2) continue;
        const e = j * n + i;
        const y = t < 0.5 ? ay + (my - ay) * 2 * t : my + (by - my) * (2 * t - 1);
        if (bridge) { // bridge decks never shape the ground
          if (d2 < gd.eBridgeD2[e]) { gd.eBridgeD2[e] = d2; gd.eBridgeY[e] = y; }
          continue;
        }
        if (d2 < gd.eD2[e]) { gd.eD2[e] = d2; gd.eNearY[e] = y; gd.eNearHW[e] = hw; }
        const fade = 1 - d2 / reach2;
        const q = (d2 + 4) * (d2 + 4);
        const w = (fade * fade) / (q * q);
        // 0 left of the road, 1 right; widens into a sector beyond the ends so no groove forms
        const lat = px * rx + pz * rz;
        let k = lat / (2 * Math.sqrt(hw * hw + Math.max(0, d2 - lat * lat))) + 0.5;
        k = k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k);
        gd.eW[e] += w;
        gd.eWY[e] += w * y;
        gd.eWSlope[e] += w * (bankL + (bankR - bankL) * k);
        gd.eWHW[e] += w * hw;
        gd.eWDry[e] += w * dry;
        gd.eWGrass[e] += w * (grL + (grR - grL) * k);
      }
    }
  }
}

// Is the nearest piece of road here a bridge deck? Water may then cut in under it.
function besideBridge(gd, e) {
  return gd.eBridgeD2[e] < gd.eD2[e];
}

function underDeck(gd, e) {
  return besideBridge(gd, e) && gd.eBridgeD2[e] < 121;
}

// Road chords (16 m) that can reach lifted texels of this grid -> gd.cut*, gd.cutN.
export function gatherCutChords(gd, balance, minX, maxX, minZ, maxZ) {
  const mask = balance.road.cap - 1, reach = balance.terrain.cutReach;
  // aligned to the stride, so neighbouring blocks measure against the same chords
  const first = Math.max(gd.trackTail, Math.floor(idAtZ(gd, balance, maxZ + reach) / CUT_STRIDE) * CUT_STRIDE);
  const last = Math.min(gd.trackHead - 1, idAtZ(gd, balance, minZ - reach) + CUT_STRIDE);
  let n = 0;
  for (let id = first; id < last && n < gd.cutAX.length; id += CUT_STRIDE) {
    const a = id & mask, b = Math.min(id + CUT_STRIDE, gd.trackHead - 1) & mask;
    const ax = gd.trackX[a], az = gd.trackZ[a], bx = gd.trackX[b], bz = gd.trackZ[b];
    if (Math.max(ax, bx) < minX - reach || Math.min(ax, bx) > maxX + reach) continue;
    gd.cutAX[n] = ax;
    gd.cutAZ[n] = az;
    gd.cutDX[n] = bx - ax;
    gd.cutDZ[n] = bz - az;
    n++;
  }
  gd.cutN = n;
}

// A crest far taller than the road's surroundings (another scene's backdrop, say) must not stand over the
// road: its lift is capped by a slope rising from beyond the verge, so the road runs through a valley in it.
// Far from the road (and past its ends) crests stand untouched.
function cutRidges(gd, balance, x0, z0, n, step) {
  const slope = balance.terrain.cutSlope, reach = balance.terrain.cutReach;
  const from = reach * 0.75;
  let i0 = n, i1 = -1, j0 = n, j1 = -1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (gd.eLift[j * n + i] <= 0) continue;
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (j < j0) j0 = j;
      j1 = j;
    }
  }
  if (j1 < 0) return;
  gatherCutChords(gd, balance, x0 + i0 * step, x0 + i1 * step, z0 + j0 * step, z0 + j1 * step);
  for (let j = j0; j <= j1; j++) {
    const z = z0 + j * step;
    for (let i = i0; i <= i1; i++) {
      const e = j * n + i, lift = gd.eLift[e];
      if (lift <= 0) continue;
      const x = x0 + i * step;
      let best = reach * reach;
      for (let k = 0; k < gd.cutN; k++) {
        const px = x - gd.cutAX[k], pz = z - gd.cutAZ[k], dx = gd.cutDX[k], dz = gd.cutDZ[k];
        let t = (px * dx + pz * dz) / (dx * dx + dz * dz || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = px - dx * t, qz = pz - dz * t, q = qx * qx + qz * qz;
        if (q < best) best = q;
      }
      let cut = lift;
      if (best < reach * reach) {
        const d = Math.sqrt(best), off = d - gd.eHW[e] - 4;
        if (off <= 0) continue;
        const limit = off * slope, q = lift * lift, r = limit * limit;
        // soft minimum, so the cutting meets the crest without a crease
        const capped = lift * limit / Math.sqrt(Math.sqrt(q * q + r * r));
        let k = d < from ? 0 : (d - from) / (reach - from);
        k = k * k * (3 - 2 * k);
        cut = capped + (lift - capped) * k;
      }
      gd.eH[e] += cut;
    }
  }
}

// Full terrain for an n x n grid with first point (x0, z0): writes gd.eH, gd.eDist, gd.eHW.
function evalGrid(gd, balance, x0, z0, n, step) {
  splatRoad(gd, balance, x0, z0, n, step);
  collectOverlaps(gd, balance, x0, z0, x0 + (n - 1) * step, z0 + (n - 1) * step);
  const count = n * n, reach = balance.terrain.conformReach;
  baseGrid(gd, gd.eH, x0, z0, n, step);
  basinGrid(gd, x0, z0, n, step);
  hillsGrid(gd, x0, z0, n, step);
  gd.nBump.fill(0, 0, count);
  addFbmGrid(gd, gd.nBump, x0, z0, step, n, 7, 0, 0, 1, 1, false);

  // conform to the road
  for (let e = 0; e < count; e++) {
    const d = Math.sqrt(gd.eD2[e]);
    let h = gd.eH[e], hw = 3;
    if (gd.eW[e] > 0) {
      const inv = 1 / gd.eW[e];
      hw = gd.eWHW[e] * inv;
      const over = d - (hw + 1.6);
      let rise = 0;
      if (over > 0) {
        const eased = over < 3 ? (over * over) / 6 : over - 1.5;
        rise = 16 * Math.tanh(gd.eWSlope[e] * inv * eased / 16);
      }
      let target = gd.eWY[e] * inv - 0.08 + rise;
      if (d > 4) target += 0.35 * gd.nBump[e] * smoothstep(4, 20, d);
      h = target + (h - target) * smoothstep(22, 112, d);
    }
    gd.eH[e] = h;
    gd.eHW[e] = hw;
    gd.eDist[e] = Math.min(Math.sqrt(Math.min(gd.eD2[e], gd.eBridgeD2[e])), reach);
    // Water keeps off the road. Under a deck it comes in gradually from each end, and matches the land
    // side where the two meet, so the ends stand on embankments rather than on the walls of a slot.
    let keep = smoothstep(hw + 8, hw + 30, d);
    if (besideBridge(gd, e)) keep = Math.max(keep, Math.min(1, (d - Math.sqrt(gd.eBridgeD2[e])) / DECK_OPEN));
    gd.eKeep[e] = keep;
  }

  // ridge lines go on the finished banks, so their crests stand at the authored heights, and never
  // on the roadway and its verges
  ridgeGrid(gd, x0, z0, n, step);
  cutRidges(gd, balance, x0, z0, n, step);

  waterGrid(gd, x0, z0, n, step);

  // flat pads under buildings, then keep the road clear
  const cutSlope = balance.terrain.cutSlope;
  const padBlend = balance.props.padBlend;
  for (let e = 0; e < count; e++) {
    const x = x0 + (e % n) * step, z = z0 + Math.floor(e / n) * step;
    let h = gd.eH[e];
    const unpadded = h;
    for (let k = 0; k < gd.ovPadN; k++) {
      const p = gd.ovPad[k];
      const dx = x - gd.padX[p], dz = z - gd.padZ[p], r = gd.padR[p] + padBlend;
      const q = dx * dx + dz * dz;
      if (q < r * r) h += (gd.padY[p] - h) * (1 - smoothstep(gd.padR[p], r, Math.sqrt(q)));
    }
    const d2 = gd.eD2[e], d = Math.sqrt(d2);
    // A pad keeps the height it was built at, also where a later road has cut the hill away: beside the
    // road it may raise the ground no higher than the side of that cutting.
    if (h > unpadded && d2 < NO_ROAD) {
      h = Math.min(h, Math.max(unpadded, gd.eNearY[e] + Math.max(0, d - gd.eNearHW[e] - 4) * cutSlope));
    }
    if (d2 < NO_ROAD && d < gd.eNearHW[e] + 3.2) {
      // nothing may poke through the road; the allowance keeps the first bit of verge rising
      const limit = gd.eNearY[e] - 0.08 + Math.max(0, d - gd.eNearHW[e] - 1.6) * 0.12;
      if (h > limit) h = limit;
    }
    if (besideBridge(gd, e)) {
      // the ground ducks under the deck, easing in from its ends and out past its sides
      const across = Math.sqrt(gd.eBridgeD2[e]);
      const under = gd.eBridgeY[e] - 1.5 + Math.max(0, across - gd.eHW[e] - 2);
      if (h > under) h += (under - h) * smoothstep(0, 4, d - across);
    }
    // round a bridge a channel also takes the verges of the approaches, so that the arches stand clear
    // and can be seen from along the valley; a hillside is left standing
    if (gd.eBridgeD2[e] < 324) {
      const across = Math.sqrt(gd.eBridgeD2[e]), bed = gd.eBridgeY[e] - 3.2;
      if (h > bed) {
        const share = smoothstep(gd.eHW[e] + 2, gd.eHW[e] + 6, d) * (1 - smoothstep(11, 18, across));
        // never more than a few metres off, so that a hillside stays one
        h -= share * Math.min(h - bed, 3.4);
      }
    }
    gd.eH[e] = h;
  }
}

// Exact ground height at one point, the same function the block bake evaluates.
// Uses the evaluation scratch, so never call it from inside a bake.
export function terrainHeightAt(gd, balance, x, z) {
  evalGrid(gd, balance, x, z, 1, 1);
  return gd.eH[0];
}

function writeMasks(gd, balance, bx, bz) {
  const ox = bx * BLOCK, oz = bz * BLOCK;
  const n = BLOCK_TEXELS + 2;
  const gx0 = ox - TEXEL / 2, gz0 = oz - TEXEL / 2;
  gd.nBroad.fill(0);
  gd.nFine.fill(0);
  gd.nGrass.fill(0);
  addFbmGrid(gd, gd.nBroad, gx0, gz0, TEXEL, n, 96, 3.7, 8.1, 1, 1, false);
  addFbmGrid(gd, gd.nFine, gx0, gz0, TEXEL, n, 16, 41.9, 2.3, 1, 1, false);
  addFbmGrid(gd, gd.nGrass, gx0, gz0, TEXEL, n, 11, 0, 0, 1, 1, false);
  for (let j = 0; j < BLOCK_TEXELS; j++) {
    const z = oz + (j + 0.5) * TEXEL;
    const row = ((bz * BLOCK_TEXELS + j) & 2047) * 2048;
    for (let i = 0; i < BLOCK_TEXELS; i++) {
      const x = ox + (i + 0.5) * TEXEL;
      const e = (j + 1) * n + (i + 1);
      const h = gd.eH[e], d = gd.eDist[e], hw = gd.eHW[e];
      let dry = 0.5, grassBias = 0;
      if (gd.eW[e] > 0) {
        const inv = 1 / gd.eW[e], far = smoothstep(60, 112, d);
        dry = gd.eWDry[e] * inv + (0.5 - gd.eWDry[e] * inv) * far;
        grassBias = gd.eWGrass[e] * inv * (1 - far);
      }
      dry += 0.22 * gd.nBroad[e] + 0.12 * gd.nFine[e] + 0.25 * smoothstep(40, 90, h) - 0.3 * (1 - smoothstep(0.5, 6, h));

      const lx = (x - ox) / 6, lz = (z - oz) / 6;
      const k = Math.floor(lx), m = Math.floor(lz), tx = lx - k, tz = lz - m, w = m * 17 + k;
      let wood = (gd.eWood[w] * (1 - tx) + gd.eWood[w + 1] * tx) * (1 - tz)
        + (gd.eWood[w + 17] * (1 - tx) + gd.eWood[w + 18] * tx) * tz;
      // clearings that keep authored patches go first, then patches and plain clearings in order
      for (let q = 0; q < gd.ovVegN * 2; q++) {
        const v = gd.ovVeg[q % gd.ovVegN];
        const kind = gd.vegKind[v];
        if (kind !== VEG_BLOB && kind !== VEG_CLEAR) continue;
        if ((q < gd.ovVegN) !== (kind === VEG_CLEAR && gd.vegDensity[v] > 0)) continue;
        const dx = x - gd.vegX[v], dz = z - gd.vegZ[v];
        const q2 = dx * dx + dz * dz;
        if (q2 >= (gd.vegR[v] * BLOB_REACH) ** 2) continue;
        const r = kind === VEG_BLOB ? gd.vegR[v] * (1 + BLOB_RAGGED * gd.nBlob[e]) : gd.vegR[v];
        const inside = 1 - smoothstep(r * 0.7, r * 1.1, Math.sqrt(q2));
        if (kind === VEG_CLEAR) wood *= 1 - inside;
        else wood = Math.max(wood, inside * Math.min(1, gd.vegDensity[v]));
      }
      wood *= smoothstep(hw + 3, hw + 12, d);

      let grass = 0;
      if (!underDeck(gd, e)) {
        grass = smoothstep(hw + 0.5, hw + 2.5, d) * (0.62 + 0.38 * grassBias + 0.22 * gd.nGrass[e]);
        grass *= smoothstep(0.15, 1.1, h);
        for (let q = 0; q < gd.ovPadN; q++) {
          const p = gd.ovPad[q];
          const dx = x - gd.padX[p], dz = z - gd.padZ[p];
          grass *= smoothstep(gd.padR[p] * 0.8, gd.padR[p] + 1.5, Math.sqrt(dx * dx + dz * dz));
        }
      }

      const t = (row + ((bx * BLOCK_TEXELS + i) & 2047)) * 4;
      gd.maskNear[t] = Math.min(d / 40, 1) * 255;
      gd.maskNear[t + 1] = Math.min(1, Math.max(0, dry)) * 255;
      gd.maskNear[t + 2] = Math.min(1, Math.max(0, wood)) * 255;
      gd.maskNear[t + 3] = Math.min(1, Math.max(0, grass)) * 255;
    }
  }
}

// Heights, masks and trees of the 64x64 texel block (bx, bz) into its toroidal slot.
export function bakeBlock(gd, balance, slot, bx, bz) {
  const n = BLOCK_TEXELS + 2;
  evalGrid(gd, balance, bx * BLOCK - TEXEL / 2, bz * BLOCK - TEXEL / 2, n, TEXEL);
  let minY = 1e9, maxY = -1e9;
  for (let j = 0; j < BLOCK_TEXELS; j++) {
    const row = ((bz * BLOCK_TEXELS + j) & 2047) * 2048;
    for (let i = 0; i < BLOCK_TEXELS; i++) {
      const h = gd.eH[(j + 1) * n + (i + 1)];
      gd.heightNear[row + ((bx * BLOCK_TEXELS + i) & 2047)] = h;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
    }
  }
  scatterTrees(gd, balance, slot, bx, bz, baseHeight); // also lists the block's vegetation patches
  writeMasks(gd, balance, bx, bz);
  gd.blockX[slot] = bx;
  gd.blockZ[slot] = bz;
  gd.blockMinY[slot] = minY;
  gd.blockMaxY[slot] = maxY;
  gd.blockStale[slot] = 0;
  gd.blockDirty[slot] = 1;
  gd.blockHollow[slot] = 0;
  gd.slotEntry[slot] = -1;
}

// Far block (32x32 texels at 48 m): natural landscape only.
export function bakeFarBlock(gd, balance, slot, bx, bz) {
  const size = FAR_TEXELS * FAR_TEXEL;
  naturalGrid(gd, balance, bx * size + FAR_TEXEL / 2, bz * size + FAR_TEXEL / 2, FAR_TEXELS, FAR_TEXEL);
  let minY = 1e9, maxY = -1e9;
  for (let j = 0; j < FAR_TEXELS; j++) {
    const row = ((bz * FAR_TEXELS + j) & 511) * 512;
    for (let i = 0; i < FAR_TEXELS; i++) {
      const h = gd.eH[j * FAR_TEXELS + i];
      gd.heightFar[row + ((bx * FAR_TEXELS + i) & 511)] = h;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
    }
  }
  gd.farBlockX[slot] = bx;
  gd.farBlockZ[slot] = bz;
  gd.farBlockMinY[slot] = minY;
  gd.farBlockMaxY[slot] = maxY;
  gd.farBlockStale[slot] = 0;
  gd.farBlockDirty[slot] = 1;
}

function nearTexel(gd, ix, iz) {
  const bx = ix >> 6, bz = iz >> 6;
  const slot = (bz & 31) * 32 + (bx & 31);
  if (gd.blockX[slot] !== bx || gd.blockZ[slot] !== bz || gd.blockHollow[slot]) return NaN;
  return gd.heightNear[(iz & 2047) * 2048 + (ix & 2047)];
}

// Bilinear ground height: near window where baked, else far window, else the natural function.
// Texel (i, j) sits at ((i + .5) * size, (j + .5) * size), matching uv = xz / windowSize.
export function sampleHeight(gd, balance, x, z) {
  let fx = x / TEXEL - 0.5, fz = z / TEXEL - 0.5;
  let ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const a = nearTexel(gd, ix, iz), b = nearTexel(gd, ix + 1, iz);
  const c = nearTexel(gd, ix, iz + 1), d = nearTexel(gd, ix + 1, iz + 1);
  const near = (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  if (near === near) return near; // not NaN: all four texels are baked
  fx = x / FAR_TEXEL - 0.5; fz = z / FAR_TEXEL - 0.5;
  ix = Math.floor(fx); iz = Math.floor(fz); tx = fx - ix; tz = fz - iz;
  const bx = ix >> 5, bz = iz >> 5, slot = (bz & 15) * 16 + (bx & 15);
  if (gd.farBlockX[slot] !== bx || gd.farBlockZ[slot] !== bz) return naturalHeight(gd, balance, x, z);
  const i0 = ix & 511, i1 = (ix + 1) & 511, j0 = (iz & 511) * 512, j1 = ((iz + 1) & 511) * 512;
  const h = gd.heightFar;
  return (h[j0 + i0] + (h[j0 + i1] - h[j0 + i0]) * tx) * (1 - tz) + (h[j1 + i0] + (h[j1 + i1] - h[j1 + i0]) * tx) * tz;
}
