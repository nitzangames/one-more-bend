// Colour and tone figures of one picture against another. Pure functions over RGBA byte arrays, so
// they run in the page that decodes the images (tools/tone.mjs) as well as under node.
export const COLS = 16, ROWS = 9;
export const PERCENTILES = [1, 5, 25, 50, 75, 95, 99];
const CELL = 32; // px, for local contrast
const GREEN_HUE = [95, 170], GREEN_CHROMA = 5; // degrees in the a*b* plane

const LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const pivot = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

// sRGB bytes to CIELAB (D65), one Float32Array of L, a, b per pixel.
export function toLab(rgba) {
  const n = rgba.length / 4, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = LINEAR[rgba[i * 4]], g = LINEAR[rgba[i * 4 + 1]], b = LINEAR[rgba[i * 4 + 2]];
    const x = pivot((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = pivot(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = pivot((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    out[i * 3] = 116 * y - 16;
    out[i * 3 + 1] = 500 * (x - y);
    out[i * 3 + 2] = 200 * (y - z);
  }
  return out;
}

// 1 where a pixel counts: everywhere but the box [x0, y0, x1, y1] (0..1) round the car.
export function validMask(w, h, box) {
  const m = new Uint8Array(w * h).fill(1);
  if (!box) return m;
  for (let y = Math.max(0, Math.floor(box[1] * h)); y < Math.min(h, Math.ceil(box[3] * h)); y++) {
    for (let x = Math.max(0, Math.floor(box[0] * w)); x < Math.min(w, Math.ceil(box[2] * w)); x++) m[y * w + x] = 0;
  }
  return m;
}

// 1 where the mockup shows sky: above the skyline polyline (points in 0..1), less a margin.
export function skyMask(w, h, skyline, margin) {
  const m = new Uint8Array(w * h);
  if (!skyline) return m;
  for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w;
    for (let i = 1; i < skyline.length; i++) {
      const a = skyline[i - 1], b = skyline[i];
      if (u < a[0] || u > b[0]) continue;
      const v = a[1] + (b[1] - a[1]) * ((u - a[0]) / Math.max(b[0] - a[0], 1e-6)) - margin;
      for (let y = 0; y < Math.min(h, Math.floor(v * h)); y++) m[y * w + x] = 1;
      break;
    }
  }
  return m;
}

function cellMeans(lab, w, h, valid) {
  const mean = new Float32Array(COLS * ROWS * 3), used = new Uint8Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const x0 = Math.floor(i * w / COLS), x1 = Math.floor((i + 1) * w / COLS);
      const y0 = Math.floor(j * h / ROWS), y1 = Math.floor((j + 1) * h / ROWS);
      let n = 0, L = 0, a = 0, b = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = y * w + x;
          if (!valid[p]) continue;
          n++; L += lab[p * 3]; a += lab[p * 3 + 1]; b += lab[p * 3 + 2];
        }
      }
      const c = j * COLS + i;
      used[c] = n > (x1 - x0) * (y1 - y0) * 0.25 ? 1 : 0;
      if (n) mean.set([L / n, a / n, b / n], c * 3);
    }
  }
  return { mean, used };
}

function percentiles(lab, valid) {
  const hist = new Uint32Array(1001);
  let n = 0;
  for (let p = 0; p < valid.length; p++) {
    if (!valid[p]) continue;
    hist[Math.max(0, Math.min(1000, Math.round(lab[p * 3] * 10)))]++;
    n++;
  }
  const out = [];
  let at = 0, sum = hist[0];
  for (const q of PERCENTILES) {
    while (sum < n * q / 100 && at < 1000) sum += hist[++at];
    out.push(at / 10);
  }
  return out;
}

// mean standard deviation of L in CELL px squares
function localContrast(lab, w, h, valid) {
  let total = 0, cells = 0;
  for (let y0 = 0; y0 + CELL <= h; y0 += CELL) {
    for (let x0 = 0; x0 + CELL <= w; x0 += CELL) {
      let n = 0, s = 0, s2 = 0;
      for (let y = y0; y < y0 + CELL; y++) {
        for (let x = x0; x < x0 + CELL; x++) {
          const p = y * w + x;
          if (!valid[p]) continue;
          const L = lab[p * 3];
          n++; s += L; s2 += L * L;
        }
      }
      if (n < CELL * CELL / 2) continue;
      total += Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
      cells++;
    }
  }
  return cells ? total / cells : 0;
}

function greens(lab, valid, sky) {
  let n = 0, all = 0, sum = 0;
  for (let p = 0; p < valid.length; p++) {
    if (!valid[p] || sky[p]) continue;
    all++;
    const a = lab[p * 3 + 1], b = lab[p * 3 + 2], c = Math.hypot(a, b);
    if (c < GREEN_CHROMA) continue;
    const hue = Math.atan2(b, a) * 180 / Math.PI;
    if (hue < GREEN_HUE[0] || hue > GREEN_HUE[1]) continue;
    n++; sum += c;
  }
  return { chroma: n ? sum / n : 0, share: all ? n / all : 0 };
}

function skyFigures(lab, valid, sky) {
  let n = 0, L = 0, a = 0, b = 0, c = 0;
  for (let p = 0; p < valid.length; p++) {
    if (!valid[p] || !sky[p]) continue;
    n++; L += lab[p * 3]; a += lab[p * 3 + 1]; b += lab[p * 3 + 2];
    c += Math.hypot(lab[p * 3 + 1], lab[p * 3 + 2]);
  }
  return n ? { n, chroma: c / n, L: L / n, a: a / n, b: b / n } : null;
}

// mock and game are the RGBA bytes of two w x h pictures.
export function compare(mock, game, w, h, box, skyline) {
  const valid = validMask(w, h, box), sky = skyMask(w, h, skyline, 0.022);
  const labs = [toLab(mock), toLab(game)];
  const cells = labs.map((lab) => cellMeans(lab, w, h, valid));
  const dE = new Array(COLS * ROWS).fill(null);
  const rows = [];
  let sum = 0, n = 0, worst = 0, worstAt = [0, 0];
  for (let j = 0; j < ROWS; j++) {
    let dL = 0, da = 0, db = 0, e = 0, k = 0;
    for (let i = 0; i < COLS; i++) {
      const c = j * COLS + i;
      if (!cells[0].used[c]) continue;
      const d = [0, 1, 2].map((q) => cells[1].mean[c * 3 + q] - cells[0].mean[c * 3 + q]);
      dE[c] = Math.hypot(d[0], d[1], d[2]);
      sum += dE[c]; n++; e += dE[c]; k++;
      if (dE[c] > worst) { worst = dE[c]; worstAt = [i, j]; }
      dL += d[0]; da += d[1]; db += d[2];
    }
    rows.push(k ? [dL / k, da / k, db / k, e / k] : [0, 0, 0, 0]);
  }
  const side = (i) => ({
    mean: Array.from(cells[i].mean), L: percentiles(labs[i], valid), contrast: localContrast(labs[i], w, h, valid),
    green: greens(labs[i], valid, sky), sky: skyFigures(labs[i], valid, sky),
  });
  return { dE, mean: n ? sum / n : 0, worst, worstAt, rows, mockup: side(0), game: side(1) };
}
