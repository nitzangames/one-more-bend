// Squeezes the film into the silent preview movie of the game's Harmony page: 16:9 and at most 1 MiB.
//   node tools/preview.mjs [film.mp4]     (shots/film.mp4, made by tools/film.mjs)
// The shots where the film's car trails its loose whip are drawn again without it: seen on their
// own they make it look like a fault.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from './serve.mjs';
import { balance } from '../src/balance.js';

const MAX_BYTES = 1048576, SIZE = '960:540';
const source = path.resolve(process.argv[2] ?? path.join(ROOT, 'shots/film.mp4'));
const out = path.join(ROOT, 'release/harmony/preview.mp4');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-'));
const ffmpeg = (list) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...list], { stdio: ['ignore', 'ignore', 'inherit'] });

const inputs = ['-i', source], parts = [];
balance.film.shots.forEach((shot, i) => {
  const { first, frames } = shot;
  if (!balance.render.looseWhip[i]) {
    parts.push(`[0:v]trim=start_frame=${first - 1}:end_frame=${first - 1 + frames},setpts=PTS-STARTPTS`);
    return;
  }
  const dir = path.join(work, `shot${i + 1}`);
  execFileSync('node', [path.join(ROOT, 'tools/film.mjs'), '--from', first, '--to', first + frames - 1, '--query', 'hide=whip', '--out', dir].map(String), { stdio: ['ignore', 'ignore', 'inherit'] });
  inputs.push('-i', path.join(dir, 'film.mp4'));
  parts.push(`[${inputs.length / 2 - 1}:v]trim=end_frame=${frames},setpts=PTS-STARTPTS`);
});
const graph = parts.map((p, i) => `${p},scale=${SIZE}:flags=lanczos,format=yuv420p[v${i}]`).join(';')
  + `;${parts.map((_, i) => `[v${i}]`).join('')}concat=n=${parts.length}[v]`;
const joined = path.join(work, 'joined.mkv');
ffmpeg([...inputs, '-filter_complex', graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '0', joined]);

const seconds = balance.film.frames / balance.film.fps;
for (let bytes = MAX_BYTES * 0.965; ; bytes *= 0.97) {
  const rate = ['-c:v', 'libx264', '-preset', 'veryslow', '-b:v', String(Math.round(bytes * 8 / seconds)), '-passlogfile', path.join(work, 'pass')];
  ffmpeg(['-i', joined, ...rate, '-pass', '1', '-f', 'null', '-']);
  ffmpeg(['-i', joined, ...rate, '-pass', '2', '-movflags', '+faststart', out]);
  if (fs.statSync(out).size <= MAX_BYTES) break;
}
fs.rmSync(work, { recursive: true });
console.log(out, fs.statSync(out).size, 'bytes');
