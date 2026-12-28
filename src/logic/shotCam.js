// Temporary debug cameras until the driving task brings the real ones: poses car and camera on a
// mockup reference frame (src/shots.js), or behind a car gliding along the road.
import { rebase, warp } from './stream.js';
import { ensureRoad, resetRoad } from './roadgen.js';
import { trackQuery, trackQueryFull } from './road.js';
import { sampleAtS } from './samples.js';
import { sampleHeight } from './terrain.js';
import { setSunPatch } from './mood.js';
import { MP_HEADLIGHTS } from '../enums.js';

const DEG = Math.PI / 180;

function findInstance(gd, balance, rc) {
  const mask = balance.road.instCap - 1;
  for (let id = Math.max(0, gd.instHead - balance.road.instCap); id < gd.finalInst; id++) {
    if (gd.instRecipe[id & mask] === rc) return id & mask;
  }
  return -1;
}

// Heavy (load time). Warps the world so the anchor of shot.recipe, plus shot.anchorS metres of road,
// is where the car is, and records that frame in gd.anchor*.
export function findShotAnchor(gd, balance, shot) {
  resetRoad(gd, balance);
  let slot = findInstance(gd, balance, shot.recipe);
  while (slot < 0) {
    ensureRoad(gd, balance, gd.finalZ - 200);
    slot = findInstance(gd, balance, shot.recipe);
  }
  const x = gd.instAnchorX[slot], z = gd.instAnchorZ[slot];
  trackQueryFull(gd, balance, x, z);
  const s = gd.qS + shot.anchorS;
  warp(gd, balance, s);
  if (gd.carZ < -balance.terrain.rebaseDist) rebase(gd, balance, balance.terrain.rebaseDist);
  sampleAtS(gd, balance, s);
  gd.anchorX = gd.qX;
  gd.anchorY = gd.qY;
  gd.anchorZ = gd.qZ;
  gd.anchorH = gd.qHeading;
  gd.anchorS = s;
}

// Poses car and camera t seconds from the reference frame (t <= 0 while warming up), following the
// solved motion. With shot.align the whole rig turns so the car sits on our road the way it sits on
// the mockup's, which keeps the composition until the recipes are fitted to the solve.
export function poseShot(gd, balance, shot, t) {
  const h = gd.anchorH;
  const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
  const car = shot.car, cam = shot.cam;
  let cx = gd.anchorX + rx * car[0] + fx * car[2];
  let cz = gd.anchorZ + rz * car[0] + fz * car[2];
  let turn = 0;
  trackQuery(gd, balance, cx, cz, Math.floor((gd.anchorS + car[2]) / 2));
  let roadY = gd.anchorY + car[1];
  if (shot.align) {
    sampleAtS(gd, balance, gd.qS);
    const limit = Math.max(0, gd.qHalfW - 1);
    const lat = Math.max(-limit, Math.min(limit, gd.qLat));
    cx = gd.qX + Math.cos(gd.qHeading) * lat;
    cz = gd.qZ + Math.sin(gd.qHeading) * lat;
    roadY = gd.qY + balance.road.crown;
    turn = gd.qHeading - (h + shot.carYaw * DEG);
    turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
  }
  gd.carS = gd.qS;
  gd.carTrackIdx = gd.qIdx;
  gd.sunAzBias = turn;

  // everything solved is in the anchor frame; rotate offsets by anchor heading plus the alignment
  const a = h + turn;
  const ax = Math.sin(a), az = -Math.cos(a), bx = Math.cos(a), bz = Math.sin(a);
  const cvx = shot.carVel[0], cvy = shot.carVel[1], cvz = shot.carVel[2];
  gd.carX = cx + (bx * cvx + ax * cvz) * t;
  gd.carY = roadY + cvy * t;
  gd.carZ = cz + (bz * cvx + az * cvz) * t;
  gd.carHeading = a + shot.carYaw * DEG;
  gd.carPitch = shot.carPitch * DEG;
  gd.carRoll = shot.carRoll * DEG;
  gd.carSpeed = Math.hypot(cvx, cvy, cvz);
  gd.carBrake = shot.brake;

  const dx = cam[0] - car[0] + shot.camVel[0] * t;
  const dy = cam[1] - car[1] + shot.camVel[1] * t;
  const dz = cam[2] - car[2] + shot.camVel[2] * t;
  gd.camX = cx + bx * dx + ax * dz;
  gd.camZ = cz + bz * dx + az * dz;
  gd.camY = roadY + dy;
  // the placeholder hills must not swallow the camera
  const ground = sampleHeight(gd, balance, gd.camX, gd.camZ) + 1.1;
  if (gd.camY < ground) gd.camY = ground;
  gd.camYaw = a + (shot.yaw + shot.yawRate * t) * DEG;
  gd.camPitch = (shot.pitch + shot.pitchRate * t) * DEG;
  gd.camRoll = shot.roll * DEG;
  gd.camFov = shot.fov * DEG;

  const p = shot.patch;
  if (p) setSunPatch(gd, gd.anchorX + rx * p[0] + fx * p[1], gd.anchorZ + rz * p[0] + fz * p[1], p[2], p[3]);
  else setSunPatch(gd, 0, 0, 1, 0);
}

// Headlights follow the mood unless a shot says otherwise.
export function shotLights(gd, shot) {
  if (shot.head >= 0) gd.env[MP_HEADLIGHTS] = shot.head;
}

// Chase view behind a car gliding down the middle of the road at speed v.
export function poseChase(gd, balance, s, v) {
  sampleAtS(gd, balance, s);
  gd.carX = gd.qX; gd.carY = gd.qY + balance.road.crown; gd.carZ = gd.qZ;
  gd.carHeading = gd.qHeading; gd.carPitch = gd.qPitch; gd.carRoll = 0;
  gd.carS = gd.qS; gd.carTrackIdx = gd.qIdx; gd.carSpeed = v; gd.carBrake = 0;
  gd.sunAzBias = 0;
  const y = gd.carY;
  sampleAtS(gd, balance, s - 9);
  gd.camX = gd.qX; gd.camZ = gd.qZ;
  gd.camY = Math.max(y + 2.8, gd.qY + 2.8, sampleHeight(gd, balance, gd.camX, gd.camZ) + 1.1);
  gd.camYaw = Math.atan2(gd.carX - gd.camX, -(gd.carZ - gd.camZ));
  gd.camPitch = Math.atan2(y + 0.9 - gd.camY, 9) + 3 * DEG;
  gd.camRoll = 0;
  gd.camFov = 50 * DEG;
}
