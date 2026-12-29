// Saved data: versions, damage and what is copied in and out of the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { CAM_CHASE, FILM_BAKING, FILM_OFF, QUALITY_AUTO, QUALITY_LOW } from '../src/enums.js';
import { META_VERSION, applyMeta, captureMeta, newMeta, readMeta, writeMeta } from '../src/logic/metaData.js';
import { newData } from './helpers.js';

test('a saved record comes back as it was written', () => {
  const meta = newMeta(balance);
  Object.assign(meta, { seed: 42, s: 1234.5, best: 900, total: 5000, quality: QUALITY_LOW, volume: 0.35, muted: 1, camera: CAM_CHASE, hud: 1, fps: 1 });
  const text = writeMeta(meta);
  assert.equal(JSON.parse(text).v, META_VERSION);
  assert.ok(!('readOnly' in JSON.parse(text)));
  assert.deepEqual(readMeta(text, balance), meta);
});

test('nothing saved or anything unreadable gives the defaults', () => {
  for (const text of [null, '', 'not json', '[]', '5', 'null', '{}', '{"v":0,"seed":9}', '{"v":"1","seed":9}']) {
    assert.deepEqual(readMeta(text, balance), newMeta(balance), String(text));
  }
});

test('a record from a newer game is left alone', () => {
  const meta = readMeta(JSON.stringify({ v: META_VERSION + 1, seed: 9, total: 12 }), balance);
  assert.equal(meta.readOnly, 1);
  assert.equal(meta.seed, balance.defaultSeed);
});

test('a bad value falls back alone and the good ones are kept', () => {
  const meta = readMeta(JSON.stringify({ v: 1, seed: -3, s: 'far', best: 77, total: null, quality: 9, volume: 2, muted: 1, camera: 1.5, hud: 1, fps: 7 }), balance);
  const d = newMeta(balance);
  assert.deepEqual(meta, { ...d, best: 77, muted: 1, hud: 1 });
  assert.equal(readMeta('{"v":1,"quality":3}', balance).quality, QUALITY_AUTO);
});

test('the position is saved from the player\'s own drive only', () => {
  const gd = newData(1);
  const meta = newMeta(balance);
  applyMeta(gd, { ...meta, seed: 7, s: 800, total: 650, volume: 0.5, camera: CAM_CHASE });
  assert.deepEqual([gd.seed, gd.resumeS, gd.totalM, gd.volume, gd.camMode], [7, 800, 650, 0.5, CAM_CHASE]);
  gd.carS = 2000;
  gd.totalM = 1850.4;
  for (const [titleOn, filmActive, filmState] of [[1, 0, FILM_OFF], [0, 1, FILM_OFF], [0, 0, FILM_BAKING]]) {
    Object.assign(gd, { titleOn, filmActive, filmState });
    captureMeta(meta, gd);
    assert.equal(meta.s, balance.startS);
    assert.equal(meta.total, 1850);
  }
  Object.assign(gd, { titleOn: 0, filmActive: 0, filmState: FILM_OFF });
  captureMeta(meta, gd);
  assert.deepEqual([meta.seed, meta.s], [7, 2000]);
});

test('a saved distance beyond what the road is rebuilt to is brought back, not thrown away', () => {
  const max = balance.save.maxS;
  assert.equal(max, 1e6);
  for (const s of ['1000000', '1000001', '25000000', '1e999']) assert.equal(readMeta(`{"v":1,"s":${s}}`, balance).s, max, s);
  assert.equal(readMeta('{"v":1,"s":999999.5}', balance).s, 999999.5);
  for (const s of ['-5', '0', 'null', '"9"']) assert.equal(readMeta(`{"v":1,"s":${s}}`, balance).s, balance.startS, s);
});
