// The two sites' differences: what each may do, and Harmony's overlay attaching without ever
// holding the game up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { MI_COUNT, MI_FULLSCREEN, MI_RECORD } from '../src/enums.js';
import { buildWorld, startGame, tick } from '../src/logic/logic.js';
import { attachHarmony, BADGE_CORNER, HOTKEY, platformOf } from '../src/platform.js';
import { newData } from './helpers.js';

const doc = (content) => ({ querySelector: () => (content === undefined ? null : { content }) });

test('a checkout can do everything, nitzan.games cannot record, Harmony is marked', () => {
  assert.deepEqual(platformOf(doc()), { name: '', harmony: false, record: true });
  assert.deepEqual(platformOf(doc('nitzan')), { name: 'nitzan', harmony: false, record: false });
  assert.deepEqual(platformOf(doc('harmony')), { name: 'harmony', harmony: true, record: true });
});

// a window whose timers run when told to
function fakeWindow() {
  const timers = [], said = [];
  return { timers, said, setTimeout: (fn) => timers.push(fn), console: { info: (...a) => said.push(a.join(' ')) } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('Harmony attaches when its loader arrives, with our hotkey and badge corner', async () => {
  const win = fakeWindow(), heard = {}, log = [];
  attachHarmony(win, () => log.push('open'), () => log.push('close'));
  assert.equal(win.timers.length, 1, 'waiting for the loader, not blocking');
  let asked = null;
  win.PlayHarmony = {
    attach: (options) => {
      asked = options;
      return Promise.resolve({ on: (name, fn) => { heard[name] = fn; }, isOpen: () => false });
    },
  };
  win.timers.shift()();
  await settle();
  assert.deepEqual(asked, { hotkey: { key: HOTKEY }, badgeCorner: BADGE_CORNER });
  assert.deepEqual([HOTKEY, BADGE_CORNER], ['F2', 'top-left']);
  heard.open();
  heard.close();
  assert.deepEqual(log, ['open', 'close']);
});

test('an absent or failing Harmony only means playing without it', async () => {
  const absent = fakeWindow();
  attachHarmony(absent, assert.fail, assert.fail);
  let polls = 0;
  while (absent.timers.length && polls < 1000) { absent.timers.shift()(); polls++; }
  assert.ok(polls > 100 && polls < 1000, `gave up after ${polls} polls`);
  for (const attach of [() => Promise.reject(Object.assign(new Error('no'), { code: 'sdk_unavailable' })), () => { throw new Error('boom'); }]) {
    const win = fakeWindow();
    win.PlayHarmony = { attach };
    attachHarmony(win, assert.fail, assert.fail);
    await settle();
    assert.match(win.said[0], /Harmony is not available/);
  }
});

test('an overlay over the game holds the world still; rows a site cannot offer are stepped over', () => {
  const gd = newData(1);
  buildWorld(gd, balance);
  startGame(gd, balance);
  tick(gd, balance, 1 / 60);
  gd.hold = 1;
  const at = [gd.time, gd.carX, gd.carZ];
  for (let i = 0; i < 30; i++) tick(gd, balance, 1 / 60);
  assert.deepEqual([gd.time, gd.carX, gd.carZ], at);
  gd.hold = 0;
  tick(gd, balance, 1 / 60);
  assert.ok(gd.time > at[0]);

  gd.menuHidden = (1 << MI_RECORD) | (1 << MI_FULLSCREEN);
  gd.inPause = 1;
  tick(gd, balance, 1 / 60);
  const seen = new Set();
  for (let i = 0; i < MI_COUNT; i++) {
    gd.inMenuMove = 1;
    tick(gd, balance, 1 / 60);
    seen.add(gd.menuFocus);
  }
  assert.equal(seen.size, MI_COUNT - 2);
  assert.ok(!seen.has(MI_RECORD) && !seen.has(MI_FULLSCREEN));
  gd.inRecord = 1;
  tick(gd, balance, 1 / 60);
  assert.equal(gd.recording, 0, 'V does nothing where recording cannot work');
});
