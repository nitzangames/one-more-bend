// Seeded hashing and 2D gradient noise. Everything is a pure function of its arguments plus the
// tables built once from the terrain seed, so results never depend on evaluation order.

const PERM = 1024;

export function hash3(a, b, c) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ (b | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ (c | 0), 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x165667b1);
  return (h ^ (h >>> 16)) >>> 0;
}

// Uniform in [0, 1).
export function rand3(a, b, c) {
  return hash3(a, b, c) / 4294967296;
}

export function smoothstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

export function initNoise(gd, seed) {
  const perm = gd.noisePerm;
  for (let i = 0; i < PERM; i++) perm[i] = i;
  for (let i = PERM - 1; i > 0; i--) {
    const j = hash3(seed, i, 17) % (i + 1);
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  for (let i = 0; i < PERM; i++) {
    perm[PERM + i] = perm[i];
    const a = rand3(seed, i, 29) * Math.PI * 2;
    // 1.414 stretches classic Perlin's +-0.707 range to about +-1.
    gd.noiseGX[i] = Math.cos(a) * 1.414;
    gd.noiseGZ[i] = Math.sin(a) * 1.414;
  }
}

// Adds gain * fbm(x / scale + offX, absoluteZ / scale + offZ) to out[j * n + i] over an n x n grid
// starting at (x0, z0); ridge = true gives 0..1 sharp-crested noise for mountain skylines instead.
// The noise is written out in place: a call per point boxes its arguments and result in V8, and the
// block bake would then produce garbage every tick.
export function addFbmGrid(gd, out, x0, z0, step, n, scale, offX, offZ, octaves, gain, ridge) {
  const perm = gd.noisePerm, gx = gd.noiseGX, gz = gd.noiseGZ;
  for (let j = 0; j < n; j++) {
    const az = (z0 + j * step + gd.originZ) / scale + offZ;
    for (let i = 0; i < n; i++) {
      let px = (x0 + i * step) / scale + offX, pz = az;
      let sum = 0, amp = 1, norm = 0;
      for (let o = 0; o < octaves; o++) {
        const xi = Math.floor(px), zi = Math.floor(pz);
        const xf = px - xi, zf = pz - zi;
        const X = xi & (PERM - 1), Z = zi & (PERM - 1);
        const a = perm[perm[X] + Z], b = perm[perm[X + 1] + Z];
        const c = perm[perm[X] + Z + 1], d = perm[perm[X + 1] + Z + 1];
        const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
        const v = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
        const n00 = gx[a] * xf + gz[a] * zf;
        const n10 = gx[b] * (xf - 1) + gz[b] * zf;
        const n01 = gx[c] * xf + gz[c] * (zf - 1);
        const n11 = gx[d] * (xf - 1) + gz[d] * (zf - 1);
        const x0n = n00 + (n10 - n00) * u;
        let value = x0n + (n01 + (n11 - n01) * u - x0n) * v;
        if (ridge) {
          const r = 1 - Math.abs(value);
          value = r * r;
        }
        sum += amp * value;
        norm += amp;
        amp *= 0.5;
        const nx = 1.6 * px + 1.2 * pz + 19.19;
        pz = -1.2 * px + 1.6 * pz + 7.77;
        px = nx;
      }
      out[j * n + i] += (gain * sum) / norm;
    }
  }
}
