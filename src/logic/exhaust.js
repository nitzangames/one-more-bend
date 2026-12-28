// The one-off sounds of the drive and the flame that goes with them: unburnt fuel popping in the hot
// pipe on a lift or an upshift at high revs, and the hit of a rear wheel into a deep puddle. The
// audio fires when gd.popCount or gd.splashCount moves.

export function tickExhaust(gd, balance, dt) {
  const e = balance.exhaust, throttle = gd.carThrottle;
  if (gd.popGap > 0) gd.popGap -= dt;
  const lift = gd.lastThrottle > e.loadHigh && throttle < e.loadLow;
  const shift = gd.carGear > gd.lastGear && gd.lastGear > 0 && throttle > e.loadHigh;
  if ((lift || shift) && gd.carRpm > e.popRpm && gd.popGap <= 0) {
    gd.popT = e.popTime;
    gd.popGap = e.gap;
    gd.popCount++;
  }
  // the throttle is remembered slowly on its way down, so a pedal let off over a few ticks still counts
  gd.lastThrottle = Math.max(throttle, gd.lastThrottle - 4 * dt);
  if (lift) gd.lastThrottle = throttle;
  gd.lastGear = gd.carGear;
  if (gd.popT > 0) gd.popT -= dt;
  gd.flame = gd.popT > 0 ? 1 : 0;

  const deep = Math.max(gd.wheelWater[2], gd.wheelWater[3]) > e.splashDepth && gd.carSpeed > e.splashSpeed ? 1 : 0;
  if (deep && !gd.lastDeep) gd.splashCount++;
  gd.lastDeep = deep;
}
