// Where the road meets water: lakes, bridges and lakeside pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import * as E from '../src/enums.js';
import { terrainHeightAt } from '../src/logic/terrain.js';
import { bruteRoad, grow, MASK, needTexel, roadOnly } from './helpers.js';

// Lowest ground on and just beside the road at sample id.
function lowestBeside(gd, id) {
  const i = id & MASK, h = gd.trackHeading[i], hw = gd.trackHalfW[i];
  let low = 1e9;
  for (const lat of [-hw - 5, -hw - 2, 0, hw + 2, hw + 5]) {
    const x = gd.trackX[i] + Math.cos(h) * lat, z = gd.trackZ[i] + Math.sin(h) * lat;
    low = Math.min(low, terrainHeightAt(gd, balance, x, z));
  }
  return low;
}

function onOrBesideBridge(gd, id) {
  for (let k = -3; k <= 3; k++) if (gd.trackFlags[(id + k) & MASK] & E.TRACK_BRIDGE) return true;
  return false;
}

test('lakes are below water at their centres and never reach the road', () => {
  let lakes = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const gd = roadOnly(seed);
    while (gd.finalS < 12000) grow(gd);
    for (let id = 2; id * 2 < 12000; id += 3) {
      if (!onOrBesideBridge(gd, id)) assert.ok(lowestBeside(gd, id) > 0.5, `water at the road, s=${id * 2} seed ${seed}`);
    }
    for (let f = 0; f < Math.min(gd.featHead, balance.features.cap); f++) {
      if (gd.featType[f] !== E.FEAT_LAKE) continue;
      if (bruteRoad(gd, gd.featX[f], gd.featZ[f], 80).d < 30) continue;
      lakes++;
      assert.ok(terrainHeightAt(gd, balance, gd.featX[f], gd.featZ[f]) < 0, `lake ${f} seed ${seed} is dry`);
    }
  }
  assert.ok(lakes >= 4, `only ${lakes} lakes checked`);
});

test('a lake lying across the road floods the land around it but not the road', () => {
  const gd = roadOnly(1);
  while (gd.finalS < 1000) grow(gd);
  const at = 200, i = at & MASK, f = gd.featHead++;
  gd.featType[f] = E.FEAT_LAKE;
  gd.featX[f] = gd.trackX[i];
  gd.featZ[f] = gd.trackZ[i];
  gd.featH[f] = -6;
  gd.featSX[f] = 70;
  gd.featSZ[f] = 70;
  gd.featRot[f] = 0;
  const h = gd.trackHeading[i];
  const offRoad = terrainHeightAt(gd, balance, gd.trackX[i] + Math.cos(h) * 40, gd.trackZ[i] + Math.sin(h) * 40);
  assert.ok(offRoad < 0, `the test lake is not there: ${offRoad}`);
  for (let id = at - 30; id <= at + 30; id++) assert.ok(lowestBeside(gd, id) > 0.5, `flooded at sample ${id}`);
});

// Largest height step between neighbouring texels within 40 m of the bridge from sample a to b.
function steepestStep(gd, a, b) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let id = a; id <= b; id++) {
    const x = gd.trackX[id & MASK], z = gd.trackZ[id & MASK];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const height = (i, j) => {
    needTexel(gd, i, j);
    return gd.heightNear[(j & 2047) * 2048 + (i & 2047)];
  };
  let worst = 0;
  for (let j = Math.floor((z0 - 40) / 1.5); j <= (z1 + 40) / 1.5; j++) {
    for (let i = Math.floor((x0 - 40) / 1.5); i <= (x1 + 40) / 1.5; i++) {
      let near = false; // the box's far corners are open country, not the bridge's embankment
      for (let id = a; id <= b && !near; id++) near = Math.hypot((i + 0.5) * 1.5 - gd.trackX[id & MASK], (j + 0.5) * 1.5 - gd.trackZ[id & MASK]) < 40;
      if (!near) continue;
      const v = height(i, j);
      worst = Math.max(worst, Math.abs(height(i + 1, j) - v), Math.abs(height(i, j + 1) - v));
    }
  }
  return worst;
}

test('over 20 seeds: bridges stand on embankments, decks and lakeside roads stay close above the water', (t) => {
  let bridges = 0, lakeside = 0, worst = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const gd = roadOnly(seed);
    while (gd.finalS < 14000) grow(gd);
    for (let id = 1; id < gd.trackHead; id++) {
      const i = id & MASK, deck = gd.trackFlags[i] & E.TRACK_BRIDGE, y = gd.trackY[i];
      if (deck) assert.ok(y >= 3 && y <= 9.01, `deck ${y} m above the water, s=${id * 2} seed ${seed}`);
      // the first 2.5 km are the authored prologue
      if (gd.trackRecipe[i] === E.RC_LAKESIDE && id * 2 > 2500) {
        lakeside++;
        assert.ok(y >= 4 && y <= 14.01, `lakeside road ${y} m above the water, s=${id * 2} seed ${seed}`);
      }
      if (!deck || gd.trackFlags[(id - 1) & MASK] & E.TRACK_BRIDGE || id * 2 > 13500) continue;
      if (id * 2 < 2500 && seed > 1) continue; // the prologue bridge is the same for every seed
      let end = id;
      while (gd.trackFlags[(end + 1) & MASK] & E.TRACK_BRIDGE) end++;
      const step = steepestStep(gd, id, end);
      assert.ok(step < 2, `${step.toFixed(1)} m between neighbouring texels at the bridge s=${id * 2} seed ${seed}`);
      worst = Math.max(worst, step);
      bridges++;
    }
  }
  t.diagnostic(`${bridges} bridges, steepest ${worst.toFixed(2)} m per 1.5 m texel, ${lakeside} lakeside samples`);
  assert.ok(bridges > 15 && lakeside > 2000, `${bridges} bridges, ${lakeside} lakeside samples`);
});
