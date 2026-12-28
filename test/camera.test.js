// The game camera over a long drive with the terrain streamed in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/balance.js';
import { CAM_CHASE, CAM_HOOD, CAM_CINEMATIC } from '../src/enums.js';
import { buildWorld, startGame, tick } from '../src/logic/logic.js';
import { sampleHeight } from '../src/logic/terrain.js';
import { placeOnRoad } from '../src/logic/car.js';
import { resetCamera, tickCamera } from '../src/logic/camera.js';
import { sampleAtS } from '../src/logic/samples.js';
import { basis } from '../src/board/mat.js';
import { newData } from './helpers.js';

const DT = 1 / 60;
const view = new Float64Array(9);

// Is the road `ahead` metres in front of the car inside the picture?
function roadInView(gd, ahead) {
  sampleAtS(gd, balance, gd.carS + ahead);
  basis(view, gd.camYaw, gd.camPitch, gd.camRoll);
  const dx = gd.qX - gd.camX, dy = gd.qY - gd.camY, dz = gd.qZ - gd.camZ;
  const z = dx * view[6] + dy * view[7] + dz * view[8];
  const t = Math.tan(gd.camFov / 2);
  const x = (dx * view[0] + dy * view[1] + dz * view[2]) / (z * t * (16 / 9));
  const y = (dx * view[3] + dy * view[4] + dz * view[5]) / (z * t);
  return z > 0 && Math.abs(x) < 1 && Math.abs(y) < 1;
}

test('cinematic camera stays above ground over 20 km and keeps the road ahead in view', (t) => {
  const gd = newData(1);
  buildWorld(gd, balance);
  startGame(gd, balance);
  gd.cruise = 30;
  const from = gd.carS;
  let lowest = 1e9, seen = 0, ticks = 0;
  while (gd.carS < from + 20000 && ticks < 80000) {
    tick(gd, balance, DT);
    ticks++;
    lowest = Math.min(lowest, gd.camY - sampleHeight(gd, balance, gd.camX, gd.camZ));
    if (roadInView(gd, 20)) seen++;
    assert.ok(Number.isFinite(gd.camX + gd.camY + gd.camZ + gd.camYaw + gd.camPitch + gd.camFov));
  }
  t.diagnostic(`${ticks} ticks, lowest ${lowest.toFixed(2)} m over ground, road in view ${(100 * seen / ticks).toFixed(1)}%`);
  assert.ok(gd.carS >= from + 20000, 'did not get there');
  assert.ok(lowest >= balance.camera.clearance - 0.02, `camera ${lowest} m over ground`);
  assert.ok(seen / ticks > 0.97);
});

test('the other modes follow the car, and stopping eases to the plain chase framing', () => {
  const gd = newData(1);
  buildWorld(gd, balance);
  startGame(gd, balance);
  for (let i = 0; i < 300; i++) tick(gd, balance, DT);
  for (const mode of [CAM_CHASE, CAM_HOOD, CAM_CINEMATIC]) {
    gd.camMode = mode;
    for (let i = 0; i < 180; i++) tick(gd, balance, DT);
    const d = Math.hypot(gd.camX - gd.carX, gd.camZ - gd.carZ);
    assert.ok(mode === CAM_HOOD ? d < 1.5 : d > 4 && d < 30, `mode ${mode}: ${d} m`);
    assert.ok(roadInView(gd, 20), `mode ${mode} loses the road`);
  }
  gd.autopilot = 0;
  gd.inBrake = 0;
  gd.carSpeed = 0;
  gd.carLatV = 0;
  for (let i = 0; i < 480; i++) { gd.carSpeed = 0; tick(gd, balance, DT); }
  assert.equal(gd.camPlain, 1);
  assert.ok(Math.abs(Math.hypot(gd.camX - gd.carX, gd.camZ - gd.carZ) - balance.camera.plain[0]) < 0.5);
});

test('driving input takes over from the autopilot and presses toggle their flags', () => {
  const gd = newData(1);
  buildWorld(gd, balance);
  startGame(gd, balance);
  assert.equal(gd.autopilot, 1);
  gd.inThrottle = 1;
  tick(gd, balance, DT);
  assert.equal(gd.autopilot, 0);
  gd.inThrottle = 0;
  gd.inAutopilot++; gd.inHide++; gd.inMute++; gd.inRecord++; gd.inCamera++;
  tick(gd, balance, DT);
  assert.deepEqual([gd.autopilot, gd.hideText, gd.muted, gd.recording, gd.camMode, gd.inHide], [1, 1, 1, 1, CAM_CHASE, 0]);
  const t = gd.time;
  gd.inPause++;
  tick(gd, balance, DT);
  assert.equal(gd.time, t, 'paused');
});

test('turning the car right round never whips the camera', (t) => {
  const gd = newData(1);
  buildWorld(gd, balance);
  startGame(gd, balance);
  for (const mode of [CAM_CINEMATIC, CAM_CHASE]) {
    placeOnRoad(gd, balance, 600);
    gd.camMode = mode;
    resetCamera(gd);
    const road = gd.carHeading;
    gd.carSpeed = 10;
    // the car turns at 45 deg/s through square to the road and on to facing back
    let prev = 0, fastest = 0;
    for (let i = 0; i < 480; i++) {
      gd.carHeading = road + (Math.max(0, Math.min(170, (i - 120) * 0.75)) * Math.PI) / 180;
      tickCamera(gd, balance, DT);
      const d = gd.camYaw - prev;
      if (i > 0) fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / DT);
      prev = gd.camYaw;
    }
    t.diagnostic(`mode ${mode}: camera turns at up to ${(fastest * 180 / Math.PI).toFixed(0)} deg/s`);
    assert.ok(fastest < (90 * Math.PI) / 180, `mode ${mode}: ${(fastest * 180 / Math.PI).toFixed(0)} deg/s`);
  }
});
