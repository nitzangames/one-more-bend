// Drives the road by itself: pure pursuit on a point ahead, speed set by the mood's cruise and the
// tightest bend within braking distance. Writes the ctl* fields the car reads.
import { MOOD_COUNT } from '../enums.js';
import { resetCar, steerLimit } from './car.js';
import { sampleAtS } from './samples.js';

// The speed to hold now: cruise, or what a bend ahead allows given room to brake for it.
export function targetSpeed(gd, balance) {
  const a = balance.autopilot, mask = balance.road.cap - 1;
  let v = gd.cruise;
  if (v <= 0) {
    let sum = 0;
    for (let m = 0; m < MOOD_COUNT; m++) { v += gd.mood[m] * a.cruise[m]; sum += gd.mood[m]; }
    v = sum > 0 ? v / sum : a.cruise[0];
  }
  for (let d = 0; d <= a.horizon; d += a.probe) {
    const id = Math.min(gd.trackHead - 1, Math.floor((gd.carS + d) / 2));
    const k = Math.max(1e-4, Math.abs(gd.trackCurv[id & mask]));
    v = Math.min(v, Math.sqrt(a.latAccel / k + 2 * a.brakeAccel * d));
  }
  return v;
}

export function tickAutopilot(gd, balance, dt) {
  const a = balance.autopilot, c = balance.car, u = gd.carSpeed;
  const look = a.lookBase + a.lookTime * Math.max(0, u);
  sampleAtS(gd, balance, gd.carS + look);
  const lane = a.lane + a.wander * Math.sin((gd.qS % 8796.459) / a.wanderLength * 2);
  const h = gd.qHeading;
  const dx = gd.qX + Math.cos(h) * lane - gd.carX, dz = gd.qZ + Math.sin(h) * lane - gd.carZ;
  const sh = Math.sin(gd.carHeading), ch = Math.cos(gd.carHeading);
  const ahead = dx * sh - dz * ch, right = dx * ch + dz * sh;
  const alpha = Math.atan2(right, ahead);
  const delta = Math.atan((2 * (c.cgFront + c.cgRear) * Math.sin(alpha)) / Math.max(4, Math.sqrt(dx * dx + dz * dz)));
  gd.ctlSteer = Math.max(-1, Math.min(1, delta / steerLimit(balance, Math.abs(u))));

  const v = targetSpeed(gd, balance), err = v - u;
  const hold = (c.drag * v * v + c.rolling) / Math.min(c.enginePeak, c.enginePower / Math.max(v, 1));
  gd.ctlThrottle = Math.max(0, Math.min(1, hold + err * 0.3));
  gd.ctlBrake = err < -1.5 ? Math.min(0.8, (-err - 1.5) * 0.2) : 0;
  if (gd.ctlBrake > 0 || err < -0.8) gd.ctlThrottle = 0;
  gd.ctlHandbrake = 0;

  // turned around or wedged: start again from the middle of the road
  gd.stuckT = Math.abs(u) < 0.5 || Math.abs(alpha) > 1.7 ? gd.stuckT + dt : 0;
  if (gd.stuckT > a.stuckTime) {
    gd.stuckT = 0;
    resetCar(gd, balance);
  }
}
