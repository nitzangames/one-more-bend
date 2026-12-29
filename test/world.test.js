// World logic: road generator, terrain, scatter, walls and streaming.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { balance, validate } from '../src/balance.js';
import * as E from '../src/enums.js';
import { rand3 } from '../src/logic/rng.js';
import { ensureRoad, sampleAtS, trackQuery, trackQueryFull, roadSurfaceHeight } from '../src/logic/road.js';
import { bakeBlock, bakeFarBlock, sampleHeight, terrainHeightAt } from '../src/logic/terrain.js';
import { buildWallChunk } from '../src/logic/walls.js';
import { bakeItems, beginRoad, placeCar, placeRoad, rebase, tickStream } from '../src/logic/stream.js';
import { beginWorld, warp } from '../src/logic/logic.js';
import { bakedHeight, bruteRoad, grow, MASK, newData, roadOnly, world } from './helpers.js';

const DEG = Math.PI / 180;

function prologueEnd(gd) {
  while (gd.genPrologue < balance.prologue.length) grow(gd);
  grow(gd); // the next piece completes the last scene
  return gd.finalS;
}

test('validate accepts the balance and rejects broken configs', () => {
  validate(balance);
  const broken = [
    (b) => { b.road.cap = 5000; },
    (b) => { b.recipes[0].road[3][2] += 9; },
    (b) => { b.recipes[5].road.splice(3, 2); },
    (b) => { b.recipes[2].keys[0][1] = 99; },
    (b) => { b.recipes[1].walls[0][0] = 0; },
    (b) => { b.weights = b.weights.map((w, i) => (i === 0 ? 1 : 0)); },
    (b) => { b.prologue[1] = E.RC_LINK; },
    (b) => { b.walls.maxStones = 100; },
    (b) => { b.terrain.rebaseDist = 10000; },
    (b) => { b.recipes[8].road = b.recipes[8].road.map((p) => [p[0] + 3, p[1], p[2], p[3], p[4], p[5]]); },
    (b) => { b.prologueHeadingDeg[0] = -40; }, // recipe A would be clamped and leave its scenery behind
    (b) => { b.trees.farDist = b.terrain.conformReach + 35; },
    (b) => { b.trees.cells = 9; },
    (b) => { b.recipes[0].keys = Array.from({ length: 65 }, (_, k) => [k, 0, 0, 0, 0, 0, 0, 0]); },
    (b) => { b.recipes[8].waterClear = [14, 4]; },
    (b) => { b.recipes[0].props.push([E.PROP_ROCK, E.FRAME_ANCHOR, 0, 8, 0, 1]); }, // a rock on the road
  ];
  for (let i = 0; i < broken.length; i++) {
    const b = structuredClone(balance);
    broken[i](b);
    assert.throws(() => validate(b), /balance invalid/, `mutation ${i}`);
  }
});

test('road over 60 km and 5 seeds: advances north, stays near the axis, within grade and radius limits', (t) => {
  // scenes A to E follow the roads measured in the mockup video: steeper and kinked more sharply than
  // anything the generator makes up
  let maxX = 0, maxGrade = 0, minRadius = 1e9, maxSceneGrade = 0, minSceneRadius = 1e9, maxHead = 0, minY = 1e9, maxY = -1e9;
  let maxLinkGrade = 0; // the generated links between recipes are gentler than the recipes themselves
  const seen = new Set();
  for (let seed = 1; seed <= 5; seed++) {
    const gd = roadOnly(seed);
    let next = 0, lastZ = 1e9, lastH = 0, lastY = 0;
    while (next * 2 < 60000) {
      grow(gd);
      for (; next < gd.trackHead; next++) {
        const i = next & MASK, x = gd.trackX[i], z = gd.trackZ[i] + gd.originZ, h = gd.trackHeading[i], y = gd.trackY[i];
        assert.ok(z < lastZ, `z not monotonic at s=${next * 2} seed ${seed}`);
        assert.ok(Number.isFinite(x + y + h + gd.trackPitch[i] + gd.trackCurv[i]));
        if (next > 0) {
          const scene = balance.prologue.includes(gd.trackRecipe[i]);
          const grade = Math.abs(y - lastY) / 2;
          let d = h - lastH;
          d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
          const radius = 2 / Math.max(Math.abs(d), 1e-9);
          if (gd.trackRecipe[i] === E.RC_LINK) maxLinkGrade = Math.max(maxLinkGrade, grade);
          if (scene) {
            maxSceneGrade = Math.max(maxSceneGrade, grade);
            minSceneRadius = Math.min(minSceneRadius, radius);
          } else {
            maxGrade = Math.max(maxGrade, grade);
            minRadius = Math.min(minRadius, radius);
          }
        }
        maxX = Math.max(maxX, Math.abs(x));
        maxHead = Math.max(maxHead, Math.abs(h));
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        seen.add(gd.trackRecipe[i]);
        lastZ = z; lastH = h; lastY = y;
      }
      if (gd.trackHead - gd.trackTail > 6000) gd.trackTail = gd.trackHead - 4000;
    }
    assert.equal(gd.overflow, 0, `overflow, seed ${seed}`);
  }
  t.diagnostic(`scenes: grade ${(maxSceneGrade * 100).toFixed(1)}%  radius ${minSceneRadius.toFixed(1)}`);
  t.diagnostic(`max |x| ${maxX.toFixed(0)}  grade ${(maxGrade * 100).toFixed(1)}%  radius ${minRadius.toFixed(1)}  link grade ${(maxLinkGrade * 100).toFixed(1)}%  heading ${(maxHead / DEG).toFixed(1)}  y ${minY.toFixed(1)}..${maxY.toFixed(1)}`);
  assert.ok(maxX < 900, `|x| ${maxX}`);
  assert.ok(maxGrade <= 0.16, `grade ${maxGrade}`);
  assert.ok(maxLinkGrade > 0 && maxLinkGrade <= 0.12, `link grade ${maxLinkGrade}`);
  assert.ok(minRadius >= 18, `radius ${minRadius}`);
  assert.ok(maxSceneGrade <= 0.27, `scene grade ${maxSceneGrade}`);
  assert.ok(minSceneRadius >= 12, `scene radius ${minSceneRadius}`);
  assert.ok(maxHead <= 75 * DEG, `heading ${maxHead / DEG}`);
  assert.ok(minY >= balance.road.yMin - 0.1 && maxY <= balance.road.yMax + 0.1, `y ${minY}..${maxY}`);
  assert.equal(seen.size, E.RC_COUNT, 'every recipe shows up');
});

test('prologue is unmodified, in order, with the scene heights and the bridge', () => {
  const gd = roadOnly(3);
  prologueEnd(gd);
  const order = [];
  for (let i = 0; i < gd.finalInst; i++) {
    if (gd.instRecipe[i] !== E.RC_LINK) {
      order.push(gd.instRecipe[i]);
      assert.equal(gd.instMirror[i], 0);
      assert.equal(gd.instVaried[i], 0);
    }
  }
  assert.deepEqual(order.slice(0, 4), balance.prologue);
  let bridge = 0;
  for (let id = 0; id < gd.trackHead; id++) {
    if (!(gd.trackFlags[id & MASK] & E.TRACK_BRIDGE) || gd.trackRecipe[id & MASK] !== E.RC_B_LAKE_BRIDGE) continue;
    bridge++;
    const deck = gd.trackY[id & MASK]; // m above the lake
    assert.ok(deck > 3 && deck < 5, `deck height ${deck}`);
  }
  assert.ok(bridge >= 10 && bridge <= 13, `bridge samples ${bridge}`);
  const moods = Array.from(gd.moodKeyId.slice(0, 5));
  assert.deepEqual(moods, [E.MOOD_DAWN, E.MOOD_GREY, E.MOOD_STORM, E.MOOD_RAIN, E.MOOD_SUNRISE]);
});

test('terrain never pokes through the road (prologue + 5 km)', (t) => {
  const gd = newData(1);
  beginWorld(gd, balance);
  const end = prologueEnd(gd) + 5000;
  while (gd.finalS < end) grow(gd);
  let worst = -1e9, checked = 0;
  for (let id = 0; id * 2 < end; id++) {
    const i = id & MASK;
    let bridge = false;
    for (let k = -3; k <= 3; k++) if (gd.trackFlags[(id + k) & MASK] & E.TRACK_BRIDGE) bridge = true;
    if (bridge) continue;
    const hw = gd.trackHalfW[i], h = gd.trackHeading[i];
    const lats = [-hw - 1, -hw, -hw / 2, 0, hw / 2, hw, hw + 1];
    for (let k = id % 2; k < lats.length; k += 2) { // alternate offsets along the road
      const lat = lats[k];
      const x = gd.trackX[i] + Math.cos(h) * lat, z = gd.trackZ[i] + Math.sin(h) * lat;
      const across = Math.min(1, Math.abs(lat) / hw);
      const surface = gd.trackY[i] + balance.road.crown * (1 - across * across);
      const over = bakedHeight(gd, x, z) - surface;
      if (over > worst) worst = over;
      checked++;
    }
  }
  t.diagnostic(`${checked} points, closest terrain is ${(-worst).toFixed(3)} m under the road`);
  assert.ok(worst < 0, `terrain ${worst} m above the road`);
});

test('no building pad is left standing in a lake', () => {
  let pads = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const gd = roadOnly(seed);
    while (gd.finalS < 15000) grow(gd);
    for (let p = 0; p < Math.min(gd.padHead, balance.props.padCap); p++) {
      if (gd.padR[p] === 0) continue; // given way to the water under a bridge
      // ground just outside the pad's blend must be dry land too
      const r = gd.padR[p] + balance.props.padBlend + 1;
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        const h = terrainHeightAt(gd, balance, gd.padX[p] + Math.cos(a) * r, gd.padZ[p] + Math.sin(a) * r);
        assert.ok(h > 0, `water beside pad ${p}, seed ${seed}`);
      }
      pads++;
    }
  }
  assert.ok(pads > 10, `only ${pads} pads`);
});

test('near and far height windows agree away from the road', (t) => {
  const gd = world();
  let worst = 0, checked = 0;
  for (let gz = -30; gz <= 30; gz++) {
    for (let gx = -30; gx <= 30; gx++) {
      const ix = Math.floor(gd.carX / 48) + gx, iz = Math.floor(gd.carZ / 48) + gz;
      const x = (ix + 0.5) * 48, z = (iz + 0.5) * 48;
      if (Math.abs(x - gd.carX) > 1400 || Math.abs(z - gd.carZ) > 1400 || bruteRoad(gd, x, z, 140).d < 130) continue;
      let skip = false;
      for (let f = 0; f < gd.featHead; f++) {
        if (gd.featType[f] === E.FEAT_STREAM && Math.hypot(x - gd.featX[f], z - gd.featZ[f]) < gd.featSX[f] + 100) skip = true;
      }
      for (let p = 0; p < gd.padHead; p++) if (Math.hypot(x - gd.padX[p], z - gd.padZ[p]) < gd.padR[p] + 8) skip = true;
      if (skip) continue;
      const far = gd.heightFar[(iz & 511) * 512 + (ix & 511)];
      worst = Math.max(worst, Math.abs(far - sampleHeight(gd, balance, x, z)));
      checked++;
    }
  }
  t.diagnostic(`${checked} points, worst difference ${worst.toFixed(3)} m`);
  assert.ok(checked > 1000);
  assert.ok(worst < 1);
});

test('block edges are seamless: every texel is a pure function of position', () => {
  const gd = world();
  const blocks = [];
  for (let s = 0; s < 3000; s += 170) {
    sampleAtS(gd, balance, s);
    blocks.push([Math.floor(gd.qX / 96), Math.floor(gd.qZ / 96)]);
  }
  for (let f = 0; f < gd.featHead; f++) blocks.push([Math.floor(gd.featX[f] / 96) + 1, Math.floor(gd.featZ[f] / 96)]);
  let checked = 0;
  for (const [bx, bz] of blocks) {
    const slot = (bz & 31) * 32 + (bx & 31);
    if (gd.blockX[slot] !== bx || gd.blockZ[slot] !== bz) continue;
    for (let k = 0; k < 64; k += 3) {
      for (const [i, j] of [[0, k], [63, k], [k, 0], [k, 63]]) {
        const ix = bx * 64 + i, iz = bz * 64 + j;
        const at = (iz & 2047) * 2048 + (ix & 2047);
        const exact = terrainHeightAt(gd, balance, (ix + 0.5) * 1.5, (iz + 0.5) * 1.5);
        assert.equal(gd.heightNear[at], Math.fround(exact), `block ${bx},${bz} texel ${i},${j}`);
        checked++;
      }
    }
    // masks continue across the east edge
    const next = (bz & 31) * 32 + ((bx + 1) & 31);
    if (gd.blockX[next] !== bx + 1) continue;
    for (let j = 0; j < 64; j++) {
      const row = ((bz * 64 + j) & 2047) * 2048;
      const a = (row + ((bx * 64 + 63) & 2047)) * 4, b = (row + ((bx * 64 + 64) & 2047)) * 4;
      assert.ok(Math.abs(gd.maskNear[a] - gd.maskNear[b]) <= 11, 'road distance mask jumps');
      // a small patch has a steep edge of its own: the step across the block edge is no steeper than beside it
      const beside = Math.max(Math.abs(gd.maskNear[a + 2] - gd.maskNear[a - 2]), Math.abs(gd.maskNear[b + 2] - gd.maskNear[b + 6]));
      assert.ok(Math.abs(gd.maskNear[a + 2] - gd.maskNear[b + 2]) <= Math.max(70, beside + 40), 'woodland mask jumps');
    }
  }
  assert.ok(checked > 1000);
});

test('trees keep clear of road, water, pads and cliffs', (t) => {
  const gd = world();
  let total = 0;
  for (const s of [balance.startS, 6500]) {
    if (s !== balance.startS) warp(gd, balance, s);
    let closest = 1e9;
    for (let slot = 0; slot < 1024; slot++) {
      assert.ok(gd.treeBlockCount[slot] <= E.TREES_PER_BLOCK);
      for (let k = 0; k < gd.treeBlockCount[slot]; k++) {
        const i = slot * E.TREES_PER_BLOCK + k;
        const x = gd.treeX[i], z = gd.treeZ[i], type = gd.treeType[i];
        total++;
        assert.ok(type < E.TREE_COUNT && gd.treeScale[i] > 0.3);
        assert.ok(x >= gd.blockX[slot] * 96 - 0.01 && x <= (gd.blockX[slot] + 1) * 96 + 0.01);
        assert.ok(gd.treeY[i] > 0.4, 'tree in water');
        const road = bruteRoad(gd, x, z, 20);
        const bush = type === E.TREE_JUNIPER || type === E.TREE_GORSE;
        const margin = road.d - road.halfW - (bush ? balance.trees.bushClear : balance.trees.trunkClear);
        closest = Math.min(closest, margin);
        for (let p = 0; p < gd.padHead; p++) assert.ok(Math.hypot(x - gd.padX[p], z - gd.padZ[p]) > gd.padR[p], 'tree on a pad');
        // (the outermost blocks have no baked neighbour to difference against)
        const inner = Math.abs(x - gd.carX) < 1400 && Math.abs(z - gd.carZ) < 1400;
        if (inner && k % 7 === 0) {
          const gx = (sampleHeight(gd, balance, x + 1.5, z) - sampleHeight(gd, balance, x - 1.5, z)) / 3;
          const gz = (sampleHeight(gd, balance, x, z + 1.5) - sampleHeight(gd, balance, x, z - 1.5)) / 3;
          assert.ok(Math.hypot(gx, gz) < 1.2, `tree on a slope of ${Math.hypot(gx, gz)}`);
        }
      }
    }
    assert.ok(closest >= 0, `tree ${-closest} m inside the road clearance`);
  }
  t.diagnostic(`${total} trees`);
  assert.ok(total > 20000);
});

test('distant woodland is thinned, so natural woodland is never cut off by the block cap', (t) => {
  const gd = world();
  let far = 0, capped = 0, blocks = 0;
  for (let slot = 0; slot < 1024; slot++) {
    const bx = gd.blockX[slot], bz = gd.blockZ[slot], n = gd.treeBlockCount[slot];
    let patch = false; // an authored wood may be denser than a block can hold
    for (let v = 0; v < gd.vegHead; v++) {
      if (gd.vegKind[v] !== E.VEG_BLOB) continue;
      const x = Math.max(bx * 96, Math.min(gd.vegX[v], bx * 96 + 96)), z = Math.max(bz * 96, Math.min(gd.vegZ[v], bz * 96 + 96));
      if (Math.hypot(x - gd.vegX[v], z - gd.vegZ[v]) < gd.vegR[v] * 1.5) patch = true;
    }
    const distant = bruteRoad(gd, (bx + 0.5) * 96, (bz + 0.5) * 96, 140).d > balance.trees.farDist + 5;
    blocks++;
    if (distant) far++;
    if (n >= E.TREES_PER_BLOCK) capped++;
    if (patch) continue;
    assert.ok(n < E.TREES_PER_BLOCK, `natural woodland fills block ${bx},${bz}`);
    // the coarse grid plus at most a line of 15 crest spruces
    if (distant) assert.ok(n <= balance.trees.farCells ** 2 + 15, `distant block ${bx},${bz} holds ${n} trees`);
  }
  t.diagnostic(`${far} of ${blocks} blocks are distant, ${capped} are full`);
  assert.ok(far > 500 && capped < blocks / 100);
});

test('no wall stone stands in the lane, over 20 seeds', (t) => {
  const max = balance.walls.maxStones;
  let stones = 0, merlonChunks = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const gd = roadOnly(seed);
    for (let chunk = 0; chunk * 16 < 14000; chunk++) {
      while (gd.finalS < chunk * 16 + 120) grow(gd);
      let parapet = false; // every chunk at or beside a parapet, and a sample of the rest
      for (let id = Math.max(0, chunk * 8 - 8); id < chunk * 8 + 16; id++) {
        const j = (id & MASK) * 2;
        if (gd.wallSegStyle[j] === E.WALL_PARAPET || gd.wallSegStyle[j + 1] === E.WALL_PARAPET) parapet = true;
      }
      if (!parapet && chunk % 5) continue;
      if (parapet) merlonChunks++;
      buildWallChunk(gd, balance, chunk);
      const slot = chunk & (balance.walls.chunks - 1);
      for (let k = 0; k < gd.stoneCount[slot]; k++) {
        const o = (slot * max + k) * 8;
        trackQuery(gd, balance, gd.stoneData[o], gd.stoneData[o + 2], chunk * 8 + 4);
        assert.ok(gd.qDist >= gd.trackHalfW[gd.qIdx & MASK], `stone ${gd.qLat.toFixed(2)} m from the centre at s=${gd.qS.toFixed(1)} seed ${seed}`);
        stones++;
      }
    }
  }
  t.diagnostic(`${stones} stones, ${merlonChunks} chunks at parapets`);
  assert.ok(merlonChunks > 100);
});

test('stones fit their chunk and stand on their wall line', (t) => {
  const gd = world();
  const max = balance.walls.maxStones;
  let stones = 0, fullest = 0, metres = 0;
  for (let slot = 0; slot < balance.walls.chunks; slot++) {
    const n = gd.stoneCount[slot], chunk = gd.chunkId[slot];
    assert.ok(n <= max);
    fullest = Math.max(fullest, n);
    if (chunk < 0) continue;
    for (let id = chunk * 8; id < chunk * 8 + 8; id++) {
      for (let side = 0; side < 2; side++) if (gd.wallSegStyle[(id & MASK) * 2 + side]) metres += 2;
    }
    for (let k = 0; k < n; k++) {
      const o = (slot * max + k) * 8;
      const x = gd.stoneData[o], y = gd.stoneData[o + 1], z = gd.stoneData[o + 2];
      trackQuery(gd, balance, x, z, chunk * 8 + 4);
      const side = gd.qLat < 0 ? 0 : 1, at = gd.qS / 2;
      let off = 1e9;
      for (let id = Math.floor(at) - 1; id <= Math.floor(at) + 2; id++) {
        const j = (id & MASK) * 2 + side;
        if (gd.wallSegStyle[j]) off = Math.min(off, Math.abs(Math.abs(gd.qLat) - Math.abs(gd.wallSegLat[j])));
      }
      assert.ok(off < 0.45, `stone ${off} m off its wall (s=${gd.qS.toFixed(1)})`);
      const road = gd.trackY[gd.qIdx & MASK];
      assert.ok(y > road - 1.2 && y < road + 2.2, `stone at height ${y - road} from the road`);
      const style = Math.floor(gd.stoneData[o + 7] / 2);
      assert.ok(style > E.WALL_NONE && style < E.WALL_STYLE_COUNT);
      stones++;
    }
  }
  t.diagnostic(`${stones} stones, fullest chunk ${fullest}/${max}, ${(stones / metres).toFixed(1)} per metre of wall`);
  assert.ok(stones > 10000);
  assert.equal(gd.overflow, 0);
});

test('same seed gives the same world, another seed differs after the prologue', () => {
  const a = world(5), b = world(5), c = world(6);
  const same = (x, y) => Buffer.from(x.buffer).equals(Buffer.from(y.buffer));
  for (const name of ['trackX', 'trackY', 'trackZ', 'heightNear', 'maskNear', 'heightFar', 'treeX', 'treeType', 'stoneData', 'propX']) {
    assert.ok(same(a[name], b[name]), name);
  }
  for (const gd of [a, c]) while (gd.finalS < 9000) grow(gd);
  for (let id = 0; id < 1500; id++) assert.equal(a.trackX[id], c.trackX[id], 'prologue differs between seeds');
  let differ = false;
  for (let id = 1500; id < 4500; id++) if (Math.abs(a.trackX[id] - c.trackX[id]) > 5) differ = true;
  assert.ok(differ, 'seeds give the same road');
});

test('warp gives the same road as driving there', () => {
  const a = roadOnly(2), b = world(2);
  while (a.finalS < 9000) grow(a);
  warp(b, balance, 7000);
  assert.ok(Math.abs(b.carS - 7000) < 0.01);
  sampleAtS(b, balance, 7000);
  const x = b.qX, z = b.qZ + b.originZ;
  sampleAtS(a, balance, 7000);
  assert.ok(Math.abs(a.qX - x) < 0.01 && Math.abs(a.qZ + a.originZ - z) < 0.01);
  warp(b, balance, 100);
  assert.equal(b.carS, 100);
  assert.equal(b.trackTail, 0);
});

test('trackQuery agrees with brute force; roadSurfaceHeight follows the deck', () => {
  const gd = world();
  for (let k = 0; k < 600; k++) {
    const id = 50 + Math.floor(rand3(9, k, 1) * 1500), i = id & MASK;
    const h = gd.trackHeading[i], lat = (rand3(9, k, 2) - 0.5) * 30;
    const x = gd.trackX[i] + Math.cos(h) * lat, z = gd.trackZ[i] + Math.sin(h) * lat;
    const brute = bruteRoad(gd, x, z, 80);
    const hint = k % 10 === 0 ? 0 : id + Math.floor((rand3(9, k, 3) - 0.5) * 120);
    trackQuery(gd, balance, x, z, hint);
    assert.ok(Math.abs(gd.qDist - brute.d) < 1e-3, `query ${gd.qDist} brute ${brute.d} (point ${k})`);
    assert.ok(Math.abs(Math.abs(gd.qLat) - brute.d) < 0.05);
    assert.equal(Math.sign(gd.qLat) || 1, brute.d < 0.01 ? Math.sign(gd.qLat) || 1 : Math.sign(lat));
    trackQueryFull(gd, balance, x, z);
    assert.ok(Math.abs(gd.qDist - brute.d) < 1e-3);
  }
  for (let id = 100; id < 1500; id += 37) {
    const i = id & MASK;
    const y = roadSurfaceHeight(gd, balance, gd.trackX[i], gd.trackZ[i]);
    assert.ok(Math.abs(y - gd.trackY[i] - balance.road.crown) < 0.01, `surface at ${id * 2}`);
  }
});

test('rebase moves positions without changing any height', () => {
  const gd = world();
  const points = [], before = [];
  for (let k = 0; k < 300; k++) {
    const x = gd.carX + (rand3(4, k, 1) - 0.5) * (k < 200 ? 1800 : 9000);
    const z = gd.carZ + (rand3(4, k, 2) - 0.5) * (k < 200 ? 1800 : 9000);
    points.push([x, z]);
    before.push(sampleHeight(gd, balance, x, z), terrainHeightAt(gd, balance, x, z));
  }
  const carZ = gd.carZ, originZ = gd.originZ;
  rebase(gd, balance, 12288);
  assert.equal(gd.carZ, carZ + 12288);
  assert.equal(gd.originZ, originZ - 12288);
  points.forEach(([x, z], k) => {
    assert.ok(Math.abs(sampleHeight(gd, balance, x, z + 12288) - before[k * 2]) < 0.01, `sampled ${k}`);
    assert.ok(Math.abs(terrainHeightAt(gd, balance, x, z + 12288) - before[k * 2 + 1]) < 0.01, `exact ${k}`);
  });
  compareRebake(gd);
});

// Re-bakes the near and far blocks under the car and expects the same heights.
function compareRebake(gd) {
  const bx = Math.floor(gd.carX / 96), bz = Math.floor(gd.carZ / 96), slot = (bz & 31) * 32 + (bx & 31);
  assert.equal(gd.blockX[slot], bx);
  assert.equal(gd.blockZ[slot], bz);
  const rows = [];
  for (let j = 0; j < 64; j++) {
    const row = ((bz * 64 + j) & 2047) * 2048 + ((bx * 64) & 2047);
    rows.push(gd.heightNear.slice(row, row + 64));
  }
  bakeBlock(gd, balance, slot, bx, bz);
  for (let j = 0; j < 64; j++) {
    const row = ((bz * 64 + j) & 2047) * 2048 + ((bx * 64) & 2047);
    for (let i = 0; i < 64; i++) assert.ok(Math.abs(gd.heightNear[row + i] - rows[j][i]) < 0.01, 'near height changed');
  }
  const fx = Math.floor(gd.carX / 1536), fz = Math.floor(gd.carZ / 1536), far = (fz & 15) * 16 + (fx & 15);
  if (gd.farBlockX[far] !== fx || gd.farBlockZ[far] !== fz || gd.farBlockStale[far]) return;
  const copy = gd.heightFar.slice();
  bakeFarBlock(gd, balance, far, fx, fz);
  for (let i = 0; i < copy.length; i++) assert.ok(Math.abs(gd.heightFar[i] - copy[i]) < 0.01, 'far height changed');
}

test('streaming: 30 km at 45 m/s with rebases, nothing near is ever stale', (t) => {
  const gd = world();
  const start = gd.carS, step = 45 / 60, max = balance.walls.maxStones;
  let ticks = 0, rebases = 0, props = 0;
  for (let s = start; s < start + 30000; s += step, ticks++) {
    placeCar(gd, balance, s);
    tickStream(gd, balance);
    const cx = gd.carX, cz = gd.carZ;
    for (let bz = Math.floor((cz - 1100) / 96); bz <= Math.floor((cz + 1100) / 96); bz++) {
      const dz = Math.max(bz * 96 - cz, 0, cz - (bz + 1) * 96);
      for (let bx = Math.floor((cx - 1100) / 96); bx <= Math.floor((cx + 1100) / 96); bx++) {
        const dx = Math.max(bx * 96 - cx, 0, cx - (bx + 1) * 96);
        if (dx * dx + dz * dz > 1100 * 1100) continue;
        const slot = (bz & 31) * 32 + (bx & 31);
        if (gd.blockX[slot] !== bx || gd.blockZ[slot] !== bz || gd.blockStale[slot]) {
          assert.fail(`stale block ${Math.sqrt(dx * dx + dz * dz).toFixed(0)} m away at s=${s.toFixed(0)}`);
        }
      }
    }
    for (let c = Math.max(0, Math.floor((s - 100) / 16)); c <= Math.floor((s + 600) / 16); c++) {
      if (gd.chunkId[c & 127] !== c) assert.fail(`wall chunk missing at ${c * 16 - s} m, s=${s.toFixed(0)}`);
    }
    if (ticks % 60 === 0) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          const bx = Math.floor(cx / 1536) + dx, bz = Math.floor(cz / 1536) + dz, slot = (bz & 15) * 16 + (bx & 15);
          assert.ok(gd.farBlockX[slot] === bx && gd.farBlockZ[slot] === bz, `far block missing at s=${s.toFixed(0)}`);
        }
      }
      for (let c = 0; c < balance.walls.chunks; c++) assert.ok(gd.stoneCount[c] <= max);
      assert.ok(Number.isFinite(cx + cz + gd.carY));
      assert.ok(Math.abs(cz) <= balance.terrain.rebaseDist + 1);
      assert.ok(gd.propHead - gd.propTail <= balance.props.cap);
      assert.ok(gd.trackHead - gd.trackTail <= balance.road.cap);
      assert.equal(gd.overflow, 0);
      props = Math.max(props, gd.propHead - gd.propTail);
    }
    if (ticks % 4000 === 0) {
      assert.ok(gd.heightNear.every(Number.isFinite) && gd.heightFar.every(Number.isFinite), 'NaN height');
      assert.ok(gd.stoneData.every(Number.isFinite) && gd.treeX.every(Number.isFinite) && gd.propY.every(Number.isFinite));
    }
    if (gd.rebaseCount !== rebases) {
      rebases = gd.rebaseCount;
      compareRebake(gd);
    }
  }
  t.diagnostic(`${ticks} ticks, ${rebases} rebases, ${gd.instHead} road pieces, up to ${props} live props`);
  assert.ok(rebases >= 1);
});

test('tickStream allocates next to nothing', (t) => {
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc');
  const gd = world();
  let s = gd.carS;
  const drive = () => {
    s += 0.75;
    placeCar(gd, balance, s);
    tickStream(gd, balance);
  };
  for (let i = 0; i < 6000; i++) drive();
  // retained: what survives a collection
  gc();
  const kept = process.memoryUsage().heapUsed;
  for (let i = 0; i < 2000; i++) drive();
  gc();
  const retained = process.memoryUsage().heapUsed - kept;
  // garbage: heap growth between collections while driving, then while parked. Nothing here allocates
  // objects; the few KB per driving tick are V8 boxing doubles at calls it does not inline.
  const garbage = (step) => {
    let sum = 0, last = process.memoryUsage().heapUsed;
    for (let i = 0; i < 2000; i++) {
      step();
      const now = process.memoryUsage().heapUsed;
      if (now > last) sum += now - last;
      last = now;
    }
    return sum / 2000;
  };
  const moving = garbage(drive);
  for (let i = 0; i < 3000; i++) tickStream(gd, balance);
  const parked = garbage(() => tickStream(gd, balance));
  t.diagnostic(`retained ${(retained / 1024).toFixed(0)} KB over 2000 ticks; per tick ${(moving / 1024).toFixed(1)} KB driving, ${parked.toFixed(0)} B parked`);
  assert.ok(retained < 512 * 1024, `retained ${retained}`);
  assert.ok(moving < 8 * 1024, `driving garbage ${moving} B/tick`);
  assert.ok(parked < 1024, `parked garbage ${parked} B/tick`);
});

test('no building pad leaves a rock face beside the road', (t) => {
  // seeds 1, 2, 10 and 11 had pillars standing up to 40 m high where a later road cut under a pad
  let worst = 0, at = '', checked = 0;
  for (const seed of [1, 2, 10, 11]) {
    const gd = roadOnly(seed);
    for (let id = 1; id * 2 < 34000; id++) {
      while (gd.finalS < id * 2 + 800) grow(gd); // the roads that follow have cut what they cut
      const i = id & MASK;
      let bridge = false;
      for (let k = -12; k <= 12; k++) if (gd.trackFlags[(id + k) & MASK] & E.TRACK_BRIDGE) bridge = true;
      if (bridge) continue;
      const h = gd.trackHeading[i], hw = gd.trackHalfW[i];
      for (let side = -1; side <= 1; side += 2) {
        let last = 0;
        for (let off = hw + 0.5; off <= 12; off += 1.5) {
          const y = bakedHeight(gd, gd.trackX[i] + Math.cos(h) * side * off, gd.trackZ[i] + Math.sin(h) * side * off);
          if (off > hw + 0.5 && Math.abs(y - last) > worst) { worst = Math.abs(y - last); at = `s=${id * 2} seed ${seed}`; }
          last = y;
          checked++;
        }
      }
    }
  }
  t.diagnostic(`${checked} heights, steepest ${worst.toFixed(2)} m per 1.5 m (${at})`);
  assert.ok(worst <= 2, `${worst.toFixed(1)} m step per 1.5 m beside the road at ${at}`);
});

test('every copy of a bridge scene keeps its lakes, so no bridge stands over dry ground', (t) => {
  // seeds 1 and 3 each had a copy whose lake was left out for the sake of a building pad beside it
  let copies = 0, pads = 0;
  for (const seed of [1, 3]) {
    const gd = roadOnly(seed);
    while (gd.finalS < 34000) {
      const feats = gd.featHead, inst = gd.finalInst;
      grow(gd);
      const rc = gd.instRecipe[inst & (balance.road.instCap - 1)];
      if (gd.finalInst !== inst + 1 || balance.recipes[rc].bridges.length === 0) continue;
      let lakes = 0;
      for (let id = feats; id < gd.featHead; id++) if (gd.featType[id & (balance.features.cap - 1)] === E.FEAT_LAKE) lakes++;
      assert.equal(lakes, balance.recipes[rc].lakes.length, `a lake is missing, seed ${seed} s ${gd.finalS.toFixed(0)}`);
      copies++;
    }
    for (let p = 0; p < Math.min(gd.padHead, balance.props.padCap); p++) if (gd.padR[p] === 0) pads++;
  }
  t.diagnostic(`${copies} bridge scenes, ${pads} pads given up`);
  assert.ok(copies >= 5);
});

test('a long way built in steps behind the loading message is the same road', () => {
  const a = newData(2), b = newData(2);
  placeRoad(a, balance, 9000);
  beginRoad(b, balance, 9000);
  const seen = [];
  for (let i = 0; b.roadPending && i < 100; i++) seen.push(bakeItems(b, balance, 4));
  assert.ok(seen.length > 5, 'the drive was not spread over ticks');
  assert.ok(seen.every((v, i) => v >= 0 && v < 1 && (i === 0 || v >= seen[i - 1])), `progress ${seen.map((v) => v.toFixed(3))}`);
  for (const key of ['trackHead', 'trackTail', 'finalS', 'originZ', 'carX', 'carZ', 'propCount', 'pendHead']) assert.equal(b[key], a[key], key);
  assert.deepEqual(b.trackX, a.trackX);
  assert.deepEqual(b.trackLimR, a.trackLimR);
});
