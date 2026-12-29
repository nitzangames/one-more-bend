// A 4WD hatchback: an arcade-leaning bicycle model stepped at 120 Hz, a sprung body riding the
// sampled road, an automatic gearbox and the walls that bound the drivable width. Mass-normalised,
// so every force here is an acceleration.
import { MP_RAIN, MP_WET, SURF_DIRT, SURF_PUDDLE, SURF_STRIDE, SURF_WET, WALL_NONE } from '../enums.js';
import { hash3, smoothstep } from './rng.js';
import { sampleAtS } from './samples.js';
import { roadSurfaceHeight, trackQuery } from './road.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const END_REACH = 200; // m from an open end of the road within which the car is checked against it

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// 2D value noise in 0..1; the lattice wraps at `period` cells along b.
function valueNoise(a, b, period) {
  const ai = Math.floor(a), bi = Math.floor(b);
  const u = a - ai, v = b - bi;
  const b0 = ((bi % period) + period) % period, b1 = (b0 + 1) % period;
  const n00 = (hash3(ai, b0, 71) >>> 12) / 1048576, n10 = (hash3(ai + 1, b0, 71) >>> 12) / 1048576;
  const n01 = (hash3(ai, b1, 71) >>> 12) / 1048576, n11 = (hash3(ai + 1, b1, 71) >>> 12) / 1048576;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const x0 = n00 + (n10 - n00) * su;
  return x0 + (n01 + (n11 - n01) * su - x0) * sv;
}

// How deep in a puddle the road is at the last trackQuery, 0..1. A port of the mask in
// board/glsl/road.js; its texture noise is replaced by value noise, so puddles match in amount and
// in the wheel tracks but not patch for patch.
export function puddleAtQuery(gd, balance) {
  const mask = balance.road.cap - 1;
  const i = (gd.qIdx & mask) * SURF_STRIDE;
  const wet = clamp((gd.trackSurf[i + SURF_WET] + gd.env[MP_WET]) * 0.55 + gd.env[MP_RAIN] * 0.25, 0, 1);
  const s = gd.qS % 12288;
  const low = valueNoise(gd.qLat / 1.3, s / 4, 3072) * 0.7 + valueNoise(gd.qLat / 0.5, s / 1.5, 8192) * 0.3;
  const rx = (Math.abs(gd.qLat) - 0.82) / 0.2;
  const level = low + Math.exp(-rx * rx) * 0.17;
  const thr = 0.94 - gd.trackSurf[i + SURF_PUDDLE] * wet * 0.42;
  return smoothstep(thr - 0.17, thr + 0.02, level) * wet;
}

// Grip share used at slip angle alpha: rises to 1 at the peak, then fades a little as the tyre slides.
function tyre(alpha, peak) {
  const s = alpha / peak, a = Math.abs(s);
  if (a >= 1) return Math.sign(s) * (1 - 0.08 * Math.min(1, a - 1));
  return s * (1.5 - 0.5 * s * s);
}

export function steerLimit(balance, u) {
  const c = balance.car, k = u / c.steerSpeed;
  return (c.steerMax * DEG) / (1 + k * k);
}

const wrap = (a) => a - TAU * Math.round(a / TAU);

// Surface under the middle of the car: writes gd.carOffroad, carWet, carDirt, carLat, carS.
export function locateCar(gd, balance) {
  trackQuery(gd, balance, gd.carX, gd.carZ, gd.carTrackIdx);
  const i = gd.qIdx & (balance.road.cap - 1);
  gd.carTrackIdx = gd.qIdx;
  gd.carS = gd.qS;
  gd.carLat = gd.qLat;
  gd.carOffroad = Math.abs(gd.qLat) > gd.trackHalfW[i] + 0.3 ? 1 : 0;
  gd.carWet = clamp((gd.trackSurf[i * SURF_STRIDE + SURF_WET] + gd.env[MP_WET]) * 0.55 + gd.env[MP_RAIN] * 0.25, 0, 1);
  gd.carDirt = gd.trackSurf[i * SURF_STRIDE + SURF_DIRT];
}

const revs = (c, u, gear) => (u * c.redRpm) / c.gearTop[gear - 1];
// Share of lateral grip left when the tyre also carries `use` of it as drive.
const gripLeft = (k, use) => Math.sqrt(Math.max(0.5, 1 - k * use * use));

// Gear, revs and the short torque cut of a shift. Returns the drive acceleration asked for (>= 0).
function gearbox(gd, balance, throttle, h) {
  const c = balance.car, u = Math.abs(gd.carSpeed);
  if (gd.carShift > 0) gd.carShift -= h;
  if (gd.carGear > 0) {
    if (gd.carShift <= 0) {
      if (gd.carGear < c.gearTop.length && revs(c, u, gd.carGear) > c.upRpm) { gd.carGear++; gd.carShift = c.shiftTime; }
      else if (gd.carGear > 1 && revs(c, u, gd.carGear) < c.downRpm && revs(c, u, gd.carGear - 1) < c.upRpm - 600) { gd.carGear--; gd.carShift = c.shiftTime * 0.6; }
    }
  }
  const top = gd.carGear > 0 ? c.gearTop[gd.carGear - 1] : c.reverseMax * 1.2;
  // the clutch slips at walking pace, so the engine flares with the throttle
  const clutch = c.idleRpm + 3000 * throttle * (1 - Math.min(1, u / 6));
  const rpm = clamp(Math.max(clutch, (u * c.redRpm) / top), c.idleRpm, c.redRpm);
  gd.carRpm += (rpm - gd.carRpm) * Math.min(1, h * 14);
  const force = Math.min(c.enginePeak, c.enginePower / Math.max(u, 1));
  return throttle * force * (gd.carShift > 0 ? c.shiftCut : 1);
}

function stepDrive(gd, balance, h) {
  const c = balance.car;
  let throttle = gd.ctlThrottle, brake = gd.ctlBrake;
  const hand = gd.ctlHandbrake;
  let u = gd.carSpeed, v = gd.carLatV, r = gd.carYawRate;

  // reverse: the brake pedal becomes the throttle once the car has stopped
  if (gd.carGear > 0 && u < 0.4 && brake > 0.05 && throttle < 0.05) gd.carGear = -1;
  else if (gd.carGear < 0 && throttle > 0.05 && u > -0.4) gd.carGear = 1;
  const reversing = gd.carGear < 0;
  if (reversing) {
    const t = throttle;
    throttle = brake;
    brake = t;
  }

  const wet = 1 - (1 - c.wetGrip) * gd.carWet;
  const ground = gd.carOffroad ? c.grassGrip : wet * (1 - c.dirtLoss * gd.carDirt);
  const grip = c.grip * ground;
  const peak = c.peakSlip * (1 + 0.2 * gd.carWet);

  // steering wheel
  const wanted = gd.ctlSteer * steerLimit(balance, Math.abs(u));
  const rate = Math.abs(wanted) < Math.abs(gd.carSteer) || wanted * gd.carSteer < 0 ? c.steerBack : c.steerIn;
  gd.carSteer += (wanted - gd.carSteer) * Math.min(1, h * rate);

  // counter-steer assist: a sliding car steers into the skid by itself, less so while the driver is
  // throwing it with the handbrake
  const beta = Math.atan2(v, Math.max(Math.abs(u), 4));
  let delta = gd.carSteer;
  const assist = c.counterSteer * (1 - (1 - c.handAssist) * hand);
  if (u > 0 && Math.abs(beta) > c.slipDead) delta += assist * (beta - Math.sign(beta) * c.slipDead);
  // the front wheels never turn further than their grip peak from where the nose is travelling, so a
  // held key corners at the limit instead of scrubbing and weaving
  if (u > 4) {
    const travel = Math.atan2(v + c.cgFront * r, u), reach = peak * c.frontReach;
    delta = clamp(delta, travel - reach, travel + reach);
  }
  // a wall alongside stops the car being steered further into it
  if (delta * gd.carContact > 0) delta = 0;

  let drive = gearbox(gd, balance, throttle, h);
  if (reversing) drive = u > -c.reverseMax ? Math.min(c.reverseAccel, drive) : 0;

  // drive force uses up lateral grip, most on the rear: throttle on wet dirt steps the tail out
  const use = (drive * (1 - c.frontDrive)) / grip;
  const share = c.cgRear / (c.cgFront + c.cgRear);
  const gripF = grip * share * c.frontBias * gripLeft(c.powerSlideFront, use);
  const gripR = grip * (1 - share) * c.rearBias * gripLeft(c.powerSlideRear, use) * (1 - (1 - c.handbrakeGrip) * hand);

  const den = Math.max(Math.abs(u), 3);
  const alphaF = Math.atan2(v + c.cgFront * r, den) - (u >= 0 ? delta : -delta);
  const alphaR = Math.atan2(v - c.cgRear * r, den);
  const ff = -gripF * tyre(alphaF, peak);
  const fr = -gripR * tyre(alphaR, peak);
  gd.wheelSlip[0] = gd.wheelSlip[1] = clamp(Math.abs(alphaF) / peak - 0.8, 0, 1) * smoothstep(2, 6, Math.abs(u));
  gd.wheelSlip[2] = gd.wheelSlip[3] = Math.max(hand, clamp(Math.abs(alphaR) / peak - 0.8, 0, 1)) * smoothstep(2, 6, Math.abs(u));

  // longitudinal
  const along = reversing ? -drive : drive;
  let resist = c.drag * u * u + c.rolling + (throttle < 0.05 && Math.abs(u) > 2 ? c.engineBrake : 0);
  resist += brake * c.brake * Math.min(1, ground + 0.1) + hand * c.handbrakeDecel;
  if (gd.carOffroad) resist += c.offroadDrag + 0.02 * Math.abs(u);
  const before = u;
  u += (along + v * r * 0.5 - ff * Math.sin(delta) * 0.5) * h;
  // resistance stops the car but never pushes it backwards
  u = u > 0 ? Math.max(0, u - resist * h) : Math.min(0, u + resist * h);

  // lateral and yaw
  const vd = v + (ff * Math.cos(delta) + fr - before * r) * h;
  let rd = r + ((c.cgFront * ff * Math.cos(delta) - c.cgRear * fr) / c.inertia) * h;
  const excess = Math.abs(beta) - 0.3;
  if (excess > 0 && u > 4) {
    // past a big slip angle the yaw is damped towards what the tyres can actually follow
    rd += ((ff + fr) / u - rd) * Math.min(1, excess * 5) * Math.min(1, h * 5) * (1 - c.handSpin * hand);
  }
  if (u > 8) {
    // stability: off the handbrake the nose cannot turn much faster than the grip can bend the path,
    // which stops the overshoot that would leave the car drifting after a sharp steer
    // hard throttle buys some slack, so the tail still steps out under power
    const most = ((c.yawHeadroom + c.yawPower * use * use) * grip) / u;
    if (Math.abs(rd) > most) rd += (Math.sign(rd) * most - rd) * Math.min(1, h * c.yawHold) * (1 - hand);
  }
  const rk = gd.carSteer * gd.carContact > 0 ? 0 : (u * Math.tan(gd.carSteer)) / (c.cgFront + c.cgRear);
  const w = smoothstep(1.5, 7, u); // at walking pace the car simply follows its wheels
  const settle = Math.min(1, (1 - w) * h * 30);
  r = rd + (rk - rd) * settle;
  v = vd + (c.cgRear * rk - vd) * settle;
  if (gd.carHit > 0) {
    // just after a hit the nose swings along the wall while the car keeps going the way it bounced
    gd.carHit -= h;
    const turn = wrap(gd.carHitH - gd.carHeading);
    if (turn * gd.carHitDir > 0) {
      const d = turn * Math.min(1, h * c.hitAlign), cd = Math.cos(d), sd = Math.sin(d);
      const was = u;
      u = was * cd + v * sd;
      v = v * cd - was * sd;
      gd.carHeading += d;
      r *= 1 - Math.min(1, h * 8);
    }
  } else {
    // The tyres alone can settle into a drift, so sideways motion beyond what the driver is asking
    // for is turned back into forward speed, and the spin that fed it dies away. Steering with the
    // spin asks for a slide; a wheel let go, or on opposite lock, does not. Off on the handbrake.
    const catching = smoothstep(c.catchFrom, c.catchFrom + 5, u) * (1 - hand);
    if (catching > 0) {
      const asked = v * r < 0 && gd.ctlSteer * r < 0 ? 0 : Math.min(1, Math.abs(gd.ctlSteer) / c.catchSteer);
      const excess = Math.abs(v) - Math.tan(c.slipFree + (c.slipHold - c.slipFree) * asked) * u;
      if (excess > 0) {
        const left = v - Math.sign(v) * excess * Math.min(1, h * c.catchRate) * catching;
        r -= r * Math.min(1, h * c.catchYaw) * smoothstep(0.02, 0.2, excess / u) * (1 - asked) * catching;
        u = Math.sqrt(u * u + v * v - left * left);
        v = left;
      }
    }
    const limit = Math.tan(c.slipLimit) * Math.max(Math.abs(u), 1);
    v = clamp(v, -limit, limit);
  }
  if (Math.abs(u) < 0.05 && throttle < 0.05) { u = 0; v = 0; r = 0; }

  gd.carAccLong += ((u - before) / h - gd.carAccLong) * Math.min(1, h * 8);
  gd.carAccLat += (u * r - gd.carAccLat) * Math.min(1, h * 8);
  gd.carSpeed = u;
  gd.carLatV = v;
  gd.carYawRate = r;
  gd.carSlip = u > 3 ? Math.abs(Math.atan2(v, u)) : 0;

  const fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  gd.carX += (u * fx - v * fz) * h;
  gd.carZ += (u * fz + v * fx) * h;
  gd.carOdo += Math.abs(u) * h;
  let heading = gd.carHeading + r * h;
  heading -= TAU * Math.round(heading / TAU);
  gd.carHeading = heading;
}

// The car stays within the drivable width. A hit costs speed in proportion to how hard it lands;
// leaning on the wall only scrapes, and the nose is turned along it so the car never sticks.
function bound(gd, balance, h) {
  const c = balance.car;
  trackQuery(gd, balance, gd.carX, gd.carZ, gd.carTrackIdx);
  gd.carTrackIdx = gd.qIdx;
  gd.carS = gd.qS;
  gd.carLat = gd.qLat;
  gd.carContact = 0;
  const mask = balance.road.cap - 1, i = gd.qIdx & mask;
  const side = gd.qLat > 0 ? 1 : -1;
  // between samples too: taken whole from one sample, a narrowing width would arrive in steps
  const lim = side > 0 ? gd.trackLimR : gd.trackLimL, next = (gd.qIdx + 1) & mask;
  const limit = lim[i] + (lim[next] - lim[i]) * (gd.qS / 2 - gd.qIdx);
  const over = Math.abs(gd.qLat) - limit;
  if (over <= -c.contactSkin) return;
  const road = gd.qHeading;
  const nx = Math.cos(road) * side, nz = Math.sin(road) * side; // towards the wall
  const tx = Math.sin(road), tz = -Math.cos(road);
  let fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  const facing = fx * tx + fz * tz;
  // which side of the car the wall is on, while it is more or less alongside
  if (Math.abs(facing) > 0.7) gd.carContact = facing > 0 ? side : -side;
  if (over <= 0) return;
  gd.carX -= nx * over;
  gd.carZ -= nz * over;
  gd.carLat = side * limit;

  const vx = gd.carSpeed * fx - gd.carLatV * fz, vz = gd.carSpeed * fz + gd.carLatV * fx;
  let vn = vx * nx + vz * nz, vt = vx * tx + vz * tz;
  const hit = vn;
  if (vn > 0) {
    const rub = Math.max(0, vn - c.softHit) * c.scrapeFriction + c.scrapeDrag * h;
    vt -= Math.sign(vt) * Math.min(Math.abs(vt), rub);
    // where the width is still closing in on a wall there is nothing yet to strike sparks from
    const bare = gd.wallSegStyle[i * 2 + (side > 0 ? 1 : 0)] === WALL_NONE
      && limit < gd.trackHalfW[i] + balance.walls.openLimit - 0.01;
    if (!bare) gd.carScrape = Math.max(gd.carScrape, Math.min(1, 0.25 + vn / 5));
    vn = -Math.min(c.bounceMax, vn * c.scrapeBounce);
  }
  const wx = nx * vn + tx * vt, wz = nz * vn + tz * vt;

  // turn the leading end (the tail when backing up) along the wall
  const lead = gd.carSpeed < -0.5 || (gd.carSpeed < 0.5 && gd.carGear < 0) ? -1 : 1;
  if ((fx * nx + fz * nz) * lead > 0) {
    let along = facing < 0 ? road + Math.PI : road;
    let turn = wrap(along - gd.carHeading);
    // nose on to the wall, the driver picks the way round
    if (Math.abs(facing) < 0.5 && Math.abs(gd.ctlSteer) > 0.2 && turn * gd.ctlSteer * lead < 0) {
      along += Math.PI;
      turn = wrap(along - gd.carHeading);
    }
    if (hit > c.softHit) {
      gd.carHit = c.hitTime;
      gd.carHitH = wrap(along);
      gd.carHitDir = turn < 0 ? -1 : 1;
    }
    gd.carHeading = wrap(gd.carHeading + (Math.abs(turn) < c.wallSnap ? turn : turn * Math.min(1, h * c.wallAlign)));
    gd.carYawRate *= 1 - Math.min(1, h * 8);
    fx = Math.sin(gd.carHeading);
    fz = -Math.cos(gd.carHeading);
  }
  gd.carSpeed = wx * fx + wz * fz;
  gd.carLatV = -wx * fz + wz * fx;
}

// The road has two open ends: where the world starts (or, far on, the last stretch still kept behind the
// car) and, in principle, the newest piece ahead. The car is braked to a stop a few metres inside either,
// whichever way it points, and leaves under its own power. Uses the road query bound() has just made.
// carEnd says which end has taken hold, until the car is well clear of it again.
function roadEnds(gd, balance) {
  const c = balance.car, mask = balance.road.cap - 1;
  const atFar = gd.trackHead - 1 - gd.qIdx < gd.qIdx - gd.trackTail;
  const end = atFar ? gd.trackHead - 1 : gd.trackTail, i = end & mask;
  // +1 towards higher s: outwards at the far end, inwards at the near one
  const out = atFar ? 1 : -1;
  // further than the car can need to stop from any speed
  if (out * (end * 2 - gd.qS) > END_REACH) {
    gd.carEnd = 0;
    return;
  }
  const ex = out * Math.sin(gd.trackHeading[i]), ez = -out * Math.cos(gd.trackHeading[i]);
  // m still to go; past the last sample the projection is clamped, so it is measured straight
  const near = atFar ? gd.qIdx >= end - 1 : gd.qIdx <= end;
  const left = near ? (gd.trackX[i] - gd.carX) * ex + (gd.trackZ[i] - gd.carZ) * ez : out * (end * 2 - gd.qS);
  if (left > c.endMargin + 10) gd.carEnd = 0;
  const fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  let vx = gd.carSpeed * fx - gd.carLatV * fz, vz = gd.carSpeed * fz + gd.carLatV * fx;
  // the most it may still be doing towards the end; a touch backwards once inside the margin, or the
  // throttle held against it would creep on through
  const room = left - c.endMargin;
  const over = vx * ex + vz * ez - (room > 0 ? Math.sqrt(2 * c.endBrake * room) : Math.max(-2, room * 2));
  if (over <= 0) return;
  vx -= ex * over;
  vz -= ez * over;
  gd.carSpeed = vx * fx + vz * fz;
  gd.carLatV = -vx * fz + vz * fx;
  if (room < 6) gd.carEnd = out;
}

// Body pose from the ground under the four wheels, plus springs for dive, squat, lean and bumps.
function suspend(gd, balance, dt) {
  const c = balance.car, x = gd.carX, z = gd.carZ;
  const fx = Math.sin(gd.carHeading), fz = -Math.cos(gd.carHeading);
  const g = gd.wheelGround;
  for (let w = 0; w < 4; w++) {
    const side = w & 1 ? c.halfTrack : -c.halfTrack, ahead = w < 2 ? c.cgFront : -c.cgRear;
    g[w] = roadSurfaceHeight(gd, balance, x + fx * ahead - fz * side, z + fz * ahead + fx * side);
    const onRoad = gd.qDist <= gd.trackHalfW[gd.qIdx & (balance.road.cap - 1)];
    gd.wheelWater[w] = onRoad ? puddleAtQuery(gd, balance) : 0;
  }
  const wheelbase = c.cgFront + c.cgRear;
  const ground = ((g[0] + g[1]) * c.cgRear + (g[2] + g[3]) * c.cgFront) / (2 * wheelbase);
  const pitch = Math.atan2((g[0] + g[1] - g[2] - g[3]) / 2, wheelbase);
  const roll = Math.atan2((g[0] + g[2] - g[1] - g[3]) / 2, 2 * c.halfTrack);
  const ease = dt > 0 ? Math.min(1, dt * 18) : 1;
  gd.groundPitch += (pitch - gd.groundPitch) * ease;
  gd.groundRoll += (roll - gd.groundRoll) * ease;

  const rough = (c.roughness + c.roughDirt * gd.carDirt + c.roughOff * gd.carOffroad) * Math.min(1, Math.abs(gd.carSpeed) / 20);
  const odo = gd.carOdo * 1.1;
  const shake = (valueNoise(0.5, odo, 1 << 20) - 0.5) * 2 * rough;
  const tilt = (valueNoise(7.5, odo * 0.8, 1 << 20) - 0.5) * rough * 0.5;
  const dive = clamp(gd.carAccLong * c.dive, -c.maxDive, c.maxDive * 0.85);
  const lean = clamp(-gd.carAccLat * c.lean, -c.maxLean, c.maxLean);
  const n = Math.max(1, Math.ceil(dt / c.substep)), h = dt / n;
  for (let k = 0; k < n; k++) {
    gd.susHeaveV += (shake - c.spring * gd.susHeave - c.damper * gd.susHeaveV) * h;
    gd.susHeave += gd.susHeaveV * h;
    gd.susPitchV += (c.spring * (dive - gd.susPitch) - c.damper * gd.susPitchV) * h;
    gd.susPitch += gd.susPitchV * h;
    gd.susRollV += (tilt + c.spring * (lean - gd.susRoll) - c.damper * gd.susRollV) * h;
    gd.susRoll += gd.susRollV * h;
  }
  gd.carY = ground + gd.susHeave;
  gd.carPitch = gd.groundPitch + gd.susPitch;
  gd.carRoll = gd.groundRoll + gd.susRoll;
  // the wheels hang below the body on the ground's plane, so the lean does not lift them
  const sp = Math.sin(gd.groundPitch), sr = Math.sin(gd.groundRoll);
  for (let w = 0; w < 4; w++) {
    const side = w & 1 ? c.halfTrack : -c.halfTrack, ahead = w < 2 ? c.cgFront : -c.cgRear;
    gd.wheelY[w] = clamp(g[w] - (gd.carY + ahead * sp - side * sr), -c.wheelTravel, c.wheelTravel);
  }
}

// Wheel angles for the renderer. Also used by the film, which has no physics.
export function spinWheels(gd, balance, dt) {
  const turn = (gd.carSpeed * dt) / balance.car.wheelRadius;
  for (let w = 0; w < 4; w++) {
    if (!(w >= 2 && gd.carHandbrake > 0.5)) gd.wheelSpin[w] = (gd.wheelSpin[w] + turn) % TAU;
    gd.wheelSteer[w] = w < 2 ? gd.carSteer : 0;
  }
}

export function tickCar(gd, balance, dt) {
  if (dt <= 0) return;
  locateCar(gd, balance);
  gd.carThrottle = gd.ctlThrottle;
  gd.carBrake = gd.carGear < 0 ? gd.ctlThrottle : gd.ctlBrake;
  gd.carHandbrake = gd.ctlHandbrake;
  gd.carScrape = Math.max(0, gd.carScrape - dt * 4);
  const n = Math.max(1, Math.ceil(dt / balance.car.substep - 1e-6)), h = dt / n;
  for (let k = 0; k < n; k++) {
    stepDrive(gd, balance, h);
    bound(gd, balance, h);
    roadEnds(gd, balance);
  }
  suspend(gd, balance, dt);
  spinWheels(gd, balance, dt);
}

// Puts the car at rest on the middle of the road at arc length s, facing along it.
export function placeOnRoad(gd, balance, s) {
  sampleAtS(gd, balance, s);
  gd.carX = gd.qX;
  gd.carZ = gd.qZ;
  gd.carY = gd.qY + balance.road.crown;
  gd.carHeading = gd.qHeading;
  gd.carTrackIdx = gd.qIdx;
  gd.carS = gd.qS;
  gd.carLat = 0;
  gd.carPitch = gd.groundPitch = gd.qPitch;
  gd.carRoll = gd.groundRoll = 0;
  gd.carSpeed = 0; gd.carLatV = 0; gd.carYawRate = 0; gd.carSteer = 0;
  gd.carContact = 0; gd.carHit = 0; gd.carEnd = 0;
  gd.carThrottle = 0; gd.carBrake = 0; gd.carHandbrake = 0; gd.carScrape = 0;
  gd.carGear = 1; gd.carShift = 0; gd.carRpm = balance.car.idleRpm;
  gd.carAccLong = 0; gd.carAccLat = 0;
  gd.susHeave = 0; gd.susHeaveV = 0; gd.susPitch = 0; gd.susPitchV = 0; gd.susRoll = 0; gd.susRollV = 0;
  gd.wheelSlip.fill(0);
  gd.wheelY.fill(0);
}

// R: back onto the road where the car is.
export function resetCar(gd, balance) {
  trackQuery(gd, balance, gd.carX, gd.carZ, gd.carTrackIdx);
  placeOnRoad(gd, balance, gd.qS);
  gd.cutCount++;
}
