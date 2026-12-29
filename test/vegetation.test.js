import test from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { TIER_FULL, TIER_LOW, TIER_PHONE, TREE_COUNT, TREE_GORSE, TREE_OAK, TREE_SPRUCE } from '../src/enums.js';
import { forTier } from '../src/logic/device.js';
import { buildTree, FIRST_KIND, KIND_COUNT, LEAF, LOD_MID, LOD_NEAR, VARIANTS, VERT } from '../src/board/treeMesh.js';
import { bladeDensity } from '../src/board/grass.js';
import * as understorey from '../src/board/understorey.js';

const { height, radius } = balance.trees;

test('every tree mesh is finite, within its triangle budget and the size the world expects', () => {
  assert.equal(VARIANTS.length, TREE_COUNT);
  assert.equal(FIRST_KIND[TREE_COUNT - 1] + VARIANTS[TREE_COUNT - 1], KIND_COUNT);
  for (let s = 0; s < TREE_COUNT; s++) {
    for (let v = 0; v < VARIANTS[s]; v++) {
      for (const lod of [LOD_NEAR, LOD_MID]) {
        const { vertices, indices } = buildTree(s, v, lod, height[s], radius[s]);
        const name = `species ${s} variant ${v} lod ${lod}`;
        assert.ok(vertices.every(Number.isFinite), name);
        assert.ok(indices.length / 3 <= (lod === LOD_NEAR ? 12000 : 2000), `${name}: ${indices.length / 3} triangles`);
        const count = vertices.length / VERT;
        assert.ok(indices.every((i) => i < count), name);
        let top = 0, wide = 0;
        for (let i = 0; i < vertices.length; i += VERT) {
          top = Math.max(top, vertices[i + 1]);
          wide = Math.max(wide, Math.hypot(vertices[i], vertices[i + 2]));
          assert.ok(Math.abs(Math.hypot(vertices[i + 3], vertices[i + 4], vertices[i + 5]) - 1) < 1e-3, `${name}: normal`);
          if (vertices[i + 8] === LEAF) assert.ok(vertices[i + 6] > 0 && vertices[i + 6] < 1 && vertices[i + 7] > 0 && vertices[i + 7] < 1, name);
        }
        assert.ok(Math.abs(top - height[s]) < 0.01, `${name}: height ${top}`);
        assert.ok(Math.abs(wide - radius[s] * 1.08) < 0.01, `${name}: radius ${wide}`);
      }
    }
  }
});

test('tree meshes are the same every time they are built', () => {
  const a = buildTree(TREE_OAK, 1, LOD_NEAR, 9, 4.2), b = buildTree(TREE_OAK, 1, LOD_NEAR, 9, 4.2);
  assert.deepEqual(a.vertices, b.vertices);
});

test('blades thin with distance and stop at the end of their tier', () => {
  const b = balance.meadow.blades;
  let last = 1;
  for (let d = 0; d <= b.end + 5; d += 0.5) {
    const k = bladeDensity(b, d);
    assert.ok(k >= 0 && k <= last + 1e-9, `density ${k} at ${d} m`);
    last = k;
  }
  assert.equal(bladeDensity(b, 0), 1);
  assert.equal(bladeDensity(b, b.end + 1), 0);
});

test('every tier keeps the blades that seed heads are picked from, as far as they are seen', () => {
  for (const tier of [TIER_FULL, TIER_PHONE, TIER_LOW]) {
    const b = forTier(balance, tier).meadow.blades;
    assert.ok(b.bands.includes(b.tall) && b.bands.at(-1) === b.tallFar, `tier ${tier}: bands ${b.bands}`);
    assert.ok(b.tallFar < b.tall && b.tallEnd > b.end, `tier ${tier}: reach`);
  }
});

// a block world just big enough for the understorey: flat ground, no road
function world(trees) {
  const n = 1024 * balance.trees.perBlock;
  const gd = {
    treeX: new Float32Array(n), treeZ: new Float32Array(n), treeScale: new Float32Array(n), treeTint: new Float32Array(n),
    treeType: new Uint8Array(n), treeBlockCount: new Uint8Array(1024), blockX: new Int32Array(1024), blockZ: new Int32Array(1024),
    maskNear: new Uint8Array(2048 * 2048 * 4).fill(255), heightNear: new Float32Array(2048 * 2048).fill(5),
    blockHollow: new Uint8Array(1024), worldEpoch: 0, rebaseCount: 0,
  };
  trees.forEach(([x, z, type], i) => {
    gd.treeX[i] = x;
    gd.treeZ[i] = z;
    gd.treeType[i] = type;
    gd.treeScale[i] = 1;
    gd.treeTint[i] = (i * 0.37 + 0.11) % 1;
  });
  gd.treeBlockCount[0] = trees.length;
  return gd;
}

const placed = (u, t) => Array.from(u.scale.subarray(t * understorey.PER_TREE, (t + 1) * understorey.PER_TREE)).filter((s) => s > 0).length;

test('only trees standing in a group gain company, and bushes never do', () => {
  const gd = world([[20, 20, TREE_OAK], [27, 20, TREE_SPRUCE], [23, 26, TREE_OAK], [70, 70, TREE_OAK], [24, 22, TREE_GORSE]]);
  const u = understorey.create(balance);
  understorey.refresh(u, gd, balance, 0);
  assert.equal(placed(u, 0), understorey.PER_TREE);
  assert.equal(placed(u, 3), 0); // alone
  assert.equal(placed(u, 4), 0); // a bush
});

test('no company stands on the road or in the water', () => {
  const trees = [[20, 20, TREE_OAK], [27, 20, TREE_OAK], [23, 26, TREE_OAK]];
  const u = understorey.create(balance);
  const onRoad = world(trees);
  onRoad.maskNear.fill(0);
  understorey.refresh(u, onRoad, balance, 0);
  assert.ok(u.scale.every((s) => s === 0));
  const lake = world(trees);
  lake.heightNear.fill(-1);
  lake.worldEpoch = 1; // worked out again
  understorey.refresh(u, lake, balance, 0);
  assert.ok(u.scale.every((s) => s === 0));
});
