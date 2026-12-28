// Render-only company for trees that stand in a group: up to four smaller crowns beside each, so a
// wood reads as one canopy. Worked out once when a block of trees appears and kept until the block
// slot is reused. Deterministic from each tree's tint, so nothing moves when it is worked out again.
import { TREE_BIRCH, TREE_GORSE, TREE_HAWTHORN, TREE_JUNIPER, TREE_OAK, TREE_SPRUCE } from '../enums.js';
import { sampleHeight } from '../logic/terrain.js';

export const PER_TREE = 4;
const SLOTS = 1024;

// the species that keep a tree of each kind company
const COMPANY = [];
COMPANY[TREE_OAK] = [TREE_OAK, TREE_HAWTHORN, TREE_OAK, TREE_BIRCH];
COMPANY[TREE_BIRCH] = [TREE_BIRCH]; // a loose stand: the light shows through
// mostly broadleaves lower than the spruce, so its spire stays clear
COMPANY[TREE_SPRUCE] = [TREE_OAK, TREE_SPRUCE, TREE_OAK, TREE_HAWTHORN];
COMPANY[TREE_HAWTHORN] = [TREE_HAWTHORN, TREE_GORSE, TREE_HAWTHORN, TREE_OAK];

export function create(balance) {
  const n = SLOTS * balance.trees.perBlock * PER_TREE;
  return {
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), scale: new Float32Array(n), tint: new Float32Array(n),
    type: new Uint8Array(n),
    // what each slot was worked out from
    blockX: new Int32Array(SLOTS), blockZ: new Int32Array(SLOTS), trees: new Int32Array(SLOTS).fill(-1),
    epoch: new Int32Array(SLOTS), rebase: new Int32Array(SLOTS),
  };
}

// road distance in metres from the terrain mask; unbaked ground counts as far from the road
function roadDistance(gd, x, z) {
  const ix = Math.floor(x / 1.5) & 2047, iz = Math.floor(z / 1.5) & 2047;
  return gd.maskNear[(iz * 2048 + ix) * 4] / 255 * 40;
}

export function refresh(u, gd, balance, slot) {
  const count = gd.treeBlockCount[slot];
  if (u.trees[slot] === count && u.blockX[slot] === gd.blockX[slot] && u.blockZ[slot] === gd.blockZ[slot]
    && u.epoch[slot] === gd.worldEpoch && u.rebase[slot] === gd.rebaseCount) return;
  u.trees[slot] = count;
  u.blockX[slot] = gd.blockX[slot];
  u.blockZ[slot] = gd.blockZ[slot];
  u.epoch[slot] = gd.worldEpoch;
  u.rebase[slot] = gd.rebaseCount;

  const rule = balance.understorey, per = balance.trees.perBlock, start = slot * per;
  u.scale.fill(0, start * PER_TREE, (start + per) * PER_TREE);
  for (let t = start; t < start + count; t++) {
    const type = gd.treeType[t];
    if (type === TREE_JUNIPER || type === TREE_GORSE) continue;
    const x = gd.treeX[t], z = gd.treeZ[t];
    // a handful of birches stays a light group, only a real birch wood closes up
    const need = type === TREE_BIRCH ? rule.birchNeighbours : rule.neighbours;
    let near = 0;
    for (let o = start; o < start + count && near < need; o++) {
      if (o === t || gd.treeType[o] === TREE_JUNIPER || gd.treeType[o] === TREE_GORSE) continue;
      const dx = gd.treeX[o] - x, dz = gd.treeZ[o] - z;
      if (dx * dx + dz * dz < rule.neighbourReach * rule.neighbourReach) near++;
    }
    if (near < need) continue;
    const tint = gd.treeTint[t], scale = gd.treeScale[t];
    for (let k = 0; k < rule.count; k++) {
      const a = tint * 40 + k * 1.73;
      const off = (rule.spread[0] + (rule.spread[1] - rule.spread[0]) * ((tint * 13 + k * 0.37) % 1)) * Math.max(scale, 0.6);
      const ux = x + Math.cos(a) * off, uz = z + Math.sin(a) * off;
      const kind = COMPANY[type][k];
      const size = scale * (rule.size[0] + (rule.size[1] - rule.size[0]) * ((tint * 29 + k * 0.5) % 1));
      // never so near a road that it hides it from a distance
      if (roadDistance(gd, ux, uz) < Math.max(rule.roadGap, balance.trees.radius[kind] * size + rule.roadClear + 2.5)) continue;
      const y = sampleHeight(gd, balance, ux, uz);
      if (y < 0.7) continue; // water and wet shore
      const at = t * PER_TREE + k;
      u.x[at] = ux;
      u.y[at] = y - 0.25;
      u.z[at] = uz;
      u.scale[at] = size;
      u.tint[at] = (tint * 31 + 0.21 + k * 0.43) % 1;
      u.type[at] = kind;
    }
  }
}
