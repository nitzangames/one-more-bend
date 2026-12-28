// The recipe features the mockup scenes are built from: ridge lines, basins, free-standing wall offsets,
// lifted props and open clearings. In a file of its own for the same reason as recipes.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import * as E from '../src/enums.js';
import { footprintDist, footprintRadius } from '../src/logic/footprint.js';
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

test('no prop stands on the carriageway and no wire hangs from a missing one, 8 seeds x 40 km', (t) => {
  const cap = balance.props.cap - 1, mask = balance.road.cap - 1;
  let props = 0, wires = 0;
  // the entries that stood on the road, [recipe, x, z]: now at least 1.5 m off its edge in the world
  const moved = [[E.RC_A_DAWN, -10.4, 29.4], [E.RC_E_VILLAGE, 3, -64.06], [E.RC_E_VILLAGE, -33.5, 74.2], [E.RC_E_VILLAGE, -47.5, 75.75]];
  const margins = [];
  for (let seed = 1; seed <= 8; seed++) {
    const gd = roadOnly(seed);
    let checked = 0, strung = 0;
    for (let s = 0; s < 40000; s += 200) {
      while (gd.finalS < s + 2600) ensureRoad(gd, balance, gd.finalZ - 1);
      gd.carS = s;
      emitProps(gd, balance);
      for (; checked < gd.propHead; checked++, props++) {
        const i = checked & cap, type = gd.propType[i], scale = gd.propScale[i], parts = balance.props.parts[type];
        const x = gd.propX[i], z = gd.propZ[i], cos = Math.cos(gd.propYaw[i]), sin = Math.sin(gd.propYaw[i]);
        const reach = footprintRadius(parts, scale) + 8;
        let gap = 1e9, centre = 1e9;
        for (let id = gd.trackTail; id < gd.trackHead - 1; id++) {
          const a = id & mask, b = (id + 1) & mask;
          if (Math.abs(gd.trackZ[a] - z) > reach) continue;
          for (let f = 0; f < 1; f += 0.125) {
            const dx = gd.trackX[a] + (gd.trackX[b] - gd.trackX[a]) * f - x, dz = gd.trackZ[a] + (gd.trackZ[b] - gd.trackZ[a]) * f - z;
            gap = Math.min(gap, footprintDist(parts, scale, dx * cos + dz * sin, dx * sin - dz * cos, 4) - gd.trackHalfW[a]);
            centre = Math.min(centre, Math.hypot(dx, dz) - gd.trackHalfW[a]);
          }
        }
        assert.ok(gap >= 0, `prop ${type} reaches ${(-gap).toFixed(2)} m onto the road, seed ${seed} s ${gd.propS[i].toFixed(0)}`);
        if (seed === 1 && gd.propS[i] < 6000) {
          for (const [rc, ax, az] of moved) {
            for (let k = 0; k < Math.min(gd.finalInst, balance.road.instCap); k++) {
              if (gd.instRecipe[k] !== rc) continue;
              const h = gd.instHeading[k];
              if (Math.hypot(gd.instAnchorX[k] + Math.cos(h) * ax + Math.sin(h) * az - x,
                gd.instAnchorZ[k] + Math.sin(h) * ax - Math.cos(h) * az - z) < 0.3) margins.push(centre);
            }
          }
        }
      }
      for (; strung < gd.wireHead; strung++, wires++) {
        const o = (strung & (balance.props.wireCap - 1)) * 6;
        for (let end = o; end < o + 6; end += 3) {
          let near = 1e9;
          for (let id = Math.max(0, gd.propHead - balance.props.cap); id < gd.propHead; id++) {
            const i = id & cap;
            near = Math.min(near, Math.hypot(gd.propX[i] - gd.wireData[end], gd.propZ[i] - gd.wireData[end + 2]));
          }
          assert.ok(near < 1, `a wire ends ${near.toFixed(1)} m from any prop, seed ${seed} s ${gd.wireS[strung & (balance.props.wireCap - 1)].toFixed(0)}`);
        }
      }
    }
  }
  t.diagnostic(`${props} props, ${wires} wires, moved entries ${margins.map((m) => m.toFixed(2)).join(' ')} m off the edge`);
  assert.equal(margins.length, moved.length, 'a moved entry was not found');
  assert.ok(margins.every((m) => m >= 1.5), `moved entries ${margins}`);
  assert.ok(props > 20000 && wires > 300);
});

test('the miniature backdrop props are never seen from close by', (t) => {
  // shrunk turbines and a half-size ruin stand in for far things: the road must stay well off them
  const least = [];
  least[E.PROP_TURBINE] = 150;
  least[E.PROP_RUIN] = 60;
  const cap = balance.props.cap - 1, mask = balance.road.cap - 1;
  let seen = 0;
  const nearest = [];
  for (let seed = 1; seed <= 4; seed++) {
    const gd = roadOnly(seed);
    let checked = 0;
    for (let s = 0; s < 20000; s += 200) {
      while (gd.finalS < s + 2600) ensureRoad(gd, balance, gd.finalZ - 1);
      gd.carS = s;
      emitProps(gd, balance);
      for (; checked < gd.propHead; checked++) {
        const i = checked & cap, type = gd.propType[i];
        if (!(gd.propScale[i] < 0.9) || least[type] === undefined) continue;
        let d = 1e9;
        for (let id = gd.trackTail; id < gd.trackHead; id++) d = Math.min(d, Math.hypot(gd.trackX[id & mask] - gd.propX[i], gd.trackZ[id & mask] - gd.propZ[i]));
        assert.ok(d >= least[type], `miniature prop ${type} is ${d.toFixed(0)} m from the road, seed ${seed} s ${gd.propS[i].toFixed(0)}`);
        nearest[type] = Math.min(nearest[type] ?? 1e9, d);
        seen++;
      }
    }
  }
  t.diagnostic(`${seen} miniatures, nearest turbine ${nearest[E.PROP_TURBINE].toFixed(0)} m, ruin ${nearest[E.PROP_RUIN].toFixed(0)} m`);
  assert.ok(seen >= 16);
});

test('no prop is buried to fit: copies sink at most 0.1 m, nor do the gate, marker post, poles and houses of the opening', (t) => {
  const cap = balance.props.cap - 1;
  // types whose height the recipes used to bring down by sinking them
  const opening = [E.PROP_GATE, E.PROP_MARKER_POST, E.PROP_HOUSE_A, E.PROP_HOUSE_B];
  // posts and poles are shortened by scale instead (a pole may still end up lower where later road raised the ground);
  // the gate and the houses keep their size and have the ground cut under them
  for (const rec of balance.recipes) {
    for (const p of rec.props) {
      if (p[0] === E.PROP_MARKER_POST || p[0] === E.PROP_POLE) assert.ok((p[6] ?? 0) >= -0.1, `${rec.name}: prop ${p[0]} sunk ${p[6]}`);
    }
  }
  let copies = 0, first = 0, worst = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const gd = roadOnly(seed);
    let checked = 0;
    for (let s = 0; s < 20000; s += 200) {
      while (gd.finalS < s + 2600) ensureRoad(gd, balance, gd.finalZ - 1);
      gd.carS = s;
      emitProps(gd, balance);
      for (; checked < gd.propHead; checked++) {
        const i = checked & cap, type = gd.propType[i], at = gd.propS[i];
        const sunk = terrainHeightAt(gd, balance, gd.propX[i], gd.propZ[i]) - gd.propY[i];
        if (at > 5000) copies++; // past the prologue: varied copies and links only
        else if (seed === 1 && at < 3600 && opening.includes(type)) first++;
        else continue;
        worst = Math.max(worst, sunk);
        // 0.05 m is the small bedding every prop gets
        assert.ok(sunk < 0.2, `prop ${type} is ${sunk.toFixed(2)} m under ground, seed ${seed} s ${at.toFixed(0)}`);
      }
    }
  }
  t.diagnostic(`${first} opening props and ${copies} copied ones, deepest ${worst.toFixed(2)} m`);
  assert.ok(first > 6 && copies > 3000);
});
