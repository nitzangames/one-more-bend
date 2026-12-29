// A fingerprint of a terrain block, for the film's cache (logic/filmCache.js): everything bakeBlock and
// bakeFarBlock (logic/terrain.js) read to make it, hashed. Two blocks with the same fingerprint come out
// the same, so only one of them is baked. Whatever the bake comes to read must be added here too.
import { TRACK_BRIDGE } from '../enums.js';
import { BLOB_REACH } from './scatter.js';
import {
  BLOCK, BLOCK_TEXELS, FAR_TEXEL, FAR_TEXELS, TEXEL, collectOverlaps, gatherCutChords, idAtZ,
} from './terrain.js';

const number = new Float64Array(1), halves = new Int32Array(number.buffer);

function mix(gd, v) {
  number[0] = v;
  gd.keyA = Math.imul(gd.keyA ^ halves[0], 0x01000193);
  gd.keyA = Math.imul(gd.keyA ^ halves[1], 0x01000193);
  gd.keyA ^= gd.keyA >>> 15;
  gd.keyB = Math.imul(gd.keyB ^ halves[1], 0x5bd1e995);
  gd.keyB = Math.imul(gd.keyB ^ halves[0], 0x5bd1e995);
  gd.keyB ^= gd.keyB >>> 13;
}

function startKey(gd, bx, bz, kind) {
  gd.keyA = 0x2545f491 | kind;
  gd.keyB = 0x4f1bbcdc ^ kind;
  mix(gd, bx);
  mix(gd, bz);
  mix(gd, gd.originZ);
  mix(gd, gd.seed);
}

// The recipe features listed by collectOverlaps, and the road chords that may cut their crests.
function keyFeatures(gd, balance, x0, z0, x1, z1) {
  for (let k = 0; k < gd.ovFeatN; k++) {
    const f = gd.ovFeat[k];
    mix(gd, gd.featType[f]);
    mix(gd, gd.featX[f]); mix(gd, gd.featZ[f]); mix(gd, gd.featH[f]); mix(gd, gd.featH2[f]);
    mix(gd, gd.featSX[f]); mix(gd, gd.featSZ[f]); mix(gd, gd.featRot[f]);
  }
  if (gd.ovFeatN === 0) return;
  gatherCutChords(gd, balance, x0, x1, z0, z1);
  for (let k = 0; k < gd.cutN; k++) {
    mix(gd, gd.cutAX[k]); mix(gd, gd.cutAZ[k]); mix(gd, gd.cutDX[k]); mix(gd, gd.cutDZ[k]);
  }
}

// The road samples splatRoad takes for this rectangle, chosen exactly as it chooses them.
function keyRoad(gd, balance, x0, z0, x1, z1) {
  const mask = balance.road.cap - 1, reach = balance.terrain.conformReach;
  let id = (idAtZ(gd, balance, z1 + reach) - 2) & ~1;
  if (id < gd.trackTail) id = (gd.trackTail + 1) & ~1;
  for (; id + 2 < gd.trackHead; id += 2) {
    const a = id & mask, b = (id + 2) & mask;
    const ax = gd.trackX[a], az = gd.trackZ[a], bx = gd.trackX[b], bz = gd.trackZ[b];
    if (az < z0 - reach) break;
    if (bz > z1 + reach) continue;
    if (Math.max(ax, bx) + reach < x0 || Math.min(ax, bx) - reach > x1) continue;
    mix(gd, ax); mix(gd, az); mix(gd, bx); mix(gd, bz);
    mix(gd, gd.trackY[a]); mix(gd, gd.trackY[(id + 1) & mask]); mix(gd, gd.trackY[b]);
    mix(gd, gd.trackFlags[a] & gd.trackFlags[b] & TRACK_BRIDGE);
    mix(gd, gd.trackHalfW[a]); mix(gd, gd.trackHalfW[b]);
    mix(gd, gd.trackBankL[a]); mix(gd, gd.trackBankL[b]); mix(gd, gd.trackBankR[a]); mix(gd, gd.trackBankR[b]);
    mix(gd, gd.trackDry[a]); mix(gd, gd.trackGrassL[a]); mix(gd, gd.trackGrassR[a]);
  }
}

// -> gd.keyA, gd.keyB
export function blockKey(gd, balance, bx, bz) {
  const x0 = bx * BLOCK - TEXEL / 2, z0 = bz * BLOCK - TEXEL / 2, side = (BLOCK_TEXELS + 1) * TEXEL;
  startKey(gd, bx, bz, 1);
  keyRoad(gd, balance, x0, z0, x0 + side, z0 + side);
  collectOverlaps(gd, balance, x0, z0, x0 + side, z0 + side);
  keyFeatures(gd, balance, x0, z0, x0 + side, z0 + side);
  for (let k = 0; k < gd.ovPadN; k++) {
    const q = gd.ovPad[k];
    mix(gd, gd.padX[q]); mix(gd, gd.padZ[q]); mix(gd, gd.padY[q]); mix(gd, gd.padR[q]);
  }
  // the vegetation patches scatterTrees lists for the block
  const cap = balance.features.vegCap, ox = bx * BLOCK, oz = bz * BLOCK;
  for (let id = Math.max(0, gd.vegHead - cap); id < gd.vegHead; id++) {
    const v = id & (cap - 1), reach = gd.vegR[v] * BLOB_REACH;
    if (gd.vegX[v] + reach < ox || gd.vegX[v] - reach > ox + BLOCK) continue;
    if (gd.vegZ[v] + reach < oz || gd.vegZ[v] - reach > oz + BLOCK) continue;
    mix(gd, gd.vegKind[v]); mix(gd, gd.vegX[v]); mix(gd, gd.vegZ[v]); mix(gd, gd.vegR[v]);
    mix(gd, gd.vegType[v]); mix(gd, gd.vegDensity[v]); mix(gd, gd.vegKey[v]);
  }
}

export function farKey(gd, balance, bx, bz) {
  const size = FAR_TEXELS * FAR_TEXEL;
  const x0 = bx * size + FAR_TEXEL / 2, z0 = bz * size + FAR_TEXEL / 2, side = (FAR_TEXELS - 1) * FAR_TEXEL;
  startKey(gd, bx, bz, 2);
  collectOverlaps(gd, balance, x0, z0, x0 + side, z0 + side);
  keyFeatures(gd, balance, x0, z0, x0 + side, z0 + side);
}
