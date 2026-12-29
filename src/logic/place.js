// Furnishes a recipe instance once its road samples exist: terrain features, vegetation patches,
// wall spans and drive limits, pads, props, fences, wires and mood keys. Props and wires go into a
// pending queue ordered by s; emitProps moves them into the visible rings near the car.
import { addPaint } from './paint.js';
import { buildWallLine } from './walls.js';
import {
  RC_LINK, FEAT_HILL, FEAT_LAKE, FEAT_STREAM, FEAT_RIDGE, FEAT_BASIN, VEG_BLOB, VEG_TREE, VEG_CLEAR, WALL_NONE, WALL_PARAPET, FRAME_ROAD,
  PROP_POLE, PROP_POLE_LAMP, PROP_HOUSE_A, PROP_HOUSE_B, PROP_FENCE_POST, PROP_ROCK, PROP_MARKER_POST,
} from '../enums.js';
import { hash3, rand3 } from './rng.js';
import { sampleAtS } from './samples.js';
import { BLOB_REACH } from './scatter.js';
import { featureExtent, idAtZ, lakeTop, terrainHeightAt } from './terrain.js';
import { footprintDist, footprintRadius, liftPart } from './footprint.js';

const DEG = Math.PI / 180;
const BLOCK = 96, FAR_BLOCK = 1536;
const LAKE_BED = -6, STREAM_BED = -1.5;
const TAPER = 6; // samples over which a verge wall closes onto a parapet
const MAX_HALF_W = 6; // validate holds every road to this half width

function markNear(gd, x0, z0, x1, z1) {
  for (let s = 0; s < 1024; s++) {
    const x = gd.blockX[s] * BLOCK, z = gd.blockZ[s] * BLOCK;
    if (x + BLOCK >= x0 && x <= x1 && z + BLOCK >= z0 && z <= z1) gd.blockStale[s] = 1;
  }
}

function markFar(gd, x0, z0, x1, z1) {
  for (let s = 0; s < 256; s++) {
    const x = gd.farBlockX[s] * FAR_BLOCK, z = gd.farBlockZ[s] * FAR_BLOCK;
    if (x + FAR_BLOCK >= x0 && x <= x1 && z + FAR_BLOCK >= z0 && z <= z1) gd.farBlockStale[s] = 1;
  }
}

// Recipe-local arc length -> world s within the instance (clamped to its ends).
function worldS(gd, balance, slot, local) {
  const mask = balance.road.nodeCap - 1;
  let prevL = 0, prevS = gd.nodeS[gd.instNode0[slot] & mask];
  if (local <= 0) return prevS;
  for (let n = gd.instNode0[slot] + 1; n <= gd.instNode1[slot]; n++) {
    const l = gd.nodeLocal[n & mask], s = gd.nodeS[n & mask];
    if (local <= l) return prevS + (s - prevS) * (local - prevL) / (l - prevL);
    prevL = l;
    prevS = s;
  }
  return prevS;
}

// Road-relative placement: local s (may run past either end) and lateral offset -> gd.ptX/ptZ/ptS.
function placeRoad(gd, balance, slot, local, lat) {
  const rc = gd.instRecipe[slot];
  // a link's length is its own, whatever the recipe it is built on says
  const length = rc === RC_LINK ? gd.nodeLocal[gd.instNode1[slot] & (balance.road.nodeCap - 1)]
    : gd.rcLocal[gd.rcStart[rc] + gd.rcCount[rc] - 1];
  const inside = local < 0 ? 0 : local > length ? length : local;
  const s = worldS(gd, balance, slot, inside);
  sampleAtS(gd, balance, s);
  const h = gd.qHeading, along = local - inside, side = gd.instMirror[slot] ? -lat : lat;
  gd.ptX = gd.qX + Math.sin(h) * along + Math.cos(h) * side;
  gd.ptZ = gd.qZ - Math.cos(h) * along + Math.sin(h) * side;
  gd.ptS = s;
  gd.ptRot = h;
}

// Anchor-frame point -> world: gd.ptX/ptZ, gd.ptRot (world heading of the frame's +z there), gd.ptS.
// Unvaried recipes use the exact anchor transform. Varied copies keep the point's (s, lateral) relation
// to their own road, so lakes and hills stay on the same side at the same distance.
function placePoint(gd, balance, slot, ax, az) {
  const rc = gd.instRecipe[slot], road = balance.recipes[rc].road, start = gd.rcStart[rc], count = road.length;
  let best = 1e18, bk = 1, bt = 0;
  for (let k = 1; k < count; k++) {
    const x0 = road[k - 1][0], z0 = road[k - 1][1], dx = road[k][0] - x0, dz = road[k][1] - z0;
    const t = ((ax - x0) * dx + (az - z0) * dz) / (dx * dx + dz * dz);
    const tc = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax - x0 - dx * tc, ez = az - z0 - dz * tc;
    const d = ex * ex + ez * ez;
    if (d < best) {
      best = d;
      bk = k;
      bt = (k === 1 && t < 0) || (k === count - 1 && t > 1) ? t : tc;
    }
  }
  const local = gd.rcLocal[start + bk - 1] + bt * gd.rcLen[start + bk];
  if (!gd.instVaried[slot]) {
    const h = gd.instHeading[slot];
    const length = gd.rcLocal[start + count - 1];
    gd.ptS = worldS(gd, balance, slot, local < 0 ? 0 : local > length ? length : local);
    gd.ptX = gd.instAnchorX[slot] + Math.cos(h) * ax + Math.sin(h) * az;
    gd.ptZ = gd.instAnchorZ[slot] + Math.sin(h) * ax - Math.cos(h) * az;
    gd.ptRot = h;
    return;
  }
  const dx = road[bk][0] - road[bk - 1][0], dz = road[bk][1] - road[bk - 1][1];
  const chord = Math.atan2(dx, dz);
  const lat = (ax - road[bk - 1][0] - dx * bt) * Math.cos(chord) - (az - road[bk - 1][1] - dz * bt) * Math.sin(chord);
  placeRoad(gd, balance, slot, local, lat);
  gd.ptRot -= gd.instMirror[slot] ? -chord : chord;
}

function addFeature(gd, balance, type, x, z, h, sx, sz, rot, h2) {
  const f = gd.featHead & (balance.features.cap - 1);
  gd.featType[f] = type;
  gd.featX[f] = x;
  gd.featZ[f] = z;
  gd.featH[f] = h;
  gd.featSX[f] = sx;
  gd.featSZ[f] = sz;
  gd.featRot[f] = rot;
  gd.featH2[f] = h2;
  gd.featHead++;
  const ex = featureExtent(gd, f, 0), ez = featureExtent(gd, f, 1);
  markNear(gd, x - ex, z - ez, x + ex, z + ez);
  markFar(gd, x - ex, z - ez, x + ex, z + ez);
}

// Pads of earlier pieces stay at the height they were built at, so a later lake that reaches one would
// leave it standing in the water on a pillar.
function lakeHitsPad(gd, balance, p, x, z, sx, sz, rot) {
  const c = Math.cos(rot), s = Math.sin(rot), dx = x - gd.padX[p], dz = z - gd.padZ[p];
  const reach = gd.padR[p] + balance.props.padBlend;
  const u = (dx * c + dz * s) / (sx + reach), v = (dx * s - dz * c) / (sz + reach);
  return gd.padR[p] > 0 && u * u + v * v < lakeTop(sx, sz) * lakeTop(sx, sz);
}

// Takes away the pad in slot p and the queued prop that stands on it (scale 0 marks it gone).
function dropPad(gd, balance, p) {
  const mask = balance.props.pendingCap - 1, reach = gd.padR[p] + balance.props.padBlend;
  for (let id = gd.pendTail; id < gd.pendHead; id++) {
    const i = id & mask;
    if (Math.abs(gd.pendX[i] - gd.padX[p]) < 0.01 && Math.abs(gd.pendZ[i] - gd.padZ[p]) < 0.01) gd.pendScale[i] = 0;
  }
  gd.padR[p] = 0;
  markNear(gd, gd.padX[p] - reach, gd.padZ[p] - reach, gd.padX[p] + reach, gd.padZ[p] + reach);
}

// A crest line from one world point to another, rising to the given absolute heights.
export function addRidge(gd, balance, x0, z0, h0, x1, z1, h1, width) {
  const dx = x1 - x0, dz = z1 - z0;
  addFeature(gd, balance, FEAT_RIDGE, x0 + dx / 2, z0 + dz / 2, (h0 + h1) / 2, Math.hypot(dx, dz) / 2, width,
    Math.atan2(dx, -dz), (h1 - h0) / 2);
}

function addVeg(gd, balance, kind, x, z, r, density, type, key) {
  const v = gd.vegHead & (balance.features.vegCap - 1);
  gd.vegKind[v] = kind;
  gd.vegX[v] = x;
  gd.vegZ[v] = z;
  gd.vegR[v] = r;
  gd.vegDensity[v] = density;
  gd.vegType[v] = type;
  gd.vegKey[v] = key;
  gd.vegHead++;
  markNear(gd, x - r * BLOB_REACH, z - r * BLOB_REACH, x + r * BLOB_REACH, z + r * BLOB_REACH);
}

// Woods and single trees that only one film camera looks at: blobs as a recipe's, [x, z, radius,
// density, mix, size], and trees [x, z, species, size], in the frame at (ox, oz) with heading cos c, sin n.
export function addShotVeg(gd, balance, shot, ox, oz, c, n) {
  const blobs = shot.blobs, trees = shot.trees;
  for (let k = 0; blobs && k < blobs.length; k++) {
    const a = blobs[k];
    gd.vegScale[gd.vegHead & (balance.features.vegCap - 1)] = a[5];
    addVeg(gd, balance, VEG_BLOB, ox + c * a[0] + n * a[1], oz + n * a[0] - c * a[1], a[2], a[3], a[4], hash3(0x5ce7, 1, k));
  }
  for (let k = 0; trees && k < trees.length; k++) {
    const a = trees[k];
    addVeg(gd, balance, VEG_TREE, ox + c * a[0] + n * a[1], oz + n * a[0] - c * a[1], 1, a[3], a[2], hash3(0x5ce7, 2, k));
  }
}

function placeFeatures(gd, balance, slot, rec) {
  const sign = gd.instMirror[slot] ? -1 : 1, seed = gd.instSeed[slot];
  for (let k = 0; k < rec.hills.length; k++) {
    const a = rec.hills[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    addFeature(gd, balance, FEAT_HILL, gd.ptX, gd.ptZ, a[2], a[3], a[4], gd.ptRot + a[5] * DEG * sign, 0);
  }
  for (let k = 0; k < rec.lakes.length; k++) {
    const a = rec.lakes[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    const x = gd.ptX, z = gd.ptZ, rot = gd.ptRot + a[4] * DEG * sign;
    // Buildings placed by earlier pieces keep their dry ground, except under a bridge: its water stays
    // and they give way.
    let blocked = false;
    const cap = balance.props.padCap;
    for (let id = Math.max(0, gd.padHead - cap); id < gd.padHead; id++) {
      const p = id & (cap - 1);
      if (!lakeHitsPad(gd, balance, p, x, z, a[2], a[3], rot)) continue;
      if (rec.bridges.length > 0) dropPad(gd, balance, p);
      else blocked = true;
    }
    if (!blocked) {
      // a small water is shallow too
      const bed = Math.max(LAKE_BED, -Math.max(2.5, 0.15 * Math.min(a[2], a[3])));
      addFeature(gd, balance, FEAT_LAKE, x, z, bed, a[2], a[3], rot, 0);
    }
  }
  for (let k = 0; k < rec.streams.length; k++) {
    const a = rec.streams[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    const x0 = gd.ptX, z0 = gd.ptZ;
    placePoint(gd, balance, slot, a[2], a[3]);
    const dx = gd.ptX - x0, dz = gd.ptZ - z0;
    addFeature(gd, balance, FEAT_STREAM, x0 + dx / 2, z0 + dz / 2, STREAM_BED, Math.hypot(dx, dz) / 2, 0,
      Math.atan2(dx, -dz), 0);
  }
  const lift = gd.instY[slot];
  for (let k = 0; k < rec.basins.length; k++) {
    const a = rec.basins[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    addFeature(gd, balance, FEAT_BASIN, gd.ptX, gd.ptZ, a[5] + lift, a[2], a[3], gd.ptRot + a[4] * DEG * sign, a[6]);
  }
  const ridges = gd.instVaried[slot] && rec.copyRidges ? rec.copyRidges : rec.ridges;
  for (let k = 0; k < ridges.length; k++) {
    const a = ridges[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    const x0 = gd.ptX, z0 = gd.ptZ;
    placePoint(gd, balance, slot, a[3], a[4]);
    addRidge(gd, balance, x0, z0, a[2] + lift, gd.ptX, gd.ptZ, a[5] + lift, a[6]);
  }
  const paint = rec.paint;
  for (let k = 0; paint && k < paint.length; k++) {
    const a = paint[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    addPaint(gd, balance, gd.ptX, gd.ptZ, a[2], a[3], gd.ptRot + a[4] * DEG * sign, a[5], a[6]);
  }
  for (let k = 0; k < rec.clears.length; k++) {
    const a = rec.clears[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    addVeg(gd, balance, VEG_CLEAR, gd.ptX, gd.ptZ, a[2], a[3] ?? 0, 0, hash3(seed, 2, k));
  }
  for (let k = 0; k < rec.blobs.length; k++) {
    const a = rec.blobs[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    gd.vegScale[gd.vegHead & (balance.features.vegCap - 1)] = a[5] ?? 1;
    addVeg(gd, balance, VEG_BLOB, gd.ptX, gd.ptZ, a[2], a[3], a[4], hash3(seed, 3, k));
  }
  for (let k = 0; k < rec.trees.length; k++) {
    const a = rec.trees[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    addVeg(gd, balance, VEG_TREE, gd.ptX, gd.ptZ, 1, a[3], a[2], hash3(seed, 4, k));
  }
  const more = gd.instVaried[slot] && rec.copyTrees;
  for (let k = 0; more && k < more.length; k++) {
    const a = more[k];
    placePoint(gd, balance, slot, a[0], a[1]);
    addVeg(gd, balance, VEG_TREE, gd.ptX, gd.ptZ, 1, a[3], a[2], hash3(seed, 9, k));
  }
}

function placeWalls(gd, balance, slot, rec, first, last) {
  const w = balance.walls, mask = balance.road.cap - 1, anchor = gd.rcAnchorS[gd.instRecipe[slot]];
  const sign = gd.instMirror[slot] ? -1 : 1;
  for (let k = 0; k < rec.walls.length; k++) {
    const a = rec.walls[k], side = a[0] * sign, style = a[3];
    const from = Math.max(first, Math.ceil(worldS(gd, balance, slot, anchor + a[1]) / 2));
    const to = Math.min(last, Math.floor(worldS(gd, balance, slot, anchor + a[2]) / 2));
    // optional per-wall offset from the road edge (sliding from one end to the other) and height
    const free = a.length > 4;
    const start = worldS(gd, balance, slot, anchor + a[1]) / 2, span = worldS(gd, balance, slot, anchor + a[2]) / 2 - start;
    for (let id = from; id <= to; id++) {
      const i = id & mask, j = i * 2 + (side < 0 ? 0 : 1);
      let off = style === WALL_PARAPET ? w.parapetOffset : w.offset;
      if (free) off = a[4] + (a[5] - a[4]) * (span > 0 ? Math.min(1, Math.max(0, (id - start) / span)) : 0);
      gd.wallSegStyle[j] = style;
      gd.wallSegLat[j] = side * (gd.trackHalfW[i] + off);
      gd.wallSegH[j] = free ? a[6] : w.height[style];
    }
  }
  taperToParapets(gd, balance, first, last);
  for (let id = first; id <= last; id++) {
    const i = id & mask;
    if (gd.wallSegStyle[i * 2]) gd.trackLimL[i] = -gd.wallSegLat[i * 2] - w.limitMargin;
    if (gd.wallSegStyle[i * 2 + 1]) gd.trackLimR[i] = gd.wallSegLat[i * 2 + 1] - w.limitMargin;
  }
}

// Drive limits close in and open out gradually: beside a wall the drivable width is a third of the open
// one, and a car on the grass is to be guided across, not moved there in one step. A wall that starts
// here narrows the end of the piece before too, so the sweep begins far enough back.
function easeLimits(gd, balance, first, last) {
  const w = balance.walls, mask = balance.road.cap - 1, step = w.limitSlope * 2;
  const from = Math.max(gd.trackTail + 1, first - Math.ceil((MAX_HALF_W + w.openLimit) / step));
  for (let id = from; id <= last; id++) {
    const i = id & mask, p = (id - 1) & mask;
    gd.trackLimL[i] = Math.min(gd.trackLimL[i], gd.trackLimL[p] + step);
    gd.trackLimR[i] = Math.min(gd.trackLimR[i], gd.trackLimR[p] + step);
  }
  for (let id = last - 1; id >= from - 1; id--) {
    const i = id & mask, n = (id + 1) & mask;
    gd.trackLimL[i] = Math.min(gd.trackLimL[i], gd.trackLimL[n] + step);
    gd.trackLimR[i] = Math.min(gd.trackLimR[i], gd.trackLimR[n] + step);
  }
}

// Verge walls bend in over the last few metres so they meet the bridge parapet without a jog.
function taperToParapets(gd, balance, first, last) {
  const w = balance.walls, mask = balance.road.cap - 1;
  for (let id = first; id <= last; id++) {
    for (let side = 0; side < 2; side++) {
      const i = id & mask, j = i * 2 + side;
      if (gd.wallSegStyle[j] === WALL_NONE || gd.wallSegStyle[j] === WALL_PARAPET) continue;
      let near = TAPER;
      for (let d = TAPER - 1; d > 0; d--) {
        const before = ((id - d) & mask) * 2 + side, after = ((id + d) & mask) * 2 + side;
        if ((id - d >= first && gd.wallSegStyle[before] === WALL_PARAPET)
          || (id + d <= last && gd.wallSegStyle[after] === WALL_PARAPET)) near = d;
      }
      if (near === TAPER) continue;
      const sign = side === 0 ? -1 : 1, deck = gd.trackHalfW[i] + w.parapetOffset;
      gd.wallSegLat[j] = sign * (deck + (Math.abs(gd.wallSegLat[j]) - deck) * (near - 1) / (TAPER - 1));
    }
  }
}

function pushMood(gd, balance, s, mood, sunAz) {
  const i = gd.moodKeyHead & (balance.features.moodCap - 1);
  gd.moodKeyS[i] = s;
  gd.moodKeyId[i] = mood;
  gd.moodKeySunAz[i] = sunAz;
  gd.moodKeyHead++;
}

function placeMoods(gd, balance, slot, rec) {
  const anchor = gd.rcAnchorS[gd.instRecipe[slot]];
  if (!gd.instVaried[slot]) {
    for (let k = 0; k < rec.keys.length; k++) {
      const key = rec.keys[k];
      if (k > 0 && key[1] === rec.keys[k - 1][1] && key[2] === rec.keys[k - 1][2]) continue; // only the road changes here
      pushMood(gd, balance, worldS(gd, balance, slot, anchor + key[0]), key[1], gd.instHeading[slot] + key[2] * DEG);
    }
    return;
  }
  sampleAtS(gd, balance, worldS(gd, balance, slot, anchor));
  const sign = gd.instMirror[slot] ? -1 : 1;
  pushMood(gd, balance, worldS(gd, balance, slot, 0), gd.instMood[slot], gd.qHeading + rec.keys[0][2] * DEG * sign);
}

// The cinematic camera keys of an instance, at world s. Copies keep them, mirrored with the road.
function placeCameraKeys(gd, balance, slot, rec) {
  const anchor = gd.instRecipe[slot] === RC_LINK ? 0 : gd.rcAnchorS[gd.instRecipe[slot]];
  const sign = gd.instMirror[slot] ? -1 : 1, mask = balance.camera.keyCap - 1;
  for (let k = 0; k < rec.cam.length; k++) {
    const key = rec.cam[k];
    const s = worldS(gd, balance, slot, anchor + key[0]);
    // keys clamped to the instance's ends would pile up: keep the list strictly increasing
    if (gd.camKeyHead > 0 && s <= gd.camKeyS[(gd.camKeyHead - 1) & mask]) continue;
    const i = gd.camKeyHead & mask;
    gd.camKeyS[i] = s;
    for (let c = 0; c < 6; c++) gd.camKey[i * 6 + c] = key[1 + c] * (c === 2 || c === 3 ? sign : 1);
    gd.camKeyHead++;
  }
}

// Queues a prop, keeping the pending queue ordered by s. A prop with a lift (m above the ground) is put
// back on the ground when it is shown: road laid after it may have cut the land away under it.
function pushPending(gd, balance, type, x, y, z, yaw, scale, s, lift = NaN, key = -1, hscale = 1) {
  const cap = balance.props.pendingCap, mask = cap - 1;
  if (gd.pendHead - gd.pendTail >= cap) { gd.overflow++; return; }
  let id = gd.pendHead++;
  while (id > gd.pendTail && gd.pendS[(id - 1) & mask] > s) {
    const to = id & mask, from = (id - 1) & mask;
    gd.pendType[to] = gd.pendType[from];
    gd.pendX[to] = gd.pendX[from];
    gd.pendY[to] = gd.pendY[from];
    gd.pendZ[to] = gd.pendZ[from];
    gd.pendYaw[to] = gd.pendYaw[from];
    gd.pendScale[to] = gd.pendScale[from];
    gd.pendHScale[to] = gd.pendHScale[from];
    gd.pendS[to] = gd.pendS[from];
    gd.pendLift[to] = gd.pendLift[from];
    gd.pendKey[to] = gd.pendKey[from];
    id--;
  }
  const i = id & mask;
  gd.pendType[i] = type;
  gd.pendX[i] = x;
  gd.pendY[i] = y;
  gd.pendZ[i] = z;
  gd.pendYaw[i] = yaw;
  gd.pendScale[i] = scale;
  gd.pendHScale[i] = hscale;
  gd.pendS[i] = s;
  gd.pendLift[i] = lift;
  gd.pendKey[i] = key;
}

// a and b are the pending slots of the two props the wire hangs on: it is dropped with either of them.
function pushWire(gd, balance, x0, y0, z0, x1, y1, z1, s, a, b) {
  const cap = balance.props.wireCap;
  if (gd.pwireHead - gd.pwireTail >= cap) { gd.overflow++; return; }
  const i = gd.pwireHead & (cap - 1), o = i * 6;
  gd.pwireData[o] = x0;
  gd.pwireData[o + 1] = y0;
  gd.pwireData[o + 2] = z0;
  gd.pwireData[o + 3] = x1;
  gd.pwireData[o + 4] = y1;
  gd.pwireData[o + 5] = z1;
  gd.pwireS[i] = s;
  gd.pwireEnd[i * 2] = a;
  gd.pwireEnd[i * 2 + 1] = b;
  gd.pwireHead++;
}

// Places recipe prop entry p -> gd.ptX/ptZ/ptS and yaw in gd.ptRot.
function placeProp(gd, balance, slot, p, k) {
  const sign = gd.instMirror[slot] ? -1 : 1;
  if (p[1] === FRAME_ROAD) placeRoad(gd, balance, slot, gd.rcAnchorS[gd.instRecipe[slot]] + p[2], p[3]);
  else placePoint(gd, balance, slot, p[2], p[3]);
  gd.ptRot += p[4] * DEG * sign;
  if (gd.instVaried[slot]) {
    const j = balance.variation.propJitter, seed = gd.instSeed[slot];
    gd.ptX += (rand3(seed, 5, k) - 0.5) * 2 * j;
    gd.ptZ += (rand3(seed, 6, k) - 0.5) * 2 * j;
    gd.ptRot += (rand3(seed, 7, k) - 0.5) * 0.2;
  }
}

// Smallest gap between a point and the road edge over the given samples.
function roadGap(gd, balance, x, z, first, last) {
  const mask = balance.road.cap - 1;
  let gap = 1e9;
  for (let id = Math.max(gd.trackTail, first - 40); id <= Math.min(gd.trackHead - 1, last + 40); id++) {
    const i = id & mask, dx = x - gd.trackX[i], dz = z - gd.trackZ[i];
    const d = Math.sqrt(dx * dx + dz * dz) - gd.trackHalfW[i];
    if (d < gap) gap = d;
  }
  return gap;
}

// Procedural copies may bend a prop onto the road or into a lake; those are left out.
function propAllowed(gd, balance, slot, x, z, first, last) {
  if (!gd.instVaried[slot]) return true;
  return roadGap(gd, balance, x, z, first, last) >= 1 && terrainHeightAt(gd, balance, x, z) > 0.3;
}

// A negative lift sinks a prop to bring its top down to the measured height. A padded prop (a building, or
// a sunk prop of a type with a sunkRadius) is not buried for that: its pad is cut lower instead, leaving
// at most BURY of it below ground. A varied copy stands on other ground, so it is never sunk by more
// than BURY.
const BURY = 0.1;
const liftOf = (gd, slot, p) => {
  const dy = p.length > 6 ? p[6] : 0; // authored lift above the ground
  return gd.instVaried[slot] ? Math.max(dy, -BURY) : dy;
};

// The radius of the flat pad under recipe prop entry p, 0 for none.
function padOf(gd, balance, slot, p) {
  const props = balance.props, radius = props.padRadius[p[0]] || (liftOf(gd, slot, p) < -BURY ? props.sunkRadius[p[0]] : 0);
  return radius * p[5] >= props.padMin ? radius * p[5] : 0;
}

function placeProps(gd, balance, slot, rec, first, last, s0, s1) {
  // pads first, so that everything (including each other) sits on the flattened ground
  for (let k = 0; k < rec.props.length; k++) {
    const p = rec.props[k], r = padOf(gd, balance, slot, p);
    if (r === 0) continue;
    placeProp(gd, balance, slot, p, k);
    const x = gd.ptX, z = gd.ptZ;
    if (!propAllowed(gd, balance, slot, x, z, first, last)) continue;
    const y = terrainHeightAt(gd, balance, x, z) + Math.min(0, liftOf(gd, slot, p) + BURY);
    const i = gd.padHead & (balance.props.padCap - 1);
    gd.padX[i] = x;
    gd.padZ[i] = z;
    gd.padY[i] = y;
    gd.padR[i] = r;
    gd.padHead++;
    const reach = r + balance.props.padBlend;
    markNear(gd, x - reach, z - reach, x + reach, z + reach);
  }
  for (let k = 0; k < rec.props.length; k++) {
    const p = rec.props[k];
    placeProp(gd, balance, slot, p, k);
    const x = gd.ptX, z = gd.ptZ, yaw = gd.ptRot, s = Math.min(s1, Math.max(s0, gd.ptS));
    if (!propAllowed(gd, balance, slot, x, z, first, last)) continue;
    // what a lowered pad has already taken off the lift
    const dy = padOf(gd, balance, slot, p) > 0 ? Math.max(liftOf(gd, slot, p), -BURY) : liftOf(gd, slot, p);
    // the prologue keeps the height it was fitted at; its far landmarks reach down through any later cut
    pushPending(gd, balance, p[0], x, terrainHeightAt(gd, balance, x, z) - 0.05 + dy, z, yaw, p[5], s,
      gd.instVaried[slot] ? dy - 0.05 : NaN, k, p.length > 7 ? p[7] : 1);
  }
}

function placeFences(gd, balance, slot, rec) {
  const anchor = gd.rcAnchorS[gd.instRecipe[slot]], sign = gd.instMirror[slot] ? -1 : 1;
  for (let k = 0; k < rec.fences.length; k++) {
    const f = rec.fences[k], side = f[0] * sign;
    const from = worldS(gd, balance, slot, anchor + f[1]), to = worldS(gd, balance, slot, anchor + f[2]);
    for (let s = from; s < to; s += balance.fence.spacing) {
      sampleAtS(gd, balance, s);
      const h = gd.qHeading, lat = side * (gd.qHalfW + (f.length > 3 ? f[3] : balance.fence.offset));
      const x = gd.qX + Math.cos(h) * lat, z = gd.qZ + Math.sin(h) * lat;
      const y = terrainHeightAt(gd, balance, x, z);
      if (y > 0.3) pushPending(gd, balance, PROP_FENCE_POST, x, y - 0.05, z, h, 1, s);
    }
  }
}

// height of the point `y` above prop i's origin, in metres
function upTo(gd, balance, i, y) {
  return liftPart(y, balance.props.stretch[gd.pendType[i]], gd.pendHScale[i]) * gd.pendScale[i];
}

function isPole(type) {
  return type === PROP_POLE || type === PROP_POLE_LAMP;
}

// Three sagging-wire spans between consecutive poles, in the order the recipe lists them, plus a drop to
// each nearby house. In the film a recipe may move the far ends of its first span (rec.wireFan, metres
// right, up and forward): there they pass over the camera, where no pole is ever in sight.
function placeWires(gd, balance, slot, rec, from) {
  const p = balance.props, mask = p.pendingCap - 1, high = p.wireHeight;
  const h = gd.instHeading[slot], c = Math.cos(h), sn = Math.sin(h);
  let last = -1, fan = gd.filmActive ? rec.wireFan : null;
  for (let k = 0; k < rec.props.length; k++) {
    if (!isPole(rec.props[k][0])) continue;
    let i = -1; // its pending slot; a copy may not have placed it
    for (let id = from; id < gd.pendHead && i < 0; id++) if (gd.pendKey[id & mask] === k) i = id & mask;
    if (i < 0) continue;
    if (last >= 0) {
      const dx = gd.pendX[i] - gd.pendX[last], dz = gd.pendZ[i] - gd.pendZ[last];
      const len = Math.hypot(dx, dz);
      if (len < p.wireMaxSpan && len > 1) {
        const ox = (-dz / len) * p.wireSpread, oz = (dx / len) * p.wireSpread;
        for (let w = -1; w <= 1; w++) {
          let x = gd.pendX[last] + ox * w, y = gd.pendY[last] + upTo(gd, balance, last, high), z = gd.pendZ[last] + oz * w;
          if (fan) {
            const m = fan[w + 1];
            x += c * m[0] + sn * m[2];
            y += m[1];
            z += sn * m[0] - c * m[2];
          }
          pushWire(gd, balance, x, y, z,
            gd.pendX[i] + ox * w, gd.pendY[i] + upTo(gd, balance, i, high), gd.pendZ[i] + oz * w, Math.max(gd.pendS[last], gd.pendS[i]), last, i);
        }
        fan = null;
      }
    }
    last = i;
  }
  if (!rec.houseWires) return;
  for (let id = from; id < gd.pendHead; id++) {
    const h = id & mask, type = gd.pendType[h];
    if (type !== PROP_HOUSE_A && type !== PROP_HOUSE_B) continue;
    let best = 40 * 40, pole = -1;
    for (let other = from; other < gd.pendHead; other++) {
      const i = other & mask;
      if (!isPole(gd.pendType[i])) continue;
      const dx = gd.pendX[i] - gd.pendX[h], dz = gd.pendZ[i] - gd.pendZ[h];
      if (dx * dx + dz * dz < best) { best = dx * dx + dz * dz; pole = i; }
    }
    if (pole < 0) continue;
    pushWire(gd, balance, gd.pendX[pole], gd.pendY[pole] + upTo(gd, balance, pole, high), gd.pendZ[pole],
      gd.pendX[h], gd.pendY[h] + upTo(gd, balance, h, p.eaveHeight), gd.pendZ[h], Math.max(gd.pendS[h], gd.pendS[pole]), pole, h);
  }
}

// Field walls away from the road, cut into pieces of one chunk's length.
function placeLines(gd, balance, slot, rec, first, last) {
  const lines = rec.lines;
  if (!lines) return;
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k];
    placePoint(gd, balance, slot, l[0], l[1]);
    const x0 = gd.ptX, z0 = gd.ptZ;
    placePoint(gd, balance, slot, l[2], l[3]);
    const x1 = gd.ptX, z1 = gd.ptZ;
    // a copy whose road runs elsewhere drops a wall that would cross it or stand in water
    let clear = true;
    if (gd.instVaried[slot]) {
      for (let t = 0; t <= 8 && clear; t++) clear = propAllowed(gd, balance, slot, x0 + (x1 - x0) * t / 8, z0 + (z1 - z0) * t / 8, first, last);
    }
    if (clear) buildWallLine(gd, balance, x0, z0, x1, z1, l[4], l[5]);
  }
}

// Generated links get a scatter of boulders and marker posts instead of authored props.
function placeLinkProps(gd, balance, slot, s0, s1) {
  const seed = gd.instSeed[slot];
  let k = 0;
  for (let s = s0 + 15; s < s1; s += 28, k++) {
    const r = rand3(seed, k, 1);
    if (r > 0.42) continue;
    const rock = r < 0.3, side = rand3(seed, k, 2) < 0.5 ? -1 : 1;
    sampleAtS(gd, balance, s);
    const h = gd.qHeading;
    const lat = side * (gd.qHalfW + (rock ? 3.5 + 14 * rand3(seed, k, 3) : 1.2));
    const x = gd.qX + Math.cos(h) * lat, z = gd.qZ + Math.sin(h) * lat;
    const y = terrainHeightAt(gd, balance, x, z);
    if (y < 0.3) continue;
    pushPending(gd, balance, rock ? PROP_ROCK : PROP_MARKER_POST, x, y - 0.05, z,
      rock ? rand3(seed, k, 4) * Math.PI * 2 : h, rock ? 0.6 + rand3(seed, k, 5) : 1, s, -0.05); // re-seated when shown
  }
}

// The first link road is dressed like a scene, in its own road coordinates (balance.detourDress).
function dressLink(gd, balance, slot, first, last, s0, s1) {
  const dress = balance.detourDress, seed = gd.instSeed[slot];
  placeWalls(gd, balance, slot, dress, first, last);
  placeFences(gd, balance, slot, dress);
  placeProps(gd, balance, slot, dress, first, last, s0, s1);
  for (let k = 0; k < dress.blobs.length; k++) {
    const a = dress.blobs[k];
    placeRoad(gd, balance, slot, a[0], a[1]);
    gd.vegScale[gd.vegHead & (balance.features.vegCap - 1)] = a[5];
    addVeg(gd, balance, VEG_BLOB, gd.ptX, gd.ptZ, a[2], a[3], a[4], hash3(seed, 11, k));
  }
  for (let k = 0; k < dress.trees.length; k++) {
    const a = dress.trees[k];
    placeRoad(gd, balance, slot, a[0], a[1]);
    addVeg(gd, balance, VEG_TREE, gd.ptX, gd.ptZ, 1, a[3], a[2], hash3(seed, 12, k));
  }
  for (let k = 0; k < dress.paint.length; k++) {
    const a = dress.paint[k];
    placeRoad(gd, balance, slot, a[0], a[1]);
    addPaint(gd, balance, gd.ptX, gd.ptZ, a[2], a[3], gd.ptRot + a[4] * DEG, a[5], a[6]);
  }
}

export function finalizeInstance(gd, balance, inst) {
  const slot = inst & (balance.road.instCap - 1);
  const rc = gd.instRecipe[slot], rec = balance.recipes[rc];
  const mask = balance.road.nodeCap - 1, cap = balance.road.cap - 1;
  const n1 = gd.instNode1[slot] & mask;
  const s0 = gd.nodeS[gd.instNode0[slot] & mask], s1 = gd.nodeS[n1];
  const first = Math.max(gd.trackTail, Math.ceil(s0 / 2)), last = Math.min(gd.trackHead - 1, Math.floor(s1 / 2));

  // blocks already baked near this stretch must pick the road up
  const reach = balance.terrain.cutReach; // the road also cuts ridge lines this far off
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let id = first; id <= last; id++) {
    const x = gd.trackX[id & cap], z = gd.trackZ[id & cap];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  markNear(gd, x0 - reach, z0 - reach, x1 + reach, z1 + reach);
  markFar(gd, x0 - reach, z0 - reach, x1 + reach, z1 + reach);

  placeCameraKeys(gd, balance, slot, rec);
  if (rc === RC_LINK) {
    if (gd.instDetour[slot]) dressLink(gd, balance, slot, first, last, s0, s1);
    else placeLinkProps(gd, balance, slot, s0, s1);
  } else {
    placeFeatures(gd, balance, slot, rec);
    placeWalls(gd, balance, slot, rec, first, last);
    placeMoods(gd, balance, slot, rec);
    const from = gd.pendHead;
    placeFences(gd, balance, slot, rec);
    placeProps(gd, balance, slot, rec, first, last, s0, s1);
    placeWires(gd, balance, slot, rec, from);
    placeLines(gd, balance, slot, rec, first, last);
  }
  // every piece, a bare link too: the walls of the one before end against it
  easeLimits(gd, balance, first, last);
  gd.finalZ = gd.nodeZ[n1];
  gd.finalS = s1;
}

// Whether the road, as far as it now exists, comes too near the pending prop in slot i of a varied copy:
// its footprint within halfW + roadClear of a centreline, or, for a shrunk backdrop prop, its origin
// within backdropClear. Authored props (no lift to re-apply) are checked by validate instead.
function propOnRoad(gd, balance, i) {
  if (Number.isNaN(gd.pendLift[i])) return false;
  const p = balance.props, type = gd.pendType[i], scale = gd.pendScale[i], parts = p.parts[type];
  const x = gd.pendX[i], z = gd.pendZ[i], cos = Math.cos(gd.pendYaw[i]), sin = Math.sin(gd.pendYaw[i]);
  const clear = p.roadClear[type], far = scale < 1 ? p.backdropClear[type] : 0, mask = balance.road.cap - 1;
  const reach = Math.max(far, footprintRadius(parts, scale) + clear) + MAX_HALF_W; // road z is monotonic
  for (let id = Math.max(gd.trackTail, idAtZ(gd, balance, z + reach) - 1); id < gd.trackHead; id++) {
    const a = id & mask, b = id + 1 < gd.trackHead ? (id + 1) & mask : a;
    for (let half = 0; half < 2; half++) { // the sample and the midpoint to the next one
      const dx = x - (gd.trackX[a] + (gd.trackX[b] - gd.trackX[a]) * half / 2);
      const dz = z - (gd.trackZ[a] + (gd.trackZ[b] - gd.trackZ[a]) * half / 2);
      if (far > 0 && Math.hypot(dx, dz) < far) return true;
      // the centreline point seen from the prop, in the prop's own axes
      const lx = -(dx * cos + dz * sin), lz = -(dx * sin - dz * cos);
      if (footprintDist(parts, scale, lx, lz, p.headroom) < gd.trackHalfW[a] + clear) return true;
    }
    if (gd.trackZ[a] < z - reach) break;
  }
  return false;
}

// Whether the queued prop in slot i is not to be shown: its pad gave way to water, or it is in the road.
const isDropped = (gd, balance, i) => gd.pendScale[i] === 0 || propOnRoad(gd, balance, i);

// Moves queued props and wires into the visible rings around the car and retires the ones behind.
export function emitProps(gd, balance) {
  const p = balance.props, back = gd.carS - p.behind, front = gd.carS + p.ahead;
  const mask = p.cap - 1, pmask = p.pendingCap - 1, wmask = p.wireCap - 1;
  while (gd.propTail < gd.propHead && gd.propS[gd.propTail & mask] < back) gd.propTail++;
  while (gd.pendTail < gd.pendHead) {
    const i = gd.pendTail & pmask;
    if (gd.pendS[i] > front) break;
    if (gd.pendS[i] >= back && !isDropped(gd, balance, i)) {
      if (gd.propHead - gd.propTail >= p.cap) break; // ring full: wait for the car to free slots
      const lift = gd.pendLift[i];
      if (!Number.isNaN(lift)) gd.pendY[i] = terrainHeightAt(gd, balance, gd.pendX[i], gd.pendZ[i]) + lift;
      const o = gd.propHead & mask;
      gd.propType[o] = gd.pendType[i];
      gd.propX[o] = gd.pendX[i];
      gd.propY[o] = gd.pendY[i];
      gd.propZ[o] = gd.pendZ[i];
      gd.propYaw[o] = gd.pendYaw[i];
      gd.propScale[o] = gd.pendScale[i];
      gd.propHScale[o] = gd.pendHScale[i];
      gd.propS[o] = gd.pendS[i];
      gd.propHead++;
    }
    gd.pendTail++;
  }
  while (gd.wireTail < gd.wireHead && gd.wireS[gd.wireTail & wmask] < back) gd.wireTail++;
  while (gd.pwireTail < gd.pwireHead) {
    const i = gd.pwireTail & wmask;
    if (gd.pwireS[i] > front) break;
    if (gd.pwireS[i] >= back && !isDropped(gd, balance, gd.pwireEnd[i * 2]) && !isDropped(gd, balance, gd.pwireEnd[i * 2 + 1])) {
      if (gd.wireHead - gd.wireTail >= p.wireCap) break;
      const o = gd.wireHead & wmask;
      for (let c = 0; c < 6; c++) gd.wireData[o * 6 + c] = gd.pwireData[i * 6 + c];
      gd.wireS[o] = gd.pwireS[i];
      gd.wireHead++;
    }
    gd.pwireTail++;
  }
}
