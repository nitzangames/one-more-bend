// The recipe features the mockup scenes are built from: ridge lines, basins, free-standing wall offsets,
// lifted props and open clearings. In a file of its own for the same reason as recipes.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import * as E from '../src/enums.js';
import { emitProps } from '../src/logic/place.js';
import { ensureRoad } from '../src/logic/road.js';
import { bakeBlock, terrainHeightAt } from '../src/logic/terrain.js';
import { grow, MASK, roadOnly } from './helpers.js';

const RC = E.RC_A_DAWN, FAR = 600; // m right of scene A's anchor: nothing authored out there, no road

// Scene A alone, edited by `change`, generated as far as its own scenery.
function sceneA(change) {
  const b = structuredClone(balance), rec = b.recipes[RC];
  rec.ridges = []; rec.basins = []; rec.lakes = []; rec.clears = []; rec.blobs = []; rec.trees = [];
  change(rec);
  validate(b);
  const gd = roadOnly(1, b);
  while (gd.genPrologue < 2) grow(gd, b);
  return { gd, b };
}

// World position of an anchor-frame point of the first scene (never mirrored or scaled).
function at(gd, x, z) {
  const h = gd.instHeading[0];
  return [gd.instAnchorX[0] + Math.cos(h) * x + Math.sin(h) * z, gd.instAnchorZ[0] + Math.sin(h) * x - Math.cos(h) * z];
}

test('a ridge line stands at its crest heights far from the road, and the road cuts through it', () => {
  const { gd, b } = sceneA((rec) => {
    rec.ridges = [[FAR, -100, 90, FAR, 100, 110, 80], [-250, 0, 200, 250, 0, 200, 80]];
  });
  for (const [z, want] of [[-50, 95], [0, 100], [50, 105]]) {
    const h = terrainHeightAt(gd, b, ...at(gd, FAR, z));
    assert.ok(Math.abs(h - want) < 0.5, `crest ${h} at z ${z}, wanted ${want}`);
  }
  const road = balance.recipes[RC].road.find((p) => Math.hypot(p[0], p[1]) < 2.5);
  const on = terrainHeightAt(gd, b, ...at(gd, road[0], road[1]));
  assert.ok(on < road[2], `ridge over the road: ground ${on}, road ${road[2]}`);
  const beside = terrainHeightAt(gd, b, ...at(gd, road[0] + 14, road[1]));
  assert.ok(beside < road[2] + 12, `no valley: ${beside} m beside a road at ${road[2]}`);
});

test('a basin flattens the natural land towards its level', () => {
  const { gd, b } = sceneA((rec) => { rec.basins = [[FAR, 0, 120, 120, 0, 3, 1]]; });
  for (const x of [FAR - 40, FAR, FAR + 40]) {
    const h = terrainHeightAt(gd, b, ...at(gd, x, 0));
    assert.ok(Math.abs(h - 3) < 0.6, `basin floor ${h}`);
  }
});

test('a free-standing wall keeps its own offsets and height', () => {
  const { gd } = sceneA((rec) => { rec.walls = [[-1, 20, 60, E.WALL_RUBBLE, 1, 3, 0.5]]; });
  for (const [s, offset] of [[21, 1.05], [40, 2], [59, 2.95]]) {
    const id = Math.round((gd.rcAnchorS[RC] + s) / 2), i = id & MASK; // samples are 2 m apart
    assert.equal(gd.wallSegStyle[i * 2], E.WALL_RUBBLE);
    const beyond = -gd.wallSegLat[i * 2] - gd.trackHalfW[i];
    assert.ok(Math.abs(beyond - offset) < 0.15, `wall ${beyond} m beyond the edge at s ${s}`);
    assert.equal(gd.wallSegH[i * 2], 0.5);
  }
});

test('a lifted prop stands that much higher', () => {
  const heights = [0, 5].map((dy) => {
    const { gd } = sceneA((rec) => { rec.props = [[E.PROP_ROCK, E.FRAME_ANCHOR, FAR, 0, 0, 1, dy]]; });
    const [x, z] = at(gd, FAR, 0);
    for (let i = 0; i < gd.pendY.length; i++) {
      if (gd.pendType[i] === E.PROP_ROCK && Math.hypot(gd.pendX[i] - x, gd.pendZ[i] - z) < 1) return gd.pendY[i];
    }
    for (let i = 0; i < gd.propY.length; i++) {
      if (gd.propType[i] === E.PROP_ROCK && Math.hypot(gd.propX[i] - x, gd.propZ[i] - z) < 1) return gd.propY[i];
    }
    return NaN;
  });
  assert.ok(Math.abs(heights[1] - heights[0] - 5) < 0.01, `heights ${heights}`);
});

test('an open clearing removes the woodland but keeps the authored patches', () => {
  const count = (change) => {
    const { gd, b } = sceneA(change);
    const [x, z] = at(gd, FAR, 0);
    let trees = 0;
    for (let bz = Math.floor((z - 40) / 96); bz <= Math.floor((z + 40) / 96); bz++) {
      for (let bx = Math.floor((x - 40) / 96); bx <= Math.floor((x + 40) / 96); bx++) {
        const slot = (bz & 31) * 32 + (bx & 31);
        bakeBlock(gd, b, slot, bx, bz);
        for (let k = 0; k < gd.treeBlockCount[slot]; k++) {
          const i = slot * E.TREES_PER_BLOCK + k;
          if (Math.hypot(gd.treeX[i] - x, gd.treeZ[i] - z) < 30) trees++;
        }
      }
    }
    return trees;
  };
  const patch = [FAR, 0, 30, 1, E.MIX_CONIFER];
  assert.equal(count((rec) => { rec.clears = [[FAR, 0, 120, 1]]; }), 0);
  // (this far from the road the woodland is thinned)
  assert.ok(count((rec) => { rec.clears = [[FAR, 0, 120, 1]]; rec.blobs = [patch]; }) > 5, 'patch cleared away');
  assert.equal(count((rec) => { rec.clears = [[FAR, 0, 120]]; rec.blobs = [patch]; }), 0, 'a plain clearing clears patches too');
});

test('the road out of the last scene is the same for every seed', () => {
  const [one, two] = [1, 2].map((seed) => {
    const gd = roadOnly(seed);
    while (gd.genExit === 0) grow(gd);
    return [gd.genX, gd.genY, gd.genZ, gd.genHeading];
  });
  assert.deepEqual(one, two);
});

test('no prop floats when it is shown, also where later road has cut the land under a scene', () => {
  const cap = balance.props.cap - 1;
  for (const seed of [4, 7]) {
    const gd = roadOnly(seed);
    let checked = 0, shown = 0;
    for (let s = 0; s < 11000; s += 300) {
      while (gd.finalS < s + 2600) ensureRoad(gd, balance, gd.finalZ - 1); // as far ahead as the game keeps it
      gd.carS = s;
      emitProps(gd, balance);
      for (; checked < gd.propHead; checked++) {
        const i = checked & cap;
        let low = Infinity;
        for (const q of balance.props.parts[gd.propType[i]]) low = Math.min(low, (q[1] - q[4] / 2) * gd.propScale[i]);
        const gap = gd.propY[i] + low - terrainHeightAt(gd, balance, gd.propX[i], gd.propZ[i]);
        assert.ok(gap < 0.5, `prop ${gd.propType[i]} floats ${gap.toFixed(1)} m, seed ${seed} s ${gd.propS[i].toFixed(0)}`);
        shown++;
      }
    }
    assert.ok(shown > 200, `only ${shown} props`);
  }
});
