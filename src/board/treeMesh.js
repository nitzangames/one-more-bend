// Tree and bush meshes: tube trunks and limbs carrying leaf-cluster cards from the foliage atlas.
// Leaf normals point out of the crown rather than off the card, so a crown shades as one rounded
// mass with darker insides. Built once at load; pure, so it can be tested in node.
import { TREE_BIRCH, TREE_COUNT, TREE_GORSE, TREE_HAWTHORN, TREE_JUNIPER, TREE_OAK, TREE_SPRUCE } from '../enums.js';
import { rand3 } from '../logic/rng.js';
import * as A from './foliageShapes.js';

export const VERT = 12; // position 3, normal 3, uv 2, material, occlusion, sway, phase
export const BARK = 0, BIRCH_BARK = 1, LEAF = 2;
export const LOD_NEAR = 0, LOD_MID = 1;
// variants per species, and the first kind of each
export const VARIANTS = [3, 3, 3, 2, 2, 2];
export const FIRST_KIND = VARIANTS.map((_, s) => VARIANTS.slice(0, s).reduce((a, b) => a + b, 0));
export const KIND_COUNT = VARIANTS.reduce((a, b) => a + b, 0);

let verts, index, seed, count, lean;
const rnd = () => rand3(seed, ++count, 3);
const range = (a, b) => a + (b - a) * rnd();

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

function vertex(p, n, u, v, mat, ao, sway, phase) {
  verts.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, mat, ao, sway, phase);
  return verts.length / VERT - 1;
}

// A bent tube through `pts` with a radius at each, `sides` faces round.
function tube(pts, radii, sides, mat, ao, sway, phase) {
  let along = 0;
  let prev = null;
  for (let i = 0; i < pts.length; i++) {
    const dir = unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    const side = unit(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const other = cross(dir, side);
    if (i > 0) along += Math.hypot(...sub(pts[i], pts[i - 1]));
    const ring = [];
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * Math.PI * 2;
      const n = add(mul(side, Math.cos(a)), mul(other, Math.sin(a)));
      ring.push(vertex(add(pts[i], mul(n, radii[i])), n, k / sides, along, mat, ao, sway * i / (pts.length - 1), phase));
    }
    if (prev) for (let k = 0; k < sides; k++) index.push(prev[k], prev[k + 1], ring[k], ring[k], prev[k + 1], ring[k + 1]);
    prev = ring;
  }
}

// A quad from the atlas cell: centre line `up` (length h) from `foot`, width w along `right`. Each
// corner takes its normal and occlusion from shade(position).
function card(foot, right, up, w, h, cell, shade, phase, turned = false) {
  const u0 = (cell % A.CELLS) / A.CELLS, v0 = Math.floor(cell / A.CELLS) / A.CELLS, s = 1 / A.CELLS;
  const flip = rnd() < 0.5;
  const at = [];
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const p = add(add(foot, mul(right, (i - 0.5) * w)), mul(up, j * h));
      const q = shade(p);
      const a = turned ? j : flip ? 1 - i : i, b = turned ? (flip ? 1 - i : i) : j;
      at.push(vertex(p, q.n, u0 + (0.006 + a * 0.988) * s, v0 + (0.006 + b * 0.988) * s, LEAF, q.ao, q.sway, phase));
    }
  }
  index.push(at[0], at[1], at[2], at[2], at[1], at[3]);
}

// shading of a point inside a crown of radii r round centre c, in a tree of height H
function crown(c, r, H) {
  return (p) => {
    const d = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]];
    const out = Math.hypot(d[0], d[1], d[2]);
    const ao = (0.45 + 0.55 * clamp01((out - 0.3) / 0.75)) * (0.66 + 0.34 * clamp01(d[1] * 0.8 + 0.7));
    return { n: unit([d[0] / r[0], d[1] / r[1] + 0.22, d[2] / r[2]]), ao, sway: clamp01((p[1] / H) ** 2 * 0.6 + out * 0.4) };
  };
}

// leaf cards through the shell of one lobe, mostly facing outwards, each shaded partly by the lobe and
// partly by the whole crown. A few stray past it so the outline is ragged
function lobe(centre, radius, cards, size, cell, whole, squash = 0.85) {
  const own = crown(centre, [radius, radius * squash, radius], 1);
  const shade = (p) => {
    const a = own(p), b = whole(p);
    return { n: unit(add(mul(a.n, 0.62), mul(b.n, 0.5))), ao: a.ao * (0.35 + 0.65 * b.ao), sway: b.sway };
  };
  const phase = rnd();
  for (let k = 0; k < cards; k++) {
    const y = range(-1, 1), a = rnd() * Math.PI * 2, f = Math.sqrt(1 - y * y);
    const dir = [Math.cos(a) * f, y * squash, Math.sin(a) * f];
    const at = add(centre, mul(dir, radius * (rnd() < 0.14 ? range(1.05, 1.42) : range(0.45, 1.02))));
    const facing = unit(add(dir, [range(-0.8, 0.8), range(-0.3, 0.9), range(-0.8, 0.8)]));
    let right = unit(cross(facing, [range(-0.4, 0.4), 1, range(-0.4, 0.4)]));
    const up = unit(cross(right, facing));
    const s = size * range(0.72, 1.28);
    card(sub(at, mul(up, s / 2)), right, up, s, s, cell, shade, phase + k * 0.013);
  }
}

function limb(from, to, r0, r1, sides, bow, mat = BARK) {
  const mid = add(lerp(from, to, 0.5), [range(-0.3, 0.3), bow, range(-0.3, 0.3)]);
  tube([from, mid, to], [r0, (r0 + r1) / 2, r1], sides, mat, 0.55, 0.45, rnd());
}

// oak, hawthorn and gorse are built alike: a trunk, then lobes of leaves on limbs
function broadleaf(spec, lod) {
  const near = lod === LOD_NEAR;
  const C = [0, spec.centre, 0];
  const whole = crown(C, [spec.wide, spec.deep, spec.wide], spec.height);
  const fork = [lean[0], spec.trunk, lean[1]];
  if (spec.trunk > 0.3) {
    tube([[0, -0.4, 0], [lean[0] * 0.35, spec.trunk * 0.5, lean[1] * 0.35], fork],
      [spec.girth * 1.35, spec.girth, spec.girth * 0.8], near ? 8 : 5, BARK, 0.7, 0.05, rnd());
  }
  const turn = rnd() * 6.28;
  for (let k = 0; k < spec.lobes; k++) {
    // lobes spread over the crown, the last one on top
    const top = k === spec.lobes - 1;
    const a = turn + k * 2.4;
    const y = top ? 0.85 : -0.8 + 1.55 * ((k * 0.618) % 1) + range(-0.15, 0.15);
    const f = top ? range(0, 0.25) : Math.sqrt(Math.max(0.05, 1 - y * y)) * range(0.55, 1);
    const at = [Math.cos(a) * spec.wide * f * 0.78, C[1] + y * spec.deep * 0.76, Math.sin(a) * spec.wide * f * 0.78];
    const radius = range(spec.lobe[0], spec.lobe[1]);
    if (near || k % 2 === 0) limb(fork, at, spec.girth * 0.45, 0.03, near ? 5 : 3, range(0.1, 0.7));
    if (near) {
      for (let t = 0; t < 3; t++) {
        limb(lerp(fork, at, range(0.45, 0.85)), add(at, [range(-1, 1) * radius, range(-0.5, 0.9) * radius, range(-1, 1) * radius]), 0.055, 0.012, 3, 0.1);
      }
    }
    lobe(at, radius, near ? spec.cards[0] : spec.cards[1], near ? spec.size[0] : spec.size[1], near ? spec.cell : spec.midCell, whole, spec.squash);
  }
}

const OAKS = { height: 9, centre: 4.9, wide: 4.2, deep: 3.9, trunk: 1.4, girth: 0.34, lobes: 18, lobe: [0.85, 1.75], cards: [295, 46], size: [0.56, 1.5], cell: A.OAK, midCell: A.MASS, squash: 0.82 };
const HAWTHORNS = { height: 5, centre: 2.5, wide: 2.5, deep: 2.3, trunk: 0.5, girth: 0.17, lobes: 14, lobe: [0.55, 1.1], cards: [320, 38], size: [0.4, 1.0], cell: A.HAWTHORN, midCell: A.MASS, squash: 0.85 };
const GORSES = { height: 1.6, centre: 0.7, wide: 1.15, deep: 0.85, trunk: 0, girth: 0.07, lobes: 7, lobe: [0.32, 0.55], cards: [130, 24], size: [0.4, 0.78], cell: A.GORSE, midCell: A.GORSE, squash: 0.85 };

function birch(lod) {
  const near = lod === LOD_NEAR, H = 10;
  const whole = crown([0, 6.4, 0], [2.6, 3.9, 2.6], H);
  const bend = [range(-0.5, 0.5), range(-0.5, 0.5)];
  const spine = (y) => {
    const t = Math.max(0, y) / H; // the foot reaches below ground: no power of a negative
    return [bend[0] * t ** 1.6 + lean[0] * 0.4 * t, y, bend[1] * t ** 1.6 + lean[1] * 0.4 * t];
  };
  const pts = [-0.4, 2, 4, 6, 7.8, 9.4].map(spine);
  tube(pts, [0.21, 0.15, 0.12, 0.085, 0.05, 0.012], near ? 7 : 4, BIRCH_BARK, 0.8, 0.5, rnd());
  const branches = near ? 28 : 16;
  const turn = rnd() * 6.28;
  for (let k = 0; k < branches; k++) {
    const y = 2.9 + 6.3 * (k / branches) ** 0.85 + range(-0.3, 0.3);
    const a = turn + k * 2.4;
    const len = (2.5 - 1.6 * clamp01((y - 3) / 6.5) ** 1.5) * range(0.7, 1.2);
    const from = spine(y);
    const mid = add(from, [Math.cos(a) * len * 0.6, len * 0.5, Math.sin(a) * len * 0.6]);
    const tip = add(from, [Math.cos(a) * len, len * 0.34, Math.sin(a) * len]);
    if (near) tube([from, mid, tip], [0.035, 0.018, 0.006], 3, BARK, 0.6, 0.7, rnd());
    const sprays = near ? 24 : 4; // a birch is mostly air: the valley shows through its crown
    const phase = rnd();
    for (let s = 0; s < sprays; s++) {
      const t = range(0.3, 1.05);
      const hang = add(t < 0.6 ? lerp(from, mid, t / 0.6) : lerp(mid, tip, (t - 0.6) / 0.4), [range(-0.35, 0.35), range(-0.1, 0.25), range(-0.35, 0.35)]);
      const yaw = rnd() * 6.28;
      const h = near ? range(0.36, 0.86) : range(0.55, 1.25) * 1.5, w = h * 0.42;
      const up = unit([range(-0.25, 0.25), 1, range(-0.25, 0.25)]);
      card(sub(hang, mul(up, h * 0.92)), [Math.cos(yaw), 0, Math.sin(yaw)], up, w, h, A.BIRCH, whole, phase + s * 0.05);
    }
  }
}

function spruce(lod) {
  const near = lod === LOD_NEAR, H = 14, R = 2.6;
  const foot = 0.9 + range(0, 0.6);
  tube([[0, -0.4, 0], [lean[0] * 0.2, H * 0.5, lean[1] * 0.2], [lean[0] * 0.3, H - 0.3, lean[1] * 0.3]],
    [0.27, 0.13, 0.015], near ? 7 : 4, BARK, 0.6, 0.35, rnd());
  const step = near ? 0.17 : 0.55, boughs = near ? 9 : 5;
  let turn = rnd() * 6.28;
  for (let y = foot; y < H - 0.5; y += step * range(0.8, 1.2)) {
    turn += 2.4;
    const t = (y - foot) / (H - foot);
    for (let k = 0; k < boughs; k++) {
      const a = turn + k / boughs * 6.283 + range(-0.35, 0.35);
      const len = (R * Math.pow(1 - t, 0.85) + 0.22) * range(0.7, 1.15);
      const out = [Math.cos(a), 0, Math.sin(a)], side = [-out[2], 0, out[0]];
      const dir = unit([out[0], range(-0.5, -0.18) * (1 - t * 0.7), out[2]]);
      const root = [lean[0] * 0.3 * y / H, y + range(-0.1, 0.1), lean[1] * 0.3 * y / H];
      const shade = (p) => {
        const reach = Math.hypot(p[0], p[2]) / (R * (1 - t) + 0.4);
        return { n: unit([out[0] * 0.8, 0.65, out[2] * 0.8]), ao: 0.26 + 0.74 * clamp01(reach) * (0.6 + 0.4 * t), sway: clamp01(t * t * 0.7 + reach * 0.3) };
      };
      const phase = rnd(), wide = len * (near ? 0.78 : 1.15);
      // flat spray, and in the near mesh a hanging one so the bough has depth from the side
      card(root, unit(add(side, [0, range(-0.35, 0.35), 0])), dir, wide * 1.25, len, A.SPRUCE, shade, phase, true);
      if (near) card(root, unit([0, 1, 0]), dir, wide * 0.8, len * 0.95, A.SPRUCE, shade, phase + 0.3, true);
    }
  }
  // the leading shoot
  const tip = (p) => ({ n: unit([p[0], 0.8, p[2]]), ao: 0.9, sway: 0.9 });
  for (let k = 0; k < 2; k++) {
    card([lean[0] * 0.3, H - 1.3, lean[1] * 0.3], k ? [1, 0, 0] : [0, 0, 1], [0, 1, 0], 0.7, 1.5, A.JUNIPER, tip, rnd());
  }
}

// upright columns of sprigs, the yew or juniper of the verge
function juniper(lod) {
  const near = lod === LOD_NEAR, H = 2.6;
  const whole = crown([0, 1.15, 0], [1.05, 1.45, 1.05], H);
  const columns = 6;
  for (let k = 0; k < columns; k++) {
    const a = k * 2.4 + rnd(), d = k === 0 ? 0 : range(0.25, 0.65);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const tall = k === 0 ? H : range(1.2, 2.2), radius = range(0.26, 0.44);
    if (near) tube([[x * 0.3, -0.2, z * 0.3], [x, tall * 0.6, z]], [0.06, 0.02], 4, BARK, 0.5, 0.3, rnd());
    const cards = near ? 150 : 22;
    const phase = rnd();
    for (let i = 0; i < cards; i++) {
      const t = rnd(), b = rnd() * 6.28;
      const r = radius * (1.05 - 0.55 * t * t) * range(0.5, 1);
      const out = [Math.cos(b), 0, Math.sin(b)];
      const h = range(0.42, 0.72) * (near ? 1 : 1.7);
      const at = [x + out[0] * r, Math.max(-0.05, t * tall - h * 0.45), z + out[2] * r];
      const up = unit([out[0] * 0.3 + range(-0.15, 0.15), 1, out[2] * 0.3 + range(-0.15, 0.15)]);
      const yaw = b + range(-1, 1);
      card(at, [-Math.sin(yaw), 0, Math.cos(yaw)], up, h * 0.72, h, A.JUNIPER, whole, phase + i * 0.01);
    }
  }
}

// stretch the finished mesh so that it stands exactly as tall and wide as the world expects
function fit(height, radius) {
  let top = 0, wide = 0;
  for (let i = 0; i < verts.length; i += VERT) {
    top = Math.max(top, verts[i + 1]);
    wide = Math.max(wide, Math.hypot(verts[i], verts[i + 2]));
  }
  const sy = height / top, sx = (radius * 1.08) / wide;
  for (let i = 0; i < verts.length; i += VERT) {
    verts[i] *= sx;
    verts[i + 2] *= sx;
    if (verts[i + 1] > 0) verts[i + 1] *= sy;
  }
}

const BUILD = [];
BUILD[TREE_OAK] = (lod) => broadleaf(OAKS, lod);
BUILD[TREE_BIRCH] = birch;
BUILD[TREE_SPRUCE] = spruce;
BUILD[TREE_JUNIPER] = juniper;
BUILD[TREE_GORSE] = (lod) => broadleaf(GORSES, lod);
BUILD[TREE_HAWTHORN] = (lod) => broadleaf(HAWTHORNS, lod);

// height and crown radius of each species at scale 1 (balance.trees)
export function buildTree(species, variant, lod, height, radius) {
  if (!(species >= 0 && species < TREE_COUNT)) throw new Error('unknown species ' + species);
  verts = [];
  index = [];
  seed = 7919 + species * 271 + variant * 53;
  count = 0;
  lean = [range(-0.45, 0.45), range(-0.45, 0.45)];
  BUILD[species](lod);
  fit(height, radius);
  const out = { vertices: new Float32Array(verts), indices: new Uint32Array(index) };
  verts = index = null;
  return out;
}
