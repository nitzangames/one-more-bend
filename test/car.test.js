// Car physics, autopilot, gearbox, walls and reset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { resetCar, placeOnRoad, tickCar } from '../src/logic/car.js';
import { emitProps } from '../src/logic/place.js';
import { ensureRoad } from '../src/logic/road.js';
import { tickRoad } from '../src/logic/stream.js';
import { rand3 } from '../src/logic/rng.js';
import { sampleAtS } from '../src/logic/samples.js';
import { carOnRoad, drive, hold, MASK, openPlain, setSpeed, slipDeg, straightRoad } from './helpers.js';

const DT = 1 / 60;

test('the autopilot drives 60 km over 3 seeds without touching a wall', (t) => {
  for (let seed = 1; seed <= 3; seed++) {
    const gd = carOnRoad(seed);
    gd.autopilot = 1;
    const from = gd.carS, resets = gd.cutCount;
    let time = 0;
    while (gd.carS < from + 20000 && time < 4000) {
      drive(gd, DT);
      time += DT;
      assert.equal(gd.carScrape, 0, `scrape at s=${gd.carS.toFixed(0)} seed ${seed}`);
    }
    const average = (gd.carS - from) / time;
    t.diagnostic(`seed ${seed}: average ${average.toFixed(1)} m/s`);
    assert.ok(average > 11 && average < 22, `average ${average}`);
    assert.equal(gd.cutCount, resets, 'the autopilot had to reset the car');
  }
});

// Controls that change at random every half second or so.
function mash(gd, tick, seed) {
  const k = Math.floor(tick / 30);
  gd.ctlThrottle = rand3(seed, k, 1) < 0.65 ? 1 : 0;
  gd.ctlBrake = rand3(seed, k, 2) < 0.2 ? 1 : 0;
  gd.ctlSteer = rand3(seed, k, 3) * 2 - 1;
  gd.ctlHandbrake = rand3(seed, k, 4) < 0.12 ? 1 : 0;
}

test('ten minutes of random input: finite, inside the walls, no drift outlasts letting go', (t) => {
  const gd = carOnRoad(2);
  // well along the road: at its open end a random driver stands against the stop for most of the run
  placeOnRoad(gd, balance, 600);
  let maxRate = 0, maxSpeed = 0, maxSlip = 0, scraped = 0, reversed = 0, checked = 0, hitAt = 0;
  for (let i = 0; i < 36000; i++) {
    // long pulls of full throttle now and then, to reach the top gears
    mash(gd, i, 5);
    // every 15 s the wheel and handbrake are let go for 3 s
    const free = i % 900 - 720;
    if (free >= 0) { gd.ctlSteer = 0; gd.ctlHandbrake = 0; }
    if (i % 6000 < 1200) { gd.ctlThrottle = 1; gd.ctlBrake = 0; gd.ctlHandbrake = 0; gd.ctlSteer *= 0.05; }
    drive(gd, DT);
    // 1.5 s from letting go, or from the last wall touch since (a brush too light to count as a hit
    // still shoves the car sideways for a few ticks)
    if (gd.carHit > 0 || gd.carScrape > 0) hitAt = i;
    if (free >= 90 && i - hitAt >= 90 && gd.carSpeed > 3) {
      assert.ok(slipDeg(gd) < 5, `still sliding ${slipDeg(gd).toFixed(1)} deg at tick ${i}, ${(free * DT).toFixed(1)} s after letting go`);
      checked++;
    }
    const id = gd.carTrackIdx & MASK;
    for (const v of [gd.carX, gd.carY, gd.carZ, gd.carHeading, gd.carPitch, gd.carRoll, gd.carSpeed, gd.carLatV,
      gd.carYawRate, gd.carRpm, gd.wheelY[0], gd.wheelSpin[3], gd.wheelWater[2]]) assert.ok(Number.isFinite(v), `NaN at tick ${i}`);
    const lim = gd.carLat > 0 ? gd.trackLimR : gd.trackLimL, t01 = gd.carS / 2 - gd.carTrackIdx;
    assert.ok(Math.abs(gd.carLat) <= lim[id] + (lim[(id + 1) & MASK] - lim[id]) * t01 + 0.05, `outside the walls at tick ${i}: ${gd.carLat}`);
    assert.ok(gd.carRpm >= 900 && gd.carRpm <= 7500);
    assert.ok(gd.carGear === -1 || (gd.carGear >= 1 && gd.carGear <= 6));
    maxRate = Math.max(maxRate, Math.abs(gd.carYawRate));
    maxSpeed = Math.max(maxSpeed, Math.abs(gd.carSpeed));
    maxSlip = Math.max(maxSlip, gd.carSlip);
    if (gd.carScrape > 0) scraped++;
    if (gd.carGear < 0) reversed++;
  }
  t.diagnostic(`max speed ${maxSpeed.toFixed(1)}, yaw rate ${maxRate.toFixed(2)}, slip ${maxSlip.toFixed(2)}, scraping ${scraped} ticks, reverse ${reversed}`);
  assert.ok(maxSpeed > 25 && maxSpeed < 46);
  assert.ok(maxRate < 2.6);
  assert.ok(checked > 1000, `only ${checked} free ticks were on the move`);
});

// Ways to get the tail out, each from a given speed.
const PROVOCATIONS = [
  ['W+D', [0, 40, 80, 150], [0.75, 1.5, 3], (gd, d) => hold(gd, d, 1, 1)],
  ['handbrake tap with throttle', [30, 70, 130], [0.3, 0.5, 1], (gd, d) => hold(gd, d, 1, 1, 1)],
  ['handbrake turn', [50, 100], [1], (gd, d) => hold(gd, d, 0, 1, 1)],
  ['flick', [60, 100], [0.3, 0.5], (gd, d) => { hold(gd, d, 1, 1); hold(gd, d, 1, -1); }],
];

test('let go of the wheel and any slide is gone within 1.5 s, throttle held or not', (t) => {
  let worst = 0, sharpest = 0;
  for (const wet of [0, 0.9]) {
    for (const [name, speeds, lengths, provoke] of PROVOCATIONS) {
      for (const kmh of speeds) {
        for (const d of lengths) {
          for (const throttle of [1, 0]) {
            const gd = openPlain(wet);
            setSpeed(gd, kmh);
            provoke(gd, d);
            sharpest = Math.max(sharpest, slipDeg(gd));
            let last = 0;
            hold(gd, 5, throttle, 0, 0, 0, (at) => { if (slipDeg(gd) >= 5) last = at; });
            worst = Math.max(worst, last);
            assert.ok(last < 1.5, `${name} ${d} s from ${kmh} km/h, wet ${wet}, throttle ${throttle}: sliding ${last.toFixed(2)} s after letting go`);
          }
        }
      }
    }
  }
  t.diagnostic(`worst recovery ${worst.toFixed(2)} s, sharpest slide ${sharpest.toFixed(0)} deg`);
  assert.ok(sharpest > 25, 'nothing here got the tail out');
});

test('a handbrake turn swings the tail 50..80 deg and can be caught', (t) => {
  for (const wet of [0, 0.9]) {
    for (const kmh of [50, 72, 100, 130]) {
      const gd = openPlain(wet);
      setSpeed(gd, kmh);
      let turned = 0, last = gd.carHeading;
      const turn = () => {
        turned += Math.atan2(Math.sin(gd.carHeading - last), Math.cos(gd.carHeading - last)) * 180 / Math.PI;
        last = gd.carHeading;
      };
      hold(gd, 1, 0, 1, 1, 0, turn);
      const swung = turned;
      let slid = 0;
      hold(gd, 4, 1, 0, 0, 0, (at) => { turn(); if (slipDeg(gd) >= 5) slid = at; });
      t.diagnostic(`wet ${wet}, ${kmh} km/h: ${swung.toFixed(0)} deg with the handbrake, ${turned.toFixed(0)} in all, caught in ${slid.toFixed(2)} s`);
      assert.ok(swung > 50 && swung < 80, `swung ${swung}`);
      assert.ok(slid < 1.5 && turned < 110, `not caught: ${slid} s, ${turned} deg`);
      assert.ok(gd.carSpeed > 5, 'the turn killed the speed');
    }
  }
});

test('handbrake and wet-dirt throttle slide the tail, and the car gathers itself up', () => {
  const gd = carOnRoad(1);
  placeOnRoad(gd, balance, 400);
  gd.carSpeed = 20;
  gd.carGear = 3;
  let slid = 0;
  for (let i = 0; i < 50; i++) {
    gd.ctlThrottle = 0.5; gd.ctlSteer = 0.6; gd.ctlHandbrake = 1;
    drive(gd, DT);
    slid = Math.max(slid, gd.carSlip);
  }
  assert.ok(slid > 0.15 && slid < 0.75, `slip ${slid}`);
  // keys released, throttle held
  gd.ctlHandbrake = 0; gd.ctlSteer = 0; gd.ctlThrottle = 1;
  for (let i = 0; i < 90; i++) drive(gd, DT);
  assert.ok(gd.carSlip < 0.087, `still sliding ${gd.carSlip}`);
});

test('full throttle and full lock on dry tarmac: under 14 deg of slip, no weave and no spin', (t) => {
  for (const kmh of [0, 20, 36, 50, 60, 80, 100, 140]) {
    const gd = openPlain();
    setSpeed(gd, kmh);
    let peak = 0, sum = 0, count = 0, least = 9, most = -9;
    hold(gd, 10, 1, 1, 0, 0, (at) => {
      // from a crawl the first two seconds are wheel geometry, not sliding
      if (at < 2 && kmh < 36) return;
      peak = Math.max(peak, slipDeg(gd));
      if (at < 1) return;
      sum += gd.carYawRate;
      count++;
      least = Math.min(least, gd.carYawRate);
      most = Math.max(most, gd.carYawRate);
    });
    const mean = sum / count;
    t.diagnostic(`${kmh} km/h: slip to ${peak.toFixed(1)} deg, yaw rate ${least.toFixed(2)}..${most.toFixed(2)}`);
    assert.ok(peak < 14, `from ${kmh} km/h: slip ${peak}`);
    if (kmh >= 72) assert.ok(least > 0.5 * mean && most < 1.6 * mean, 'yaw rate weaves');
  }
});

test('full throttle and lock at low speed steps the tail out and holds it there', (t) => {
  const gd = openPlain();
  setSpeed(gd, 36);
  let peak = 0;
  hold(gd, 5, 1, 1, 0, 0, () => { peak = Math.max(peak, slipDeg(gd)); });
  t.diagnostic(`slip to ${peak.toFixed(1)} deg`);
  assert.ok(peak > 8 && peak < 14);
});

test('0 to 100 km/h takes about 6 s, and the top speed is about 158 km/h', (t) => {
  const gd = openPlain();
  let at100 = 0;
  hold(gd, 60, 1, 0, 0, 0, (at) => { if (!at100 && gd.carSpeed >= 100 / 3.6) at100 = at; });
  t.diagnostic(`0-100 in ${at100.toFixed(2)} s, top ${(gd.carSpeed * 3.6).toFixed(0)} km/h`);
  assert.ok(at100 > 5.4 && at100 < 6.6, `0-100 ${at100}`);
  assert.ok(gd.carSpeed > 42.5 && gd.carSpeed < 45);
});

// On a straight walled road, `out` metres of the way to a wall and `deg` turned towards it.
function byWall(kmh, deg, side, out = 0.3) {
  const gd = straightRoad(4);
  setSpeed(gd, kmh);
  gd.carX += side * (4 - out);
  gd.carHeading = (side * deg * Math.PI) / 180;
  return gd;
}

test('a wall hit rubs off speed and straightens the car, without stopping it', (t) => {
  for (const side of [1, -1]) {
    for (const kmh of [60, 100, 150]) {
      for (const deg of [8, 20, 30, 45]) {
        const gd = byWall(kmh, deg, side);
        const name = `${kmh} km/h at ${deg} deg, side ${side}`;
        let half = 0, slid = 0, least = 1e9;
        hold(gd, 6, 1, 0, 0, 0, (at) => {
          const v = Math.hypot(gd.carSpeed, gd.carLatV) * 3.6;
          least = Math.min(least, v);
          if (at <= 0.5) half = v;
          if (slipDeg(gd) >= 5) slid = at;
          assert.ok(Math.abs(gd.carLat) <= 4.001, `${name}: through the wall`);
        });
        // Coulomb friction keeps about a third of the speed at 45 deg, nearly all of it at 8
        const keep = { 8: 0.88, 20: 0.75, 30: 0.6, 45: 0.33 }[deg];
        assert.ok(half > keep * kmh, `${name}: ${half.toFixed(0)} km/h after 0.5 s`);
        assert.ok(least > 0.3 * kmh, `${name}: dropped to ${least.toFixed(0)} km/h`);
        assert.ok(slid < 1.5, `${name}: sliding after ${slid.toFixed(2)} s`);
        assert.ok(Math.abs(Math.sin(gd.carHeading)) < 0.03 && gd.carSpeed * 3.6 > half, `${name}: not away again`);
      }
    }
  }
  const gd = byWall(100, 45, 1);
  hold(gd, 0.5, 1);
  t.diagnostic(`100 km/h at 45 deg: ${(gd.carSpeed * 3.6).toFixed(0)} km/h half a second later`);
});

test('leaning on a wall never pins the car', (t) => {
  let slowest = 1e9;
  for (const side of [1, -1]) {
    for (const start of [0, 60]) {
      for (const steer of [0.05, 0.3, 0.6, 1]) {
        const gd = byWall(start, 0, side);
        hold(gd, 4, 1, side * steer);
        const v = gd.carSpeed * 3.6;
        slowest = Math.min(slowest, v - start);
        // a clear road gives 63 km/h from rest and 100 from 60: scraping may cost almost none of it
        assert.ok(v > Math.max(55, start + 35), `steer ${steer} into the wall from ${start} km/h: only ${v.toFixed(0)} km/h`);
      }
    }
  }
  t.diagnostic(`slowest gain in 4 s ${slowest.toFixed(0)} km/h`);
});

test('nose first into a wall, driving off or steering away frees the car', () => {
  for (const side of [1, -1]) {
    for (const deg of [30, 60, 80, 90, 100, 120, 150]) {
      for (const away of [0, 0.3, 1, -1]) {
        // away > 0 steers off the wall, < 0 into it; facing back down the road it is on the other hand
        const off = deg > 90 ? side : -side;
        const gd = byWall(0, deg, side);
        let clear = 0;
        // four seconds: steering on can carry the car into the far wall, and it has to leave that too
        hold(gd, 4, 1, off * away, 0, 0, () => { clear = Math.max(clear, 4 - side * gd.carLat); });
        const name = `nose ${deg} deg, side ${side}, steer ${away}`;
        const moved = gd.carOdo; // full lock can bring it round in a circle
        assert.ok(moved > 10 && Math.hypot(gd.carSpeed, gd.carLatV) > 4, `${name}: stuck, ${moved.toFixed(1)} m driven`);
        if (away > 0) assert.ok(clear > 1, `${name}: never left the wall`);
      }
    }
  }
});

test('braking from a stop reverses, and R puts the car back on the road', () => {
  const gd = carOnRoad(1);
  gd.ctlBrake = 1;
  for (let i = 0; i < 90; i++) drive(gd, DT);
  assert.equal(gd.carGear, -1);
  assert.ok(gd.carSpeed < -2);
  gd.ctlBrake = 0; gd.ctlThrottle = 1; gd.ctlSteer = 0.8;
  for (let i = 0; i < 400; i++) drive(gd, DT);
  assert.ok(gd.carGear > 0);
  const cuts = gd.cutCount;
  resetCar(gd, balance);
  sampleAtS(gd, balance, gd.carS);
  assert.ok(Math.hypot(gd.carX - gd.qX, gd.carZ - gd.qZ) < 0.1);
  assert.ok(Math.abs(gd.carHeading - gd.qHeading) < 1e-3);
  assert.equal(gd.carSpeed, 0);
  assert.equal(gd.cutCount, cuts + 1);
});

test('the drivable width closes and opens gradually, never in a step', () => {
  const step = balance.walls.limitSlope * 2 + 1e-4;
  for (const seed of [1, 2, 3]) {
    const gd = carOnRoad(seed);
    let id = gd.trackTail + 1;
    while (id < 5000) {
      ensureRoad(gd, balance, gd.finalZ - 1);
      gd.carS = gd.finalS;
      emitProps(gd, balance);
      // a later piece may still narrow the last few metres of this one
      for (; id < gd.finalS / 2 - 60; id++) {
        for (const lim of [gd.trackLimL, gd.trackLimR]) {
          const d = Math.abs(lim[id & MASK] - lim[(id - 1) & MASK]);
          assert.ok(d <= step, `seed ${seed}: the width steps by ${d.toFixed(2)} m at s=${id * 2}`);
        }
      }
    }
  }
});

test('coming in from the grass where a wall starts, the car is guided across', () => {
  const gd = carOnRoad(1);
  placeOnRoad(gd, balance, 150);
  const h = gd.carHeading;
  gd.carX += Math.cos(h) * 7;
  gd.carZ += Math.sin(h) * 7;
  setSpeed(gd, 60);
  let x = gd.carX, z = gd.carZ, first = true;
  for (let i = 0; i < 600 && gd.carS < 260; i++) {
    tickCar(gd, balance, DT);
    tickRoad(gd, balance);
    const k = gd.carTrackIdx & MASK, th = gd.trackHeading[k];
    const sideways = Math.abs((gd.carX - x) * Math.cos(th) + (gd.carZ - z) * Math.sin(th));
    if (!first) assert.ok(sideways < 0.35, `the car jumps ${sideways.toFixed(2)} m sideways at s=${gd.carS.toFixed(0)}`);
    first = false;
    x = gd.carX;
    z = gd.carZ;
    // hold the speed and the line, so that only the closing width moves the car across
    setSpeed(gd, 60);
  }
  assert.ok(gd.carS > 230, 'the car did not get past the start of the wall');
  assert.ok(Math.abs(gd.carLat) < 5, `not brought in behind the wall: ${gd.carLat}`);
});

// Holds a pedal for some seconds; returns the least and greatest s passed.
function pedal(gd, throttle, brake, seconds) {
  let min = gd.carS, max = gd.carS;
  for (let i = 0; i < seconds / DT; i++) {
    gd.ctlThrottle = throttle;
    gd.ctlBrake = brake;
    gd.ctlSteer = 0;
    tickCar(gd, balance, DT);
    tickRoad(gd, balance);
    min = Math.min(min, gd.carS);
    max = Math.max(max, gd.carS);
  }
  return [min, max];
}

test('at the start of the world the car is brought to a stop, and drives off again', () => {
  const margin = balance.car.endMargin;
  // reversing from the start, and turned round and driven back at speed
  for (const turned of [false, true]) {
    const gd = carOnRoad(1);
    if (turned) {
      placeOnRoad(gd, balance, 120);
      gd.carHeading += Math.PI;
    }
    const [min] = pedal(gd, turned ? 1 : 0, turned ? 0 : 1, 25);
    assert.ok(min > margin - 1.5, `past the end of the road: s=${min.toFixed(1)}`);
    assert.ok(gd.carS < margin + 3, `stopped short at s=${gd.carS.toFixed(1)}`);
    assert.equal(gd.carEnd, -1);
    assert.ok(Math.abs(gd.carSpeed) < 0.3, `still moving at ${gd.carSpeed}`);
    const at = gd.carS;
    pedal(gd, turned ? 0 : 1, turned ? 1 : 0, 4);
    assert.ok(gd.carS > at + 15, `did not get away from the end: ${at} -> ${gd.carS}`);
    assert.equal(gd.carEnd, 0);
  }
});

test('the far end of the road holds the car too', () => {
  const gd = straightRoad(8);
  const end = (gd.trackHead - 1) * 2, margin = balance.car.endMargin;
  placeOnRoad(gd, balance, end - 250);
  setSpeed(gd, 120);
  let max = gd.carS;
  for (let i = 0; i < 20 / DT; i++) {
    gd.ctlThrottle = 1;
    gd.ctlBrake = 0;
    gd.ctlSteer = 0;
    tickCar(gd, balance, DT);
    max = Math.max(max, gd.carS);
  }
  assert.ok(max < end - margin + 1.5, `ran off the end: ${max} of ${end}`);
  assert.ok(gd.carS > end - margin - 3);
  assert.equal(gd.carEnd, 1);
  for (let i = 0; i < 4 / DT; i++) {
    gd.ctlThrottle = 0;
    gd.ctlBrake = 1;
    tickCar(gd, balance, DT);
  }
  assert.ok(gd.carS < end - margin - 12, 'did not reverse away from the far end');
});
