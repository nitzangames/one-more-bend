// Trees and bushes for one terrain block. Deterministic from absolute coordinates, the world seed and
// the vegetation patches; needs the block's evaluation grid (gd.eH, gd.eDist, gd.eHW) from terrain.js.
import {
  TREE_JUNIPER, TREE_GORSE, TREE_SPRUCE, TREE_HAWTHORN, TREE_COUNT, VEG_BLOB, VEG_TREE, VEG_CLEAR,
  MIX_BROADLEAF, MIX_CONIFER, MIX_SCRUB, MIX_MIXED,
} from '../enums.js';
import { addFbmGrid, hash3, rand3, smoothstep } from './rng.js';

const BLOCK = 96, TEXEL = 1.5, GRID = 66;
export const BLOB_REACH = 1.5; // a patch never extends beyond this many radii
export const BLOB_RAGGED = 0.32;

// Woodland density (0..1, before recipe patches and clearings) and conifer share noise on a 6 m
// lattice over the block. Block edges are lattice lines, so neighbouring blocks match.
function woodLattices(gd, balance, ox, oz) {
  gd.eWood.fill(0);
  gd.eConifer.fill(0);
  addFbmGrid(gd, gd.eWood, ox, oz, 6, 17, 260, 13.7, -41.3, 4, 1, false);
  addFbmGrid(gd, gd.eConifer, ox, oz, 6, 17, 340, -91.1, 57.3, 3, 1, false);
  const th = balance.trees.woodThreshold;
  for (let e = 0; e < 289; e++) {
    const x = ox + (e % 17) * 6;
    gd.eWood[e] = smoothstep(th - 0.04, th + 0.04, gd.eWood[e] + 0.06 * smoothstep(60, 500, Math.abs(x)));
  }
}

function latticeSample(a, lx, lz) {
  const k = lx >= 16 ? 15 : Math.floor(lx), m = lz >= 16 ? 15 : Math.floor(lz);
  const tx = lx - k, tz = lz - m, w = m * 17 + k;
  return (a[w] * (1 - tx) + a[w + 1] * tx) * (1 - tz) + (a[w + 17] * (1 - tx) + a[w + 18] * tx) * tz;
}

function gridSample(a, gx, gz) {
  const i = gx < 0 ? 0 : gx > GRID - 2 ? GRID - 2 : Math.floor(gx);
  const j = gz < 0 ? 0 : gz > GRID - 2 ? GRID - 2 : Math.floor(gz);
  const tx = gx - i, tz = gz - j, e = j * GRID + i;
  const top = a[e] + (a[e + 1] - a[e]) * tx;
  const bot = a[e + GRID] + (a[e + GRID + 1] - a[e + GRID]) * tx;
  return top + (bot - top) * tz;
}

// where a tree comes from, for the clearings
const FROM_WOODLAND = 0, FROM_PATCH = 1, FROM_AUTHOR = 2;

// A clearing flagged "keeps patches" (vegDensity 1) thins only the random woodland, not authored patches.
function inClearing(gd, x, z, source) {
  for (let k = 0; k < gd.ovVegN; k++) {
    const v = gd.ovVeg[k];
    if (gd.vegKind[v] !== VEG_CLEAR || (source === FROM_PATCH && gd.vegDensity[v] > 0)) continue;
    const dx = x - gd.vegX[v], dz = z - gd.vegZ[v], r = gd.vegR[v];
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

function inBlob(gd, x, z) {
  for (let k = 0; k < gd.ovVegN; k++) {
    const v = gd.ovVeg[k];
    if (gd.vegKind[v] !== VEG_BLOB) continue;
    const dx = x - gd.vegX[v], dz = z - gd.vegZ[v], r = gd.vegR[v];
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

// Adds a tree at (x, z) if the spot allows it. The block's count lives in gd.treeBlockCount[slot].
function addTree(gd, balance, slot, ox, oz, x, z, type, scale, key, source) {
  const n = gd.treeBlockCount[slot];
  if (n >= balance.trees.perBlock) return;
  if (x < ox || x >= ox + BLOCK || z < oz || z >= oz + BLOCK) return;
  const gx = (x - ox) / TEXEL + 0.5, gz = (z - oz) / TEXEL + 0.5;
  const y = gridSample(gd.eH, gx, gz);
  if (y < 0.7) return; // water and wet shore
  const i = Math.min(GRID - 2, Math.max(1, Math.round(gx)));
  const j = Math.min(GRID - 2, Math.max(1, Math.round(gz)));
  const e = j * GRID + i;
  const sx = (gd.eH[e + 1] - gd.eH[e - 1]) / (2 * TEXEL);
  const sz = (gd.eH[e + GRID] - gd.eH[e - GRID]) / (2 * TEXEL);
  if (sx * sx + sz * sz > 0.9) return; // steeper than about 45 deg
  const bush = type === TREE_JUNIPER || type === TREE_GORSE;
  const clear = bush ? balance.trees.bushClear : balance.trees.trunkClear;
  if (gridSample(gd.eDist, gx, gz) < gridSample(gd.eHW, gx, gz) + clear + 0.4) return;
  for (let k = 0; k < gd.ovPadN; k++) {
    const p = gd.ovPad[k];
    const dx = x - gd.padX[p], dz = z - gd.padZ[p], r = gd.padR[p] + 2;
    if (dx * dx + dz * dz < r * r) return;
  }
  if (source !== FROM_AUTHOR && inClearing(gd, x, z, source)) return;
  const t = slot * balance.trees.perBlock + n;
  gd.treeX[t] = x;
  gd.treeY[t] = y - 0.12;
  gd.treeZ[t] = z;
  gd.treeScale[t] = scale;
  gd.treeRot[t] = rand3(key, 3, 1) * Math.PI * 2;
  gd.treeTint[t] = rand3(key, 4, 1);
  gd.treeType[t] = type;
  gd.treeBlockCount[slot] = n + 1;
}

function pickType(balance, mix, r) {
  const w = balance.treeMixes[mix];
  let acc = 0;
  for (let k = 0; k < TREE_COUNT; k++) {
    acc += w[k];
    if (r < acc) return k;
  }
  return TREE_HAWTHORN;
}

function scatterBlob(gd, balance, slot, ox, oz, v, far) {
  const vx = gd.vegX[v], vz = gd.vegZ[v], r = gd.vegR[v], key = gd.vegKey[v];
  const t = balance.trees;
  // a density above 1 closes the crowns up into a wood
  const sp = Math.max(t.blobSpacing * t.denseMin, t.blobSpacing / Math.sqrt(gd.vegDensity[v])) * (far ? t.farSpread : 1);
  const n = Math.ceil(r * BLOB_REACH / sp);
  const gx0 = Math.max(-n, Math.floor((ox - vx) / sp) - 1), gx1 = Math.min(n, Math.ceil((ox + BLOCK - vx) / sp) + 1);
  const gz0 = Math.max(-n, Math.floor((oz - vz) / sp) - 1), gz1 = Math.min(n, Math.ceil((oz + BLOCK - vz) / sp) + 1);
  // four interleaved passes: if the block fills up, the loss is spread instead of cutting one side off
  for (let pass = 0; pass < 4; pass++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      if ((gz & 1) !== (pass >> 1)) continue;
      for (let gx = gx0; gx <= gx1; gx++) {
        if ((gx & 1) !== (pass & 1)) continue;
        const h = hash3(key, gx, gz);
        const x = vx + (gx + (rand3(h, 1, 0) - 0.5) * 0.75) * sp;
        const z = vz + (gz + (rand3(h, 2, 0) - 0.5) * 0.75) * sp;
        // ragged outline, so a wood never reads as a circle
        const ragged = 1 + BLOB_RAGGED * gridSample(gd.nBlob, (x - ox) / TEXEL + 0.5, (z - oz) / TEXEL + 0.5);
        const edge = r * ragged * (0.9 + 0.2 * rand3(h, 5, 0));
        const dx = x - vx, dz = z - vz;
        if (dx * dx + dz * dz > edge * edge) continue;
        const type = pickType(balance, gd.vegType[v], rand3(h, 6, 0));
        addTree(gd, balance, slot, ox, oz, x, z, type, (0.85 + 0.45 * rand3(h, 7, 0)) * (far ? t.farScale : 1) * gd.vegScale[v], h, FROM_PATCH);
      }
    }
  }
}

// A line of spruces along natural crests, so skylines get a silhouette.
function scatterCrest(gd, balance, slot, ox, oz, bx, abz, heightFn) {
  const cx = ox + BLOCK / 2, cz = oz + BLOCK / 2;
  if (Math.abs(cx) < 220 || rand3(gd.seed, bx >> 2, abz >> 2) > 0.55) return;
  const c = heightFn(gd, cx, cz);
  const d2x = heightFn(gd, cx - BLOCK, cz) + heightFn(gd, cx + BLOCK, cz) - 2 * c;
  const d2z = heightFn(gd, cx, cz - BLOCK) + heightFn(gd, cx, cz + BLOCK) - 2 * c;
  if (Math.min(d2x, d2z) > -5) return;
  const alongZ = d2x < d2z;
  for (let k = 0; k < 15; k++) {
    const row = 2 + k * 4; // texel row or column, 6 m apart
    let best = 1, bestH = -1e9;
    for (let i = 1; i < GRID - 1; i++) {
      const h = gd.eH[alongZ ? (row + 1) * GRID + i : i * GRID + row + 1];
      if (h > bestH) { bestH = h; best = i; }
    }
    if (best <= 2 || best >= GRID - 3) continue; // crest is in a neighbouring block
    const key = hash3(gd.seed ^ 0x7e57, bx * 64 + k, abz);
    const a = (best - 0.5) * TEXEL + (rand3(key, 1, 0) - 0.5) * 7;
    const b = (row + 0.5) * TEXEL + (rand3(key, 2, 0) - 0.5) * 3;
    addTree(gd, balance, slot, ox, oz, ox + (alongZ ? a : b), oz + (alongZ ? b : a), TREE_SPRUCE,
      1 + 0.6 * rand3(key, 5, 0), key, FROM_WOODLAND);
  }
}

export function scatterTrees(gd, balance, slot, bx, bz, heightFn) {
  const ox = bx * BLOCK, oz = bz * BLOCK;
  const abz = bz + Math.round(gd.originZ / BLOCK); // block coordinate independent of rebasing
  gd.treeBlockCount[slot] = 0;
  const far = gd.eDist[33 * GRID + 33] > balance.trees.farDist;

  gd.ovVegN = 0;
  const vegCap = balance.features.vegCap;
  for (let id = Math.max(0, gd.vegHead - vegCap); id < gd.vegHead; id++) {
    const v = id & (vegCap - 1);
    const reach = gd.vegR[v] * BLOB_REACH;
    if (gd.vegX[v] + reach < ox || gd.vegX[v] - reach > ox + BLOCK) continue;
    if (gd.vegZ[v] + reach < oz || gd.vegZ[v] - reach > oz + BLOCK) continue;
    gd.ovVeg[gd.ovVegN++] = v;
  }

  woodLattices(gd, balance, ox, oz);
  gd.nBlob.fill(0);
  addFbmGrid(gd, gd.nBlob, ox - TEXEL / 2, oz - TEXEL / 2, TEXEL, GRID, 26, 0, 0, 1, 1, false);

  // authored trees first so the block cap never drops them
  for (let k = 0; k < gd.ovVegN; k++) {
    const v = gd.ovVeg[k];
    if (gd.vegKind[v] === VEG_TREE) {
      addTree(gd, balance, slot, ox, oz, gd.vegX[v], gd.vegZ[v], gd.vegType[v], gd.vegDensity[v], gd.vegKey[v], FROM_AUTHOR);
    }
  }
  for (let k = 0; k < gd.ovVegN; k++) {
    const v = gd.ovVeg[k];
    if (gd.vegKind[v] === VEG_BLOB) scatterBlob(gd, balance, slot, ox, oz, v, far);
  }
  scatterCrest(gd, balance, slot, ox, oz, bx, abz, heightFn);

  const cells = far ? balance.trees.farCells : balance.trees.cells;
  const size = BLOCK / cells, total = cells * cells;
  const off = hash3(gd.seed, bx, abz) % total;
  for (let k = 0; k < total; k++) {
    const c = (k * 37 + off) % total; // scattered visiting order, for the same reason as the blob passes
    const cx = c % cells, cz = (c / cells) | 0;
    const key = hash3(gd.seed ^ 0x51ed, bx * 16 + cx, abz * 16 + cz);
    const x = ox + (cx + 0.12 + 0.76 * rand3(key, 1, 0)) * size;
    const z = oz + (cz + 0.12 + 0.76 * rand3(key, 2, 0)) * size;
    const gx = (x - ox) / TEXEL + 0.5, gz = (z - oz) / TEXEL + 0.5;
    const d = gridSample(gd.eDist, gx, gz);
    let dens = latticeSample(gd.eWood, (x - ox) / 6, (z - oz) / 6);
    dens *= 0.35 + 0.65 * smoothstep(12, 45, d); // keep the roadside fairly open
    const r = rand3(key, 3, 0);
    if (r < dens * 0.95) {
      if (inBlob(gd, x, z)) continue; // the patch already filled this spot
      const conifer = latticeSample(gd.eConifer, (x - ox) / 6, (z - oz) / 6);
      let mix = conifer > 0.08 ? MIX_CONIFER : conifer > -0.1 ? MIX_MIXED : MIX_BROADLEAF;
      if (dens < 0.5 && rand3(key, 4, 0) < 0.5) mix = MIX_SCRUB; // bushy wood edges
      const scale = (0.85 + 0.45 * rand3(key, 7, 0)) * (far ? balance.trees.farScale : 1.05);
      addTree(gd, balance, slot, ox, oz, x, z, pickType(balance, mix, rand3(key, 6, 0)), scale, key, FROM_WOODLAND);
    } else if (r > 0.972) { // lone thorns, gorse and junipers in the open
      const pick = rand3(key, 4, 0);
      const type = pick < 0.35 ? TREE_GORSE : pick < 0.65 ? TREE_JUNIPER : TREE_HAWTHORN;
      addTree(gd, balance, slot, ox, oz, x, z, type, 0.7 + 0.5 * rand3(key, 7, 0), key, FROM_WOODLAND);
    }
  }
}
