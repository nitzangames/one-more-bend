// Measures the colour, tone and contrast of our film frames against the mockup video.
//   node tools/tone.mjs <frame...|all> --frames <dir of f_0001.jpg...> [--out dir] [--no-render] [--query q]
// For each frame it renders ?film=<frame> at 1920x1080, scales both pictures to 1280x720 and prints:
// mean and worst CIE76 delta E of a 16 x 9 grid of mean Lab colours, the signed dL da db (game minus
// mockup) of each grid row, percentiles of L, the mean standard deviation of L in 32 px cells, and
// the mean chroma of the green and sky pixels. The car's box (shotN_track.json) is left out.
// <out>/tone_<frame>.png shows both pictures, both grids and a delta E heat map; <out>/tone.json
// holds every figure. --query adds URL parameters, for experiments ("hide=grass").
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './serve.mjs';
import { capture, open } from './shot.mjs';

const ALL = [5, 50, 100, 118, 145, 188, 222, 250, 275, 290, 310, 344, 347, 380, 417];
// skylines (1920x1080) of frames docs/analysis/refpoints.json has none for; 118 shows no sky
const SKYLINES = {
  290: [[0, 338], [240, 345], [480, 345], [600, 350], [720, 362], [900, 375], [1150, 380], [1300, 378],
    [1420, 385], [1480, 390], [1530, 345], [1660, 330], [1730, 290], [1800, 300], [1870, 340], [1919, 345]],
  347: [[0, 425], [130, 420], [215, 400], [380, 385], [590, 385], [600, 420], [700, 435], [800, 440],
    [890, 390], [960, 375], [1040, 362], [1150, 400], [1300, 430], [1430, 400], [1520, 360], [1650, 345], [1919, 340]],
};

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const framesDir = opt('--frames', process.env.MOCKUP_FRAMES);
const outDir = path.resolve(opt('--out', path.join(ROOT, 'shots')));
const query = opt('--query', '');
const noRender = args.includes('--no-render');
let frames = args.filter((a) => a !== '--no-render');
if (!frames.length || !framesDir) {
  console.log('usage: node tools/tone.mjs <frame...|all> --frames <dir> [--out dir] [--no-render] [--query q]');
  process.exit(2);
}
if (frames[0] === 'all') frames = ALL;
frames = frames.map(Number);
fs.mkdirSync(outDir, { recursive: true });

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/analysis', file), 'utf8'));
const tracks = [1, 2, 3, 4, 5].flatMap((n) => readJson(`shot${n}_track.json`).frames);
const refs = readJson('refpoints.json').frames;

function inputs(frame) {
  const box = tracks.find((t) => t.f === frame)?.carBox;
  const skyline = SKYLINES[frame] ?? refs[frame]?.skyline;
  return {
    box: box ? [box[0] - 0.006, box[1] - 0.01, box[2] + 0.006, box[3] + 0.01] : null,
    skyline: skyline ? skyline.map((p) => [p[0] / 1920, p[1] / 1080]) : null,
  };
}

const session = await open();
const page = await session.browser.newPage();
await page.goto(`http://127.0.0.1:${session.port}/tools/blank.html`);
let failed = false;

const renders = frames.map((f) => path.join(outDir, `tone_${f}_game.png`));
// one at a time: a page in a background tab gets no animation frames and never finishes
if (!noRender) {
  for (let i = 0; i < frames.length; i++) {
    const q = `film=${frames[i]}${query ? '&' + query : ''}`;
    const { errors } = await capture(session, q, renders[i], 1920, 1080);
    if (errors.length) {
      console.error(`f${frames[i]}`, errors.join('\n'));
      failed = true;
    }
  }
}

// runs in the page: decode, measure, draw the report picture
async function measure(mockUrl, gameUrl, box, skyline, title) {
  const stats = await import('/tools/toneStats.mjs');
  const W = 1280, H = 720;
  const load = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  const imgs = await Promise.all([load(mockUrl), load(gameUrl)]);
  const pixels = imgs.map((img) => {
    const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, W, H);
    return g.getImageData(0, 0, W, H).data;
  });
  const r = stats.compare(pixels[0], pixels[1], W, H, box, skyline);

  const pw = 640, ph = 360;
  const c = document.createElement('canvas');
  c.width = pw * 2; c.height = ph * 3;
  const g = c.getContext('2d');
  g.drawImage(imgs[0], 0, 0, pw, ph);
  g.drawImage(imgs[1], pw, 0, pw, ph);
  const cw = pw / stats.COLS, ch = ph / stats.ROWS;
  const labCss = (m, i) => `lab(${m[i * 3]} ${m[i * 3 + 1]} ${m[i * 3 + 2]})`;
  g.font = '13px monospace';
  g.textAlign = 'center';
  for (let j = 0; j < stats.ROWS; j++) {
    for (let i = 0; i < stats.COLS; i++) {
      const k = j * stats.COLS + i;
      g.fillStyle = labCss(r.mockup.mean, k);
      g.fillRect(i * cw, ph + j * ch, cw, ch);
      g.fillStyle = labCss(r.game.mean, k);
      g.fillRect(pw + i * cw, ph + j * ch, cw, ch);
      const e = r.dE[k];
      g.fillStyle = e === null ? '#000' : `hsl(${Math.max(0, 120 - e * 6)} 90% ${Math.min(55, 18 + e * 2.2)}%)`;
      g.fillRect(i * cw, 2 * ph + j * ch, cw, ch);
      g.fillStyle = '#fff';
      if (e !== null) g.fillText(e.toFixed(0), i * cw + cw / 2, 2 * ph + j * ch + ch / 2 + 5);
    }
  }
  g.textAlign = 'left';
  g.fillStyle = '#000';
  g.fillRect(pw, 2 * ph, pw, ph);
  g.fillStyle = '#fff';
  g.font = '15px monospace';
  const f = (v) => v.toFixed(1).padStart(6);
  const lines = [title, `delta E mean ${r.mean.toFixed(2)}  worst ${r.worst.toFixed(1)}`, '',
    'L        ' + stats.PERCENTILES.map((p) => ('p' + p).padStart(6)).join(''),
    'mockup   ' + r.mockup.L.map(f).join(''), 'game     ' + r.game.L.map(f).join(''), '',
    `contrast  mockup ${r.mockup.contrast.toFixed(2)}  game ${r.game.contrast.toFixed(2)}`, '',
    'row      dL     da     db     dE', ...r.rows.map((v, j) => `${j}   ` + v.map(f).join(' '))];
  lines.forEach((t, i) => g.fillText(t, pw + 16, 2 * ph + 24 + i * 16.5));
  delete r.mockup.mean;
  delete r.game.mean;
  return { figures: r, png: c.toDataURL('image/png') };
}

const dataUrl = (file, type) => `data:image/${type};base64,` + fs.readFileSync(file).toString('base64');
const n1 = (v) => v.toFixed(1);
const sky = (s) => (s ? `C ${n1(s.chroma)} (L ${n1(s.L)} a ${n1(s.a)} b ${n1(s.b)})` : '-');
const all = {};
for (let i = 0; i < frames.length; i++) {
  const frame = frames[i];
  const { box, skyline } = inputs(frame);
  const mock = path.join(framesDir, `f_${String(frame).padStart(4, '0')}.jpg`);
  const { figures: r, png } = await page.evaluate(measure, dataUrl(mock, 'jpeg'), dataUrl(renders[i], 'png'), box, skyline, `frame ${frame}`);
  fs.writeFileSync(path.join(outDir, `tone_${frame}.png`), Buffer.from(png.split(',')[1], 'base64'));
  all[frame] = r;
  console.log(`f${frame}  dE mean ${r.mean.toFixed(2)} worst ${n1(r.worst)} at col ${r.worstAt[0]} row ${r.worstAt[1]}`);
  console.log(`  L ${'p' + '1/5/25/50/75/95/99'}  mockup ${r.mockup.L.map(Math.round).join(' ')}  game ${r.game.L.map(Math.round).join(' ')}`);
  console.log(`  contrast mockup ${r.mockup.contrast.toFixed(2)} game ${r.game.contrast.toFixed(2)}  green C ${n1(r.mockup.green.chroma)}/${n1(r.game.green.chroma)}`
    + ` share ${(r.mockup.green.share * 100).toFixed(0)}/${(r.game.green.share * 100).toFixed(0)}%`);
  console.log(`  sky mockup ${sky(r.mockup.sky)}  game ${sky(r.game.sky)}`);
  console.log('  rows dL,da,db ' + r.rows.map((v) => v.slice(0, 3).map((x) => x.toFixed(0)).join(',')).join(' | '));
}
await session.close();

console.log('\nframe  meanDE worstDE   L5 m/g      L50 m/g     L95 m/g');
let total = 0;
for (const frame of frames) {
  const r = all[frame];
  total += r.mean;
  const pair = (k) => `${n1(r.mockup.L[k])}/${n1(r.game.L[k])}`.padEnd(11);
  console.log(`${String(frame).padStart(5)}  ${n1(r.mean).padStart(6)} ${n1(r.worst).padStart(7)}   ${pair(1)} ${pair(3)} ${pair(5)}`);
}
console.log(`mean of ${frames.length} frames: delta E ${(total / frames.length).toFixed(2)}`);
fs.writeFileSync(path.join(outDir, 'tone.json'), JSON.stringify(all, null, 1));
if (failed) process.exit(1);
