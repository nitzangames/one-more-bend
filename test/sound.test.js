// The sound follows the picture, and the synthesiser is well behaved and repeatable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { filmSeek, stepFilm } from '../src/logic/logic.js';
import { soundParams } from '../src/audio/params.js';
import {
  MIX, S_COUNT, S_DELAY, S_DIST, S_ENGINE, S_LOAD, S_RAIN, S_RPM, S_SPEED, S_SPLASHES, S_STRIKES, createSynth,
  renderSynth,
} from '../src/audio/synth.js';
import { newData } from './helpers.js';

const RATE = 16000, BLOCK = 128;

// one parameter vector per film frame, shot by shot as the export collects them
function filmTrack() {
  const gd = newData(1), film = balance.film, shots = [];
  gd.filmExact = 1;
  for (const shot of film.shots) {
    filmSeek(gd, balance, shot.first, 0.5);
    for (let k = -15; k < 0; k++) stepFilm(gd, balance, k / film.fps, 1 / film.fps);
    const track = [];
    for (let f = 0; f < shot.frames; f++) {
      stepFilm(gd, balance, f / film.fps + 1e-9, 1 / film.fps);
      track.push(Float32Array.from(soundParams(gd, balance, new Float32Array(S_COUNT))));
    }
    shots.push(track);
  }
  return shots;
}

test('the film\'s sound follows its picture', () => {
  const shots = filmTrack(), idle = balance.car.idleRpm, red = balance.car.redRpm;
  const rain = shots.map((t) => Math.max(...t.map((p) => p[S_RAIN])));
  assert.ok(rain[0] === 0 && rain[1] === 0 && rain[2] > 0.5 && rain[3] > 0 && rain[4] === 0, String(rain));
  for (const t of shots) {
    for (const p of t) {
      assert.ok(p.every(Number.isFinite));
      assert.ok(p[S_RPM] >= idle * 0.9 && p[S_RPM] <= red * 1.1, `rpm ${p[S_RPM]}`);
      assert.ok(p[S_SPEED] > 3 && p[S_ENGINE] > 0);
    }
  }
  const rose = (t, i) => t[t.length - 1][i] - t[0][i];
  assert.equal(rose(shots[2], S_STRIKES), 1, 'a bolt in shot 3');
  assert.equal(rose(shots[3], S_STRIKES), 1, 'a bolt in shot 4');
  assert.ok(rose(shots[4], S_SPLASHES) >= 1, 'a splash in shot 5');
});

function params(over) {
  const p = new Float32Array(S_COUNT);
  p[S_RPM] = 4000;
  p[S_LOAD] = 0.7;
  p[S_SPEED] = 20;
  p[S_ENGINE] = 1;
  p[S_RAIN] = 0.5;
  p[S_DIST] = 10;
  for (const [i, v] of over) p[i] = v;
  return p;
}

function render(seconds, at) {
  const s = createSynth(RATE), n = Math.ceil((seconds * RATE) / BLOCK) * BLOCK;
  const l = new Float32Array(n), r = new Float32Array(n), send = new Float32Array(n);
  const a = new Float32Array(BLOCK), b = new Float32Array(BLOCK), c = new Float32Array(BLOCK);
  for (let i = 0; i < n; i += BLOCK) {
    renderSynth(s, at(i / RATE), a, b, c, BLOCK);
    l.set(a, i);
    r.set(b, i);
    send.set(c, i);
  }
  return { l, r, send };
}

test('the synthesiser is bounded and gives the same samples twice', () => {
  const at = (t) => params([[S_STRIKES, t > 0.2 ? 1 : 0], [S_SPLASHES, t > 0.5 ? 1 : 0]]);
  const one = render(1.5, at), two = render(1.5, at);
  assert.deepEqual(one.l, two.l);
  assert.deepEqual(one.r, two.r);
  let peak = 0;
  for (const v of one.l) {
    assert.ok(Number.isFinite(v));
    peak = Math.max(peak, Math.abs(v));
  }
  assert.ok(peak > 0.02 && peak <= 1, `peak ${peak}`);
});

test('thunder comes after its delay', () => {
  const kept = { ...MIX };
  for (const key of Object.keys(MIX)) if (!['crack', 'rumble', 'thunderSend'].includes(key)) MIX[key] = 0;
  try {
    const out = render(2, (t) => params([[S_STRIKES, t > 0.1 ? 1 : 0], [S_DELAY, 0.8]]));
    const loud = (from, to) => out.send.subarray(from * RATE, to * RATE).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(loud(0, 0.85) < 1e-4, `early ${loud(0, 0.85)}`);
    assert.ok(loud(0.9, 1.6) > 0.005, `after ${loud(0.9, 1.6)}`);
  } finally {
    Object.assign(MIX, kept);
  }
});
