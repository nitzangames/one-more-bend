// Top-down PNG of the generated world, north up.
//   node tools/map.mjs out.png [--seed n] [--s metres] [--km 3] [--strip] [--margin metres] [--scale px/m]
// --strip renders 12 km of road as side-by-side 2 km tiles.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { balance, validate } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import { initNoise } from '../src/logic/rng.js';
import { ensureRoad, resetRoad, sampleAtS } from '../src/logic/road.js';
import { bakeBlock } from '../src/logic/terrain.js';
import { buildWallChunk } from '../src/logic/walls.js';
import { emitProps } from '../src/logic/place.js';
import * as E from '../src/enums.js';

const args = process.argv.slice(2);
function option(name, fallback) {
  const i = args.indexOf('--' + name);
  return i < 0 ? fallback : Number(args[i + 1]);
}
const strip = args.includes('--strip');
const out = args[0] && !args[0].startsWith('--') ? args[0] : 'shots/map.png';
const startS = option('s', 0);
const km = option('km', strip ? 12 : 3);
const tileLen = strip ? 2000 : km * 1000;
const MARGIN = option('margin', 170);
const SCALE = option('scale', 0);

validate(balance);
const gd = {};
allocateGameData(gd, balance);
gd.seed = option('seed', balance.defaultSeed);
initNoise(gd, balance.terrainSeed);
resetRoad(gd, balance);

const bakeMs = [];
let maxGrade = 0, minRadius = 1e9, stoneTotal = 0, treeTotal = 0, propTotal = 0, wireTotal = 0;
const treeByType = new Array(E.TREE_COUNT).fill(0);
const TREE_RGB = [[36, 82, 30], [112, 150, 60], [14, 52, 46], [78, 96, 44], [196, 170, 40], [70, 116, 56]];
const PROP_RGB = [[230, 40, 40], [230, 40, 40], [230, 40, 40], [255, 255, 255], [120, 80, 40], [255, 40, 220],
  [255, 255, 255], [190, 80, 60], [190, 110, 60], [40, 25, 15], [255, 150, 0], [255, 0, 0], [0, 80, 255],
  [240, 250, 240], [105, 65, 35], [165, 165, 172], [200, 190, 170], [235, 235, 235]];

// Moves the virtual car to s, generating road and draining the prop queue on the way.
function advance(s) {
  while (gd.finalS < s + balance.road.ahead) ensureRoad(gd, balance, gd.finalZ - 1);
}

function makeImage(w, h, rgb) {
  const px = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) px.set(rgb, i * 3);
  return { w, h, px };
}

function dot(img, x, y, r, rgb) {
  for (let j = Math.floor(y - r); j <= y + r; j++) {
    for (let i = Math.floor(x - r); i <= x + r; i++) {
      if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
      if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 > r * r + 0.3) continue;
      img.px.set(rgb, (j * img.w + i) * 3);
    }
  }
}

function line(img, x0, y0, x1, y1, r, rgb) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.6));
  for (let k = 0; k <= n; k++) dot(img, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, r, rgb);
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function renderTile(from, to, scale) {
  advance(to);
  const mask = balance.road.cap - 1;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let id = Math.ceil(from / 2); id <= to / 2; id++) {
    const x = gd.trackX[id & mask], z = gd.trackZ[id & mask];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  x0 -= MARGIN; x1 += MARGIN; z0 -= MARGIN; z1 += MARGIN;
  if (!scale && x1 - x0 < 560) { const c = (x0 + x1) / 2; x0 = c - 280; x1 = c + 280; }
  const s = scale || Math.min(2, 1800 / Math.max(x1 - x0, z1 - z0));
  const img = makeImage(Math.ceil((x1 - x0) * s), Math.ceil((z1 - z0) * s), [0, 0, 0]);
  const X = (x) => (x - x0) * s, Y = (z) => (z - z0) * s;
  const trees = [];

  for (let bz = Math.floor(z0 / 96); bz <= Math.floor(z1 / 96); bz++) {
    for (let bx = Math.floor(x0 / 96); bx <= Math.floor(x1 / 96); bx++) {
      const slot = (bz & 31) * 32 + (bx & 31);
      const t0 = performance.now();
      bakeBlock(gd, balance, slot, bx, bz);
      bakeMs.push(performance.now() - t0);
      const height = (x, z) => {
        const gx = Math.max(0, Math.min(64.999, (x - bx * 96) / 1.5 + 0.5));
        const gz = Math.max(0, Math.min(64.999, (z - bz * 96) / 1.5 + 0.5));
        const i = Math.floor(gx), j = Math.floor(gz), tx = gx - i, tz = gz - j, e = j * 66 + i;
        return (gd.eH[e] * (1 - tx) + gd.eH[e + 1] * tx) * (1 - tz) + (gd.eH[e + 66] * (1 - tx) + gd.eH[e + 67] * tx) * tz;
      };
      const i0 = Math.max(0, Math.ceil(X(bx * 96) - 0.5)), i1 = Math.min(img.w - 1, Math.ceil(X((bx + 1) * 96) - 0.5) - 1);
      const j0 = Math.max(0, Math.ceil(Y(bz * 96) - 0.5)), j1 = Math.min(img.h - 1, Math.ceil(Y((bz + 1) * 96) - 0.5) - 1);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) / s, z = z0 + (j + 0.5) / s;
          const h = height(x, z);
          const gx = Math.floor(x / 1.5), gz = Math.floor(z / 1.5);
          const m = ((gz & 2047) * 2048 + (gx & 2047)) * 4;
          const dry = gd.maskNear[m + 1] / 255, wood = gd.maskNear[m + 2] / 255, grass = gd.maskNear[m + 3] / 255;
          let c = mix([86, 122, 58], [182, 158, 84], dry);
          c = mix([128, 118, 94], c, Math.min(1, grass * 1.4));
          c = mix(c, [44, 70, 40], wood * 0.75);
          c = mix(c, [235, 232, 225], Math.min(1, Math.max(0, (h - 130) / 180)));
          const dx = (height(x + 2, z) - height(x - 2, z)) / 4, dz = (height(x, z + 2) - height(x, z - 2)) / 4;
          const shade = Math.max(0.35, Math.min(1.45, 1 + (dx + dz) * 0.9)); // light from the north-west
          c = [c[0] * shade, c[1] * shade, c[2] * shade];
          if (Math.floor(h / 10) !== Math.floor(height(x + 1.2 / s, z) / 10) || Math.floor(h / 10) !== Math.floor(height(x, z + 1.2 / s) / 10)) {
            c = [c[0] * 0.82, c[1] * 0.82, c[2] * 0.82];
          }
          if (h < 0) c = mix([96, 142, 170], [30, 62, 100], Math.min(1, -h / 5));
          img.px.set([Math.min(255, c[0]), Math.min(255, c[1]), Math.min(255, c[2])], (j * img.w + i) * 3);
        }
      }
      for (let k = 0; k < gd.treeBlockCount[slot]; k++) {
        const t = slot * 64 + k;
        trees.push([gd.treeX[t], gd.treeZ[t], gd.treeType[t], gd.treeScale[t]]);
      }
    }
  }

  // road
  for (let id = 0; id + 1 < gd.trackHead; id++) {
    if (id < gd.trackTail) continue;
    const a = id & mask, b = (id + 1) & mask;
    const bridge = gd.trackFlags[a] & E.TRACK_BRIDGE;
    line(img, X(gd.trackX[a]), Y(gd.trackZ[a]), X(gd.trackX[b]), Y(gd.trackZ[b]), Math.max(1, gd.trackHalfW[a] * s),
      bridge ? [200, 186, 160] : [58, 58, 64]);
  }
  for (let d = 0; d <= (gd.trackHead - 1) * 2; d += 100) {
    if (d / 2 < gd.trackTail) continue;
    sampleAtS(gd, balance, d);
    const len = d % 500 === 0 ? 14 : 7, h = gd.qHeading;
    line(img, X(gd.qX - Math.cos(h) * len), Y(gd.qZ - Math.sin(h) * len), X(gd.qX + Math.cos(h) * len), Y(gd.qZ + Math.sin(h) * len),
      0.6, d % 1000 === 0 ? [255, 60, 60] : [255, 255, 255]);
  }

  // walls
  for (let c = Math.ceil(Math.max(from - 200, gd.trackTail * 2) / 16); (c + 1) * 16 <= Math.min(to + 200, gd.finalS); c++) {
    buildWallChunk(gd, balance, c);
    const slot = c & (balance.walls.chunks - 1);
    if (c * 16 >= from && c * 16 < to) stoneTotal += gd.stoneCount[slot];
    for (let k = 0; k < gd.stoneCount[slot]; k++) {
      const o = (slot * balance.walls.maxStones + k) * 8;
      dot(img, X(gd.stoneData[o]), Y(gd.stoneData[o + 2]), Math.max(0.7, 0.25 * s), [222, 214, 196]);
    }
  }

  for (const [x, z, type, scale] of trees) {
    treeByType[type]++;
    treeTotal++;
    dot(img, X(x), Y(z), Math.max(1.2, (type === 3 || type === 4 ? 1.3 : 2.6) * scale * s), TREE_RGB[type]);
  }

  // props and wires: walk the car along the tile so the queue drains in order
  for (let at = from; at <= to; at += 200) {
    gd.carS = at;
    const before = gd.propHead, wires = gd.wireHead;
    emitProps(gd, balance);
    for (let id = before; id < gd.propHead; id++) {
      const i = id & (balance.props.cap - 1), type = gd.propType[i];
      propTotal++;
      const r = type === E.PROP_HOUSE_A || type === E.PROP_HOUSE_B ? 5 * s : type === E.PROP_RUIN ? 6 * s
        : type === E.PROP_TURBINE ? 7 * s : type === E.PROP_FENCE_POST ? 0.8 : Math.max(2, 1.4 * s);
      dot(img, X(gd.propX[i]), Y(gd.propZ[i]), Math.max(0.8, r), PROP_RGB[type]);
    }
    for (let id = wires; id < gd.wireHead; id++) {
      const o = (id & (balance.props.wireCap - 1)) * 6, w = gd.wireData;
      wireTotal++;
      line(img, X(w[o]), Y(w[o + 2]), X(w[o + 3]), Y(w[o + 5]), 0.3, [20, 20, 20]);
    }
  }
  return { img, scale: s };
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function writePng(path, img) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(img.w, 0);
  head.writeUInt32BE(img.h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const raw = Buffer.alloc((img.w * 3 + 1) * img.h);
  for (let j = 0; j < img.h; j++) raw.set(img.px.subarray(j * img.w * 3, (j + 1) * img.w * 3), j * (img.w * 3 + 1) + 1);
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

// Grade and radius over the samples of [from, to).
function measure(from, to) {
  const mask = balance.road.cap - 1;
  for (let id = Math.max(gd.trackTail, Math.ceil(from / 2)); id < to / 2 && id + 1 < gd.trackHead; id++) {
    const a = id & mask, b = (id + 1) & mask;
    maxGrade = Math.max(maxGrade, Math.abs(gd.trackY[b] - gd.trackY[a]) / 2);
    let d = gd.trackHeading[b] - gd.trackHeading[a];
    d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
    if (Math.abs(d) > 1e-6) minRadius = Math.min(minRadius, 2 / Math.abs(d));
  }
}

let image;
if (strip) {
  const tiles = [];
  for (let from = startS; from < startS + km * 1000; from += tileLen) {
    tiles.push(renderTile(from, from + tileLen, 0.55).img);
    measure(from, from + tileLen);
  }
  const w = tiles.reduce((a, t) => a + t.w + 8, 0), h = Math.max(...tiles.map((t) => t.h));
  image = makeImage(w, h, [20, 20, 20]);
  let x = 0;
  for (const t of tiles) {
    for (let j = 0; j < t.h; j++) image.px.set(t.px.subarray(j * t.w * 3, (j + 1) * t.w * 3), (j * w + x) * 3);
    x += t.w + 8;
  }
} else {
  image = renderTile(startS, startS + km * 1000, SCALE).img;
  measure(startS, startS + km * 1000);
}
writePng(out, image);

bakeMs.sort((a, b) => a - b);
const mean = bakeMs.reduce((a, b) => a + b, 0) / bakeMs.length;
console.log(`wrote ${out} ${image.w}x${image.h}`);
console.log(`blocks ${bakeMs.length}  bake mean ${mean.toFixed(2)} ms  p99 ${bakeMs[Math.floor(bakeMs.length * 0.99)].toFixed(2)} ms  max ${bakeMs.at(-1).toFixed(2)} ms`);
console.log(`trees ${treeTotal} [oak birch spruce juniper gorse hawthorn] ${treeByType.join(' ')}`);
console.log(`stones ${stoneTotal}  props ${propTotal}  wires ${wireTotal}  overflow ${gd.overflow}`);
console.log(`max grade ${(maxGrade * 100).toFixed(1)}%  min radius ${minRadius.toFixed(1)} m  road generated ${(gd.finalS / 1000).toFixed(1)} km`);
