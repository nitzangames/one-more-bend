// Ground-plane geometry of a prop (balance.props.parts), in the prop's own axes: x across, z along.

// Distance from the point (lx, lz) to the prop's footprint. Parts that start higher than `headroom`
// metres above its origin (rotors, lamp arms, chimneys) are overhead and do not count.
export function footprintDist(parts, scale, lx, lz, headroom) {
  let best = Infinity;
  for (let k = 0; k < parts.length; k++) {
    const q = parts[k];
    if ((q[1] - q[4] / 2) * scale >= headroom) continue;
    const ex = Math.max(0, Math.abs(lx - q[0] * scale) - (q[3] / 2) * scale);
    const ez = Math.max(0, Math.abs(lz - q[2] * scale) - (q[5] / 2) * scale);
    const d = Math.hypot(ex, ez);
    if (d < best) best = d;
  }
  return best;
}

// Radius round the origin that holds the whole footprint.
export function footprintRadius(parts, scale) {
  let best = 0;
  for (let k = 0; k < parts.length; k++) {
    const q = parts[k];
    const r = Math.hypot(Math.abs(q[0]) + q[3] / 2, Math.abs(q[2]) + q[5] / 2) * scale;
    if (r > best) best = r;
  }
  return best;
}

// Height y (at scale 1) of a prop whose height factor is h: what is below `stretch` scales, the rest
// moves down whole (balance.props.stretch).
export function liftPart(y, stretch, h) {
  return y < stretch ? y * h : y - stretch * (1 - h);
}
