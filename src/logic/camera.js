// The game camera. Cinematic follows per-recipe keys in a road-aligned frame at the car, so each
// scene is framed like the mockup; chase and hood are the plain alternatives. Never used by the film.
import { CAM_CHASE, CAM_HOOD, WALL_NONE } from '../enums.js';
import { smoothstep } from './rng.js';
import { sampleAtS } from './samples.js';
import { sampleHeight } from './terrain.js';
import { trackQuery } from './road.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

function wrap(a) {
  return a - TAU * Math.round(a / TAU);
}

// The fields of view here are authored for a wide picture, across its smaller side. On a picture
// taller than it is wide (a phone held upright) they still go across the smaller side, or most of
// the road ahead would be cut off; `max` keeps the long side from turning into a fish eye.
export function viewFov(fov, aspect, max) {
  return aspect >= 1 ? fov : Math.max(fov, Math.min(max * DEG, 2 * Math.atan(Math.tan(fov / 2) / aspect)));
}

// An upright screen shows only the middle of a shot composed for a wide one, so the film's camera
// turns just far enough to keep the car inside it: `half` is how far off the centre the car may be.
export function turnToKeep(yaw, dx, dz, half) {
  const off = wrap(Math.atan2(dx, -dz) - yaw);
  return yaw + off - Math.max(-half, Math.min(half, off));
}

export function resetCamera(gd) {
  gd.camSnap = 1;
}

// Cinematic keys at arc length s into gd.camGoal: [behind, up, lateral, yaw, pitch, vfov].
function keyAt(gd, balance, s) {
  const cap = balance.camera.keyCap, mask = cap - 1;
  const first = Math.max(0, gd.camKeyHead - cap);
  const out = gd.camGoal;
  let id = gd.camKeyHead - 1;
  while (id > first && gd.camKeyS[id & mask] > s) id--;
  if (gd.camKeyHead === 0) {
    for (let c = 0; c < 6; c++) out[c] = balance.camera.plain[c];
    return;
  }
  const a = id & mask, b = (id + 1 < gd.camKeyHead ? id + 1 : id) & mask;
  const span = gd.camKeyS[b] - gd.camKeyS[a];
  const t = span > 0 ? Math.max(0, Math.min(1, (s - gd.camKeyS[a]) / span)) : 0;
  for (let c = 0; c < 6; c++) out[c] = gd.camKey[a * 6 + c] + (gd.camKey[b * 6 + c] - gd.camKey[a * 6 + c]) * t;
}

// The lowest height the camera may sit at (x, z): clear of ground, road and wall tops.
function floorAt(gd, balance, x, z, hint) {
  const c = balance.camera;
  let floor = sampleHeight(gd, balance, x, z);
  trackQuery(gd, balance, x, z, hint);
  const mask = balance.road.cap - 1, i = gd.qIdx & mask;
  if (gd.qDist < gd.trackHalfW[i] + 1) floor = Math.max(floor, gd.trackY[i]);
  floor += c.clearance;
  const side = gd.qLat > 0 ? 1 : 0, j = i * 2 + side;
  if (gd.wallSegStyle[j] !== WALL_NONE && Math.abs(Math.abs(gd.qLat) - Math.abs(gd.wallSegLat[j])) < c.wallClear + 0.3) {
    floor = Math.max(floor, gd.trackY[i] + gd.wallSegH[j] + c.wallClear);
  }
  return floor;
}

function hood(gd, balance) {
  const h = balance.camera.hood;
  const fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  const cp = Math.cos(gd.carPitch), sp = Math.sin(gd.carPitch);
  gd.camX = gd.carX + fx * (h.forward * cp - h.up * sp);
  gd.camZ = gd.carZ + fz * (h.forward * cp - h.up * sp);
  gd.camY = gd.carY + h.forward * sp + h.up * cp;
  gd.camYaw = gd.carHeading;
  gd.camPitch = gd.carPitch - 2 * DEG;
  gd.camRoll = gd.carRoll;
  gd.camFov = h.fov * DEG;
}

// Debug view round the car: deg 0 is from behind, 90 from its right side, 180 head on; dist metres
// out and h metres above the road. Overrides the camera for this frame only.
export function orbitCamera(gd, deg, dist, h) {
  const a = deg * DEG, fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  gd.camX = gd.carX + dist * (-fx * Math.cos(a) - fz * Math.sin(a));
  gd.camZ = gd.carZ + dist * (-fz * Math.cos(a) + fx * Math.sin(a));
  gd.camY = gd.carY + h;
  gd.camYaw = gd.carHeading - a;
  gd.camPitch = Math.atan2(0.68 - h, dist);
  gd.camRoll = 0;
  gd.camFov = 34 * DEG;
}

export function tickCamera(gd, balance, dt) {
  const c = balance.camera;
  if (gd.camMode === CAM_HOOD) {
    hood(gd, balance);
    gd.camSnap = 1; // so leaving the hood starts cleanly
    return;
  }
  const snap = gd.camSnap;
  gd.camSnap = 0;
  const u = gd.carSpeed, chase = gd.camMode === CAM_CHASE;

  // the road direction the car is heading along, a little ahead to cancel the spring's lag
  const lead = Math.max(0, u) * (2 / c.frameRate);
  sampleAtS(gd, balance, gd.carS + lead);
  // the road counts for less as the car turns across it and for nothing when square to it, so the
  // frame does not jump when the car turns round
  const facing = Math.cos(gd.qHeading - gd.carHeading);
  const roadH = gd.qHeading + (facing < 0 ? Math.PI : 0);
  const aligned = smoothstep(0, 1, Math.abs(facing));
  sampleAtS(gd, balance, gd.carS);
  const along = Math.cos(gd.qHeading - gd.carHeading);
  const slope = gd.qPitch * along;

  const slow = u < c.slowSpeed && !chase ? 1 : 0;
  gd.camPlain = snap ? slow : gd.camPlain + Math.max(-c.plainRate * dt, Math.min(c.plainRate * dt, slow - gd.camPlain));
  const share = (chase ? 0.25 : c.frameTrack) * (1 - gd.camPlain) * aligned;
  const goalH = gd.carHeading + share * wrap(roadH - gd.carHeading);
  if (snap) {
    gd.camFrame = goalH;
    gd.camFrameV = 0;
    gd.camSlope = slope;
  } else {
    const w = chase ? c.frameRate * 1.7 : c.frameRate;
    gd.camFrameV += (w * w * wrap(goalH - gd.camFrame) - 2 * w * gd.camFrameV) * dt;
    gd.camFrame = wrap(gd.camFrame + gd.camFrameV * dt);
    gd.camSlope += (slope - gd.camSlope) * Math.min(1, dt * c.slopeRate);
  }

  if (chase) {
    for (let k = 0; k < 6; k++) gd.camGoal[k] = c.chase[k];
  } else {
    keyAt(gd, balance, gd.carS + Math.max(0, u) * (2 / c.keyRate));
    const p = gd.camPlain;
    for (let k = 0; k < 6; k++) gd.camGoal[k] += (c.plain[k] - gd.camGoal[k]) * p;
  }
  const off = gd.camOff, v = gd.camOffV, w = c.keyRate;
  for (let k = 0; k < 6; k++) {
    if (snap) { off[k] = gd.camGoal[k]; v[k] = 0; continue; }
    v[k] += (w * w * (gd.camGoal[k] - off[k]) - 2 * w * v[k]) * dt;
    off[k] += v[k] * dt;
  }

  const behind = off[0], up = off[1], lat = off[2], H = gd.camFrame;
  const sh = Math.sin(H), ch = Math.cos(H);
  const x = gd.carX - sh * behind + ch * lat;
  const z = gd.carZ + ch * behind + sh * lat;
  let y = gd.carY + up - behind * Math.tan(gd.camSlope);

  // lift over ground and walls, and far enough that the road ahead is not hidden behind a crest
  const hint = Math.floor((gd.carS - behind) / 2);
  let need = floorAt(gd, balance, x, z, hint);
  sampleAtS(gd, balance, gd.carS + c.lookAhead * Math.max(-1, Math.min(1, along * 2)));
  const tx = gd.qX, ty = gd.qY + 0.3, tz = gd.qZ;
  for (let k = 1; k <= 4; k++) {
    const f = k / 6;
    const g = sampleHeight(gd, balance, x + (tx - x) * f, z + (tz - z) * f);
    need = Math.max(need, (g + 0.25 - ty * f) / (1 - f));
  }
  const lift = Math.max(0, need - y);
  if (snap) gd.camFloor = lift;
  else gd.camFloor += (lift - gd.camFloor) * Math.min(1, dt * (lift > gd.camFloor ? 6 : 1.2));
  y += gd.camFloor;
  y = Math.max(y, sampleHeight(gd, balance, x, z) + c.clearance);

  // handheld noise and the view widening with speed
  const fast = smoothstep(0, c.widenTo, Math.abs(u)), t = gd.time;
  const n1 = Math.sin(t * 7.3) * 0.6 + Math.sin(t * 13.7 + 1.3) * 0.4;
  const n2 = Math.sin(t * 9.1 + 2.1) * 0.6 + Math.sin(t * 16.9 + 0.4) * 0.4;
  gd.camX = x + n2 * c.shakePos * fast;
  gd.camY = y + n1 * c.shakePos * fast;
  gd.camZ = z;
  gd.camYaw = H + off[3] * DEG + n1 * c.shake * fast;
  gd.camPitch = off[4] * DEG + gd.camSlope + n2 * c.shake * fast;
  gd.camRoll = 0;
  gd.camFov = (off[5] + c.fovWiden * smoothstep(c.widenFrom, c.widenTo, Math.abs(u))) * DEG;
}
