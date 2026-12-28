// Car physics, autopilot, gearbox, walls and reset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { resetCar, placeOnRoad } from '../src/logic/car.js';
import { rand3 } from '../src/logic/rng.js';
import { sampleAtS } from '../src/logic/samples.js';
import { carOnRoad, drive, MASK } from './helpers.js';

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

test('ten minutes of random input: finite, inside the walls, never spinning wildly', (t) => {
  const gd = carOnRoad(2);
  let maxRate = 0, maxSpeed = 0, maxSlip = 0, scraped = 0, reversed = 0;
  for (let i = 0; i < 36000; i++) {
    // long pulls of full throttle now and then, to reach the top gears
    mash(gd, i, 5);
    if (i % 6000 < 1200) { gd.ctlThrottle = 1; gd.ctlBrake = 0; gd.ctlHandbrake = 0; gd.ctlSteer *= 0.05; }
    drive(gd, DT);
    const id = gd.carTrackIdx & MASK;
    for (const v of [gd.carX, gd.carY, gd.carZ, gd.carHeading, gd.carPitch, gd.carRoll, gd.carSpeed, gd.carLatV,
      gd.carYawRate, gd.carRpm, gd.wheelY[0], gd.wheelSpin[3], gd.wheelWater[2]]) assert.ok(Number.isFinite(v), `NaN at tick ${i}`);
    assert.ok(Math.abs(gd.carLat) <= (gd.carLat > 0 ? gd.trackLimR[id] : gd.trackLimL[id]) + 0.05, `outside the walls at tick ${i}: ${gd.carLat}`);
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
  // hand off: the autopilot's steering brings it back without a spin
  gd.ctlHandbrake = 0;
  gd.autopilot = 1;
  for (let i = 0; i < 240; i++) drive(gd, DT);
  assert.ok(gd.carSlip < 0.05, `still sliding ${gd.carSlip}`);
});

// Full lock held on an open plain (walls and verges moved away), traced for 5 s.
function hold(speed, gear, throttle) {
  const gd = carOnRoad(1);
  placeOnRoad(gd, balance, 400);
  gd.trackLimL.fill(1e4);
  gd.trackLimR.fill(1e4);
  gd.trackHalfW.fill(1e4);
  gd.carSpeed = speed;
  gd.carGear = gear;
  const slip = [], rate = [];
  for (let i = 0; i < 300; i++) {
    gd.ctlThrottle = throttle; gd.ctlSteer = 1; gd.ctlHandbrake = 0; gd.ctlBrake = 0;
    drive(gd, DT);
    slip.push(gd.carSlip);
    rate.push(gd.carYawRate);
  }
  return { slip, rate };
}

test('planted at 70..145 km/h: a held key corners at the limit, with no weave and no spin', (t) => {
  for (const [speed, gear] of [[20, 3], [28, 4], [40, 6]]) {
    const { slip, rate } = hold(speed, gear, 0.4);
    const after = rate.slice(60);
    const mean = after.reduce((a, b) => a + b, 0) / after.length;
    t.diagnostic(`${speed} m/s: slip to ${(Math.max(...slip) * 57.3).toFixed(1)} deg, yaw rate ${Math.min(...after).toFixed(2)}..${Math.max(...after).toFixed(2)}`);
    assert.ok(Math.max(...slip) < 0.15, `slip ${Math.max(...slip)}`);
    assert.ok(Math.min(...after) > 0.5 * mean && Math.max(...after) < 1.6 * mean, 'yaw rate weaves');
  }
});

test('full throttle and lock at low speed steps the tail out and holds it there', (t) => {
  const { slip } = hold(10, 2, 1);
  t.diagnostic(`slip to ${(Math.max(...slip) * 57.3).toFixed(1)} deg`);
  assert.ok(Math.max(...slip) > 0.25 && Math.max(...slip) < 0.6);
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
