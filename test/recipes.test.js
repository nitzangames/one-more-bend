// Recipe data handled by the road generator. In a file (and so a process) of its own: generating with a
// cloned balance leaves V8's hot paths polymorphic, which skews world.test.js's allocation measurement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, validate } from '../src/balance.js';
import * as E from '../src/enums.js';
import { grow, MASK, roadOnly } from './helpers.js';

test('a recipe with many surface keys does not leak its surface into the next piece', () => {
  const b = structuredClone(balance);
  b.recipes[E.RC_A_DAWN].keys = Array.from({ length: 9 }, (_, k) => [-200 + k * 20, E.MOOD_DAWN, 60, 0.9, 0.7, 0.2, 0, 0.75]);
  validate(b);
  const gd = roadOnly(1, b);
  while (gd.genPrologue < 2) grow(gd, b);
  let id = 0;
  while (gd.trackRecipe[id & MASK] !== E.RC_LINK) id++;
  const wet = gd.trackSurf[((id + 100) & MASK) * E.SURF_STRIDE + E.SURF_WET];
  assert.ok(Math.abs(wet - b.recipes[E.RC_LINK].keys[0][3]) < 1e-3, `link wetness ${wet}`);
});
