// Renders the film offline: every frame in headless Chrome at a fixed step, the soundtrack through an
// OfflineAudioContext from the same events, both encoded by ffmpeg.
//   node tools/film.mjs [--smooth60] [--from a] [--to b] [--size 1920x1080] [--quality high]
//                       [--frames <dir with f_0001.jpg ...>] [--out dir] [--check] [--query q]
// Writes <out>/film.mp4 (30 fps with the video's repeated frames, or true 60 fps with --smooth60),
// <out>/film_hashes.txt (one SHA-1 per frame) and, when the mockup frames are at hand (--frames or
// MOCKUP_FRAMES), <out>/film_compare.mp4 (mockup | ours) and the mean colour difference per shot.
// --quality high renders at twice the size and scales down, and saves the reference stills in
// <out>/stills. --check compares the new hashes with the ones already in <out>. --query adds page
// options ("hide=whip").
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { ROOT } from './serve.mjs';
import { open } from './shot.mjs';
import { balance } from '../src/balance.js';
import { SHOT_FRAMES } from '../src/film.js';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const smooth = flag('--smooth60'), check = flag('--check');
const from = Math.max(1, Number(option('--from', 1)));
const to = Math.min(balance.film.frames, Number(option('--to', balance.film.frames)));
const [width, height] = option('--size', '1920x1080').split('x').map(Number);
const quality = option('--quality', 'normal');
const framesDir = option('--frames', process.env.MOCKUP_FRAMES);
const outDir = path.resolve(option('--out', path.join(ROOT, 'shots')));
const query = option('--query', '');
if (args.length || !(width > 0 && height > 0) || width % 2 || height % 2 || !(from <= to) || !['normal', 'high'].includes(quality)) {
  console.error('usage: node tools/film.mjs [--smooth60] [--from a] [--to b] [--size WxH] [--quality high] [--frames dir] [--out dir] [--check] [--query q]');
  process.exit(2);
}
try {
  execFileSync('which', ['ffmpeg'], { stdio: 'ignore' });
} catch {
  console.error('ffmpeg was not found on the PATH; it encodes the film.');
  process.exit(1);
}
const fps = smooth ? 60 : balance.film.fps;
const mockFile = (f) => path.join(framesDir, `f_${String(f).padStart(4, '0')}.jpg`);
const haveMock = !!framesDir && fs.existsSync(mockFile(from));
if (framesDir && !haveMock) console.warn(`no mockup frames in ${framesDir}: no comparison`);
fs.mkdirSync(outDir, { recursive: true });
const file = (name) => path.join(outDir, name);

// ---------------------------------------------------------------- what the page sends back

const HEADER = ['-y', '-v', 'error'];
const H264 = (crf) => ['-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

function ffmpeg(list, stdin = 'ignore') {
  const child = spawn('ffmpeg', [...HEADER, ...list], { stdio: [stdin, 'inherit', 'inherit'] });
  child.done = once(child, 'close').then(([code]) => {
    if (code !== 0) throw new Error(`ffmpeg failed (${code})`);
  });
  return child;
}

const video = ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', '-',
  // GL rows come bottom up
  '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
  ...H264(16), file('film_video.mp4')], 'pipe');
const hashes = [];
let audioHash = '';

function wav(pcm, rate) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

async function take(url, body) {
  if (url.pathname === '/export/frame') {
    const n = Number(url.searchParams.get('n'));
    if (n !== hashes.length) throw new Error(`frame ${n} out of order`);
    hashes.push(createHash('sha1').update(body).digest('hex'));
    if (!video.stdin.write(body)) await once(video.stdin, 'drain');
  } else if (url.pathname === '/export/audio') {
    audioHash = createHash('sha1').update(body).digest('hex');
    fs.writeFileSync(file('film_audio.wav'), wav(body, Number(url.searchParams.get('rate'))));
  } else if (url.pathname === '/export/still') {
    fs.mkdirSync(file('stills'), { recursive: true });
    fs.writeFileSync(path.join(file('stills'), path.basename(url.searchParams.get('name')) + '.png'), body);
  }
}

function hook(req, res) {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/export/')) return false;
  if (url.pathname.startsWith('/export/mockup/')) {
    const f = Number(url.pathname.split('/').pop());
    if (!haveMock || !fs.existsSync(mockFile(f))) res.writeHead(404).end();
    else res.writeHead(200, { 'content-type': 'image/jpeg' }).end(fs.readFileSync(mockFile(f)));
    return true;
  }
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    take(url, Buffer.concat(parts)).then(() => res.writeHead(200).end(), (e) => res.writeHead(500).end(e.message));
  });
  return true;
}

// ---------------------------------------------------------------- render

// the car is left out of the colour measure, as in tools/tone.mjs
const boxes = {};
for (let i = 1; i <= balance.film.shots.length; i++) {
  const track = JSON.parse(fs.readFileSync(path.join(ROOT, `docs/analysis/shot${i}_track.json`), 'utf8'));
  for (const f of track.frames) {
    const b = f.carBox;
    if (b) boxes[f.f] = [b[0] - 0.006, b[1] - 0.01, b[2] + 0.006, b[3] + 0.01];
  }
}
const stills = {};
for (const [name, frame] of Object.entries(SHOT_FRAMES)) stills[frame] = name;

const started = performance.now();
const session = await open(hook);
const errors = [];
try {
  const page = await session.browser.newPage();
  page.on('console', (m) => {
    const type = m.type();
    if (type === 'error' || type === 'warn' || type === 'warning') errors.push(`console ${type}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${session.port}/?export=1&nosave=1&${query}`);
  await page.waitForFunction('window.__ready || window.__failed', { timeout: 300000, polling: 50 });
  await page.evaluate(async (opts) => { window.__run = await window.__makeExport(opts); }, {
    width, height, scale: quality === 'high' ? 2 : 1, from, to, smooth,
    stats: haveMock ? { every: 8, boxes, module: '/tools/toneStats.mjs' } : null,
    stills: quality === 'high' ? stills : null,
  });
  console.log(`film frames ${from}-${to}, ${width}x${height}${quality === 'high' ? ' supersampled 2x' : ''}, ${fps} fps`);
  console.log('shot  frames     drawn  held  setup s  total s  ms/frame  colour dE');
  for (let i = 0; i < balance.film.shots.length; i++) {
    const r = await page.evaluate((index) => window.__run.shot(index), i);
    if (!r) continue;
    const posted = r.rendered + r.repeated;
    console.log(`${String(r.shot).padStart(4)}  ${`${r.first}-${r.last}`.padEnd(9)} ${String(r.rendered).padStart(5)} ${String(r.repeated).padStart(5)}`
      + `  ${(r.setupMs / 1000).toFixed(1).padStart(7)}  ${(r.totalMs / 1000).toFixed(1).padStart(7)}`
      + `  ${((r.totalMs - r.setupMs) / Math.max(1, posted)).toFixed(0).padStart(8)}`
      + `  ${r.deltaE === null ? '        -' : `${r.deltaE.toFixed(2)} (${r.compared})`.padStart(9)}`);
  }
  await page.evaluate(() => window.__run.sound());
  video.stdin.end();
  await video.done;
} finally {
  await session.close();
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

// ---------------------------------------------------------------- encode

await ffmpeg(['-i', file('film_video.mp4'), '-i', file('film_audio.wav'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
  '-movflags', '+faststart', file('film.mp4')]).done;
fs.rmSync(file('film_video.mp4'));
console.log(file('film.mp4'));

if (haveMock) {
  const half = 'scale=1280:720:flags=lanczos';
  await ffmpeg(['-i', file('film.mp4'), '-framerate', String(balance.film.fps), '-start_number', String(from), '-i', path.join(framesDir, 'f_%04d.jpg'),
    '-filter_complex', `[1:v]${half}:in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p,fps=${fps},setsar=1[m];`
    + `[0:v]${half},format=yuv420p,setsar=1[o];[m][o]hstack=inputs=2[v]`,
    '-map', '[v]', '-map', '0:a', '-c:a', 'copy', '-frames:v', String(hashes.length), ...H264(18), '-movflags', '+faststart', file('film_compare.mp4')]).done;
  console.log(file('film_compare.mp4'));
}

const listing = hashes.map((h, i) => `${i} ${h}`).join('\n') + `\naudio ${audioHash}\n`;
let differ = 0;
if (check && fs.existsSync(file('film_hashes.txt'))) {
  const before = fs.readFileSync(file('film_hashes.txt'), 'utf8').split('\n');
  const now = listing.split('\n');
  for (let i = 0; i < Math.max(before.length, now.length); i++) if (before[i] !== now[i]) differ++;
  console.log(differ ? `${differ} hashes differ from the previous run` : `identical to the previous run (${hashes.length} frames and the sound)`);
}
fs.writeFileSync(file('film_hashes.txt'), listing);
console.log(`done in ${((performance.now() - started) / 1000).toFixed(0)} s`);
if (differ) process.exit(1);
