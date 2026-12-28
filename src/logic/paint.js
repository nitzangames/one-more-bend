// Painted light on the land: the recipes' `paint` ellipses (pools of sun, dark hollows, bare earth)
// drawn into a coarse map round the car, which the shaders read. Rebuilt only when the car crosses
// into another cell of the snapping grid or a new piece of road brought its own ellipses.

// An ellipse with half-axis rz along the world heading `rot` and rx across it.
export function addPaint(gd, balance, x, z, rx, rz, rot, kind, strength) {
  const i = gd.paintHead & (balance.features.paintCap - 1);
  gd.paintX[i] = x;
  gd.paintZ[i] = z;
  gd.paintRX[i] = rx;
  gd.paintRZ[i] = rz;
  gd.paintRot[i] = rot;
  gd.paintKind[i] = kind;
  gd.paintK[i] = strength;
  gd.paintHead++;
}

const EDGE = 1.25; // the soft edge fades out at this many radii

export function tickPaint(gd, balance) {
  const f = balance.features, snap = f.paintSnap;
  const cx = Math.round(gd.carX / snap) * snap, cz = Math.round(gd.carZ / snap) * snap;
  if (gd.paintMapHead === gd.paintHead && cx === gd.paintMapX && cz === gd.paintMapZ) return;
  gd.paintMapHead = gd.paintHead;
  gd.paintMapX = cx;
  gd.paintMapZ = cz;
  gd.paintRev++;
  const n = f.paintSize, t = f.paintTexel, x0 = cx - (n * t) / 2, z0 = cz - (n * t) / 2, map = gd.paintMap;
  map.fill(0);
  for (let id = Math.max(0, gd.paintHead - f.paintCap); id < gd.paintHead; id++) {
    const p = id & (f.paintCap - 1);
    const reach = Math.max(gd.paintRX[p], gd.paintRZ[p]) * EDGE;
    // the outermost texels stay empty, so that the edge of the map reads as unpainted
    const i0 = Math.max(1, Math.floor((gd.paintX[p] - reach - x0) / t));
    const i1 = Math.min(n - 2, Math.ceil((gd.paintX[p] + reach - x0) / t));
    const j0 = Math.max(1, Math.floor((gd.paintZ[p] - reach - z0) / t));
    const j1 = Math.min(n - 2, Math.ceil((gd.paintZ[p] + reach - z0) / t));
    const s = Math.sin(gd.paintRot[p]), c = Math.cos(gd.paintRot[p]), channel = gd.paintKind[p];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * t - gd.paintX[p], dz = z0 + (j + 0.5) * t - gd.paintZ[p];
        // heading h points (sin h, -cos h); across it lies (cos h, sin h)
        const along = (dx * s - dz * c) / gd.paintRZ[p], across = (dx * c + dz * s) / gd.paintRX[p];
        const d = Math.sqrt(along * along + across * across);
        if (d >= EDGE) continue;
        const u = Math.min(1, Math.max(0, (d - 0.6) / (EDGE - 0.6)));
        const v = Math.round(255 * gd.paintK[p] * (1 - u * u * (3 - 2 * u)));
        const at = (j * n + i) * 4 + channel;
        if (v > map[at]) map[at] = v;
      }
    }
  }
}
