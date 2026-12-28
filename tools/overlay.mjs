// Lays our film-camera geometry over a mockup video frame and measures how far off it is.
//   node tools/overlay.mjs <frame...|all> --frames <dir of f_0001.jpg...> [--out dir] [--no-render]
// Writes shots/overlay_<frame>.png: the mockup and our ?proxy=1 render at 50% each, with our projected
// road edges (yellow), wall lines (magenta), skyline (cyan), horizon (green) and landmarks (white),
// and the hand-picked reference pixels of docs/analysis/refpoints.json (red).
// Errors: road edges, walls and landmarks in % of frame width, skyline and horizon in % of height.
import fs from 'node:fs';
import path from 'node:path';
import { liftPart } from '../src/logic/footprint.js';
import { balance } from '../src/balance.js';
import { allocateGameData } from '../src/gameData.js';
import * as E from '../src/enums.js';
import { filmSeek, filmShotOf } from '../src/logic/film.js';
import { sampleHeight } from '../src/logic/terrain.js';
import { basis } from '../src/board/mat.js';
import { ROOT } from './serve.mjs';
import { capture, open } from './shot.mjs';

const W = 1920, H = 1080;
const LIMITS = { road: 2, landmark: 2.5, skyline: 3, horizon: 1.5 };
const refs = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/analysis/refpoints.json'), 'utf8'));

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const framesDir = opt('--frames', process.env.MOCKUP_FRAMES);
const outDir = opt('--out', path.join(ROOT, 'shots'));
const noRender = args.includes('--no-render');
let frames = args.filter((a) => a !== '--no-render');
if (!frames.length) {
  console.log('usage: node tools/overlay.mjs <frame...|all> --frames <dir> [--out dir] [--no-render]');
  process.exit(2);
}
if (frames[0] === 'all') frames = Object.keys(refs.frames);
frames = frames.map(Number);

// ---- camera and projection
const b = new Float64Array(9);
function camera(gd) {
  basis(b, gd.camYaw, gd.camPitch, gd.camRoll);
  const t = Math.tan(gd.camFov / 2);
  return { o: [gd.camX, gd.camY, gd.camZ], r: [b[0], b[1], b[2]], u: [b[3], b[4], b[5]], f: [b[6], b[7], b[8]], tx: t * W / H, ty: t };
}
function project(cam, x, y, z) {
  const dx = x - cam.o[0], dy = y - cam.o[1], dz = z - cam.o[2];
  const depth = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
  if (depth < NEAR) return null;
  const sx = (dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2]) / depth / cam.tx;
  const sy = (dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) / depth / cam.ty;
  return [(0.5 + sx / 2) * W, (0.5 - sy / 2) * H];
}
// world direction through a pixel
function ray(cam, u, v) {
  const sx = (u / W * 2 - 1) * cam.tx, sy = (1 - v / H * 2) * cam.ty;
  return [0, 1, 2].map((k) => cam.f[k] + cam.r[k] * sx + cam.u[k] * sy);
}

// ---- our geometry
const NEAR = 0.6;
const depthOf = (cam, p) => (p[0] - cam.o[0]) * cam.f[0] + (p[1] - cam.o[1]) * cam.f[1] + (p[2] - cam.o[2]) * cam.f[2];

// Projects a world polyline, cut at the near plane; a null point breaks the line.
function projectLine(cam, points) {
  const lines = [[]];
  const end = () => { if (lines[lines.length - 1].length) lines.push([]); };
  const add = (p) => {
    const q = project(cam, p[0], p[1], p[2]);
    if (q) lines[lines.length - 1].push(q);
  };
  let last = null;
  for (const p of points) {
    if (!p) { end(); last = null; continue; }
    const d = depthOf(cam, p);
    if (last) {
      const dl = depthOf(cam, last);
      if ((d < NEAR) !== (dl < NEAR)) {
        const t = (NEAR + 1e-3 - dl) / (d - dl);
        add([0, 1, 2].map((k) => last[k] + (p[k] - last[k]) * t));
      }
    }
    if (d < NEAR) { if (last && depthOf(cam, last) >= NEAR) end(); } else add(p);
    last = p;
  }
  return lines;
}

function roadLines(gd, cam) {
  const pts = { roadL: [], roadR: [], wallL: [], wallR: [], wallTopL: [], wallTopR: [] };
  const mask = balance.road.cap - 1, here = Math.floor(gd.carS / 2);
  for (let id = Math.max(gd.trackTail, here - 60); id < Math.min(gd.trackHead, here + 500); id++) {
    const i = id & mask, h = gd.trackHeading[i], cx = Math.cos(h), cz = Math.sin(h);
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1, name = side === 0 ? 'L' : 'R';
      const x = gd.trackX[i] + cx * sign * gd.trackHalfW[i], z = gd.trackZ[i] + cz * sign * gd.trackHalfW[i];
      pts['road' + name].push([x, gd.trackY[i] + balance.road.crown, z]);
      const j = i * 2 + side;
      if (gd.wallSegStyle[j] === E.WALL_NONE) {
        pts['wall' + name].push(null);
        pts['wallTop' + name].push(null);
        continue;
      }
      const lat = gd.wallSegLat[j], wx = gd.trackX[i] + cx * lat, wz = gd.trackZ[i] + cz * lat;
      const y = gd.wallSegStyle[j] === E.WALL_PARAPET ? gd.trackY[i] : sampleHeight(gd, balance, wx, wz);
      pts['wall' + name].push([wx, y + 0.35, wz]); // the foot hides in the grass
      pts['wallTop' + name].push([wx, y + gd.wallSegH[j], wz]);
    }
  }
  return Object.fromEntries(Object.entries(pts).map(([key, list]) => [key, projectLine(cam, list)]));
}

function liveTrees(gd) {
  const out = [], per = balance.trees.perBlock;
  for (let slot = 0; slot < 1024; slot++) {
    for (let n = 0; n < gd.treeBlockCount[slot]; n++) {
      const t = slot * per + n, type = gd.treeType[t], k = gd.treeScale[t];
      out.push({ x: gd.treeX[t], y: gd.treeY[t], z: gd.treeZ[t], h: balance.trees.height[type] * k, r: balance.trees.radius[type] * k, type });
    }
  }
  return out;
}

// Topmost pixel row of terrain or trees in column u.
// The visible terrain edge in column u nearest to row v: a near crest has land above it, so it is not the skyline.
function crestAt(gd, cam, u, v) {
  const d = ray(cam, u, v), len = Math.hypot(d[0], d[2]), dx = d[0] / len, dz = d[2] / len;
  let top = H * 2, rising = false, best = H * 2;
  const offer = () => { if (Math.abs(top - v) < Math.abs(best - v)) best = top; };
  for (let t = 4; t < 9000; t += 0.6 + t * 0.008) {
    const x = cam.o[0] + dx * t, z = cam.o[2] + dz * t;
    const p = project(cam, x, sampleHeight(gd, balance, x, z), z);
    if (p && p[1] < top) { top = p[1]; rising = true; } else if (rising) { offer(); rising = false; }
  }
  offer();
  return best;
}

function skylineAt(gd, cam, trees, u, vGuess) {
  const d = ray(cam, u, vGuess), len = Math.hypot(d[0], d[2]), dx = d[0] / len, dz = d[2] / len;
  let best = H * 2;
  for (let t = 4; t < 9000; t += 0.6 + t * 0.008) {
    const x = cam.o[0] + dx * t, z = cam.o[2] + dz * t;
    const p = project(cam, x, sampleHeight(gd, balance, x, z), z);
    if (p && p[1] < best) best = p[1];
  }
  for (const t of trees) {
    const top = project(cam, t.x, t.y + t.h, t.z);
    if (!top || top[1] >= best) continue;
    const depth = (t.x - cam.o[0]) * cam.f[0] + (t.z - cam.o[2]) * cam.f[2];
    const rpx = t.r / depth / cam.tx * W / 2, off = Math.abs(top[0] - u);
    if (off >= rpx) continue;
    const tall = t.h / depth / cam.ty * H / 2, q = off / rpx;
    // conifers taper to a point; broadleaf crowns are round
    const v = top[1] + tall * (t.type === E.TREE_SPRUCE || t.type === E.TREE_JUNIPER ? q * 0.75 : (1 - Math.sqrt(1 - q * q)) * 0.4);
    if (v < best) best = v;
  }
  return best;
}

// recipe coordinates -> world, for the first instance of the shot's recipe
function recipeToWorld(gd, rc) {
  const mask = balance.road.instCap - 1;
  for (let id = 0; id < gd.finalInst; id++) {
    const slot = id & mask;
    if (gd.instRecipe[slot] !== rc) continue;
    const h = gd.instHeading[slot], s = Math.sin(h), c = Math.cos(h), ox = gd.instAnchorX[slot], oz = gd.instAnchorZ[slot];
    return (x, z) => [ox + c * x + s * z, oz + s * x - c * z];
  }
  throw new Error('recipe not on the road');
}

function landmark(gd, cam, trees, toWorld, sel) {
  if (sel.point) {
    const [x, z] = toWorld(sel.point[0], sel.point[1]);
    return project(cam, x, sel.point[2], z);
  }
  const near = toWorld(...(sel.tree ?? sel.near));
  if (sel.tree) {
    let best = null, gap = 8;
    for (const t of trees) {
      const d = Math.hypot(t.x - near[0], t.z - near[1]);
      if (d < gap) { gap = d; best = t; }
    }
    return best && project(cam, best.x, best.y + best.h, best.z);
  }
  const type = E['PROP_' + sel.prop], cap = balance.props.pendingCap - 1;
  let found = -1, gap = 8;
  for (let id = 0; id < gd.pendHead; id++) {
    const i = id & cap;
    if (gd.pendType[i] !== type) continue;
    const d = Math.hypot(gd.pendX[i] - near[0], gd.pendZ[i] - near[1]);
    if (d < gap) { gap = d; found = i; }
  }
  if (found < 0) return null;
  const parts = balance.props.parts[type];
  let part = parts[sel.part ?? 0];
  if (sel.part === undefined) for (const q of parts) if (q[1] + q[4] / 2 > part[1] + part[4] / 2) part = q;
  const k = gd.pendScale[found], h = gd.pendYaw[found];
  const x = gd.pendX[found] + (Math.cos(h) * part[0] + Math.sin(h) * part[2]) * k;
  const z = gd.pendZ[found] + (Math.sin(h) * part[0] - Math.cos(h) * part[2]) * k;
  const up = liftPart(part[1] + (sel.mid ? 0 : part[4] / 2), balance.props.stretch[type], gd.pendHScale[found]);
  return project(cam, x, gd.pendY[found] + up * k, z);
}

// ---- measuring
function densify(line, step) {
  const out = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  return out;
}
function distance(p, lines) {
  let best = W;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t));
    }
  }
  return best;
}
const stats = (values) => {
  const s = [...values].sort((a, c) => a - c);
  return { med: s[s.length >> 1], p90: s[Math.floor((s.length - 1) * 0.9)], max: s[s.length - 1] };
};
const fmt = (s) => `${s.med.toFixed(1)}/${s.p90.toFixed(1)}/${s.max.toFixed(1)}`;

function measure(frame) {
  const gd = {};
  allocateGameData(gd, balance);
  gd.seed = 1;
  filmSeek(gd, balance, frame);
  const cam = camera(gd), ref = refs.frames[frame] ?? {};
  const film = balance.film, shot = film.shots[filmShotOf(film, frame)];
  const trees = liveTrees(gd), lines = roadLines(gd, cam);
  const report = {}, draw = { lines, ref, marks: [], sky: [] };

  for (const key of ['roadL', 'roadR', 'wallL', 'wallR', 'wallTopL', 'wallTopR']) {
    if (!ref[key]) continue;
    report[key] = stats(densify(ref[key], 30).map((p) => distance(p, lines[key]) / W * 100));
  }
  const toWorld = recipeToWorld(gd, shot.recipe);
  const letter = { [E.RC_A_DAWN]: 'A', [E.RC_B_LAKE_BRIDGE]: 'B', [E.RC_D_RIDGE]: 'D', [E.RC_E_VILLAGE]: 'E' }[shot.recipe];
  const marks = {};
  for (const [name, px] of Object.entries(ref.marks ?? {})) {
    const at = landmark(gd, cam, trees, toWorld, refs.selectors[letter][name]);
    marks[name] = at ? Math.hypot(at[0] - px[0], at[1] - px[1]) / W * 100 : 100;
    draw.marks.push({ name, ref: px, at });
  }
  report.marks = marks;

  if (ref.skyline) {
    const errs = [];
    for (const [u, v] of densify(ref.skyline, 40)) {
      const ours = skylineAt(gd, cam, trees, u, v);
      draw.sky.push([u, ours]);
      errs.push(Math.abs(ours - v) / H * 100);
    }
    report.skyline = stats(errs);
  }
  if (ref.ridge) {
    report.ridge = stats(densify(ref.ridge, 60).map(([u, v]) => Math.abs(crestAt(gd, cam, u, v) - v) / H * 100));
  }

  // horizon: the row of a level ray straight ahead
  const fl = Math.hypot(cam.f[0], cam.f[2]);
  const far = project(cam, cam.o[0] + cam.f[0] / fl * 1e6, cam.o[1], cam.o[2] + cam.f[2] / fl * 1e6);
  const track = JSON.parse(fs.readFileSync(path.join(ROOT, `docs/analysis/shot${filmShotOf(film, frame) + 1}_track.json`), 'utf8'));
  const solve = track.frames[frame - shot.first];
  draw.horizon = far[1];
  if (solve && typeof solve.horizonY === 'number') report.horizon = Math.abs(far[1] / H - solve.horizonY) * 100;
  return { report, draw };
}

// ---- picture
async function composite(page, mockup, ours, draw, out) {
  const png = await page.evaluate(async (a, c, d, W, H) => {
    const load = (src) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d');
    g.drawImage(await load(a), 0, 0, W, H);
    if (c) {
      g.globalAlpha = 0.5;
      g.drawImage(await load(c), 0, 0, W, H);
      g.globalAlpha = 1;
    }
    const stroke = (pts, colour, width = 2) => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    };
    const dot = (p, colour, r = 3) => {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(p[0], p[1], r, 0, 7);
      g.fill();
    };
    for (const [key, list] of Object.entries(d.lines)) for (const line of list) stroke(line, key.startsWith('road') ? '#ffe000' : '#ff30ff');
    stroke(d.sky, '#00ffff');
    stroke([[0, d.horizon], [W, d.horizon]], '#30ff30', 1);
    for (const [key, list] of Object.entries(d.ref)) {
      if (key !== 'marks') for (const p of list) dot(p, '#ff2020');
    }
    g.font = '18px sans-serif';
    for (const m of d.marks) {
      dot(m.ref, '#ff2020', 6);
      if (m.at) {
        stroke([m.ref, m.at], '#ffffff', 1);
        dot(m.at, '#ffffff', 5);
      }
      g.fillStyle = '#ffffff';
      g.fillText(m.name, m.ref[0] + 8, m.ref[1] - 8);
    }
    return canvas.toDataURL('image/png');
  }, mockup, ours, draw, W, H);
  fs.writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'));
}

const dataUrl = (file, type) => `data:image/${type};base64,` + fs.readFileSync(file).toString('base64');
let session = null, page = null, failed = false;
if (framesDir) {
  session = await open();
  page = await session.browser.newPage();
  await page.goto(`http://127.0.0.1:${session.port}/tools/blank.html`);
}
fs.mkdirSync(outDir, { recursive: true });
console.log('errors as median/p90/max; road, walls, landmarks in % of width; skyline, horizon in % of height');
console.log(`limits: road ${LIMITS.road}, landmarks ${LIMITS.landmark}, skyline ${LIMITS.skyline}, horizon ${LIMITS.horizon}`);
for (const frame of frames) {
  const { report, draw } = measure(frame);
  const parts = [`f${frame}`];
  for (const key of ['roadL', 'roadR', 'wallL', 'wallR', 'wallTopL', 'wallTopR', 'skyline', 'ridge']) {
    if (report[key]) parts.push(`${key} ${fmt(report[key])}`);
  }
  for (const [name, err] of Object.entries(report.marks)) parts.push(`${name} ${err.toFixed(1)}`);
  if (report.horizon !== undefined) parts.push(`horizon ${report.horizon.toFixed(1)}`);
  console.log(parts.join('  '));
  if (!session) continue;
  let ours = null;
  if (!noRender) {
    const file = path.join(outDir, `film_${frame}.png`);
    const { errors } = await capture(session, `film=${frame}&proxy=1`, file, 1280, 720);
    if (errors.length) {
      console.error(errors.join('\n'));
      failed = true;
    }
    ours = dataUrl(file, 'png');
  }
  const mockup = dataUrl(path.join(framesDir, `f_${String(frame).padStart(4, '0')}.jpg`), 'jpeg');
  await composite(page, mockup, ours, draw, path.join(outDir, `overlay_${frame}.png`));
}
if (session) await session.close();
if (failed) process.exit(1);
