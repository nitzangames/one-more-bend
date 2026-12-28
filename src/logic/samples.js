// Reading the road sample ring by arc length (sample id * 2 = s). Shared by queries and placement.

export function lerpAngle(a, b, t) {
  let d = b - a;
  d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
  return a + d * t;
}

// Road frame at arc length s: writes qIdx qS qX qY qZ qHeading qPitch qHalfW (clamped to live road).
export function sampleAtS(gd, balance, s) {
  const mask = balance.road.cap - 1;
  let f = s / 2;
  f = f < gd.trackTail ? gd.trackTail : f > gd.trackHead - 1 ? gd.trackHead - 1 : f;
  const id = Math.min(Math.floor(f), gd.trackHead - 2);
  const t = f - id, a = id & mask, b = (id + 1) & mask;
  gd.qIdx = id;
  gd.qS = f * 2;
  gd.qX = gd.trackX[a] + (gd.trackX[b] - gd.trackX[a]) * t;
  gd.qY = gd.trackY[a] + (gd.trackY[b] - gd.trackY[a]) * t;
  gd.qZ = gd.trackZ[a] + (gd.trackZ[b] - gd.trackZ[a]) * t;
  gd.qHeading = lerpAngle(gd.trackHeading[a], gd.trackHeading[b], t);
  gd.qPitch = gd.trackPitch[a] + (gd.trackPitch[b] - gd.trackPitch[a]) * t;
  gd.qHalfW = gd.trackHalfW[a] + (gd.trackHalfW[b] - gd.trackHalfW[a]) * t;
}
