// The drawings on the foliage atlas, as flat coloured triangles in painter's order. Pure geometry
// (no DOM, no GL), built once at load.
import { rand3 } from '../logic/rng.js';

export const CELL = 512, CELLS = 4;
export const STRIDE = 8; // x, y (atlas px), r, g, b (linear), tilt x, tilt y, translucency

// atlas cells
export const OAK = 0, BIRCH = 1, SPRUCE = 2, JUNIPER = 3, HAWTHORN = 4, GORSE = 5, BRACKEN = 6, BRAMBLE = 7,
  TWIGS = 8, TUFT = 9, TUFT_DRY = 10, STALKS = 11, PARSLEY = 12, WILLOWHERB = 13, YELLOW = 14, MASS = 15;

let out = null, ox = 0, oy = 0, seed = 0, count = 0;

const rnd = () => rand3(seed, ++count, 7);
const range = (a, b) => a + (b - a) * rnd();
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

function vert(x, y, c, nx, ny, tr) {
  out.push(ox + x, oy + y, c[0], c[1], c[2], nx, ny, tr);
}

function tri(a, b, c, col, nx, ny, tr) {
  vert(a[0], a[1], col, nx, ny, tr);
  vert(b[0], b[1], col, nx, ny, tr);
  vert(c[0], c[1], col, nx, ny, tr);
}

// a bent, tapering line from (x, y): `bend` turns it (radians) over its length
function stroke(x, y, angle, len, w0, w1, bend, col, tr = 0.6, steps = 5, col1 = col) {
  let px = x, py = y, a = angle;
  let lx = -Math.sin(a) * w0 / 2, ly = Math.cos(a) * w0 / 2;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    a = angle + bend * t;
    const qx = px + Math.cos(a) * len / steps, qy = py + Math.sin(a) * len / steps;
    const w = w0 + (w1 - w0) * t;
    const mx = -Math.sin(a) * w / 2, my = Math.cos(a) * w / 2;
    const c = mix3(col, col1, t);
    tri([px + lx, py + ly], [px - lx, py - ly], [qx + mx, qy + my], c, -Math.sin(a) * 0.3, Math.cos(a) * 0.3, tr);
    tri([qx + mx, qy + my], [px - lx, py - ly], [qx - mx, qy - my], c, Math.sin(a) * 0.3, -Math.cos(a) * 0.3, tr);
    px = qx; py = qy; lx = mx; ly = my;
  }
  return [px, py, a];
}

const OAK_EDGE = [[0, 0.08], [0.14, 0.5], [0.25, 0.34], [0.42, 0.95], [0.53, 0.6], [0.7, 1], [0.82, 0.55], [0.92, 0.6], [1, 0]];
const OVAL_EDGE = [[0, 0.06], [0.12, 0.55], [0.35, 0.98], [0.6, 0.92], [0.82, 0.55], [1, 0]];

// one leaf from its stalk at (x, y): two halves folded about the midrib, so each catches light apart
function leaf(x, y, angle, len, wid, col, edge = OVAL_EDGE, fold = 0.45) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const tiltX = range(-0.4, 0.4), tiltY = range(-0.4, 0.4);
  const at = (u, v) => [x + c * u * len - s * v * wid / 2, y + s * u * len + c * v * wid / 2];
  for (let side = -1; side <= 1; side += 2) {
    const k = side > 0 ? 1.1 : 0.88;
    const nx = -s * side * fold + tiltX, ny = c * side * fold + tiltY;
    for (let i = 0; i + 1 < edge.length; i++) {
      const a = edge[i], b = edge[i + 1];
      tri(at(a[0], 0), at(a[0], side * a[1]), at(b[0], side * b[1]), shade(col, k), nx, ny, 1);
      tri(at(a[0], 0), at(b[0], side * b[1]), at(b[0], 0), shade(col, k), nx, ny, 1);
    }
  }
  stroke(x, y, angle, len * 0.85, 2.2, 0.8, 0, shade(col, 1.45), 0.5, 2);
}

function dot(x, y, r, col, tr = 0.8) {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2;
    tri([x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(b) * r, y + Math.sin(b) * r],
      col, (Math.cos(a) + Math.cos(b)) * 0.3, (Math.sin(a) + Math.sin(b)) * 0.3, tr);
  }
}

// ragged disc: a radius that wanders with the angle
function ragged(angle, r) {
  return r * (0.8 + 0.13 * Math.sin(angle * 3 + 1.3) + 0.1 * Math.sin(angle * 7 + 0.4));
}

// a crown cluster: twigs out from the middle, then leaves, the deepest drawn first and darkest
function cluster(dark, light, n, size, edge, twigs = 9) {
  const wood = [0.045, 0.032, 0.02];
  for (let i = 0; i < twigs; i++) {
    const a = i / twigs * Math.PI * 2 + range(-0.3, 0.3);
    stroke(256, 256, a, ragged(a, range(150, 225)), 9, 2, range(-0.7, 0.7), wood, 0.15, 6);
  }
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * ragged(a, 232 - size);
    const depth = i / n;
    const col = mix3(dark, light, Math.min(1, Math.max(0, depth + range(-0.25, 0.25))));
    leaf(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, a + range(-1.2, 1.2), size * range(0.75, 1.3), size * range(0.45, 0.68), col, edge);
  }
}

function birch() {
  const wood = [0.05, 0.035, 0.025];
  stroke(256, 508, -Math.PI / 2, 120, 7, 4, 0, wood, 0.15);
  for (let i = 0; i < 13; i++) {
    const x0 = 256 + range(-60, 60), y0 = range(410, 505);
    const out2 = range(-1, 1);
    let a = -Math.PI / 2 + out2 * 1.1, x = x0, y = y0;
    const len = range(230, 400);
    for (let k = 0; k < 8; k++) {
      // weeping twigs straighten towards the ground
      a += (-Math.PI / 2 - a) * 0.28;
      const nx = x + Math.cos(a) * len / 8, ny = y + Math.sin(a) * len / 8;
      if (ny < 16) break;
      stroke(x, y, a, len / 8, 3, 2, 0, wood, 0.15, 1);
      for (let j = 0; j < 4; j++) {
        const col = mix3([0.07, 0.14, 0.025], [0.22, 0.31, 0.062], rnd());
        const t = rnd();
        leaf(x + (nx - x) * t, y + (ny - y) * t, -Math.PI / 2 + range(-1.4, 1.4), range(19, 29), range(13, 19), col);
      }
      x = nx; y = ny;
    }
  }
}

function needles(x0, y0, x1, y1, len, col, width, spread) {
  const a = Math.atan2(y1 - y0, x1 - x0), d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.ceil(d / 4.5);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    for (let side = -1; side <= 1; side += 2) {
      stroke(x, y, a + side * range(spread * 0.6, spread * 1.3), len * range(0.7, 1.25) * (1 - 0.35 * t), width, 1,
        0, shade(col, range(0.7, 1.45)), 0.5, 1);
    }
  }
}

// a spruce bough seen from above: the stem runs right from the trunk end, shoots sweep forward
function spruce() {
  const wood = [0.035, 0.024, 0.016], dark = [0.012, 0.034, 0.013], light = [0.05, 0.1, 0.032];
  for (let i = 0; i < 15; i++) {
    const t = i / 15, x = 14 + t * 440;
    const reach = 215 * (1 - t * 0.82) * range(0.8, 1.12);
    for (let side = -1; side <= 1; side += 2) {
      const a = side * range(0.55, 0.95);
      const x1 = x + Math.cos(a) * reach, y1 = 256 + Math.sin(a) * reach;
      stroke(x, 256, a, reach, 4, 1.5, 0, wood, 0.15, 2);
      needles(x, 256, x1, y1, 23, mix3(dark, light, rnd() * 0.8 + t * 0.2), 5, 0.85);
    }
  }
  stroke(2, 256, 0, 500, 10, 3, 0, wood, 0.15);
  needles(30, 256, 508, 256, 26, light, 5, 0.75);
}

// upright, ragged sprigs
function juniper() {
  const dark = [0.018, 0.045, 0.02], light = [0.075, 0.125, 0.052];
  for (let i = 0; i < 17; i++) {
    const t = i / 17, x = 256 + range(-150, 150), y = range(8, 130) * (1 - t);
    const len = (range(230, 450) - Math.abs(x - 256) * 0.7) * (0.75 + 0.3 * t);
    const a = Math.PI / 2 + (x - 256) * -0.0011 + range(-0.22, 0.22);
    const x1 = x + Math.cos(a) * len, y1 = Math.min(y + Math.sin(a) * len, 500);
    stroke(x, y, a, len * 0.9, 6, 1.5, 0, [0.04, 0.03, 0.02], 0.15);
    needles(x, y, x1, y1, 27, mix3(dark, light, Math.min(1, t + range(-0.2, 0.3))), 4.6, 0.6);
  }
}

function gorse() {
  const dark = [0.02, 0.048, 0.012], light = [0.075, 0.125, 0.028];
  for (let i = 0; i < 150; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * ragged(a, 190);
    const x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, b = a + range(-1, 1);
    const col = mix3(dark, light, i / 150);
    const len = range(40, 72);
    stroke(x, y, b, len, 6, 1, range(-0.4, 0.4), col, 0.4, 2);
    needles(x, y, x + Math.cos(b) * len, y + Math.sin(b) * len, 16, col, 3.5, 1.1);
    if (i > 70 && rnd() < 0.5) {
      for (let k = 0; k < 4; k++) dot(x + range(-14, 14), y + range(-14, 14), range(5, 9), [0.78, 0.47, 0.015]);
    }
  }
}

function bracken() {
  const dark = [0.035, 0.085, 0.014], light = [0.13, 0.21, 0.04];
  stroke(256, 4, Math.PI / 2, 490, 9, 2, range(-0.12, 0.12), [0.08, 0.075, 0.025], 0.3, 8);
  for (let i = 0; i < 16; i++) {
    const t = i / 16, y = 40 + t * 440;
    const reach = 226 * Math.pow(1 - t * 0.93, 0.7) * (0.6 + 0.4 * Math.min(1, t * 4 + 0.4));
    for (let side = -1; side <= 1; side += 2) {
      const a = Math.PI / 2 - side * range(1.0, 1.25);
      const col = mix3(dark, light, t * 0.6 + rnd() * 0.4);
      stroke(256, y + side * 4, a, reach, 4, 1, -side * 0.25, shade(col, 0.8), 0.6, 3);
      const n = Math.max(3, Math.round(reach / 17));
      for (let k = 0; k < n; k++) {
        const u = (k + 0.6) / n;
        const px = 256 + Math.cos(a) * reach * u, py = y + side * 4 + Math.sin(a) * reach * u;
        const size = 34 * (1 - u * 0.65) * (1 - t * 0.35);
        leaf(px, py, a + 1.05, size, size * 0.42, col, OVAL_EDGE, 0.3);
        leaf(px, py, a - 1.05, size, size * 0.42, col, OVAL_EDGE, 0.3);
      }
      leaf(256 + Math.cos(a) * reach * 0.94, y + Math.sin(a) * reach * 0.94, a, 24, 10, col);
    }
  }
}

function bramble() {
  const dark = [0.022, 0.055, 0.012], light = [0.1, 0.16, 0.032];
  for (let i = 0; i < 9; i++) {
    let x = 256 + range(-70, 70), y = 6;
    let a = Math.PI / 2 + range(-0.85, 0.85);
    const bend = (a > Math.PI / 2 ? 1 : -1) * range(0.15, 0.4);
    for (let k = 0; k < 7; k++) {
      const p = stroke(x, y, a, range(48, 66), 5 - k * 0.45, 4.5 - k * 0.45, 0, [0.07, 0.035, 0.022], 0.2, 1);
      x = p[0]; y = p[1]; a += bend * (k / 4);
      if (x < 40 || x > 472 || y > 470) break;
      const col = mix3(dark, light, Math.min(1, (i / 9) * 0.6 + k / 12));
      for (let j = -2; j <= 2; j++) leaf(x, y, a + j * 0.75 + range(-0.2, 0.2), range(34, 52), range(23, 33), col);
    }
  }
}

function twigs() {
  const wood = [0.06, 0.045, 0.032];
  const branch = (x, y, a, len, w, depth) => {
    const p = stroke(x, y, a, len, w, w * 0.6, range(-0.5, 0.5), wood, 0.1, 4);
    if (depth === 0) return;
    for (let i = 0; i < 3; i++) branch(p[0], p[1], p[2] + range(-1.1, 1.1), len * range(0.5, 0.75), w * 0.6, depth - 1);
  };
  for (let i = 0; i < 4; i++) branch(256 + range(-30, 30), 4, Math.PI / 2 + range(-0.6, 0.6), range(120, 170), 11, 3);
}

// The grass and flower cells hold no colour: red is brightness, green marks heads and petals.
const grey = (v) => [v, 0, 0];
const head = (v) => [v, 1, 0];

function blade(x, len, angle, width, tone) {
  stroke(x, 2, angle, len, width, 0.8, range(-0.75, 0.75), grey(tone * 0.72), 0.8, 7, grey(Math.min(1, tone * 1.15)));
}

// a feathery seed head on the end of a stalk
function panicle(x, y, a, size) {
  for (let i = 0; i < 26; i++) {
    const t = i / 26, u = x + Math.cos(a) * size * t, v = y + Math.sin(a) * size * t;
    for (let side = -1; side <= 1; side += 2) {
      stroke(u, v, a + side * range(0.25, 0.75), (1 - t * 0.7) * size * 0.24 * range(0.7, 1.3), 4.2, 1.4, 0,
        head(range(0.55, 0.95)), 1, 2);
    }
  }
}

function stalk(x, len, angle, size) {
  const bend = range(-0.35, 0.35);
  const p = stroke(x, 2, angle, len, 4, 2, bend, grey(range(0.5, 0.75)), 0.8, 8);
  panicle(p[0], p[1], p[2], size);
}

function tuft() {
  for (let i = 0; i < 120; i++) {
    const x = 256 + range(-150, 150);
    const lean = (x - 256) * -0.0016 + range(-0.42, 0.42);
    blade(x, (range(170, 470) - Math.abs(x - 256) * 0.6) * (i < 40 ? 0.7 : 1), Math.PI / 2 + lean, range(5.5, 11), 0.34 + 0.5 * (i / 120) + range(-0.1, 0.1));
  }
}

function dryTuft() {
  for (let i = 0; i < 85; i++) {
    const x = 256 + range(-140, 140);
    blade(x, range(130, 360), Math.PI / 2 + (x - 256) * -0.0016 + range(-0.45, 0.45), range(5, 9), 0.36 + 0.45 * (i / 85));
  }
  for (let i = 0; i < 17; i++) {
    const x = 256 + range(-110, 110);
    stalk(x, range(250, 400), Math.PI / 2 + (x - 256) * -0.0012 + range(-0.2, 0.2), range(50, 84));
  }
}

function stalks() {
  for (let i = 0; i < 45; i++) {
    const x = 256 + range(-160, 160);
    blade(x, range(70, 220), Math.PI / 2 + range(-0.6, 0.6), range(5, 8), range(0.35, 0.7));
  }
  for (let i = 0; i < 24; i++) {
    const x = 256 + range(-150, 150);
    stalk(x, range(250, 420), Math.PI / 2 + (x - 256) * -0.0009 + range(-0.16, 0.16), range(48, 78));
  }
}

function parsley() {
  for (let i = 0; i < 24; i++) {
    const x = 256 + range(-110, 110);
    blade(x, range(60, 190), Math.PI / 2 + range(-0.8, 0.8), range(7, 14), range(0.3, 0.6));
  }
  for (let i = 0; i < 7; i++) {
    const x = 256 + range(-90, 90);
    const p = stroke(x, 2, Math.PI / 2 + (x - 256) * -0.0018 + range(-0.2, 0.2), range(250, 440), 7, 3.5, range(-0.3, 0.3), grey(0.55), 0.8, 7);
    // a flat umbel of tiny white florets
    for (let k = 0; k < 8; k++) {
      const u = p[0] + range(-52, 52), v = p[1] + range(-6, 24);
      stroke(p[0], p[1] - 30, Math.atan2(v - p[1] + 30, u - p[0]), Math.hypot(u - p[0], v - p[1] + 30), 2.5, 1.5, 0, grey(0.5), 0.8, 2);
      for (let j = 0; j < 7; j++) dot(u + range(-13, 13), v + range(-7, 7), range(3.5, 6.5), head(range(0.7, 1)));
    }
  }
}

function willowherb() {
  for (let i = 0; i < 8; i++) {
    const x = 256 + range(-100, 100);
    const a = Math.PI / 2 + (x - 256) * -0.0012 + range(-0.14, 0.14), len = range(260, 440);
    stroke(x, 2, a, len, 6, 3, 0, grey(0.5), 0.8, 4);
    for (let k = 0; k < 16; k++) {
      const t = k / 24;
      leaf(x + Math.cos(a) * len * t, 2 + Math.sin(a) * len * t, a + (k & 1 ? 1 : -1) * range(0.7, 1.2), range(36, 58), 11, grey(range(0.35, 0.75)));
    }
    for (let k = 0; k < 34; k++) {
      const t = 0.66 + 0.34 * (k / 34);
      const u = x + Math.cos(a) * len * t + range(-22, 22) * (1.05 - t) * 3, v = 2 + Math.sin(a) * len * t;
      dot(u, v, range(5, 9), head(range(0.6, 1)));
    }
  }
}

function yellow() {
  for (let i = 0; i < 80; i++) {
    const x = 256 + range(-220, 220);
    blade(x, range(40, 150), Math.PI / 2 + range(-0.9, 0.9), range(8, 15), range(0.3, 0.65));
  }
  for (let i = 0; i < 26; i++) {
    const x = 256 + range(-210, 210);
    const p = stroke(x, 2, Math.PI / 2 + range(-0.25, 0.25), range(90, 290) - Math.abs(x - 256) * 0.3, 4, 2.5, range(-0.3, 0.3), grey(0.55), 0.8, 4);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      dot(p[0] + Math.cos(a) * 9, p[1] + Math.sin(a) * 5.5, 7.5, head(range(0.75, 1)));
    }
    dot(p[0], p[1], 5, head(0.6));
  }
}

// mean colour behind each cell's shapes, so filtering never pulls in black
export const BACKGROUND = [
  [0.07, 0.12, 0.022], [0.13, 0.21, 0.042], [0.028, 0.06, 0.022], [0.042, 0.08, 0.033], [0.062, 0.1, 0.02], [0.06, 0.085, 0.02],
  [0.08, 0.14, 0.026], [0.055, 0.1, 0.022], [0.05, 0.038, 0.027], [0.6, 0, 0], [0.6, 0.1, 0], [0.62, 0.3, 0],
  [0.6, 0.3, 0], [0.55, 0.3, 0], [0.55, 0.25, 0], [0.065, 0.11, 0.02],
];

// Vertices of all the drawings, cell by cell: { data, first, count } with vertex ranges per cell.
export function buildShapes() {
  out = [];
  const first = [], counts = [];
  const draw = [
    () => cluster([0.022, 0.048, 0.008], [0.15, 0.23, 0.04], 190, 58, OAK_EDGE),
    birch, spruce, juniper,
    () => cluster([0.02, 0.042, 0.008], [0.12, 0.185, 0.035], 430, 32, OVAL_EDGE, 14),
    gorse, bracken, bramble, twigs, tuft, dryTuft, stalks, parsley, willowherb, yellow,
    () => cluster([0.024, 0.052, 0.009], [0.14, 0.22, 0.04], 470, 37, OVAL_EDGE, 11),
  ];
  for (let c = 0; c < draw.length; c++) {
    ox = (c % CELLS) * CELL;
    oy = Math.floor(c / CELLS) * CELL;
    seed = 4201 + c * 131;
    count = 0;
    first.push(out.length / STRIDE);
    draw[c]();
    counts.push(out.length / STRIDE - first[c]);
  }
  const data = new Float32Array(out);
  out = null;
  return { data, first, count: counts };
}
